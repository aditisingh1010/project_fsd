import express from 'express';
import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import MetroAnnouncement from '../models/MetroAnnouncement.js';
import MetroDisruptionReport from '../models/MetroDisruptionReport.js';
import MetroStatus from '../models/MetroStatus.js';
import { authMiddleware } from './authRoutes.js';
import { requireAdmin } from '../middleware/requireAdmin.js';
import { getDbStatus, memoryStore } from '../db.js';
import { purpleLineStations } from '../services/transitService.js';

const router = express.Router();
const LINE = 'Purple Line';
const ANNOUNCEMENT_CATEGORIES = ['service', 'maintenance', 'station_closure', 'commuter_advisory'];
const REPORT_CATEGORIES = ['unexpected_delay', 'crowding', 'service_interruption', 'station_access', 'other'];
const STATUS_VALUES = ['unknown', 'normal', 'minor_delay', 'major_disruption', 'suspended'];

function normalizeStation(value) {
  if (typeof value !== 'string') return null;
  const station = purpleLineStations.find(item => item.name.toLowerCase() === value.trim().toLowerCase());
  return station?.name || null;
}

function serializeStatus(status) {
  if (!status) {
    return {
      line: LINE,
      status: 'unknown',
      details: '',
      source: 'unavailable',
      updatedAt: null,
      timetable: null
    };
  }
  const timetable = status.source === 'official'
    && status.firstTrainTime
    && status.lastTrainTime
    && status.timetableVerifiedAt
    ? {
      firstTrain: status.firstTrainTime,
      lastTrain: status.lastTrainTime,
      source: status.timetableSource || 'Official source',
      updatedAt: status.timetableVerifiedAt
    }
    : null;
  return {
    line: status.line,
    status: status.status,
    details: status.details || '',
    source: status.source,
    updatedAt: status.updatedAt || null,
    timetable
  };
}

function serializeAnnouncement(announcement) {
  return {
    id: String(announcement._id || announcement.id),
    title: announcement.title,
    message: announcement.message,
    category: announcement.category,
    affectedStations: announcement.affectedStations || [],
    source: announcement.source,
    sourceUrl: announcement.sourceUrl || '',
    status: announcement.status,
    startsAt: announcement.startsAt,
    endsAt: announcement.endsAt || null,
    createdAt: announcement.createdAt,
    updatedAt: announcement.updatedAt
  };
}

function serializeReport(report, includeModeration = false) {
  const result = {
    id: String(report._id || report.id),
    category: report.category,
    station: report.station,
    details: report.details,
    source: 'community',
    status: report.status,
    isVerified: report.isVerified === true,
    createdAt: report.createdAt,
    updatedAt: report.updatedAt
  };
  if (includeModeration) {
    result.moderatedAt = report.moderatedAt || null;
    result.moderationNote = report.moderationNote || '';
    result.verifiedAt = report.verifiedAt || null;
  }
  return result;
}

function normalizeFilters(query, res, includeReportCategory = false) {
  const station = query.station ? normalizeStation(query.station) : '';
  if (query.station && !station) {
    res.status(400).json({ message: 'Choose a station from the recorded Purple Line stations.' });
    return null;
  }

  const announcementCategory = query.announcementCategory || query.category || '';
  if (announcementCategory && !ANNOUNCEMENT_CATEGORIES.includes(announcementCategory)) {
    if (!includeReportCategory || !REPORT_CATEGORIES.includes(announcementCategory)) {
      res.status(400).json({ message: 'Choose a supported announcement category.' });
      return null;
    }
  }

  return { station, category: announcementCategory };
}

async function loadAnnouncements({ station = '', category = '', onlyActive = true } = {}) {
  const now = new Date();
  if (getDbStatus()) {
    const filter = {};
    if (onlyActive) {
      filter.status = 'active';
      filter.startsAt = { $lte: now };
      filter.$and = [{ $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }];
    }
    if (category) filter.category = category;
    if (station) {
      filter.$and = [...(filter.$and || []), {
        $or: [{ affectedStations: { $size: 0 } }, { affectedStations: station }]
      }];
    }
    const announcements = await MetroAnnouncement.find(filter).sort({ startsAt: -1 }).lean();
    return announcements.map(serializeAnnouncement);
  }

  return memoryStore.metroAnnouncements
    .filter(item => {
      if (onlyActive && (
        item.status !== 'active'
        || new Date(item.startsAt) > now
        || (item.endsAt && new Date(item.endsAt) <= now)
      )) return false;
      if (category && item.category !== category) return false;
      if (station && item.affectedStations.length && !item.affectedStations.includes(station)) return false;
      return true;
    })
    .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt))
    .map(serializeAnnouncement);
}

