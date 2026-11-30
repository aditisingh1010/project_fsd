import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildMetroAnalyticsQuery,
  getMetroAnalyticsTrendBars,
  getTodayInIndia,
  triggerCsvDownload
} from './metroTravelAnalytics.js';

test('builds an encoded analytics query for the selected date, route, and page filters', () => {
  const query = buildMetroAnalyticsQuery({
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    route: { origin: 'Kengeri', destination: 'MG Road' },
    page: 2
  });
  const params = new URLSearchParams(query);

  assert.equal(params.get('fromDate'), '2026-11-01');
  assert.equal(params.get('toDate'), '2026-11-30');
  assert.deepEqual(JSON.parse(params.get('route')), ['Kengeri', 'MG Road']);
  assert.equal(params.get('page'), '2');
});

test('scales trend bars against the largest non-negative value', () => {
  assert.deepEqual(
    getMetroAnalyticsTrendBars([{ amount: 4 }, { amount: 0 }, { amount: 2 }], 'amount')
      .map(row => row.heightPercent),
    [100, 0, 50]
  );
  assert.deepEqual(
    getMetroAnalyticsTrendBars([{ amount: 0 }, { amount: -1 }], 'amount')
      .map(row => row.heightPercent),
    [0, 0]
  );
});

test('formats the date input in the dashboard timezone', () => {
  assert.equal(getTodayInIndia(new Date('2026-11-30T20:00:00.000Z')), '2026-12-01');
});

test('downloads the CSV blob and releases its temporary URL', () => {
  const calls = [];
  const environment = {
    URL: {
      createObjectURL: blob => {
        calls.push(['create', blob]);
        return 'blob:travel-history';
      },
      revokeObjectURL: url => calls.push(['revoke', url])
    },
    document: {
      createElement: tag => {
        assert.equal(tag, 'a');
        return {
          click: () => calls.push(['click']),
          set href(value) { calls.push(['href', value]); },
          set download(value) { calls.push(['download', value]); }
        };
      }
    }
  };
  const csv = new Blob(['Ticket ID\r\nCSM-1'], { type: 'text/csv' });

  triggerCsvDownload(csv, 'metro-travel-history.csv', environment);

  assert.deepEqual(calls.map(([name]) => name), ['create', 'href', 'download', 'click', 'revoke']);
  assert.equal(calls[2][1], 'metro-travel-history.csv');
});
