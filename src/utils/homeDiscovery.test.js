import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortListings,
  getFeaturedPlaceGroups,
  getSupportedCategoryOptions,
  getWeatherAdvisory
} from './homeDiscovery.js';

test('only exposes categories supported by current listings', () => {
  const options = getSupportedCategoryOptions([
    { category: 'food' },
    { category: 'essentials', title: 'Campus stationery shop', amenities: ['Stationery'] }
  ]);

  assert.deepEqual(options.map(option => option.id), ['all', 'food', 'essentials', 'stationery']);
});

test('filters listings by category, area, verification and search, then sorts actual values', () => {
  const listings = [
    { id: 'a', category: 'food', area: 'Kengeri', verified: true, title: 'Dosa', price: 90, pricePeriod: 'meal' },
    { id: 'b', category: 'food', area: 'Kengeri', verified: false, title: 'Biryani', price: 150, pricePeriod: 'meal' },
    { id: 'c', category: 'food', area: 'Pattanagere', verified: true, title: 'Tea', price: 25, pricePeriod: 'meal' }
  ];

  assert.deepEqual(
    filterAndSortListings(listings, {
      category: 'food',
      area: 'Kengeri',
      verifiedOnly: true,
      search: 'dosa',
      sortBy: 'price-low'
    }).map(listing => listing.id),
    ['a']
  );
});

test('featured groups use only recorded review, date and verification data', () => {
  const listings = [
    { id: 'a', reviewCount: 0, rating: 0, verified: true },
    { id: 'b', reviewCount: 2, rating: 4.5, createdAt: '2025-01-02T00:00:00Z' },
    { id: 'c', reviewCount: 1, rating: 3, createdAt: '2025-01-03T00:00:00Z' },
    { id: 'd', reviewCount: 0, rating: 5, createdAt: 'not-a-date' }
  ];
  const groups = getFeaturedPlaceGroups(listings);

  assert.deepEqual(groups.find(group => group.id === 'popular').items.map(listing => listing.id), ['b', 'c']);
  assert.deepEqual(groups.find(group => group.id === 'recent').items.map(listing => listing.id), ['c', 'b']);
  assert.deepEqual(groups.find(group => group.id === 'verified').items.map(listing => listing.id), ['a']);
  assert.deepEqual(groups.find(group => group.id === 'community').items.map(listing => listing.id), ['b', 'c']);
});

test('does not turn fallback weather data into a weather advisory', () => {
  assert.equal(getWeatherAdvisory({ source: 'offline-fallback', condition: 'Thunderstorm' }), null);
  assert.equal(getWeatherAdvisory({ source: 'live', condition: 'Light rain', precipitation: 0.2 }).caution, true);
  assert.equal(getWeatherAdvisory({
    source: 'direct-client',
    condition: 'Condition unavailable',
    temperature: 22,
    precipitation: null
  }).assessed, false);
});