async function loadApprovedReports({ station = '', category = '' } = {}) {
  if (getDbStatus()) {
    const filter = { status: 'approved' };
    if (station) filter.station = station;
    if (category) filter.category = category;
    const reports = await MetroDisruptionReport.find(filter).sort({ createdAt: -1 }).lean();
    return reports.map(report => serializeReport(report));
  }

  return memoryStore.metroDisruptionReports
    .filter(report => report.status === 'approved'
      && (!station || report.station === station)
      && (!category || report.category === category))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
    .map(report => serializeReport(report));
}

async function getCurrentStatus() {
  if (getDbStatus()) {
    return serializeStatus(await MetroStatus.findOne({ line: LINE }).lean());
  }
  return serializeStatus(memoryStore.metroStatuses.find(status => status.line === LINE));
}

async function loadDashboard(res, filters) {
  try {
    const [status, announcements, reports] = await Promise.all([
      getCurrentStatus(),
      loadAnnouncements({ station: filters.station, category: filters.category }),
      loadApprovedReports({ station: filters.station })
    ]);
    return res.json({
      line: LINE,
      status,
      officialFeed: {
        connected: false,
        message: 'No official real-time metro feed is configured. This dashboard does not track trains or live service operations.'
      },
      timetable: status.timetable || {
        firstTrain: null,
        lastTrain: null,
        source: null,
        note: 'No verified first- or last-train timetable is available in Campus Scout.'
      },
      stations: purpleLineStations.map(station => station.name),
      announcements,
      reports,
      refreshedAt: new Date()
    });
  } catch (error) {
    console.error('Metro live dashboard load failed:', error);
    return res.status(500).json({ message: 'Unable to load current metro information.' });
  }
}

function parseAffectedStations(value, res) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > purpleLineStations.length) {
    res.status(400).json({ message: 'Affected stations must be a list of recorded Purple Line stations.' });
    return null;
  }

  const stations = value.map(normalizeStation);
  if (stations.some(station => !station)) {
    res.status(400).json({ message: 'Affected stations must use the recorded Purple Line station names.' });
    return null;
  }
  return [...new Set(stations)];
}

function serializeAdminReport(report) {
  return serializeReport(report, true);
}

router.get('/', (req, res) => {
  const filters = normalizeFilters(req.query, res);
  if (!filters) return;
  return loadDashboard(res, filters);
});

router.get('/announcements', async (req, res) => {
  const filters = normalizeFilters(req.query, res);
  if (!filters) return;
  try {
    const announcements = await loadAnnouncements({
      station: filters.station,
      category: filters.category
    });
    return res.json({ announcements });
  } catch (error) {
    console.error('Metro announcements load failed:', error);
    return res.status(500).json({ message: 'Unable to load metro announcements.' });
  }
});

router.get('/reports', async (req, res) => {
  const filters = normalizeFilters(req.query, res, true);
  if (!filters) return;
  const category = REPORT_CATEGORIES.includes(filters.category) ? filters.category : '';
  try {
    return res.json({
      reports: await loadApprovedReports({ station: filters.station, category })
    });
  } catch (error) {
    console.error('Metro reports load failed:', error);
    return res.status(500).json({ message: 'Unable to load community reports.' });
  }
});

router.post('/reports', authMiddleware, async (req, res) => {
  const { category, details } = req.body || {};
  const station = normalizeStation(req.body?.station);
  const description = typeof details === 'string' ? details.trim() : '';
  if (!REPORT_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Choose a supported commuter issue category.' });
  }
  if (!station) {
    return res.status(400).json({ message: 'Choose a recorded Purple Line station.' });
  }
  if (description.length < 10 || description.length > 800) {
    return res.status(400).json({ message: 'Report details must be between 10 and 800 characters.' });
  }

  try {
    if (getDbStatus()) {
      const report = await MetroDisruptionReport.create({
        category,
        station,
        details: description,
        submittedBy: req.user.id
      });
      return res.status(201).json({ report: serializeAdminReport(report) });
    }

    const report = {
      id: randomUUID(),
      category,
      station,
      details: description,
      submittedBy: req.user.id,
      status: 'pending',
      isVerified: false,
      moderatedBy: null,
      moderatedAt: null,
      moderationNote: '',
      verifiedBy: null,
      verifiedAt: null,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    memoryStore.metroDisruptionReports.push(report);
    return res.status(201).json({ report: serializeAdminReport(report) });
  } catch (error) {
    console.error('Metro disruption report submission failed:', error);
    return res.status(500).json({ message: 'Unable to submit your commuter report.' });
  }
});

router.get('/reports/mine', authMiddleware, async (req, res) => {
  try {
    const reports = getDbStatus()
      ? await MetroDisruptionReport.find({ submittedBy: req.user.id }).sort({ createdAt: -1 }).lean()
      : memoryStore.metroDisruptionReports
        .filter(report => report.submittedBy === req.user.id)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ reports: reports.map(serializeAdminReport) });
  } catch (error) {
    console.error('User metro reports load failed:', error);
    return res.status(500).json({ message: 'Unable to load your commuter reports.' });
  }
});

