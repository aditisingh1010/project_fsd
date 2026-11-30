import { calculateMetroFare } from './transitService.js';

export const METRO_ANALYTICS_TIME_ZONE = 'Asia/Kolkata';
export const METRO_HISTORY_PAGE_SIZE = 20;

const VALID_STATUSES = new Set(['active', 'redeemed', 'expired']);
const IST_OFFSET = '+05:30';

export class MetroAnalyticsFilterError extends Error {}

function isValidDateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function dateOnlyBoundary(value) {
  return new Date(`${value}T00:00:00.000${IST_OFFSET}`);
}

export function parseMetroAnalyticsFilters(query = {}) {
  if (
    (query.fromDate !== undefined && typeof query.fromDate !== 'string')
    || (query.toDate !== undefined && typeof query.toDate !== 'string')
    || (query.route !== undefined && typeof query.route !== 'string')
  ) {
    throw new MetroAnalyticsFilterError('Date and route filters must each be provided once.');
  }
  const fromDate = query.fromDate || '';
  const toDate = query.toDate || '';

  if ((fromDate && !isValidDateOnly(fromDate)) || (toDate && !isValidDateOnly(toDate))) {
    throw new MetroAnalyticsFilterError('Dates must use the YYYY-MM-DD format.');
  }

  const start = fromDate ? dateOnlyBoundary(fromDate) : null;
  const endExclusive = toDate
    ? new Date(dateOnlyBoundary(toDate).getTime() + 24 * 60 * 60 * 1000)
    : null;
  if (start && endExclusive && start >= endExclusive) {
    throw new MetroAnalyticsFilterError('The start date must be on or before the end date.');
  }

  let route = null;
  if (typeof query.route === 'string' && query.route) {
    let stations;
    try {
      stations = JSON.parse(query.route);
    } catch {
      throw new MetroAnalyticsFilterError('Choose a valid journey route.');
    }
    if (!Array.isArray(stations) || stations.length !== 2) {
      throw new MetroAnalyticsFilterError('Choose a valid journey route.');
    }
    route = calculateMetroFare(stations[0], stations[1]);
    if (!route) throw new MetroAnalyticsFilterError('Choose a valid journey route.');
    route = { origin: route.from, destination: route.to };
  }

  return { start, endExclusive, route };
}

export function buildMetroTicketMatch(userId, filters) {
  const match = { userId };
  const purchasedAt = {};
  if (filters.start) purchasedAt.$gte = filters.start;
  if (filters.endExclusive) purchasedAt.$lt = filters.endExclusive;
  if (Object.keys(purchasedAt).length) match.purchasedAt = purchasedAt;
  if (filters.route) {
    match.origin = filters.route.origin;
    match.destination = filters.route.destination;
  }
  return match;
}

