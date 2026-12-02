import express from 'express';
import cors from 'cors';
import { connectDB, getDbStatus } from './db.js';
import authRoutes from './routes/authRoutes.js';
import listingRoutes from './routes/listingRoutes.js';
import scamRoutes from './routes/scamRoutes.js';
import weatherRoutes from './routes/weatherRoutes.js';
import transitRoutes from './routes/transitRoutes.js';
import metroTicketRoutes from './routes/metroTicketRoutes.js';
import metroLiveRoutes from './routes/metroLiveRoutes.js';
import { assertProductionSecrets } from './config/secrets.js';

const app = express();
let databaseInitialization;

export function initializeDatabase() {
  if (!databaseInitialization) {
    databaseInitialization = Promise.resolve()
      .then(() => {
        assertProductionSecrets();
        return connectDB();
      })
      .catch(error => {
        databaseInitialization = null;
        throw error;
      });
  }
  return databaseInitialization;
}

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key']
}));

app.use(express.json());
app.use((req, res, next) => {
  initializeDatabase()
    .then(() => next())
    .catch(error => {
      console.error('API initialization failed:', error.message);
      if (!res.headersSent) {
        res.status(503).json({ message: 'Campus Scout API is not configured or available.' });
      }
    });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    appName: 'Campus Scout Bengaluru API',
    version: '2.0.0',
    database: getDbStatus() ? 'MongoDB Atlas Connected' : 'In-Memory Pre-Seeded Store (Ready for MONGODB_URI)',
    timestamp: new Date().toISOString()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/listings', listingRoutes);
app.use('/api/scams', scamRoutes);
app.use('/api/weather', weatherRoutes);
app.use('/api/transit', transitRoutes);
app.use('/api/tickets', metroTicketRoutes);
app.use('/api/metro-live', metroLiveRoutes);

app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found', path: req.path });
});

export default app;
