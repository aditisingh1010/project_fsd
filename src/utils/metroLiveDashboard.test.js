import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterMetroLiveRecords,
  getStationAlertSummary,
  getWeatherCommuterAdvisory
} from './metroLiveDashboard.js';

test('filters source tabs and station/category selections without hiding line-wide notices', () => {
  const announcements = [
    { source: 'official', category: 'service', affectedStations: ['Central'] },
    { source: 'administrator', category: 'maintenance', affectedStations: [] },
    { source: 'administrator', category: 'service', affectedStations: ['West'] }
  ];

  const result = filterMetroLiveRecords({
    announcements,
    station: 'Central',
    announcementCategory: 'maintenance',
    activeTab: 'administrator'
  });

  assert.deepEqual(result.announcements, [announcements[1]]);
});

test('counts distinct alerted stations and excludes non-public or resolved reports', () => {
  const result = getStationAlertSummary(
    ['Central', 'West'],
    [
      { source: 'official', affectedStations: ['Central'] },
      { source: 'official', affectedStations: ['Central', 'West'] },
      { source: 'administrator', affectedStations: ['West'] }
    ],
    [
      { status: 'approved', station: 'Central' },
      { status: 'approved', station: 'Central', resolvedAt: '2025-01-01' },
      { status: 'pending', station: 'West' }
    ]
  );

  assert.deepEqual(result, {
    stations: [
      { name: 'Central', official: 2, administrator: 0, community: 1 },
      { name: 'West', official: 1, administrator: 1, community: 0 }
    ],
    official: 2,
    administrator: 1,
    community: 1
  });
});

test('community tab only shows approved unresolved reports at the selected station', () => {
  const reports = [
    { status: 'approved', station: 'Central', category: 'crowding' },
    { status: 'approved', station: 'West', category: 'crowding' },
    { status: 'pending', station: 'Central', category: 'crowding' },
    { status: 'approved', station: 'Central', category: 'other', resolutionStatus: 'resolved' }
  ];

  assert.deepEqual(
    filterMetroLiveRecords({
      reports,
      station: 'Central',
      reportCategory: 'crowding',
      activeTab: 'community'
    }).reports,
    [reports[0]]
  );
});

test('only trusted weather readings can create a weather advisory', () => {
  assert.equal(getWeatherCommuterAdvisory({ source: 'fallback', condition: 'Rain' }), null);
  assert.deepEqual(
    getWeatherCommuterAdvisory({
      source: 'live',
      condition: 'Light rain',
      precipitation: 0.3,
      updatedAt: '2025-01-01T10:00:00Z'
    }),
    {
      condition: 'Light rain',
      warning: true,
      source: 'live',
      updatedAt: '2025-01-01T10:00:00Z'
    }
  );
});