export function buildMetroAnalyticsPipeline(match, monthStart, nextMonthStart) {
  return [
    { $match: match },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              purchaseCount: { $sum: 1 },
              actualSpendPaise: { $sum: '$totalFarePaise' },
              purchasedPassengers: { $sum: '$passengerCount' },
              validatedJourneys: { $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, 1, 0] } },
              validatedPassengers: {
                $sum: { $cond: [{ $eq: ['$status', 'redeemed'] }, '$passengerCount', 0] }
              }
            }
          }
        ],
        currentMonth: [
          { $match: { purchasedAt: { $gte: monthStart, $lt: nextMonthStart } } },
          {
            $group: {
              _id: null,
              purchaseCount: { $sum: 1 },
              actualSpendPaise: { $sum: '$totalFarePaise' }
            }
          }
        ],
        currentMonthValidations: [
          {
            $match: {
              status: 'redeemed',
              redeemedAt: { $gte: monthStart, $lt: nextMonthStart }
            }
          },
          {
            $group: {
              _id: null,
              validatedJourneys: { $sum: 1 }
            }
          }
        ],
        monthlySpend: [
          {
            $group: {
              _id: {
                $dateToString: {
                  format: '%Y-%m',
                  date: '$purchasedAt',
                  timezone: METRO_ANALYTICS_TIME_ZONE
                }
              },
              spendPaise: { $sum: '$totalFarePaise' }
            }
          },
          { $sort: { _id: 1 } }
        ],
        weeklySpend: [
          {
            $group: {
              _id: {
                $dateTrunc: {
                  date: '$purchasedAt',
                  unit: 'week',
                  startOfWeek: 'monday',
                  timezone: METRO_ANALYTICS_TIME_ZONE
                }
              },
              spendPaise: { $sum: '$totalFarePaise' }
            }
          },
          { $sort: { _id: 1 } }
        ],
        weeklyTravel: [
          { $match: { status: 'redeemed' } },
          {
            $group: {
              _id: {
                $dateTrunc: {
                  date: { $ifNull: ['$redeemedAt', '$purchasedAt'] },
                  unit: 'week',
                  startOfWeek: 'monday',
                  timezone: METRO_ANALYTICS_TIME_ZONE
                }
              },
              journeys: { $sum: 1 },
              passengers: { $sum: '$passengerCount' }
            }
          },
          { $sort: { _id: 1 } }
        ],
        routeStats: [
          { $match: { status: 'redeemed' } },
          {
            $group: {
              _id: { origin: '$origin', destination: '$destination' },
              journeys: { $sum: 1 },
              passengers: { $sum: '$passengerCount' }
            }
          },
          { $sort: { journeys: -1, '_id.origin': 1, '_id.destination': 1 } }
        ],
        fareGroups: [
          {
            $group: {
              _id: { origin: '$origin', destination: '$destination', fareType: '$fareType' },
              tickets: { $sum: 1 },
              passengers: { $sum: '$passengerCount' },
              actualSpendPaise: { $sum: '$totalFarePaise' }
            }
          }
        ]
      }
    }
  ];
}

function getIstParts(value) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: METRO_ANALYTICS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date(value));
  return Object.fromEntries(parts.map(part => [part.type, part.value]));
}

export function getMetroIstMonthBounds(now = new Date()) {
  const parts = getIstParts(now);
  const start = new Date(`${parts.year}-${parts.month}-01T00:00:00.000${IST_OFFSET}`);
  const nextMonthDate = new Date(Date.UTC(Number(parts.year), Number(parts.month), 1));
  const nextMonth = `${nextMonthDate.getUTCFullYear()}-${String(nextMonthDate.getUTCMonth() + 1).padStart(2, '0')}-01`;
  return {
    start,
    next: new Date(`${nextMonth}T00:00:00.000${IST_OFFSET}`)
  };
}

function istMonthKey(value) {
  const parts = getIstParts(value);
  return `${parts.year}-${parts.month}`;
}

function istWeekStart(value) {
  const parts = getIstParts(value);
  const day = new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))).getUTCDay();
  const mondayOffset = (day + 6) % 7;
  const monday = new Date(Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day) - mondayOffset
  ));
  return new Date(monday.getTime() - (5 * 60 + 30) * 60 * 1000).toISOString();
}

function isValidTicket(ticket) {
  return typeof ticket.ticketId === 'string'
    && calculateMetroFare(ticket.origin, ticket.destination)
    && ['token', 'smartcard'].includes(ticket.fareType)
    && Number.isInteger(ticket.passengerCount)
    && ticket.passengerCount >= 1
    && ticket.passengerCount <= 6
    && Number.isInteger(ticket.totalFarePaise)
    && ticket.totalFarePaise > 0
    && VALID_STATUSES.has(ticket.status)
    && Number.isFinite(new Date(ticket.purchasedAt).getTime());
}

