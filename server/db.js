import dns from 'node:dns';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import Listing from './models/Listing.js';
import ScamReport from './models/ScamReport.js';
import User from './models/User.js';
import WalletTransaction from './models/WalletTransaction.js';
import { initialListings, initialScams } from './data/seedData.js';

const DEMO_EMAIL = 'scout@rvu.edu.in';
const DEMO_PASSWORD = 'Scout123!';

let isMongoConnected = false;

// Fallback in-memory store in case MongoDB Atlas is offline or not yet configured
export const memoryStore = {
  users: [],
  listings: [...initialListings],
  scams: [...initialScams],
  savedMetroRoutes: [],
  metroTickets: [],
  walletTransactions: [],
  metroStatuses: [],
  metroAnnouncements: [],
  metroDisruptionReports: []
};

function isSrvLookupError(error) {
  return /querySrv|ECONNREFUSED _mongodb\._tcp|ENOTFOUND/i.test(String(error && error.message));
}

async function openAtlas(uri) {
  return mongoose.connect(uri, { serverSelectionTimeoutMS: 8000 });
}

export const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    if (process.env.VERCEL === '1') {
      throw new Error('MONGODB_URI is required for the Vercel deployment.');
    }
    console.warn('⚠️  MONGODB_URI not provided in .env! Running in resilient Mock-Memory Mode with pre-seeded campus data.');
    await ensureMemoryDemoUser();
    return false;
  }

  try {
    let conn;
    try {
      conn = await openAtlas(uri);
    } catch (error) {
      if (!isSrvLookupError(error)) throw error;
      console.warn('Atlas SRV lookup failed. Retrying through public DNS.');
      await mongoose.disconnect().catch(() => {});
      dns.setServers(['1.1.1.1', '8.8.8.8']);
      conn = await openAtlas(uri);
    }
    isMongoConnected = true;
    console.log(`✅ MongoDB Atlas Connected: ${conn.connection.host}`);

    await syncSeedCatalog();
    await ensureDemoUser();
    return true;
  } catch (error) {
    const safeMessage = String(error.message).replace(/\/\/[^@\s]+@/g, '//***@');
    console.error(`⚠️ MongoDB Atlas Connection Error: ${safeMessage}`);
    if (process.env.VERCEL === '1') {
      isMongoConnected = false;
      await mongoose.disconnect().catch(() => {});
      throw new Error(`MongoDB connection failed: ${safeMessage}`);
    }
    console.log('🔄 Falling back to in-memory seed store. The API remains fully functional!');
    isMongoConnected = false;
    await mongoose.disconnect().catch(() => {});
    await ensureMemoryDemoUser();
    return false;
  }
};

export const getDbStatus = () => isMongoConnected;

const retiredListingIds = ['list-1', 'list-2', 'list-3', 'list-4', 'list-5', 'list-6', 'list-7', 'list-8'];

async function syncSeedCatalog() {
  try {
    const removed = await Listing.deleteMany({ id: { $in: retiredListingIds } });
    if (removed.deletedCount) {
      console.log(`Removed ${removed.deletedCount} retired seed listings.`);
    }

    for (const item of initialListings) {
      const existing = await Listing.findOne({ id: item.id }).lean();
      if (!existing) {
        await Listing.create({ ...item, reviews: [] });
        continue;
      }
      const keepReviews = (existing.reviewCount || 0) > 0;
      await Listing.updateOne(
        { id: item.id },
        {
          $set: {
            ...item,
            rating: keepReviews ? existing.rating : item.rating,
            reviewCount: keepReviews ? existing.reviewCount : item.reviewCount
          }
        }
      );
    }

    for (const item of initialScams) {
      const existing = await ScamReport.findOne({ id: item.id }).lean();
      if (!existing) {
        await ScamReport.create(item);
        continue;
      }
      const sameWarning = existing.title === item.title;
      await ScamReport.updateOne(
        { id: item.id },
        { $set: sameWarning ? { ...item, upvotes: existing.upvotes } : item }
      );
    }
    console.log('Campus catalog synced.');
  } catch (err) {
    console.error('Error during catalog sync:', err.message);
  }
}

async function ensureDemoUser() {
  const existing = await User.findOne({ email: DEMO_EMAIL });
  if (existing) return;

  const hashedPassword = await bcrypt.hash(DEMO_PASSWORD, 10);
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const [user] = await User.create([{
        name: 'Demo Scout',
        email: DEMO_EMAIL,
        password: hashedPassword,
        campus: 'RV University / Mysore Road',
        savedListings: [],
        role: 'student',
        walletBalancePaise: 10000
      }], { session });
      await WalletTransaction.create([{
        userId: user._id,
        kind: 'opening_credit',
        amountPaise: 10000,
        balanceAfterPaise: 10000,
        idempotencyKey: `opening:${user._id}`
      }], { session });
    });
  } finally {
    await session.endSession();
  }
  console.log('✅ Demo scout account saved in Atlas.');
}

async function ensureMemoryDemoUser() {
  const existing = memoryStore.users.find(user => user.email === DEMO_EMAIL);
  if (existing) return;

  const id = 'demo-scout';
  memoryStore.users.push({
    id,
    name: 'Demo Scout',
    email: DEMO_EMAIL,
    password: await bcrypt.hash(DEMO_PASSWORD, 10),
    campus: 'RV University / Mysore Road',
    savedListings: [],
    role: 'student',
    walletBalancePaise: 10000
  });
  memoryStore.walletTransactions.push({
    userId: id,
    kind: 'opening_credit',
    amountPaise: 10000,
    balanceAfterPaise: 10000,
    idempotencyKey: `opening:${id}`,
    createdAt: new Date()
  });
}
