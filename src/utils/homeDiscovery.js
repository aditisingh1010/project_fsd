import { compareQuotedPrice } from './priceLabel.js';

const categoryDefinitions = [
  { id: 'pg', label: 'PGs' },
  { id: 'food', label: 'Food' },
  { id: 'fix', label: 'Repairs' },
  { id: 'study', label: 'Study' },
  { id: 'essentials', label: 'Print' },
  { id: 'laundry', label: 'Laundry' },
  { id: 'groceries', label: 'Groceries' },
  { id: 'medical', label: 'Medical stores' },
  { id: 'stationery', label: 'Stationery' },
  { id: 'salons', label: 'Salons' },
  { id: 'student_services', label: 'Student services' },
  { id: 'travel', label: 'Travel' }
];

function getListingText(listing) {
  return [
    listing.title,
    listing.type,
    listing.area,
    listing.address,
    listing.description,
    listing.honestVerdict,
    listing.theCatch,
    listing.website,
    ...(Array.isArray(listing.amenities) ? listing.amenities : [])
  ].filter(Boolean).join(' ').toLowerCase();
}

export function matchesListingCategory(listing, category) {
  if (!category || category === 'all') return true;
  if (listing.category === category) return true;
  return category === 'stationery'
    && listing.category === 'essentials'
    && getListingText(listing).includes('stationery');
}

export function getSupportedCategoryOptions(listings = []) {
  return [
    { id: 'all', label: 'All' },
    ...categoryDefinitions.filter(category => listings.some(listing => (
      matchesListingCategory(listing, category.id)
    )))
  ];
}

export function filterAndSortListings(listings = [], {
  category = 'all',
  area = 'all',
  verifiedOnly = false,
  search = '',
  sortBy = 'featured'
} = {}) {
  const searchTerm = search.trim().toLowerCase();
  const filtered = listings.filter(listing => (
    matchesListingCategory(listing, category)
    && (area === 'all' || String(listing.area || '').toLowerCase() === area.toLowerCase())
    && (!verifiedOnly || listing.verified === true)
    && (!searchTerm || getListingText(listing).includes(searchTerm))
  ));

  if (sortBy === 'price-low') filtered.sort((a, b) => compareQuotedPrice(a, b, 1));
  else if (sortBy === 'price-high') filtered.sort((a, b) => compareQuotedPrice(a, b, -1));
  else if (sortBy === 'rating') {
    filtered.sort((a, b) => (
      (Number(b.rating) || 0) - (Number(a.rating) || 0)
      || (Number(b.reviewCount) || 0) - (Number(a.reviewCount) || 0)
    ));
  }

  return filtered;
}

function getReviewCount(listing) {
  return Math.max(Number(listing.reviewCount) || 0, listing.reviews?.length || 0);
}

function hasValidCreatedAt(listing) {
  return Boolean(listing.createdAt) && Number.isFinite(new Date(listing.createdAt).getTime());
}

export function getFeaturedPlaceGroups(listings = []) {
  const reviewed = listings.filter(listing => getReviewCount(listing) > 0);
  const communityRecommended = reviewed
    .filter(listing => Number(listing.rating) > 0)
    .sort((a, b) => (
      (Number(b.rating) || 0) - (Number(a.rating) || 0)
      || getReviewCount(b) - getReviewCount(a)
    ));

  return [
    {
      id: 'popular',
      label: 'Popular near campus',
      items: [...reviewed].sort((a, b) => (
        getReviewCount(b) - getReviewCount(a)
        || (Number(b.rating) || 0) - (Number(a.rating) || 0)
      )),
      emptyMessage: 'No student review counts are available to rank popular places yet.'
    },
    {
      id: 'recent',
      label: 'Recently added',
      items: listings.filter(hasValidCreatedAt).sort((a, b) => (
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )),
      emptyMessage: 'Listings without recorded creation dates are not presented as recent.'
    },
    {
      id: 'verified',
      label: 'Verified listings',
      items: listings.filter(listing => listing.verified === true),
      emptyMessage: 'There are no verified listings in the current results.'
    },
    {
      id: 'community',
      label: 'Community recommended',
      items: communityRecommended,
      emptyMessage: 'No community ratings are available to recommend places yet.'
    }
  ];
}

export function getWeatherAdvisory(weather) {
  if (!weather || !['live', 'cache', 'direct-client'].includes(weather.source)) return null;

  const condition = typeof weather.condition === 'string' ? weather.condition.trim() : '';
  const precipitation = Number(weather.precipitation);
  const hasCondition = Boolean(condition) && condition !== 'Condition unavailable';
  const hasPrecipitation = weather.precipitation !== null
    && weather.precipitation !== undefined
    && Number.isFinite(precipitation);
  const assessed = hasCondition || hasPrecipitation;
  const caution = /rain|drizzle|thunder|storm|fog|mist|snow/i.test(condition)
    || (Number.isFinite(precipitation) && precipitation > 0);
  const temperature = weather.temperature === null || weather.temperature === undefined
    ? null
    : Number(weather.temperature);

  return {
    condition: condition || 'Current conditions',
    caution,
    assessed,
    source: weather.source,
    temperature: Number.isFinite(temperature) ? temperature : null,
    updatedAt: weather.updatedAt || null
  };
}
