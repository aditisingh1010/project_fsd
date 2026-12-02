import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'campus-scout-test-jwt-secret-with-enough-entropy';
process.env.METRO_TICKET_SECRET = 'campus-scout-test-metro-secret-with-enough-entropy';

const [{ default: metroTicketRoutes }, { JWT_SECRET }, { memoryStore }] = await Promise.all([
  import('../routes/metroTicketRoutes.js'),
  import('../config/secrets.js'),
  import('../db.js')
]);

const app = express();
app.use(express.json());
app.use('/api/tickets', metroTicketRoutes);

let server;
let baseUrl;
let studentToken;
let otherStudentToken;
let adminToken;

function createToken(id, role) {
  return jwt.sign({ id, role }, JWT_SECRET, { expiresIn: '1h' });
}

async function request(path, { token = studentToken, ...options } = {}) {
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  return { response, body: await response.json() };
}

async function requestText(path, { token = studentToken, ...options } = {}) {
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers
  };
  const response = await fetch(`${baseUrl}${path}`, { ...options, headers });
  return { response, text: await response.text() };
}

before(async () => {
  memoryStore.users.splice(0, memoryStore.users.length,
    { id: 'ticket-test-student', role: 'student', walletBalancePaise: 10000 },
    { id: 'ticket-test-other', role: 'student', walletBalancePaise: 10000 },
    { id: 'ticket-test-admin', role: 'admin', walletBalancePaise: 10000 }
  );
  memoryStore.metroTickets.length = 0;
  memoryStore.walletTransactions.length = 0;
  studentToken = createToken('ticket-test-student', 'student');
  otherStudentToken = createToken('ticket-test-other', 'student');
  adminToken = createToken('ticket-test-admin', 'admin');

  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    server.close();
    await once(server, 'close');
  }
});

