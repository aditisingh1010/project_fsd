import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock3, Radio, RefreshCw, Send, Train, TriangleAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const announcementCategories = [
  { value: '', label: 'All announcement categories' },
  { value: 'service', label: 'Service updates' },
  { value: 'maintenance', label: 'Planned maintenance' },
  { value: 'station_closure', label: 'Station closures' },
  { value: 'commuter_advisory', label: 'Commuter advisories' }
];

const reportCategories = [
  { value: 'unexpected_delay', label: 'Unexpected delay' },
  { value: 'crowding', label: 'Station crowding' },
  { value: 'service_interruption', label: 'Service interruption' },
  { value: 'station_access', label: 'Station access problem' },
  { value: 'other', label: 'Other commuter issue' }
];

const categoryLabels = Object.fromEntries([
  ...announcementCategories.filter(item => item.value),
  ...reportCategories
].map(item => [item.value, item.label]));

const statusLabels = {
  unknown: 'Status unknown',
  normal: 'Administrator reports normal service',
  minor_delay: 'Administrator reports minor delays',
  major_disruption: 'Administrator reports major disruption',
  suspended: 'Administrator reports service suspended'
};

function formatTimestamp(value) {
  if (!value) return 'Not available';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function SourceBadge({ source, verified = false }) {
  const labels = {
    official: 'Official source',
    administrator: 'Administrator-submitted',
    community: verified ? 'Admin-verified community report' : 'Community-reported · unverified',
    unavailable: 'No official feed'
  };
  const styles = {
    official: 'bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200',
    administrator: 'bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200',
    community: 'bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-200',
    unavailable: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
  };
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold ${styles[source] || styles.unavailable}`}>
      {labels[source] || 'Source unavailable'}
    </span>
  );
}

function AnnouncementCard({ announcement }) {
  return (
    <article className="border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-purple-700 dark:text-purple-300">
            {categoryLabels[announcement.category] || 'Metro announcement'}
          </p>
          <h3 className="mt-1 text-base font-extrabold">{announcement.title}</h3>
        </div>
        <SourceBadge source={announcement.source} />
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{announcement.message}</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {announcement.affectedStations.length ? announcement.affectedStations.map(station => (
          <span key={station} className="rounded-full border border-ink/20 px-2 py-1 text-[10px] font-bold dark:border-yell/30">
            {station}
          </span>
        )) : (
          <span className="rounded-full border border-ink/20 px-2 py-1 text-[10px] font-bold dark:border-yell/30">
            Purple Line · all stations
          </span>
        )}
      </div>
      <p className="mt-3 text-[10px] opacity-70">
        Published {formatTimestamp(announcement.createdAt)}
        {announcement.startsAt && ` · Effective ${formatTimestamp(announcement.startsAt)}`}
        {announcement.endsAt && ` · Until ${formatTimestamp(announcement.endsAt)}`}
      </p>
    </article>
  );
}

function ReportCard({ report }) {
  return (
    <article className="border border-ink/20 bg-white p-4 dark:border-yell/30 dark:bg-[#1c0c16]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold">{report.station}</h3>
          <p className="mt-1 text-[10px] font-bold uppercase tracking-wider">
            {categoryLabels[report.category] || 'Commuter issue'}
          </p>
        </div>
        <SourceBadge source="community" verified={report.isVerified} />
      </div>
      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">{report.details}</p>
      <p className="mt-3 text-[10px] opacity-70">Reported {formatTimestamp(report.createdAt)}</p>
    </article>
  );
}

export default function MetroLiveDashboard() {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [station, setStation] = useState('');
  const [announcementCategory, setAnnouncementCategory] = useState('');
  const [dashboardState, setDashboardState] = useState({ key: '', data: null, error: '' });
  const [refreshing, setRefreshing] = useState(false);
  const [reportForm, setReportForm] = useState({
    category: 'unexpected_delay',
    station: '',
    details: ''
  });
  const [reportBusy, setReportBusy] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  const [reportError, setReportError] = useState('');
  const [myReportsState, setMyReportsState] = useState({ userId: '', reports: [], error: '' });
  const userId = String(user?.id || '');
  const dashboardKey = `${station}\u0000${announcementCategory}`;
  const hasCurrentDashboard = dashboardState.key === dashboardKey;
  const dashboard = hasCurrentDashboard ? dashboardState.data : null;
  const loading = !hasCurrentDashboard;
  const error = hasCurrentDashboard ? dashboardState.error : '';

  const refreshDashboard = useCallback(async () => {
    try {
      const result = await api.getMetroLiveDashboard({ station, announcementCategory });
      setDashboardState({ key: dashboardKey, data: result, error: '' });
    } catch (requestError) {
      setDashboardState({
        key: dashboardKey,
        data: null,
        error: requestError.message || 'Unable to load current metro information.'
      });
    }
  }, [station, announcementCategory, dashboardKey]);

  useEffect(() => {
    const initialRefresh = window.setTimeout(refreshDashboard, 0);
    const timer = window.setInterval(refreshDashboard, 60000);
    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
    };
  }, [refreshDashboard]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated || authLoading) return undefined;
    api.getMyMetroDisruptionReports()
      .then(result => {
        if (active) {
          setMyReportsState({ userId, reports: result.reports, error: '' });
        }
      })
      .catch(requestError => {
        if (active) {
          setMyReportsState({
            userId,
            reports: [],
            error: requestError.message || 'Unable to load your reports.'
          });
        }
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated, authLoading, userId]);

  const myReports = myReportsState.userId === userId ? myReportsState.reports : [];
  const myReportsError = myReportsState.userId === userId ? myReportsState.error : '';

  const submitReport = async event => {
    event.preventDefault();
    setReportBusy(true);
    setReportError('');
    setReportMessage('');
    try {
      const result = await api.submitMetroDisruptionReport(reportForm);
      setMyReportsState(current => ({
        userId,
        reports: [result.report, ...(current.userId === userId ? current.reports : [])],
        error: ''
      }));
      setReportForm({ category: 'unexpected_delay', station: '', details: '' });
      setReportMessage('Report received. It will remain unverified and hidden from the public dashboard until reviewed by an administrator.');
      await refreshDashboard();
    } catch (requestError) {
      setReportError(requestError.message || 'Unable to submit the commuter report.');
    } finally {
      setReportBusy(false);
    }
  };

  const status = dashboard?.status || {
    status: 'unknown',
    source: 'unavailable',
    updatedAt: null,
    details: ''
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshDashboard();
    setRefreshing(false);
  };

  return (
    <main className="min-h-screen bg-paper px-4 pb-14 pt-8 text-ink dark:bg-night dark:text-[#fff8ea]">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-4 dark:border-yell/40">
          <Link to="/" className="font-extrabold">Campus Scout</Link>
          <nav className="flex flex-wrap items-center gap-4 text-xs font-extrabold">
            <Link to="/" className="underline">Home</Link>
            {isAuthenticated ? (
              <>
                <Link to="/tickets" className="underline">My Tickets</Link>
                {user?.role === 'admin' && <Link to="/admin/metro-live" className="underline">Moderation</Link>}
              </>
            ) : <Link to="/login" className="underline">Sign in to report</Link>}
          </nav>
        </header>

        <section className="mb-8">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-purple-700 dark:text-purple-300">Bengaluru · Purple Line</p>
          <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="poster text-4xl sm:text-5xl">Metro Live Status</h1>
              <p className="mt-2 max-w-2xl text-sm opacity-75">
                Operator-confirmed service updates, administrator notices and moderated commuter reports—kept distinct by source.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center gap-2 border-2 border-ink px-3 py-2 text-xs font-extrabold dark:border-yell/40 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
          <article className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-60">Current service status</p>
                <h2 className="poster mt-2 text-2xl">{statusLabels[status.status] || 'Status unknown'}</h2>
                {status.details && <p className="mt-2 text-sm">{status.details}</p>}
              </div>
              <span className={`mt-1 h-4 w-4 shrink-0 rounded-full ${status.status === 'normal' ? 'bg-emerald-500' : status.status === 'unknown' ? 'bg-slate-400' : 'bg-amber-500'}`} aria-hidden="true" />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <SourceBadge source={status.source} />
              <span className="text-[10px] opacity-70">Updated {formatTimestamp(status.updatedAt)}</span>
            </div>
            <div className="mt-5 flex items-start gap-3 border-l-4 border-amber-500 bg-amber-50 p-3 text-xs text-amber-950 dark:bg-amber-950/30 dark:text-amber-100">
              <Radio className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{dashboard?.officialFeed?.message || 'No official real-time service feed is connected. Live train tracking and operational status are not available.'}</p>
            </div>
          </article>

          <article className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div className="flex items-center gap-2">
              <Train className="h-5 w-5 text-purple-700 dark:text-purple-300" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider">Verified train timetable</h2>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="border border-ink/15 p-3 dark:border-yell/20">
                <p className="text-[10px] font-bold opacity-60">First train</p>
                <p className="mt-1 text-sm font-extrabold">{dashboard?.timetable?.firstTrain || 'Unavailable'}</p>
              </div>
              <div className="border border-ink/15 p-3 dark:border-yell/20">
                <p className="text-[10px] font-bold opacity-60">Last train</p>
                <p className="mt-1 text-sm font-extrabold">{dashboard?.timetable?.lastTrain || 'Unavailable'}</p>
              </div>
            </div>
            <p className="mt-3 text-[10px] opacity-70">
              {dashboard?.timetable?.note || 'No verified first- or last-train information is available.'}
            </p>
          </article>
        </section>

        <section className="mt-8 border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider">Service announcements</h2>
              <p className="mt-1 text-[11px] opacity-70">Official items appear only when supplied by a verified operator integration.</p>
            </div>
            <div className="grid w-full gap-2 sm:w-auto sm:grid-cols-2">
              <label className="text-[10px] font-extrabold uppercase">
                Affected station
                <select
                  value={station}
                  onChange={event => setStation(event.target.value)}
                  className="mt-1 block w-full min-w-48 border-2 border-ink px-2 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                >
                  <option value="">All recorded stations</option>
                  {(dashboard?.stations || []).map(name => <option value={name} key={name}>{name}</option>)}
                </select>
              </label>
              <label className="text-[10px] font-extrabold uppercase">
                Category
                <select
                  value={announcementCategory}
                  onChange={event => setAnnouncementCategory(event.target.value)}
                  className="mt-1 block w-full min-w-48 border-2 border-ink px-2 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                >
                  {announcementCategories.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
                </select>
              </label>
            </div>
          </div>

          {loading && <p className="py-8 text-center text-xs font-bold" role="status">Loading metro service information…</p>}
          {error && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-2 border-red-600 p-3 text-xs font-bold text-red-700 dark:text-red-300" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => refreshDashboard()} className="underline">Try again</button>
            </div>
          )}
          {!loading && !error && dashboard?.announcements?.length === 0 && (
            <div className="mt-4 border border-dashed border-ink/30 p-6 text-center dark:border-yell/30">
              <Clock3 className="mx-auto h-6 w-6 opacity-50" />
              <p className="mt-2 text-xs font-bold">No active announcements match these filters.</p>
              <p className="mt-1 text-[10px] opacity-70">No official metro feed is connected; administrator announcements are shown when published.</p>
            </div>
          )}
          {!loading && !error && dashboard?.announcements?.length > 0 && (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {dashboard.announcements.map(announcement => (
                <AnnouncementCard key={announcement.id} announcement={announcement} />
              ))}
            </div>
          )}
          <p className="mt-3 text-right text-[10px] opacity-60">
            Dashboard refreshed {formatTimestamp(dashboard?.refreshedAt)}
          </p>
        </section>

        <section className="mt-8">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            <div>
              <h2 className="text-sm font-extrabold uppercase tracking-wider">Community disruption reports</h2>
              <p className="mt-1 text-[11px] opacity-70">Only approved reports are public. Community reports are not official service confirmations.</p>
            </div>
          </div>
          {loading ? (
            <p className="py-6 text-center text-xs font-bold" role="status">Loading approved reports…</p>
          ) : !error && dashboard?.reports?.length === 0 ? (
            <p className="border border-dashed border-ink/30 p-6 text-center text-xs opacity-70 dark:border-yell/30">
              No approved community reports match this station.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {dashboard?.reports?.map(report => <ReportCard key={report.id} report={report} />)}
            </div>
          )}
        </section>

        <section className="mt-8 grid gap-5 lg:grid-cols-[1fr_0.9fr]">
          <article className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div className="flex items-start gap-3">
              <TriangleAlert className="mt-0.5 h-5 w-5 text-purple-700 dark:text-purple-300" />
              <div>
                <h2 className="text-sm font-extrabold uppercase tracking-wider">Report a commuter issue</h2>
                <p className="mt-1 text-[11px] opacity-70">Delays, crowding, interruptions, access problems or other station issues.</p>
              </div>
            </div>
            {!isAuthenticated || authLoading ? (
              <p className="mt-4 text-xs">
                {authLoading ? 'Checking your sign-in…' : <><Link to="/login" className="font-extrabold underline">Sign in</Link> to submit a report.</>}
              </p>
            ) : (
              <form onSubmit={submitReport} className="mt-4 space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-[10px] font-extrabold uppercase">
                    Issue type
                    <select
                      required
                      value={reportForm.category}
                      onChange={event => setReportForm(form => ({ ...form, category: event.target.value }))}
                      className="mt-1 block w-full border-2 border-ink px-2 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                    >
                      {reportCategories.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}
                    </select>
                  </label>
                  <label className="text-[10px] font-extrabold uppercase">
                    Station
                    <select
                      required
                      value={reportForm.station}
                      onChange={event => setReportForm(form => ({ ...form, station: event.target.value }))}
                      className="mt-1 block w-full border-2 border-ink px-2 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                    >
                      <option value="">Choose a station</option>
                      {(dashboard?.stations || []).map(name => <option value={name} key={name}>{name}</option>)}
                    </select>
                  </label>
                </div>
                <label className="block text-[10px] font-extrabold uppercase">
                  What did you observe?
                  <textarea
                    required
                    minLength={10}
                    maxLength={800}
                    rows={4}
                    value={reportForm.details}
                    onChange={event => setReportForm(form => ({ ...form, details: event.target.value }))}
                    className="mt-1 block w-full border-2 border-ink p-3 text-xs font-medium normal-case dark:border-yell/40 dark:bg-night"
                    placeholder="Describe what you observed. Avoid personal or sensitive information."
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="max-w-md text-[10px] opacity-70">Reports start pending moderation and are not marked verified automatically.</p>
                  <button
                    type="submit"
                    disabled={reportBusy || dashboard?.stations?.length === 0}
                    className="inline-flex items-center gap-2 bg-purple-800 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    {reportBusy ? 'Submitting…' : 'Submit report'}
                  </button>
                </div>
                {reportMessage && <p className="text-xs font-bold text-emerald-700 dark:text-emerald-300" role="status">{reportMessage}</p>}
                {reportError && <p className="text-xs font-bold text-red-700 dark:text-red-300" role="alert">{reportError}</p>}
              </form>
            )}
          </article>

          <article className="border border-ink/20 p-5 dark:border-yell/30">
            <h2 className="text-sm font-extrabold uppercase tracking-wider">Your submitted reports</h2>
            {!isAuthenticated || authLoading ? (
              <p className="mt-3 text-xs opacity-70">Sign in to see report moderation status.</p>
            ) : myReportsError ? (
              <p className="mt-3 text-xs text-red-700 dark:text-red-300" role="alert">{myReportsError}</p>
            ) : myReports.length === 0 ? (
              <p className="mt-3 text-xs opacity-70">You have not submitted any commuter reports.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {myReports.map(report => (
                  <li key={report.id} className="border border-ink/15 p-3 text-xs dark:border-yell/20">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold">{report.station} · {categoryLabels[report.category]}</span>
                      <span className="font-extrabold capitalize">{report.status}</span>
                    </div>
                    <p className="mt-1 opacity-70">{formatTimestamp(report.createdAt)}</p>
                    {report.moderationNote && <p className="mt-2">{report.moderationNote}</p>}
                    {report.isVerified && <p className="mt-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Admin verified · not an official service report</p>}
                  </li>
                ))}
              </ul>
            )}
          </article>
        </section>

        <p className="mt-6 text-[10px] opacity-60">
          Automatic refresh checks Campus Scout records every 60 seconds. It does not imply live train tracking or a connection to an operator feed.
        </p>
      </div>
    </main>
  );
}
