import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { randomBytes } from 'crypto';
import { getDbStatus } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

export const JWT_SECRET = process.env.JWT_SECRET || randomBytes(32).toString('hex');

const localTicketSecret = randomBytes(32).toString('hex');

export function assertProductionSecrets() {
  if (process.env.VERCEL !== '1') return;

  if (Buffer.byteLength(process.env.JWT_SECRET || '') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 bytes in Vercel.');
  }
  if (Buffer.byteLength(process.env.METRO_TICKET_SECRET || '') < 32) {
    throw new Error('METRO_TICKET_SECRET must be configured with at least 32 bytes in Vercel.');
  }
  if (process.env.METRO_TICKET_SECRET === process.env.JWT_SECRET) {
    throw new Error('METRO_TICKET_SECRET must be different from JWT_SECRET.');
  }
}

export function getMetroTicketSecret() {
  assertProductionSecrets();
  const configuredSecret = process.env.METRO_TICKET_SECRET || process.env.JWT_SECRET;
  if (configuredSecret && Buffer.byteLength(configuredSecret) >= 32) {
    return configuredSecret;
  }
  if (!getDbStatus()) return localTicketSecret;
  throw new Error('Configure METRO_TICKET_SECRET with at least 32 bytes before issuing MongoDB-backed tickets.');
}