test('metro tickets use server fares, debit once, and validate atomically', async t => {
  let issuedTicket;

  await t.test('server calculates fare and idempotent retry does not charge twice', async () => {
    const key = 'ticket-purchase-idempotency-0001';
    const purchase = {
      origin: 'Pattanagere',
      destination: 'MG Road',
      passengerCount: 1,
      fareType: 'token',
      totalFarePaise: 1
    };
    const first = await request('/api/tickets', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(purchase)
    });

    assert.equal(first.response.status, 201);
    assert.equal(first.body.ticket.totalFarePaise, 4500);
    assert.equal(first.body.walletBalancePaise, 5500);
    issuedTicket = first.body.ticket;

    const retry = await request('/api/tickets', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify(purchase)
    });
    assert.equal(retry.response.status, 200);
    assert.equal(retry.body.ticket.ticketId, issuedTicket.ticketId);
    assert.equal(retry.body.walletBalancePaise, 5500);
    assert.equal(memoryStore.metroTickets.length, 1);

    const conflictingRetry = await request('/api/tickets', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ ...purchase, destination: 'Mysuru Road' })
    });
    assert.equal(conflictingRetry.response.status, 409);
    assert.equal(memoryStore.users.find(user => user.id === 'ticket-test-student').walletBalancePaise, 5500);
  });

  await t.test('ticket reads are restricted to their owner', async () => {
    const response = await request(`/api/tickets/${issuedTicket.ticketId}`, { token: otherStudentToken });
    assert.equal(response.response.status, 404);
    assert.equal(response.body.message, 'Ticket not found.');
  });

  await t.test('the owner can open a ticket that analytics lists', async () => {
    const analytics = await request('/api/tickets/analytics');
    assert.equal(analytics.response.status, 200);
    const ticketId = analytics.body.history.records[0].ticketId;
    const stored = memoryStore.metroTickets.find(ticket => ticket.ticketId === ticketId);
    const originalUserId = stored.userId;
    stored.userId = Object(originalUserId);
    const opened = await request(`/api/tickets/${ticketId}`);
    stored.userId = originalUserId;
    assert.equal(opened.response.status, 200);
    assert.equal(opened.body.ticketId, ticketId);
    assert.notEqual(opened.body.message, 'Ticket not found.');
  });

  await t.test('insufficient wallet balance creates no ticket or debit', async () => {
    const response = await request('/api/tickets', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'ticket-payment-failure-0001' },
      body: JSON.stringify({
        origin: 'Pattanagere',
        destination: 'MG Road',
        passengerCount: 6,
        fareType: 'token'
      })
    });
    assert.equal(response.response.status, 402);
    assert.equal(memoryStore.users.find(user => user.id === 'ticket-test-student').walletBalancePaise, 5500);
    assert.equal(memoryStore.metroTickets.length, 1);
  });

  await t.test('QR validation requires an admin and rejects invalid or duplicate redemption', async () => {
    const unauthorized = await request('/api/tickets/verify', {
      method: 'POST',
      body: JSON.stringify({ qrPayload: issuedTicket.qrPayload })
    });
    assert.equal(unauthorized.response.status, 403);

    const invalid = await request('/api/tickets/verify', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({ qrPayload: 'not-a-signed-ticket' })
    });
    assert.equal(invalid.response.status, 401);

    const redeemed = await request('/api/tickets/verify', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({ qrPayload: issuedTicket.qrPayload })
    });
    assert.equal(redeemed.response.status, 200);
    assert.equal(redeemed.body.status, 'redeemed');

    const replay = await request('/api/tickets/verify', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({ qrPayload: issuedTicket.qrPayload })
    });
    assert.equal(replay.response.status, 409);
  });

  await t.test('expired tickets cannot be redeemed', async () => {
    const purchase = await request('/api/tickets', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'ticket-expiry-test-0001' },
      body: JSON.stringify({
        origin: 'Kengeri',
        destination: 'Pattanagere',
        passengerCount: 1,
        fareType: 'token'
      })
    });
    assert.equal(purchase.response.status, 201);

    const storedTicket = memoryStore.metroTickets.find(ticket => ticket.ticketId === purchase.body.ticket.ticketId);
    storedTicket.expiresAt = new Date(Date.now() - 1000);
    const expired = await request('/api/tickets/verify', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({ qrPayload: purchase.body.ticket.qrPayload })
    });
    assert.equal(expired.response.status, 410);
    assert.equal(storedTicket.status, 'expired');
  });

  await t.test('analytics only exposes the signed-in user and applies IST date and route filters', async () => {
    const unauthenticated = await request('/api/tickets/analytics', { token: null });
    assert.equal(unauthenticated.response.status, 401);

    const otherUser = await request('/api/tickets/analytics', { token: otherStudentToken });
    assert.equal(otherUser.response.status, 200);
    assert.equal(otherUser.body.summary.purchaseCount, 0);
    assert.equal(otherUser.body.history.totalRecords, 0);

    const allHistory = await request('/api/tickets/analytics');
    assert.equal(allHistory.response.status, 200);
    assert.equal(allHistory.body.summary.purchaseCount, 2);
    assert.equal(allHistory.body.summary.actualSpendPaise, 5500);
    assert.equal(allHistory.body.summary.validatedJourneyCount, 1);
    assert.equal(allHistory.body.summary.validatedPassengerCount, 1);
    assert.equal(allHistory.body.summary.distanceKm, 16.9);
    assert.equal(allHistory.body.monthlySummary.purchaseCount, 2);
    assert.equal(allHistory.body.history.totalRecords, 2);

    const historyTicket = allHistory.body.history.records.find(
      ticket => ticket.ticketId === issuedTicket.ticketId
    );
    assert.ok(historyTicket, 'analytics history must contain the purchased ticket ID');
    const ticketDetails = await request(`/api/tickets/${encodeURIComponent(historyTicket.ticketId)}`);
    assert.equal(ticketDetails.response.status, 200);
    assert.equal(ticketDetails.body.ticketId, historyTicket.ticketId);

    const privateTicket = await request(`/api/tickets/${encodeURIComponent(historyTicket.ticketId)}`, {
      token: otherStudentToken
    });
    assert.equal(privateTicket.response.status, 404);

    const route = encodeURIComponent(JSON.stringify(['Pattanagere', 'MG Road']));
    const filtered = await request(`/api/tickets/analytics?route=${route}`);
    assert.equal(filtered.body.history.totalRecords, 1);
    assert.equal(filtered.body.summary.actualSpendPaise, 4500);
    assert.deepEqual(filtered.body.routeOptions, [
      { origin: 'Kengeri', destination: 'Pattanagere' },
      { origin: 'Pattanagere', destination: 'MG Road' }
    ]);

    const noMatches = await request('/api/tickets/analytics?fromDate=2999-01-01&toDate=2999-01-02');
    assert.equal(noMatches.body.summary.purchaseCount, 0);
    assert.equal(noMatches.body.history.totalRecords, 0);

    const invalidDate = await request('/api/tickets/analytics?fromDate=2026-02-30');
    assert.equal(invalidDate.response.status, 400);
  });

  await t.test('CSV export includes the filtered owner history but no QR secrets', async () => {
    const route = encodeURIComponent(JSON.stringify(['Pattanagere', 'MG Road']));
    const exported = await requestText(`/api/tickets/analytics/export.csv?route=${route}`);

    assert.equal(exported.response.status, 200);
    assert.match(exported.response.headers.get('content-type'), /text\/csv/);
    assert.match(exported.response.headers.get('content-disposition'), /metro-travel-history\.csv/);
    assert.equal(exported.text.split('\r\n').length, 2);
    assert.match(exported.text, new RegExp(issuedTicket.ticketId));
    assert.doesNotMatch(exported.text, /ticket-test-student|qrPayload|qrNonce/);

    const denied = await requestText('/api/tickets/analytics/export.csv', { token: null });
    assert.equal(denied.response.status, 401);
  });
});