router.get('/admin/reports', authMiddleware, requireAdmin, async (req, res) => {
  const status = req.query.status || 'pending';
  const allowedStatuses = ['pending', 'approved', 'rejected', 'removed', 'all'];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ message: 'Choose a supported moderation status.' });
  }

  try {
    const filter = status === 'all' ? {} : { status };
    const reports = getDbStatus()
      ? await MetroDisruptionReport.find(filter).sort({ createdAt: -1 }).lean()
      : memoryStore.metroDisruptionReports
        .filter(report => status === 'all' || report.status === status)
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json({ reports: reports.map(serializeAdminReport) });
  } catch (error) {
    console.error('Admin metro reports load failed:', error);
    return res.status(500).json({ message: 'Unable to load reports for moderation.' });
  }
});

router.patch('/admin/reports/:reportId', authMiddleware, requireAdmin, async (req, res) => {
  const { action } = req.body || {};
  const moderationNote = typeof req.body?.moderationNote === 'string'
    ? req.body.moderationNote.trim()
    : '';
  if (!['approve', 'verify', 'reject', 'remove'].includes(action)) {
    return res.status(400).json({ message: 'Choose approve, verify, reject or remove.' });
  }
  if (moderationNote.length > 300) {
    return res.status(400).json({ message: 'Moderation notes must be 300 characters or fewer.' });
  }

  try {
    let report;
    if (getDbStatus()) {
      if (!mongoose.isValidObjectId(req.params.reportId)) {
        return res.status(404).json({ message: 'Commuter report not found.' });
      }
      report = await MetroDisruptionReport.findById(req.params.reportId);
    } else {
      report = memoryStore.metroDisruptionReports.find(item => item.id === req.params.reportId);
    }
    if (!report) return res.status(404).json({ message: 'Commuter report not found.' });
    if (action === 'verify' && report.status !== 'approved') {
      return res.status(409).json({ message: 'Approve a report before marking it verified.' });
    }

    const now = new Date();
    if (action === 'approve') {
      report.status = 'approved';
      report.moderationNote = moderationNote;
      report.moderatedBy = req.user.id;
      report.moderatedAt = now;
    } else if (action === 'verify') {
      report.isVerified = true;
      report.verifiedBy = req.user.id;
      report.verifiedAt = now;
      report.moderationNote = moderationNote || report.moderationNote;
      report.moderatedBy = req.user.id;
      report.moderatedAt = now;
    } else {
      report.status = action === 'reject' ? 'rejected' : 'removed';
      report.isVerified = false;
      report.verifiedBy = null;
      report.verifiedAt = null;
      report.moderationNote = moderationNote;
      report.moderatedBy = req.user.id;
      report.moderatedAt = now;
    }
    if (getDbStatus()) {
      await report.save();
    } else {
      report.updatedAt = now;
    }
    return res.json({ report: serializeAdminReport(report) });
  } catch (error) {
    console.error('Metro report moderation failed:', error);
    return res.status(500).json({ message: 'Unable to moderate this commuter report.' });
  }
});

router.get('/admin/announcements', authMiddleware, requireAdmin, async (req, res) => {
  try {
    return res.json({ announcements: await loadAnnouncements({ onlyActive: false }) });
  } catch (error) {
    console.error('Admin metro announcements load failed:', error);
    return res.status(500).json({ message: 'Unable to load announcements for administration.' });
  }
});

