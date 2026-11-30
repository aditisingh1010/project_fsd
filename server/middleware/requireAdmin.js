import User from '../models/User.js';
import { getDbStatus, memoryStore } from '../db.js';

export async function requireAdmin(req, res, next) {
  try {
    const user = getDbStatus()
      ? await User.findById(req.user.id).select('role').lean()
      : memoryStore.users.find(candidate => candidate.id === req.user.id);
    if (!user || user.role !== 'admin') {
      return res.status(403).json({ message: 'Administrator access required.' });
    }
    return next();
  } catch (error) {
    console.error('Admin authorization failed:', error);
    return res.status(500).json({ message: 'Unable to verify administrator access.' });
  }
}
