import express from 'express';
import { createHash, randomBytes, randomUUID } from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../models/User.js';
import MetroTicket from '../models/MetroTicket.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { authMiddleware } from './authRoutes.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { getDbStatus, memoryStore } from '../db.js';
import { calculateMetroFare } from '../services/transitService.js';
import {
  aggregateMetroTicketsInMemory,
  buildMetroAnalyticsResult,
  buildMetroAnalyticsPipeline,
  buildMetroTicketMatch,
  filterMetroTickets,
  formatMetroTravelCsv,
  getMetroIstMonthBounds,
  METRO_HISTORY_PAGE_SIZE,
  MetroAnalyticsFilterError,
  parseMetroAnalyticsFilters,
  serializeMetroTravelTicket
} from '../services/metroTravelAnalytics.js';
import { getMetroTicketSecret } from '../config/secrets.js';

const router = express.Router();
const OPENING_BALANCE_PAISE = 10000;
const TICKET_VALIDITY_MS = 24 * 60 * 60 * 1000;
const QR_ISSUER = 'campus-scout';
const QR_AUDIENCE = 'metro-ticket-validation';

class TicketRequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requestHash({ origin, destination, passengerCount, fareType }) {
  return createHash('sha256')
    .update(JSON.stringify([origin, destination, passengerCount, fareType]))
    .digest('hex');
}

function qrPayloadFor(ticket, secret) {
  const payload = {
    purpose: 'campus-scout-metro-ticket',
    ticketId: ticket.ticketId,
    nonce: ticket.qrNonce,
    sub: String(ticket.userId),
    iat: Math.floor(new Date(ticket.purchasedAt).getTime() / 1000),
    exp: Math.floor(new Date(ticket.expiresAt).getTime() / 1000)
  };
  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    issuer: QR_ISSUER,
    audience: QR_AUDIENCE
  });
}

function serializeTicket(ticket, secret, storageMode) {
  const isActive = ticket.status === 'active' && new Date(ticket.expiresAt) > new Date();
  return {
    ticketId: ticket.ticketId,
    userId: String(ticket.userId),
    origin: ticket.origin,
    destination: ticket.destination,
    fareType: ticket.fareType,
    passengerCount: ticket.passengerCount,
    unitFarePaise: ticket.unitFarePaise,
    totalFarePaise: ticket.totalFarePaise,
    farePaidRupees: (ticket.totalFarePaise / 100).toFixed(2),
    purchasedAt: ticket.purchasedAt,
    expiresAt: ticket.expiresAt,
    status: isActive ? 'active' : (ticket.status === 'active' ? 'expired' : ticket.status),
    redeemedAt: ticket.redeemedAt || null,
    redeemedBy: ticket.redeemedBy ? String(ticket.redeemedBy) : null,
    qrPayload: isActive ? qrPayloadFor(ticket, secret) : null,
    storageMode
  };
}

async function initializeMongoWallet(userId, session) {
  const user = await User.findById(userId).select('walletBalancePaise').session(session).lean();
  if (!user) throw new TicketRequestError(404, 'User not found.');

  if (typeof user.walletBalancePaise !== 'number') {
    const update = await User.updateOne(
      { _id: userId, walletBalancePaise: { $exists: false } },
      { $set: { walletBalancePaise: OPENING_BALANCE_PAISE } },
      { session, runValidators: true }
    );
    if (update.modifiedCount > 0) {
      await WalletTransaction.updateOne(
        { userId, idempotencyKey: `opening:${userId}` },
        {
          $setOnInsert: {
            userId,
            kind: 'opening_credit',
            amountPaise: OPENING_BALANCE_PAISE,
            balanceAfterPaise: OPENING_BALANCE_PAISE
          }
        },
        { upsert: true, session, runValidators: true }
      );
    }
  }
}

async function getMongoWalletBalance(userId) {
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(() => initializeMongoWallet(userId, session));
  } finally {
    await session.endSession();
  }
  const user = await User.findById(userId).select('walletBalancePaise').lean();
  if (!user) throw new TicketRequestError(404, 'User not found.');
  return user.walletBalancePaise;
}

function getMemoryUser(userId) {
  return memoryStore.users.find(user => user.id === userId);
}

