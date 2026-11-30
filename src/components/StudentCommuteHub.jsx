import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CloudSun, Train } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { getWeatherAdvisory } from '../utils/homeDiscovery.js';

const serviceStatusLabels = {
  unknown: 'Status unknown',
  normal: 'Administrator reports normal service',
  minor_delay: 'Administrator reports minor delays',
  major_disruption: 'Administrator reports major disruption',
  suspended: 'Administrator reports service suspended'
};

const announcementCategoryLabels = {
  service: 'Service update',
  maintenance: 'Planned maintenance',
  station_closure: 'Station closure',
  commuter_advisory: 'Commuter advisory'
};

function formatTimestamp(value) {
  if (!value) return 'Time unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Time unavailable' : date.toLocaleString('en-IN');
}

function getUpdateSource(item) {
  if (item.kind === 'report') {
    return item.isVerified
      ? 'Administrator-verified community report · not official'
      : 'Community report · not official';
  }
  return item.source === 'official'
    ? 'Official-source update'
    : 'Administrator-managed notice · not official';
}

export default function StudentCommuteHub({ weather, weatherLoading, weatherError, onOpenPlanner }) {
  const { isAuthenticated, loading: authLoading, user } = useAuth();
  const [dashboardState, setDashboardState] = useState({ data: null, error: '' });
  const [savedRoutesState, setSavedRoutesState] = useState({ userId: '', routes: [], error: '' });
  const userId = String(user?.id || '');

  useEffect(() => {
    let active = true;
    api.getMetroLiveDashboard()
      .then(data => {
        if (active) setDashboardState({ data, error: '' });
      })
      .catch(error => {
        if (active) {
          setDashboardState({
            data: null,
            error: error.message || 'Metro service information is unavailable.'
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (authLoading || !isAuthenticated) return undefined;
    api.getSavedMetroRoutes()
      .then(result => {
        if (active) {
          setSavedRoutesState({
            userId,
            routes: Array.isArray(result.routes) ? result.routes : [],
            error: ''
          });
        }
      })
      .catch(error => {
        if (active) {
          setSavedRoutesState({
            userId,
            routes: [],
            error: error.message || 'Unable to load your saved journeys.'
          });
        }
      });
    return () => {
      active = false;
    };
  }, [authLoading, isAuthenticated, userId]);

  const dashboard = dashboardState.data;
  const status = dashboard?.status;
  const weatherAdvisory = getWeatherAdvisory(weather);
  const savedRoutes = savedRoutesState.userId === userId ? savedRoutesState.routes : [];
  const savedRoutesError = savedRoutesState.userId === userId ? savedRoutesState.error : '';
  const updates = [
    ...(dashboard?.announcements || []).map(item => ({ ...item, kind: 'announcement' })),
    ...(dashboard?.reports || []).map(item => ({ ...item, kind: 'report' }))
  ].sort((a, b) => (
    new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime()
  )).slice(0, 3);

  return (
    <>
      <section id="commute-hub" aria-labelledby="commute-hub-heading" className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-700 dark:text-purple-300">Student utilities</p>
            <h2 id="commute-hub-heading" className="poster mt-1 text-3xl">Student commute hub</h2>
            <p className="mt-1 text-xs opacity-70">Plan a Purple Line trip, check verified service records, or reopen a saved journey.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onOpenPlanner()} className="inline-flex items-center gap-2 bg-purple-800 px-3 py-2 text-xs font-extrabold text-white">
              <Train className="h-4 w-4" /> Plan a metro journey
            </button>
            <Link to="/metro-live" className="inline-flex items-center gap-2 border-2 border-ink px-3 py-2 text-xs font-extrabold dark:border-yell/40">
              Metro status <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className="mt-4 grid gap-4 border-t border-ink/15 pt-4 sm:grid-cols-[1fr_auto] dark:border-yell/20">
          <div>
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider">Saved metro journeys</h3>
            {authLoading ? (
              <p className="mt-2 text-xs opacity-70" role="status">Checking your sign-in…</p>
            ) : !isAuthenticated ? (
              <p className="mt-2 text-xs opacity-70">
                <Link to="/login" className="font-extrabold underline">Sign in</Link> to see journeys saved to your account.
              </p>
            ) : savedRoutesState.userId !== userId ? (
              <p className="mt-2 text-xs opacity-70" role="status">Loading your saved journeys…</p>
            ) : savedRoutesError ? (
              <p className="mt-2 text-xs text-red-700 dark:text-red-300" role="alert">{savedRoutesError}</p>
            ) : savedRoutes.length === 0 ? (
              <p className="mt-2 text-xs opacity-70">No saved journeys yet. Plan a route and save it from the planner.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2">
                {savedRoutes.slice(0, 3).map(route => (
                  <li key={route.id}>
                    <button
                      type="button"
                      onClick={() => onOpenPlanner(route)}
                      className="border border-ink/30 px-3 py-2 text-left text-[11px] font-bold hover:bg-yell/30 dark:border-yell/30"
                    >
                      {route.label || `${route.fromStation} → ${route.toStation}`}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {isAuthenticated && (
            <Link to="/metro-analytics" className="self-end text-xs font-extrabold underline">
              Travel history & analytics
            </Link>
          )}
        </div>
      </section>

      <section aria-labelledby="today-campus-heading" className="border-2 border-ink bg-paper p-5 dark:border-yell/40 dark:bg-night">
        <div className="flex items-center gap-2">
          <CloudSun className="h-5 w-5 text-purple-700 dark:text-purple-300" />
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-700 dark:text-purple-300">Local snapshot</p>
            <h2 id="today-campus-heading" className="poster text-3xl">Today around campus</h2>
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[0.9fr_0.9fr_1.2fr]">
          <article className="border border-ink/20 bg-white p-4 dark:border-yell/25 dark:bg-[#1c0c16]">
            <h3 className="text-[10px] font-extrabold uppercase tracking-wider">Open-Meteo weather</h3>
            {weatherLoading ? (
              <p className="mt-2 text-xs" role="status">Loading current weather…</p>
            ) : weatherAdvisory ? (
              <>
                <p className="mt-2 text-lg font-extrabold">
                  {weatherAdvisory.temperature === null ? '' : `${weatherAdvisory.temperature}°C · `}
                  {weatherAdvisory.condition}
                </p>
                <p className="mt-1 text-[10px] opacity-70">
                  {weatherAdvisory.source === 'cache' ? 'Cached reading' : weatherAdvisory.source === 'direct-client' ? 'Direct Open-Meteo reading' : 'Live Open-Meteo reading'}
                  {weatherAdvisory.updatedAt ? ` · ${weatherAdvisory.updatedAt}` : ''}
                </p>
                <p className="mt-2 text-[11px]">
                  {weatherAdvisory.caution
                    ? 'Weather caution based on the reported conditions; allow extra time and take suitable precautions.'
                    : weatherAdvisory.assessed
                      ? 'No weather-related travel caution is indicated by this reading.'
                      : 'Weather hazards could not be assessed from the available reading.'}
                </p>
              </>
            ) : (
              <p className="mt-2 text-[11px] opacity-70" role={weatherError ? 'alert' : 'status'}>
                {weatherError || 'No verified weather reading is available. A weather advisory cannot be assessed.'}
              </p>
            )}
          </article>

          <article className="border border-ink/20 bg-white p-4 dark:border-yell/25 dark:bg-[#1c0c16]">
            <h3 className="text-[10px] font-extrabold uppercase tracking-wider">Purple Line status</h3>
            {dashboardState.error ? (
              <p className="mt-2 text-[11px] text-red-700 dark:text-red-300" role="alert">{dashboardState.error}</p>
            ) : !dashboard ? (
              <p className="mt-2 text-xs" role="status">Loading metro service records…</p>
            ) : (
              <>
                <p className="mt-2 text-sm font-extrabold">
                  {serviceStatusLabels[status?.status] || 'Status unknown'}
                </p>
                <p className="mt-1 text-[10px] font-bold">
                  {status?.source === 'official' ? 'Official source' : status?.source === 'administrator' ? 'Administrator-managed' : 'No official feed'}
                  {' · '}Updated {formatTimestamp(status?.updatedAt)}
                </p>
                {!dashboard.officialFeed?.connected && (
                  <p className="mt-2 text-[10px] opacity-70">
                    {dashboard.officialFeed?.message || 'Live train tracking is not available.'}
                  </p>
                )}
              </>
            )}
          </article>

          <article className="border border-ink/20 bg-white p-4 dark:border-yell/25 dark:bg-[#1c0c16]">
            <h3 className="text-[10px] font-extrabold uppercase tracking-wider">Recent commuter updates</h3>
            {dashboardState.error ? (
              <p className="mt-2 text-[11px] opacity-70">Updates are unavailable until metro records can be loaded.</p>
            ) : !dashboard ? (
              <p className="mt-2 text-xs" role="status">Loading announcements…</p>
            ) : updates.length === 0 ? (
              <p className="mt-2 text-[11px] opacity-70">No active announcements or approved community reports were returned.</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {updates.map((item, index) => (
                  <li key={item.id || `${item.kind}-${index}`} className="border-t border-ink/15 pt-2 text-[11px] dark:border-yell/20">
                    <p className="font-extrabold">{getUpdateSource(item)}</p>
                    <p className="mt-0.5">
                      {item.kind === 'report'
                        ? `${item.station}: ${item.details || item.description || 'Community report details unavailable.'}`
                        : `${announcementCategoryLabels[item.category] || 'Metro notice'}: ${item.title || item.description || item.message || 'Details unavailable.'}`}
                    </p>
                    <p className="mt-1 text-[9px] opacity-60">{formatTimestamp(item.createdAt || item.updatedAt)}</p>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/metro-live" className="mt-3 inline-block text-[10px] font-extrabold underline">Open Metro Live dashboard</Link>
          </article>
        </div>
      </section>
    </>
  );
}