router.post('/admin/announcements', authMiddleware, requireAdmin, async (req, res) => {
  const body = req.body || {};
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const { category } = body;
  if (!title || title.length > 120 || !message || message.length > 1200) {
    return res.status(400).json({ message: 'Provide a title (max 120 characters) and message (max 1200 characters).' });
  }
  if (!ANNOUNCEMENT_CATEGORIES.includes(category)) {
    return res.status(400).json({ message: 'Choose a supported announcement category.' });
  }
  const affectedStations = parseAffectedStations(body.affectedStations, res);
  if (!affectedStations) return;

  const startsAt = body.startsAt ? new Date(body.startsAt) : new Date();
  const endsAt = body.endsAt ? new Date(body.endsAt) : null;
  if (Number.isNaN(startsAt.getTime()) || (endsAt && Number.isNaN(endsAt.getTime()))) {
    return res.status(400).json({ message: 'Announcement dates must be valid.' });
  }
  if (endsAt && endsAt <= startsAt) {
    return res.status(400).json({ message: 'The end time must be after the start time.' });
  }

  try {
    if (getDbStatus()) {
      const announcement = await MetroAnnouncement.create({
        title,
        message,
        category,
        affectedStations,
        source: 'administrator',
        status: 'active',
        startsAt,
        endsAt,
        createdBy: req.user.id
      });
      return res.status(201).json({ announcement: serializeAnnouncement(announcement) });
    }
    const announcement = {
      id: randomUUID(),
      title,
      message,
      category,
      affectedStations,
      source: 'administrator',
      sourceUrl: '',
      status: 'active',
      startsAt,
      endsAt,
      createdBy: req.user.id,
      createdAt: new Date(),
      updatedAt: new Date()
    };
    memoryStore.metroAnnouncements.push(announcement);
    return res.status(201).json({ announcement: serializeAnnouncement(announcement) });
  } catch (error) {
    console.error('Metro announcement creation failed:', error);
    return res.status(500).json({ message: 'Unable to publish this announcement.' });
  }
});

router.patch('/admin/announcements/:announcementId', authMiddleware, requireAdmin, async (req, res) => {
  if (!['cancel', 'remove'].includes(req.body?.action)) {
    return res.status(400).json({ message: 'Choose cancel or remove.' });
  }
  try {
    let announcement;
    if (getDbStatus()) {
      if (!mongoose.isValidObjectId(req.params.announcementId)) {
        return res.status(404).json({ message: 'Announcement not found.' });
      }
      announcement = await MetroAnnouncement.findByIdAndUpdate(
        req.params.announcementId,
        { $set: { status: 'cancelled' } },
        { new: true, runValidators: true }
      );
    } else {
      announcement = memoryStore.metroAnnouncements.find(item => item.id === req.params.announcementId);
      if (announcement) {
        announcement.status = 'cancelled';
        announcement.updatedAt = new Date();
      }
    }
    if (!announcement) return res.status(404).json({ message: 'Announcement not found.' });
    return res.json({ announcement: serializeAnnouncement(announcement) });
  } catch (error) {
    console.error('Metro announcement update failed:', error);
    return res.status(500).json({ message: 'Unable to update this announcement.' });
  }
});

router.post('/admin/status', authMiddleware, requireAdmin, async (req, res) => {
  const { status, details } = req.body || {};
  const description = typeof details === 'string' ? details.trim() : '';
  if (!STATUS_VALUES.includes(status)) {
    return res.status(400).json({ message: 'Choose a supported Purple Line status.' });
  }
  if (description.length > 500) {
    return res.status(400).json({ message: 'Status details must be 500 characters or fewer.' });
  }

  try {
    if (getDbStatus()) {
      const current = await MetroStatus.findOneAndUpdate(
        { line: LINE },
        {
          $set: { status, details: description, source: 'administrator', updatedBy: req.user.id },
          $setOnInsert: { line: LINE }
        },
        { upsert: true, new: true, runValidators: true }
      );
      return res.json({ status: serializeStatus(current) });
    }
    let current = memoryStore.metroStatuses.find(item => item.line === LINE);
    const now = new Date();
    if (!current) {
      current = { id: 'purple-line-status', line: LINE, createdAt: now };
      memoryStore.metroStatuses.push(current);
    }
    Object.assign(current, {
      status,
      details: description,
      source: 'administrator',
      updatedBy: req.user.id,
      updatedAt: now
    });
    return res.json({ status: serializeStatus(current) });
  } catch (error) {
    console.error('Metro status update failed:', error);
    return res.status(500).json({ message: 'Unable to update the Purple Line status.' });
  }
});

export default router;
