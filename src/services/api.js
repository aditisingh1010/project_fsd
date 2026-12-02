import { initialListings, initialScams } from '../../server/data/seedData.js';
import { compareQuotedPrice } from '../utils/priceLabel.js';
import { buildMetroAnalyticsQuery } from '../utils/metroTravelAnalytics.js';

// Vercel serves the API on the same origin; other hosts can set an API base URL.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL
  ?? (import.meta.env.DEV ? 'http://localhost:5000' : '');

// Helper for fetch with timeout
async function fetchWithTimeout(url, options = {}, timeout = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    throw error;
  }
}

// Auth Headers helper
function getAuthHeaders() {
  const token = localStorage.getItem('cs_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
}

export const api = {
  // Check backend health
  async checkHealth() {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/health`, {}, 3000);
      if (!res.ok) throw new Error('Health check failed');
      return await res.json();
    } catch (e) {
      return { status: 'fallback', database: 'Local Mode' };
    }
  },

  // Listings API
  async getListings(params = {}) {
    const query = new URLSearchParams();
    if (params.category && params.category !== 'all') query.append('category', params.category);
    if (params.area && params.area !== 'all') query.append('area', params.area);
    if (params.search) query.append('search', params.search);
    if (params.verified) query.append('verified', 'true');
    if (params.maxPrice) query.append('maxPrice', params.maxPrice);
    if (params.sort) query.append('sort', params.sort);

    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/listings?${query.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch listings from backend');
      return await res.json();
    } catch (err) {
      console.warn('Backend unavailable, using rich local dataset:', err.message);
      // Client-side fallback
      let filtered = [...initialListings];
      if (params.category && params.category !== 'all') {
        filtered = filtered.filter(i => i.category === params.category);
      }
      if (params.area && params.area !== 'all') {
        filtered = filtered.filter(i => i.area.toLowerCase() === params.area.toLowerCase());
      }
      if (params.verified) {
        filtered = filtered.filter(i => i.verified);
      }
      if (params.maxPrice) {
        filtered = filtered.filter(i => i.price <= Number(params.maxPrice));
      }
      if (params.search) {
        const s = params.search.toLowerCase();
        filtered = filtered.filter(i =>
          i.title.toLowerCase().includes(s) ||
          i.description.toLowerCase().includes(s) ||
          i.theCatch.toLowerCase().includes(s) ||
          i.honestVerdict.toLowerCase().includes(s) ||
          (i.website || '').toLowerCase().includes(s)
        );
      }
      if (params.sort === 'price-low') filtered.sort((a, b) => compareQuotedPrice(a, b, 1));
      else if (params.sort === 'price-high') filtered.sort((a, b) => compareQuotedPrice(a, b, -1));
      else if (params.sort === 'rating') filtered.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      return filtered;
    }
  },

  async getListingById(id) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/listings/${id}`);
      if (!res.ok) throw new Error('Listing not found');
      return await res.json();
    } catch (e) {
      return initialListings.find(l => l.id === id) || null;
    }
  },

  async createListing(listingData) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/listings`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(listingData)
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Failed to create listing');
      }
      return await res.json();
    } catch (err) {
      console.warn('Backend error, creating locally:', err.message);
      const newLocal = {
        ...listingData,
        id: 'local-' + Date.now(),
        rating: 0,
        reviewCount: 0,
        verified: false,
        reviews: []
      };
      initialListings.unshift(newLocal);
      return newLocal;
    }
  },

  async addReview(listingId, reviewData) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/listings/${listingId}/reviews`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(reviewData)
      });
      if (!res.ok) throw new Error('Failed to post review');
      return await res.json();
    } catch (err) {
      return {
        message: 'Review recorded',
        reviews: [
          { ...reviewData, createdAt: new Date() }
        ],
        rating: Number(reviewData.rating) || 0
      };
    }
  },

  // Scams API
  async getScams() {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/scams`);
      if (!res.ok) throw new Error('Failed to fetch scams');
      return await res.json();
    } catch (err) {
      return initialScams;
    }
  },

  async createScam(scamData) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/scams`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify(scamData)
      });
      if (!res.ok) throw new Error('Failed to report scam');
      return await res.json();
    } catch (err) {
      const localScam = {
        ...scamData,
        id: 'scam-local-' + Date.now(),
        upvotes: 1,
        dateReported: new Date().toISOString().split('T')[0]
      };
      initialScams.unshift(localScam);
      return localScam;
    }
  },

  async upvoteScam(scamId) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/scams/${scamId}/upvote`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Failed to upvote');
      return await res.json();
    } catch (err) {
      const scam = initialScams.find(s => s.id === scamId);
      if (scam) scam.upvotes = (scam.upvotes || 0) + 1;
      return { upvotes: scam ? scam.upvotes : 1 };
    }
  },

  // Live Weather API
  async getWeather(lat = 12.9238, lng = 77.4987) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/weather?lat=${lat}&lng=${lng}`);
      if (!res.ok) throw new Error('Weather API failed');
      return await res.json();
    } catch (e) {
      // Direct browser fallback from Open-Meteo
      try {
        const direct = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&timezone=Asia%2FKolkata`);
        if (!direct.ok) throw new Error('Open-Meteo direct request failed.');
        const json = await direct.json();
        const conditions = {
          0: 'Clear sky',
          1: 'Mainly clear',
          2: 'Partly cloudy',
          3: 'Overcast',
          45: 'Fog',
          48: 'Depositing rime fog',
          51: 'Light drizzle',
          53: 'Moderate drizzle',
          55: 'Dense drizzle',
          56: 'Freezing drizzle',
          57: 'Dense freezing drizzle',
          61: 'Slight rain',
          63: 'Moderate rain',
          65: 'Heavy rain',
          66: 'Freezing rain',
          67: 'Heavy freezing rain',
          71: 'Slight snow',
          73: 'Moderate snow',
          75: 'Heavy snow',
          77: 'Snow grains',
          80: 'Slight rain showers',
          81: 'Moderate rain showers',
          82: 'Violent rain showers',
          85: 'Slight snow showers',
          86: 'Heavy snow showers',
          95: 'Thunderstorm',
          96: 'Thunderstorm with hail',
          99: 'Thunderstorm with heavy hail'
        };
        const condition = conditions[json.current.weather_code] || 'Condition unavailable';
        const hasWeatherCaution = /rain|drizzle|thunder|storm|fog|mist|snow/i.test(condition)
          || Number(json.current.precipitation) > 0;
        return {
          location: 'Mysore Road / Kengeri Campus Pocket',
          campusHub: 'RV University & Global Village Tech Park',
          temperature: Math.round(json.current.temperature_2m),
          feelsLike: Math.round(json.current.apparent_temperature),
          humidity: json.current.relative_humidity_2m,
          windSpeed: json.current.wind_speed_10m,
          precipitation: json.current.precipitation,
          condition,
          iconType: 'CloudSun',
          studentAdvisory: condition === 'Condition unavailable'
            ? 'Weather conditions could not be classified from the current reading.'
            : hasWeatherCaution
              ? `Open-Meteo reports ${condition.toLowerCase()}. Consider allowing extra time and taking suitable precautions.`
              : 'No weather-related travel caution is indicated by the current Open-Meteo reading.',
          updatedAt: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
          source: 'direct-client'
        };
      } catch (err) {
        return {
          location: 'Mysore Road Campus Pocket',
          temperature: 25,
          feelsLike: 26,
          humidity: 65,
          condition: 'Clear Sky',
          iconType: 'Sun',
          studentAdvisory: 'Sunny weather around RV University and Kengeri.',
          updatedAt: 'Just now'
        };
      }
    }
  },

  // Transit & Fare API
  async getMetroInfo(from = 'Pattanagere', to = 'Nadaprabhu Kempegowda Stn (Majestic)') {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/transit/metro?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to calculate this metro route.');
    return data;
  },

  async getSavedMetroRoutes() {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/transit/saved-routes`, {
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load saved journeys.');
    return data;
  },

  async saveMetroRoute(fromStation, toStation, label = '') {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/transit/saved-routes`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ fromStation, toStation, label })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to save this journey.');
    return data;
  },

  async deleteSavedMetroRoute(routeId) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/transit/saved-routes/${encodeURIComponent(routeId)}`, {
      method: 'DELETE',
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to remove this journey.');
    return data;
  },

  async getMetroWallet() {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets/wallet`, {
      headers: getAuthHeaders()
    }, 10000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load Campus Scout Wallet.');
    return data;
  },

  async purchaseMetroTicket(ticketDetails, idempotencyKey) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify(ticketDetails)
    }, 15000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Ticket purchase failed.');
    return data;
  },

  async getMetroTickets() {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets`, {
      headers: getAuthHeaders()
    }, 10000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load your tickets.');
    return data;
  },

  async getMetroTravelAnalytics(filters = {}) {
    const query = buildMetroAnalyticsQuery(filters);
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets/analytics${query ? `?${query}` : ''}`, {
      headers: getAuthHeaders()
    }, 15000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load your metro travel analytics.');
    return data;
  },

  async exportMetroTravelHistory(filters = {}) {
    const query = buildMetroAnalyticsQuery(filters);
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets/analytics/export.csv${query ? `?${query}` : ''}`, {
      headers: getAuthHeaders()
    }, 20000);
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.message || 'Unable to export your metro travel history.');
    }
    return res.blob();
  },

  async getMetroTicket(ticketId) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets/${encodeURIComponent(ticketId)}`, {
      headers: getAuthHeaders()
    }, 10000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load this ticket.');
    return data;
  },

  async validateMetroTicket(qrPayload) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/tickets/verify`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ qrPayload })
    }, 10000);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Ticket validation failed.');
    return data;
  },

  async getMetroLiveDashboard({ station = '', announcementCategory = '' } = {}) {
    const params = new URLSearchParams();
    if (station) params.set('station', station);
    if (announcementCategory) params.set('announcementCategory', announcementCategory);
    const query = params.toString();
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live${query ? `?${query}` : ''}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load metro service information.');
    return data;
  },

  async submitMetroDisruptionReport(report) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/reports`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(report)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to submit the commuter report.');
    return data;
  },

  async getMyMetroDisruptionReports() {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/reports/mine`, {
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load your commuter reports.');
    return data;
  },

  async getAdminMetroDisruptionReports(status = 'pending') {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/reports?status=${encodeURIComponent(status)}`, {
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load reports for moderation.');
    return data;
  },

  async moderateMetroDisruptionReport(reportId, action, moderationNote = '') {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ action, moderationNote })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to moderate this commuter report.');
    return data;
  },

  async setAdminMetroStatus(status, details = '') {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/status`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status, details })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to update Purple Line status.');
    return data;
  },

  async getAdminMetroAnnouncements() {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/announcements`, {
      headers: getAuthHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to load metro announcements.');
    return data;
  },

  async createAdminMetroAnnouncement(announcement) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/announcements`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(announcement)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to publish the announcement.');
    return data;
  },

  async cancelAdminMetroAnnouncement(announcementId) {
    const res = await fetchWithTimeout(`${API_BASE_URL}/api/metro-live/admin/announcements/${encodeURIComponent(announcementId)}`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ action: 'cancel' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Unable to cancel the announcement.');
    return data;
  },

  async getAutoFare(distance = 2.5, shared = 3) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/transit/auto-fare?distance=${distance}&shared=${shared}`);
      if (!res.ok) throw new Error('Auto fare failed');
      return await res.json();
    } catch (e) {
      const base = 30 + Math.max(0, distance - 2) * 15;
      return {
        distanceKm: distance,
        totalAutoFare: Math.round(base),
        passengerCount: shared,
        perPersonCost: Math.ceil(base / shared),
        studentTip: 'Standard meter rate: ₹30 for first 2 km, then ₹15/km.'
      };
    }
  },

  // Auth API
  async login(email, password) {
    const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Login failed');
    return data;
  },

  async register(userData) {
    const res = await fetch(`${API_BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(userData)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Registration failed');
    return data;
  },

  async getCurrentUser() {
    const token = localStorage.getItem('cs_token');
    if (!token) return null;
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${token}` }
      }, 3000);
      if (res.status === 401 || res.status === 404) return null;
      if (!res.ok) throw new Error('Unauthorized');
      return await res.json();
    } catch (e) {
      const savedUser = localStorage.getItem('cs_user');
      return savedUser ? JSON.parse(savedUser) : null;
    }
  },

  async toggleBookmark(listingId) {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/api/auth/bookmark/${listingId}`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      if (!res.ok) throw new Error('Bookmark toggle failed');
      return await res.json();
    } catch (e) {
      // Local fallback
      const saved = JSON.parse(localStorage.getItem('cs_saved') || '[]');
      const idx = saved.indexOf(listingId);
      if (idx > -1) saved.splice(idx, 1);
      else saved.push(listingId);
      localStorage.setItem('cs_saved', JSON.stringify(saved));
      return { savedListings: saved };
    }
  }
};
