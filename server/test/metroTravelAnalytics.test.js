import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateMetroFare } from '../services/transitService.js';
import {
  aggregateMetroTicketsInMemory,
  buildMetroAnalyticsPipeline,
  buildMetroTicketMatch,
  filterMetroTickets,
  formatMetroTravelCsv,
  parseMetroAnalyticsFilters
} from '../services/metroTravelAnalytics.js';

function ticket(overrides = {}) {
  return {
    ticketId: 'CSM-ANALYTICS-1',
    userId: 'student-1',
    origin: 'Pattanagere',
    destination: 'MG Road',
    fareType: 'token',
    passengerCount: 1,
    totalFarePaise: 4500,
    status: 'redeemed',
    purchasedAt: new Date('2026-11-30T10:00:00.000Z'),
    redeemedAt: new Date('2026-11-30T10:10:00.000Z'),
    expiresAt: new Date('2026-12-01T10:00:00.000Z'),
    ...overrides
  };
}

test('parses date filters as inclusive Asia/Kolkata calendar days', () => {
  const filters = parseMetroAnalyticsFilters({
    fromDate: '2026-11-30',
    toDate: '2026-11-30'
  });

  assert.equal(filters.start.toISOString(), '2026-11-29T18:30:00.000Z');
  assert.equal(filters.endExclusive.toISOString(), '2026-11-30T18:30:00.000Z');
  assert.throws(
    () => parseMetroAnalyticsFilters({ fromDate: '2026-02-30' }),
    /YYYY-MM-DD/
  );
  assert.throws(
    () => parseMetroAnalyticsFilters({ fromDate: '2026-11-30', toDate: '2026-11-29' }),
    /on or before/
  );
  assert.throws(
    () => parseMetroAnalyticsFilters({ fromDate: ['2026-11-30', '2026-12-01'] }),
    /provided once/
  );
});

test('filters own ticket rows by date and canonical route', () => {
  const filters = parseMetroAnalyticsFilters({
    fromDate: '2026-11-30',
    toDate: '2026-11-30',
    route: JSON.stringify(['Kengeri', 'Pattanagere'])
  });
  const matching = ticket({
    origin: 'Kengeri',
    destination: 'Pattanagere',
    purchasedAt: new Date('2026-11-30T18:29:59.999Z')
  });
  const outsideIstDay = ticket({
    origin: 'Kengeri',
    destination: 'Pattanagere',
    purchasedAt: new Date('2026-11-30T18:30:00.000Z')
  });

  assert.deepEqual(filterMetroTickets([matching, outsideIstDay], filters), [matching]);
  assert.deepEqual(buildMetroTicketMatch('student-1', filters), {
    userId: 'student-1',
    purchasedAt: {
      $gte: filters.start,
      $lt: filters.endExclusive
    },
    origin: 'Kengeri',
    destination: 'Pattanagere'
  });
});

test('summarizes paid purchases separately from simulated validated travel', () => {
  const now = new Date('2026-11-30T12:00:00.000Z');
  const tickets = [
    ticket(),
    ticket({
      ticketId: 'CSM-ANALYTICS-2',
      passengerCount: 2,
      totalFarePaise: 9000,
      purchasedAt: new Date('2026-11-30T11:00:00.000Z'),
      redeemedAt: new Date('2026-11-30T11:05:00.000Z')
    }),
    ticket({
      ticketId: 'CSM-ANALYTICS-3',
      origin: 'Kengeri',
      destination: 'Pattanagere',
      fareType: 'smartcard',
      passengerCount: 2,
      totalFarePaise: calculateMetroFare('Kengeri', 'Pattanagere').smartCardFare * 200,
      status: 'active',
      redeemedAt: null
    }),
    ticket({ ticketId: 'CSM-INVALID', destination: 'Not a station' })
  ];

  const analytics = aggregateMetroTicketsInMemory(tickets, now);

  assert.equal(analytics.summary.purchaseCount, 3);
  assert.equal(analytics.summary.actualSpendPaise, 15500);
  assert.equal(analytics.summary.purchasedPassengers, 5);
  assert.equal(analytics.summary.validatedJourneyCount, 2);
  assert.equal(analytics.summary.validatedPassengerCount, 3);
  assert.equal(analytics.summary.distanceKm, 33.8);
  assert.equal(analytics.summary.estimatedPotentialSavingsPaise, 600);
  assert.equal(analytics.monthlySummary.purchaseCount, 3);
  assert.equal(analytics.monthlySummary.validatedJourneyCount, 2);
  assert.equal(analytics.mostFrequentRoute.journeys, 2);
  assert.equal(analytics.frequentRoutes.length, 1);
  assert.equal(analytics.fareComparison.tripPass.available, false);
  assert.equal(analytics.trends.monthlySpend.length, 1);
  assert.equal(analytics.trends.weeklyTravel.reduce((sum, row) => sum + row.journeys, 0), 2);
});

test('builds Mongo aggregation with per-user filters and IST trend buckets', () => {
  const filters = parseMetroAnalyticsFilters({ route: JSON.stringify(['Kengeri', 'Pattanagere']) });
  const match = buildMetroTicketMatch('student-1', filters);
  const pipeline = buildMetroAnalyticsPipeline(
    match,
    new Date('2026-11-30T18:30:00.000Z'),
    new Date('2026-12-31T18:30:00.000Z')
  );
  const facets = pipeline[1].$facet;

  assert.deepEqual(pipeline[0].$match, match);
  assert.equal(facets.monthlySpend[0].$group._id.$dateToString.timezone, 'Asia/Kolkata');
  assert.equal(facets.weeklyTravel[1].$group._id.$dateTrunc.timezone, 'Asia/Kolkata');
  assert.equal(facets.weeklyTravel[1].$group._id.$dateTrunc.startOfWeek, 'monday');
});

test('exports filtered purchase history as escaped CSV without account secrets', () => {
  const csv = formatMetroTravelCsv([
    ticket({ ticketId: 'CSM-"quoted",1' }),
    ticket({ ticketId: 'CSM-INVALID', destination: 'Unknown station' })
  ]);
  const rows = csv.split('\r\n');

  assert.match(rows[0], /"Purchased at \(Asia\/Kolkata\)"/);
  assert.equal(rows.length, 2);
  assert.match(rows[1], /"CSM-""quoted"",1"/);
  assert.match(rows[1], /"45\.00"/);
  assert.doesNotMatch(csv, /student-1|qrPayload|qrNonce/);

  const formulaCsv = formatMetroTravelCsv([ticket({ ticketId: '=1+1' })]);
  assert.match(formulaCsv.split('\r\n')[1], /"'=1\+1"/);
});