function sameOwner(storedUserId, requestUserId) {
  return String(storedUserId) === String(requestUserId);
}

function getMemoryWalletBalance(user) {
  if (typeof user.walletBalancePaise !== 'number') {
    user.walletBalancePaise = OPENING_BALANCE_PAISE;
    const openingKey = `opening:${user.id}`;
    if (!memoryStore.walletTransactions.some(tx => tx.idempotencyKey === openingKey)) {
      memoryStore.walletTransactions.push({
        userId: user.id,
        kind: 'opening_credit',
        amountPaise: OPENING_BALANCE_PAISE,
        balanceAfterPaise: OPENING_BALANCE_PAISE,
        idempotencyKey: openingKey,
        createdAt: new Date()
      });
    }
  }
  return user.walletBalancePaise;
}

router.get('/wallet', authMiddleware, async (req, res) => {
  try {
    if (getDbStatus()) {
      const balancePaise = await getMongoWalletBalance(req.user.id);
      return res.json({ balancePaise, currency: 'INR', storageMode: 'mongodb' });
    }

    const user = getMemoryUser(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    return res.json({
      balancePaise: getMemoryWalletBalance(user),
      currency: 'INR',
      storageMode: 'memory'
    });
  } catch (error) {
    if (error instanceof TicketRequestError) {
      return res.status(error.status).json({ message: error.message });
    }
    console.error('Wallet retrieval failed:', error);
    return res.status(500).json({ message: 'Unable to load Campus Scout Wallet.' });
  }
});

router.post('/', authMiddleware, async (req, res) => {
  const body = req.body || {};
  const originInput = typeof body.origin === 'string' ? body.origin.trim() : '';
  const destinationInput = typeof body.destination === 'string' ? body.destination.trim() : '';
  const route = calculateMetroFare(originInput, destinationInput);
  const passengerCount = Number(body.passengerCount);
  const fareType = body.fareType;
  const idempotencyKey = req.get('Idempotency-Key');

  if (!route) {
    return res.status(400).json({ message: 'Choose two different valid Purple Line stations.' });
  }
  if (!Number.isInteger(passengerCount) || passengerCount < 1 || passengerCount > 6) {
    return res.status(400).json({ message: 'Passenger count must be an integer from 1 to 6.' });
  }
  if (!['token', 'smartcard'].includes(fareType)) {
    return res.status(400).json({ message: 'Choose a supported ticket fare type.' });
  }
  if (typeof idempotencyKey !== 'string' || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
    return res.status(400).json({ message: 'A valid Idempotency-Key header is required.' });
  }

  let secret;
  try {
    secret = getMetroTicketSecret();
  } catch (error) {
    console.error('Metro ticket signing configuration is invalid:', error.message);
    return res.status(503).json({ message: 'Metro ticket issuance is not configured on this server.' });
  }

  const origin = route.from;
  const destination = route.to;
  const unitFarePaise = (fareType === 'token' ? route.tokenFare : route.smartCardFare) * 100;
  const totalFarePaise = unitFarePaise * passengerCount;
  const purchaseHash = requestHash({ origin, destination, passengerCount, fareType });
  const purchasedAt = new Date();
  const expiresAt = new Date(purchasedAt.getTime() + TICKET_VALIDITY_MS);
  const ticketId = `CSM-${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;
  const qrNonce = randomBytes(32).toString('base64url');

  try {
    if (getDbStatus()) {
      let ticket;
      let balanceAfterPaise;
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const existing = await MetroTicket.findOne({ userId: req.user.id, idempotencyKey })
            .select('+purchaseRequestHash +qrNonce')
            .session(session);
          if (existing) {
            if (existing.purchaseRequestHash !== purchaseHash) {
              throw new TicketRequestError(409, 'This payment request key was already used for a different purchase.');
            }
            ticket = existing;
            const user = await User.findById(req.user.id).select('walletBalancePaise').session(session).lean();
            balanceAfterPaise = user?.walletBalancePaise;
            return;
          }

          await initializeMongoWallet(req.user.id, session);
          const updatedUser = await User.findOneAndUpdate(
            { _id: req.user.id, walletBalancePaise: { $gte: totalFarePaise } },
            { $inc: { walletBalancePaise: -totalFarePaise } },
            { new: true, session, runValidators: true }
          );
          if (!updatedUser) {
            throw new TicketRequestError(402, 'Insufficient Campus Scout Wallet balance.');
          }

          [ticket] = await MetroTicket.create([{
            ticketId,
            userId: req.user.id,
            origin,
            destination,
            fareType,
            passengerCount,
            unitFarePaise,
            totalFarePaise,
            purchaseRequestHash: purchaseHash,
            idempotencyKey,
            qrNonce,
            purchasedAt,
            expiresAt
          }], { session });
          balanceAfterPaise = updatedUser.walletBalancePaise;
          await WalletTransaction.create([{
            userId: req.user.id,
            kind: 'ticket_purchase',
            amountPaise: totalFarePaise,
            balanceAfterPaise,
            ticketId,
            idempotencyKey: `ticket:${idempotencyKey}`
          }], { session });
        });
      } finally {
        await session.endSession();
      }

      if (ticket.purchaseRequestHash !== purchaseHash) {
        return res.status(409).json({ message: 'This payment request key was already used for a different purchase.' });
      }
      return res.status(ticket.ticketId === ticketId ? 201 : 200).json({
        ticket: serializeTicket(ticket, secret, 'mongodb'),
        walletBalancePaise: balanceAfterPaise
      });
    }

    const user = getMemoryUser(req.user.id);
    if (!user) return res.status(404).json({ message: 'User not found.' });
    const existing = memoryStore.metroTickets.find(ticket =>
      sameOwner(ticket.userId, req.user.id) && ticket.idempotencyKey === idempotencyKey
    );
    if (existing) {
      if (existing.purchaseRequestHash !== purchaseHash) {
        return res.status(409).json({ message: 'This payment request key was already used for a different purchase.' });
      }
      return res.json({
        ticket: serializeTicket(existing, secret, 'memory'),
        walletBalancePaise: getMemoryWalletBalance(user)
      });
    }

    const balancePaise = getMemoryWalletBalance(user);
    if (balancePaise < totalFarePaise) {
      return res.status(402).json({ message: 'Insufficient Campus Scout Wallet balance.' });
    }
    const ticket = {
      ticketId,
      userId: user.id,
      origin,
      destination,
      fareType,
      passengerCount,
      unitFarePaise,
      totalFarePaise,
      purchaseRequestHash: purchaseHash,
      idempotencyKey,
      qrNonce,
      status: 'active',
      purchasedAt,
      expiresAt,
      redeemedAt: null,
      redeemedBy: null
    };
    const updatedBalancePaise = balancePaise - totalFarePaise;
    user.walletBalancePaise = updatedBalancePaise;
    memoryStore.metroTickets.push(ticket);
    memoryStore.walletTransactions.push({
      userId: user.id,
      kind: 'ticket_purchase',
      amountPaise: totalFarePaise,
      balanceAfterPaise: updatedBalancePaise,
      ticketId,
      idempotencyKey: `ticket:${idempotencyKey}`,
      createdAt: purchasedAt
    });
    return res.status(201).json({
      ticket: serializeTicket(ticket, secret, 'memory'),
      walletBalancePaise: updatedBalancePaise
    });
  } catch (error) {
    if (error instanceof TicketRequestError) {
      return res.status(error.status).json({ message: error.message });
    }
    if (error.code === 11000) {
      try {
        const duplicate = getDbStatus()
          ? await MetroTicket.findOne({ userId: req.user.id, idempotencyKey }).select('+purchaseRequestHash +qrNonce').lean()
          : memoryStore.metroTickets.find(ticket => sameOwner(ticket.userId, req.user.id) && ticket.idempotencyKey === idempotencyKey);
        if (duplicate?.purchaseRequestHash === purchaseHash) {
          const balancePaise = getDbStatus()
            ? await User.findById(req.user.id).select('walletBalancePaise').lean().then(account => account?.walletBalancePaise)
            : getMemoryWalletBalance(getMemoryUser(req.user.id));
          return res.json({
            ticket: serializeTicket(duplicate, secret, getDbStatus() ? 'mongodb' : 'memory'),
            walletBalancePaise: balancePaise
          });
        }
        return res.status(409).json({ message: 'This payment request key was already used.' });
      } catch (lookupError) {
        console.error('Idempotent ticket purchase lookup failed:', lookupError);
        return res.status(500).json({ message: 'Unable to confirm the previous ticket purchase.' });
      }
    }
    console.error('Metro ticket purchase failed:', error);
    return res.status(500).json({ message: 'Ticket purchase could not be confirmed. Retry safely with the same payment request.' });
  }
});

function getHistoryPage(value) {
  if (value !== undefined && typeof value !== 'string') {
    throw new MetroAnalyticsFilterError('Page must be a positive whole number.');
  }
  const page = value === undefined ? 1 : Number(value);
  if (!Number.isInteger(page) || page < 1 || page > 1000000) {
    throw new MetroAnalyticsFilterError('Page must be a positive whole number.');
  }
  return page;
}

function getMongoTicketMatch(userId, filters) {
  return buildMetroTicketMatch(new mongoose.Types.ObjectId(userId), filters);
}

router.get('/analytics/export.csv', authMiddleware, async (req, res) => {
  try {
    const filters = parseMetroAnalyticsFilters(req.query);
    let tickets;
    if (getDbStatus()) {
      tickets = await MetroTicket.find(getMongoTicketMatch(req.user.id, filters))
        .sort({ purchasedAt: -1, _id: -1 })
        .lean();
    } else {
      const ownedTickets = memoryStore.metroTickets.filter(ticket =>
        String(ticket.userId) === String(req.user.id)
      );
      tickets = filterMetroTickets(ownedTickets, filters)
        .sort((a, b) => new Date(b.purchasedAt) - new Date(a.purchasedAt));
    }

    res.set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="metro-travel-history.csv"',
      'Cache-Control': 'private, no-store'
    });
    return res.send(formatMetroTravelCsv(tickets));
  } catch (error) {
    if (error instanceof MetroAnalyticsFilterError) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Metro travel CSV export failed:', error);
    return res.status(500).json({ message: 'Unable to export your metro travel history.' });
  }
});

router.get('/analytics', authMiddleware, async (req, res) => {
  try {
    const filters = parseMetroAnalyticsFilters(req.query);
    const page = getHistoryPage(req.query.page);
    const pageSize = METRO_HISTORY_PAGE_SIZE;
    const now = new Date();
    const skip = (page - 1) * pageSize;
    let analytics;
    let tickets;
    let totalRecords;

    if (getDbStatus()) {
      const match = getMongoTicketMatch(req.user.id, filters);
      const monthBounds = getMetroIstMonthBounds(now);
      const [aggregateResult] = await MetroTicket.aggregate(
        buildMetroAnalyticsPipeline(match, monthBounds.start, monthBounds.next)
      );
      analytics = buildMetroAnalyticsResult({ ...aggregateResult, storageMode: 'mongodb' }, now);
      const [routeGroups, pagedTickets, matchingCount] = await Promise.all([
        MetroTicket.aggregate([
          { $match: { userId: new mongoose.Types.ObjectId(req.user.id) } },
          { $group: { _id: { origin: '$origin', destination: '$destination' } } },
          { $sort: { '_id.origin': 1, '_id.destination': 1 } }
        ]),
        MetroTicket.find(match)
          .sort({ purchasedAt: -1, _id: -1 })
          .skip(skip)
          .limit(pageSize)
          .lean(),
        MetroTicket.countDocuments(match)
      ]);
      analytics.routeOptions = routeGroups.map(group => ({
        origin: group._id.origin,
        destination: group._id.destination
      }));
      tickets = pagedTickets;
      totalRecords = matchingCount;
    } else {
      const ownedTickets = memoryStore.metroTickets.filter(ticket =>
        String(ticket.userId) === String(req.user.id)
      );
      const filteredTickets = filterMetroTickets(ownedTickets, filters)
        .sort((a, b) => new Date(b.purchasedAt) - new Date(a.purchasedAt));
      analytics = aggregateMetroTicketsInMemory(filteredTickets, now);
      analytics.routeOptions = aggregateMetroTicketsInMemory(ownedTickets, now).routeOptions;
      tickets = filteredTickets.slice(skip, skip + pageSize);
      totalRecords = filteredTickets.length;
    }

    const serializedHistory = tickets.map(ticket => serializeMetroTravelTicket(ticket, now));
    return res.json({
      ...analytics,
      filters: {
        fromDate: req.query.fromDate || '',
        toDate: req.query.toDate || '',
        route: filters.route
      },
      history: {
        records: serializedHistory,
        page,
        pageSize,
        totalRecords,
        totalPages: Math.ceil(totalRecords / pageSize)
      }
    });
  } catch (error) {
    if (error instanceof MetroAnalyticsFilterError) {
      return res.status(400).json({ message: error.message });
    }
    console.error('Metro travel analytics failed:', error);
    return res.status(500).json({ message: 'Unable to load your metro travel analytics.' });
  }
});

router.get('/', authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    if (getDbStatus()) {
      await MetroTicket.updateMany(
        { userId: req.user.id, status: 'active', expiresAt: { $lte: now } },
        { $set: { status: 'expired' } }
      );
      const tickets = await MetroTicket.find({ userId: req.user.id })
        .select('+qrNonce')
        .sort({ purchasedAt: -1 })
        .lean();
      return res.json(tickets.map(ticket => serializeTicket(ticket, getMetroTicketSecret(), 'mongodb')));
    }

    const tickets = memoryStore.metroTickets
      .filter(ticket => sameOwner(ticket.userId, req.user.id))
      .sort((a, b) => new Date(b.purchasedAt) - new Date(a.purchasedAt));
    for (const ticket of tickets) {
      if (ticket.status === 'active' && new Date(ticket.expiresAt) <= now) ticket.status = 'expired';
    }
    return res.json(tickets.map(ticket => serializeTicket(ticket, getMetroTicketSecret(), 'memory')));
  } catch (error) {
    console.error('Metro tickets retrieval failed:', error);
    return res.status(500).json({ message: 'Unable to load your metro tickets.' });
  }
});

router.get('/:ticketId(CSM-[A-F0-9]{20})/status', authMiddleware, async (req, res) => {
  try {
    const now = new Date();
    let ticket;
    if (getDbStatus()) {
      ticket = await MetroTicket.findOne({ ticketId: req.params.ticketId, userId: req.user.id });
      if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
      if (ticket.status === 'active' && ticket.expiresAt <= now) {
        ticket = await MetroTicket.findOneAndUpdate(
          { ticketId: ticket.ticketId, userId: req.user.id, status: 'active', expiresAt: { $lte: now } },
          { $set: { status: 'expired' } },
          { new: true }
        ) || ticket;
      }
    } else {
      ticket = memoryStore.metroTickets.find(item =>
        item.ticketId === req.params.ticketId && sameOwner(item.userId, req.user.id)
      );
      if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
      if (ticket.status === 'active' && new Date(ticket.expiresAt) <= now) ticket.status = 'expired';
    }
    return res.json({ ticketId: ticket.ticketId, status: ticket.status, expiresAt: ticket.expiresAt });
  } catch (error) {
    console.error('Metro ticket status check failed:', error);
    return res.status(500).json({ message: 'Unable to check ticket status.' });
  }
});

router.get('/:ticketId(CSM-[A-F0-9]{20})', authMiddleware, async (req, res) => {
  try {
    const secret = getMetroTicketSecret();
    const ticket = getDbStatus()
      ? await MetroTicket.findOne({ ticketId: req.params.ticketId, userId: req.user.id })
        .select('+qrNonce')
        .lean()
      : memoryStore.metroTickets.find(item =>
        item.ticketId === req.params.ticketId && sameOwner(item.userId, req.user.id)
      );
    if (!ticket) return res.status(404).json({ message: 'Ticket not found.' });
    if (ticket.status === 'active' && new Date(ticket.expiresAt) <= new Date()) {
      if (getDbStatus()) {
        await MetroTicket.updateOne(
          { ticketId: ticket.ticketId, userId: req.user.id, status: 'active' },
          { $set: { status: 'expired' } }
        );
      } else {
        ticket.status = 'expired';
      }
      ticket.status = 'expired';
    }
    return res.json(serializeTicket(ticket, secret, getDbStatus() ? 'mongodb' : 'memory'));
  } catch (error) {
    console.error('Metro ticket retrieval failed:', error);
    return res.status(500).json({ message: 'Unable to load this metro ticket.' });
  }
});

router.post('/verify', authMiddleware, requireAdmin, async (req, res) => {
  const qrPayload = req.body?.qrPayload;
  if (typeof qrPayload !== 'string' || qrPayload.length > 4096) {
    return res.status(400).json({ message: 'A valid ticket QR payload is required.' });
  }

  let claims;
  try {
    claims = jwt.verify(qrPayload, getMetroTicketSecret(), {
      algorithms: ['HS256'],
      issuer: QR_ISSUER,
      audience: QR_AUDIENCE
    });
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      claims = jwt.decode(qrPayload);
    } else {
      return res.status(401).json({ message: 'Ticket QR is invalid or has been altered.' });
    }
  }

  if (
    !claims
    || claims.purpose !== 'campus-scout-metro-ticket'
    || typeof claims.ticketId !== 'string'
    || typeof claims.nonce !== 'string'
    || typeof claims.sub !== 'string'
  ) {
    return res.status(401).json({ message: 'Ticket QR is invalid.' });
  }

  try {
    const now = new Date();
    if (getDbStatus()) {
      const redeemed = await MetroTicket.findOneAndUpdate(
        {
          ticketId: claims.ticketId,
          userId: claims.sub,
          qrNonce: claims.nonce,
          status: 'active',
          expiresAt: { $gt: now }
        },
        { $set: { status: 'redeemed', redeemedAt: now, redeemedBy: req.user.id } },
        { new: true }
      );
      if (redeemed) {
        return res.json({
          ticketId: redeemed.ticketId,
          status: 'redeemed',
          origin: redeemed.origin,
          destination: redeemed.destination,
          passengerCount: redeemed.passengerCount,
          redeemedAt: redeemed.redeemedAt
        });
      }

      const ticket = await MetroTicket.findOne({ ticketId: claims.ticketId, userId: claims.sub })
        .select('+qrNonce')
        .lean();
      if (!ticket || ticket.qrNonce !== claims.nonce) {
        return res.status(404).json({ message: 'Ticket QR does not match an issued ticket.' });
      }
      if (ticket.status === 'redeemed') {
        return res.status(409).json({ message: 'Ticket has already been redeemed.' });
      }
      if (ticket.status === 'expired' || ticket.expiresAt <= now || claims.exp <= Math.floor(now.getTime() / 1000)) {
        await MetroTicket.updateOne(
          { ticketId: ticket.ticketId, status: 'active', expiresAt: { $lte: now } },
          { $set: { status: 'expired' } }
        );
        return res.status(410).json({ message: 'Ticket has expired and cannot be redeemed.' });
      }
      return res.status(409).json({ message: 'Ticket is not available for redemption.' });
    }

    const ticket = memoryStore.metroTickets.find(item =>
      item.ticketId === claims.ticketId && sameOwner(item.userId, claims.sub)
    );
    if (!ticket || ticket.qrNonce !== claims.nonce) {
      return res.status(404).json({ message: 'Ticket QR does not match an issued ticket.' });
    }
    if (ticket.status === 'redeemed') {
      return res.status(409).json({ message: 'Ticket has already been redeemed.' });
    }
    if (ticket.status === 'expired' || new Date(ticket.expiresAt) <= now || claims.exp <= Math.floor(now.getTime() / 1000)) {
      ticket.status = 'expired';
      return res.status(410).json({ message: 'Ticket has expired and cannot be redeemed.' });
    }
    ticket.status = 'redeemed';
    ticket.redeemedAt = now;
    ticket.redeemedBy = req.user.id;
    return res.json({
      ticketId: ticket.ticketId,
      status: 'redeemed',
      origin: ticket.origin,
      destination: ticket.destination,
      passengerCount: ticket.passengerCount,
      redeemedAt: ticket.redeemedAt
    });
  } catch (error) {
    console.error('Metro ticket verification failed:', error);
    return res.status(500).json({ message: 'Unable to validate this ticket.' });
  }
});

export default router;