export function filterMetroTickets(tickets, filters) {
  return tickets.filter(ticket => {
    if (!isValidTicket(ticket)) return false;
    const purchasedAt = new Date(ticket.purchasedAt);
    if (filters.start && purchasedAt < filters.start) return false;
    if (filters.endExclusive && purchasedAt >= filters.endExclusive) return false;
    if (filters.route && (
      ticket.origin !== filters.route.origin
      || ticket.destination !== filters.route.destination
    )) return false;
    return true;
  });
}

function sumGroup(groups, fareType) {
  return groups
    .filter(group => group._id.fareType === fareType)
    .reduce((sum, group) => sum + group.actualSpendPaise, 0);
}

function getFareComparison(fareGroups, totals) {
  let estimatedTokenSpendPaise = 0;
  let estimatedSmartcardSpendPaise = 0;
  let estimatedPotentialSavingsPaise = 0;

  for (const group of fareGroups) {
    const route = calculateMetroFare(group._id.origin, group._id.destination);
    if (!route) continue;
    const tokenCost = route.tokenFare * 100 * group.passengers;
    const smartcardCost = route.smartCardFare * 100 * group.passengers;
    estimatedTokenSpendPaise += tokenCost;
    estimatedSmartcardSpendPaise += smartcardCost;
    if (group._id.fareType === 'token') {
      estimatedPotentialSavingsPaise += Math.max(0, tokenCost - smartcardCost);
    }
  }

  return {
    actualTokenSpendPaise: sumGroup(fareGroups, 'token'),
    actualSmartcardSpendPaise: sumGroup(fareGroups, 'smartcard'),
    actualSpendPaise: totals.actualSpendPaise || 0,
    estimatedTokenSpendPaise,
    estimatedSmartcardSpendPaise,
    estimatedPotentialSavingsPaise,
    tripPass: {
      available: false,
      note: 'No verified trip-pass price or eligibility rules are configured.'
    },
    assumptions: 'Token and smartcard estimates use the existing Campus Scout Purple Line fare calculator. Savings are hypothetical and compare token purchases with the calculator’s smartcard fare; they are not actual refunds.'
  };
}

function mapRouteStats(routeGroups) {
  return routeGroups.map(group => {
    const route = calculateMetroFare(group._id.origin, group._id.destination);
    return {
      origin: group._id.origin,
      destination: group._id.destination,
      journeys: group.journeys,
      passengers: group.passengers,
      distanceKm: route ? Number(route.distanceKm) : null
    };
  });
}

function mapTrendRows(rows, field, keyFormatter) {
  return rows.map(row => ({
    period: keyFormatter(row._id),
    [field]: row[field]
  }));
}

export function buildMetroAnalyticsResult(groups, now = new Date()) {
  const totals = groups.totals?.[0] || {};
  const currentMonth = groups.currentMonth?.[0] || {};
  const currentMonthValidations = groups.currentMonthValidations?.[0] || {};
  const routeStats = mapRouteStats(groups.routeStats || []);
  const fareComparison = getFareComparison(groups.fareGroups || [], totals);
  const distanceKm = routeStats.reduce(
    (sum, route) => sum + (route.distanceKm === null ? 0 : route.distanceKm * route.journeys),
    0
  );
  const currentMonthKey = istMonthKey(now);

  return {
    summary: {
      purchaseCount: totals.purchaseCount || 0,
      actualSpendPaise: totals.actualSpendPaise || 0,
      purchasedPassengers: totals.purchasedPassengers || 0,
      validatedJourneyCount: totals.validatedJourneys || 0,
      validatedPassengerCount: totals.validatedPassengers || 0,
      distanceKm: Number(distanceKm.toFixed(1)),
      estimatedPotentialSavingsPaise: fareComparison.estimatedPotentialSavingsPaise
    },
    monthlySummary: {
      month: currentMonthKey,
      purchaseCount: currentMonth.purchaseCount || 0,
      actualSpendPaise: currentMonth.actualSpendPaise || 0,
      validatedJourneyCount: currentMonthValidations.validatedJourneys || 0
    },
    fareComparison,
    trends: {
      monthlySpend: mapTrendRows(groups.monthlySpend || [], 'spendPaise', value => value),
      weeklySpend: mapTrendRows(groups.weeklySpend || [], 'spendPaise', value => new Date(value).toISOString()),
      weeklyTravel: mapTrendRows(groups.weeklyTravel || [], 'journeys', value => new Date(value).toISOString())
    },
    mostFrequentRoute: routeStats[0] || null,
    frequentRoutes: routeStats.slice(0, 5),
    routeOptions: (groups.routeOptions || []).map(group => ({
      origin: group._id.origin,
      destination: group._id.destination
    })),
    storageMode: groups.storageMode || 'mongodb'
  };
}

