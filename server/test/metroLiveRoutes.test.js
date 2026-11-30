import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import jwt from 'jsonwebtoken';
import { after, before, test } from 'node:test';

process.env.JWT_SECRET = 'campus-scout-metro-live-test-secret-with-entropy';

const [{ default: metroLiveRoutes }, { JWT_SECRET }, { memoryStore }] = await Promise.all([
  import('../routes/metroLiveRoutes.js'),
  import('../config/secrets.js'),
  import('../db.js')
]);

const app = express();
app.use(express.json());
app.use('/api/metro-live', metroLiveRoutes);

let server;
let baseUrl;
let studentToken;
let adminToken;

function createToken(id) {
  return jwt.sign({ id }, JWT_SECRET, { expiresIn: '1h' });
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

before(async () => {
  memoryStore.users.splice(0, memoryStore.users.length,
    { id: 'metro-live-student', role: 'student' },
    { id: 'metro-live-admin', role: 'admin' }
  );
  memoryStore.metroStatuses.length = 0;
  memoryStore.metroAnnouncements.length = 0;
  memoryStore.metroDisruptionReports.length = 0;
  studentToken = createToken('metro-live-student');
  adminToken = createToken('metro-live-admin');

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

test('Metro Live keeps official data, admin updates, and community reports distinct', async t => {
  let firstReport;
  let secondReport;
  let announcement;

  await t.test('public dashboard does not invent service status or train times', async () => {
    const result = await request('/api/metro-live', { token: null });
    assert.equal(result.response.status, 200);
    assert.equal(result.body.status.status, 'unknown');
    assert.equal(result.body.status.source, 'unavailable');
    assert.equal(result.body.officialFeed.connected, false);
    assert.equal(result.body.timetable.firstTrain, null);
    assert.equal(result.body.timetable.lastTrain, null);
    assert.ok(result.body.stations.includes('Pattanagere'));
  });

  await t.test('authenticated reports stay pending and hidden until admin approval', async () => {
    const unauthenticated = await request('/api/metro-live/reports', {
      token: null,
      method: 'POST',
      body: JSON.stringify({
        category: 'unexpected_delay',
        station: 'Pattanagere',
        details: 'Unexpected delay reported by a commuter.'
      })
    });
    assert.equal(unauthenticated.response.status, 401);

    const invalidStation = await request('/api/metro-live/reports', {
      method: 'POST',
      body: JSON.stringify({
        category: 'unexpected_delay',
        station: 'Invented Station',
        details: 'Unexpected delay reported by a commuter.'
      })
    });
    assert.equal(invalidStation.response.status, 400);

    const submitted = await request('/api/metro-live/reports', {
      method: 'POST',
      body: JSON.stringify({
        category: 'unexpected_delay',
        station: 'pattanagere',
        details: 'Unexpected delay observed near the station entrance.'
      })
    });
    assert.equal(submitted.response.status, 201);
    firstReport = submitted.body.report;
    assert.equal(firstReport.status, 'pending');
    assert.equal(firstReport.isVerified, false);

    const publicReports = await request('/api/metro-live/reports', { token: null });
    assert.equal(publicReports.body.reports.length, 0);

    const myReports = await request('/api/metro-live/reports/mine');
    assert.equal(myReports.body.reports.length, 1);
    assert.equal(myReports.body.reports[0].status, 'pending');
  });

  await t.test('moderation requires admin and approval does not imply verification', async () => {
    const forbidden = await request(`/api/metro-live/admin/reports/${firstReport.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ action: 'approve' })
    });
    assert.equal(forbidden.response.status, 403);

    const approved = await request(`/api/metro-live/admin/reports/${firstReport.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'approve' })
    });
    assert.equal(approved.response.status, 200);
    assert.equal(approved.body.report.status, 'approved');
    assert.equal(approved.body.report.isVerified, false);

    const publicReports = await request('/api/metro-live/reports', { token: null });
    assert.equal(publicReports.body.reports.length, 1);
    assert.equal(publicReports.body.reports[0].source, 'community');
    assert.equal(publicReports.body.reports[0].isVerified, false);

    const verified = await request(`/api/metro-live/admin/reports/${firstReport.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'verify', moderationNote: 'Confirmed with station staff.' })
    });
    assert.equal(verified.response.status, 200);
    assert.equal(verified.body.report.isVerified, true);
    assert.equal(verified.body.report.source, 'community');
  });

  await t.test('station filters and administrator announcements retain source labels', async () => {
    const submitted = await request('/api/metro-live/reports', {
      method: 'POST',
      body: JSON.stringify({
        category: 'crowding',
        station: 'Kengeri',
        details: 'Crowding observed on the station platform.'
      })
    });
    assert.equal(submitted.response.status, 201);
    secondReport = submitted.body.report;
    await request(`/api/metro-live/admin/reports/${secondReport.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'approve' })
    });

    const created = await request('/api/metro-live/admin/announcements', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({
        title: 'Planned maintenance notice',
        message: 'Administrator-provided maintenance information.',
        category: 'maintenance',
        affectedStations: ['Kengeri'],
        source: 'official'
      })
    });
    assert.equal(created.response.status, 201);
    announcement = created.body.announcement;
    assert.equal(announcement.source, 'administrator');

    const filtered = await request('/api/metro-live?station=Kengeri&announcementCategory=maintenance', { token: null });
    assert.equal(filtered.response.status, 200);
    assert.equal(filtered.body.announcements.length, 1);
    assert.equal(filtered.body.announcements[0].source, 'administrator');
    assert.deepEqual(filtered.body.reports.map(report => report.id), [secondReport.id]);
    assert.equal(filtered.body.officialFeed.connected, false);
  });

  await t.test('admin status is labeled and reports can be rejected or removed', async () => {
    const status = await request('/api/metro-live/admin/status', {
      token: adminToken,
      method: 'POST',
      body: JSON.stringify({
        status: 'minor_delay',
        details: 'Admin-submitted, verified from an operator notice.',
        source: 'official'
      })
    });
    assert.equal(status.response.status, 200);
    assert.equal(status.body.status.source, 'administrator');

    const dashboard = await request('/api/metro-live', { token: null });
    assert.equal(dashboard.body.status.status, 'minor_delay');
    assert.equal(dashboard.body.status.source, 'administrator');
    assert.equal(dashboard.body.timetable.firstTrain, null);

    const rejected = await request(`/api/metro-live/admin/reports/${secondReport.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'reject', moderationNote: 'Not enough detail.' })
    });
    assert.equal(rejected.body.report.status, 'rejected');

    const removed = await request(`/api/metro-live/admin/reports/${firstReport.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'remove' })
    });
    assert.equal(removed.body.report.status, 'removed');

    const cancelled = await request(`/api/metro-live/admin/announcements/${announcement.id}`, {
      token: adminToken,
      method: 'PATCH',
      body: JSON.stringify({ action: 'cancel' })
    });
    assert.equal(cancelled.body.announcement.status, 'cancelled');

    const publicDashboard = await request('/api/metro-live', { token: null });
    assert.equal(publicDashboard.body.announcements.length, 0);
    assert.equal(publicDashboard.body.reports.length, 0);
  });
});