export function aggregateMetroTicketsInMemory(tickets, now = new Date()) {
  const totals = {
    purchaseCount: 0,
    actualSpendPaise: 0,
    purchasedPassengers: 0,
    validatedJourneys: 0,
    validatedPassengers: 0
  };
  const currentMonth = { purchaseCount: 0, actualSpendPaise: 0, validatedJourneys: 0 };
  const currentMonthValidations = { validatedJourneys: 0 };
  const monthlySpend = new Map();
  const weeklySpend = new Map();
  const weeklyTravel = new Map();
  const fareGroups = new Map();
  const routeStats = new Map();
  const routeOptions = new Map();
  const monthBounds = getMetroIstMonthBounds(now);

  for (const ticket of filterMetroTickets(tickets, { start: null, endExclusive: null, route: null })) {
    const purchasedAt = new Date(ticket.purchasedAt);
    const isRedeemed = ticket.status === 'redeemed';
    const monthKey = istMonthKey(purchasedAt);
    const weekKey = istWeekStart(purchasedAt);
    totals.purchaseCount += 1;
    totals.actualSpendPaise += ticket.totalFarePaise;
    totals.purchasedPassengers += ticket.passengerCount;
    if (isRedeemed) {
      totals.validatedJourneys += 1;
      totals.validatedPassengers += ticket.passengerCount;
    }

    if (purchasedAt >= monthBounds.start && purchasedAt < monthBounds.next) {
      currentMonth.purchaseCount += 1;
      currentMonth.actualSpendPaise += ticket.totalFarePaise;
    }
    if (
      isRedeemed
      && ticket.redeemedAt
      && new Date(ticket.redeemedAt) >= monthBounds.start
      && new Date(ticket.redeemedAt) < monthBounds.next
    ) {
      currentMonthValidations.validatedJourneys += 1;
    }

    const monthly = monthlySpend.get(monthKey) || { _id: monthKey, spendPaise: 0 };
    monthly.spendPaise += ticket.totalFarePaise;
    monthlySpend.set(monthKey, monthly);

    const weekly = weeklySpend.get(weekKey) || { _id: weekKey, spendPaise: 0 };
    weekly.spendPaise += ticket.totalFarePaise;
    weeklySpend.set(weekKey, weekly);

    const fareKey = JSON.stringify([ticket.origin, ticket.destination, ticket.fareType]);
    const fareGroup = fareGroups.get(fareKey) || {
      _id: { origin: ticket.origin, destination: ticket.destination, fareType: ticket.fareType },
      tickets: 0,
      passengers: 0,
      actualSpendPaise: 0
    };
    fareGroup.tickets += 1;
    fareGroup.passengers += ticket.passengerCount;
    fareGroup.actualSpendPaise += ticket.totalFarePaise;
    fareGroups.set(fareKey, fareGroup);

    const routeKey = JSON.stringify([ticket.origin, ticket.destination]);
    routeOptions.set(routeKey, { _id: { origin: ticket.origin, destination: ticket.destination } });
    if (isRedeemed) {
      const routeGroup = routeStats.get(routeKey) || {
        _id: { origin: ticket.origin, destination: ticket.destination },
        journeys: 0,
        passengers: 0
      };
      routeGroup.journeys += 1;
      routeGroup.passengers += ticket.passengerCount;
      routeStats.set(routeKey, routeGroup);

      const redeemedWeekKey = istWeekStart(ticket.redeemedAt || ticket.purchasedAt);
      const travelWeek = weeklyTravel.get(redeemedWeekKey) || {
        _id: redeemedWeekKey,
        journeys: 0,
        passengers: 0
      };
      travelWeek.journeys += 1;
      travelWeek.passengers += ticket.passengerCount;
      weeklyTravel.set(redeemedWeekKey, travelWeek);
    }
  }

  const sortedRouteGroups = [...routeStats.values()].sort((a, b) =>
    b.journeys - a.journeys
    || a._id.origin.localeCompare(b._id.origin)
    || a._id.destination.localeCompare(b._id.destination)
  );
  const result = buildMetroAnalyticsResult({
    totals: [totals],
    currentMonth: [currentMonth],
    currentMonthValidations: [currentMonthValidations],
    monthlySpend: [...monthlySpend.values()].sort((a, b) => a._id.localeCompare(b._id)),
    weeklySpend: [...weeklySpend.values()].sort((a, b) => a._id.localeCompare(b._id)),
    weeklyTravel: [...weeklyTravel.values()].sort((a, b) => a._id.localeCompare(b._id)),
    routeStats: sortedRouteGroups,
    routeOptions: [...routeOptions.values()].sort((a, b) =>
      a._id.origin.localeCompare(b._id.origin) || a._id.destination.localeCompare(b._id.destination)
    ),
    fareGroups: [...fareGroups.values()],
    storageMode: 'memory'
  }, now);

  return result;
}

export function serializeMetroTravelTicket(ticket, now = new Date()) {
  const route = calculateMetroFare(ticket.origin, ticket.destination);
  const status = ticket.status === 'active' && new Date(ticket.expiresAt) <= now
    ? 'expired'
    : ticket.status;
  return {
    ticketId: ticket.ticketId,
    origin: ticket.origin,
    destination: ticket.destination,
    fareType: ticket.fareType,
    passengerCount: ticket.passengerCount,
    totalFarePaise: ticket.totalFarePaise,
    purchasedAt: ticket.purchasedAt,
    status,
    redeemedAt: ticket.redeemedAt || null,
    distanceKm: route ? Number(route.distanceKm) : null
  };
}

export function formatMetroTravelCsv(tickets, now = new Date()) {
  const columns = [
    ['Purchased at (Asia/Kolkata)', ticket => new Intl.DateTimeFormat('en-IN', {
      timeZone: METRO_ANALYTICS_TIME_ZONE,
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(new Date(ticket.purchasedAt))],
    ['Ticket ID', ticket => ticket.ticketId],
    ['Origin', ticket => ticket.origin],
    ['Destination', ticket => ticket.destination],
    ['Passengers', ticket => ticket.passengerCount],
    ['Fare type', ticket => ticket.fareType],
    ['Amount paid (INR)', ticket => (ticket.totalFarePaise / 100).toFixed(2)],
    ['Ticket status', ticket => serializeMetroTravelTicket(ticket, now).status],
    ['Redeemed at (Asia/Kolkata)', ticket => ticket.redeemedAt
      ? new Intl.DateTimeFormat('en-IN', {
        timeZone: METRO_ANALYTICS_TIME_ZONE,
        dateStyle: 'medium',
        timeStyle: 'short'
      }).format(new Date(ticket.redeemedAt))
      : ''],
    ['Route distance estimate (km)', ticket => {
      const route = calculateMetroFare(ticket.origin, ticket.destination);
      return route ? route.distanceKm : '';
    }]
  ];
  const escape = value => {
    const text = String(value ?? '');
    const safeText = /^[\t\r=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };
  return [
    columns.map(([heading]) => escape(heading)).join(','),
    ...tickets.filter(isValidTicket).map(ticket =>
      columns.map(([, value]) => escape(value(ticket))).join(',')
    )
  ].join('\r\n');
}
