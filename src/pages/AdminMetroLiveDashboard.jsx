import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CircleAlert, Megaphone, RefreshCw, ShieldCheck, Train } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const stationStatusOptions = [
  ['unknown', 'Unknown'],
  ['normal', 'Normal service (admin-submitted)'],
  ['minor_delay', 'Minor delay (admin-submitted)'],
  ['major_disruption', 'Major disruption (admin-submitted)'],
  ['suspended', 'Suspended (admin-submitted)']
];

const announcementCategories = [
  ['service', 'Service update'],
  ['maintenance', 'Planned maintenance'],
  ['station_closure', 'Station closure'],
  ['commuter_advisory', 'Commuter advisory']
];

const reportCategories = {
  unexpected_delay: 'Unexpected delay',
  crowding: 'Station crowding',
  service_interruption: 'Service interruption',
  station_access: 'Station access problem',
  other: 'Other commuter issue'
};

function formatTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function toIsoDate(value) {
  return value ? new Date(value).toISOString() : undefined;
}

export default function AdminMetroLiveDashboard() {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [reportStatusFilter, setReportStatusFilter] = useState('pending');
  const [reloadVersion, setReloadVersion] = useState(0);
  const [adminData, setAdminData] = useState({ key: '', dashboard: null, reports: [], announcements: [], error: '' });
  const [actionError, setActionError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [busyReportId, setBusyReportId] = useState('');
  const [statusForm, setStatusForm] = useState({ status: 'unknown', details: '' });
  const [statusBusy, setStatusBusy] = useState(false);
  const [announcementBusy, setAnnouncementBusy] = useState(false);
  const [announcementForm, setAnnouncementForm] = useState({
    title: '',
    message: '',
    category: 'service',
    affectedStations: [],
    startsAt: '',
    endsAt: ''
  });
  const requestKey = `${user?.id || ''}:${reportStatusFilter}:${reloadVersion}`;
  const isAdmin = isAuthenticated && user?.role === 'admin';
  const hasCurrentData = adminData.key === requestKey;
  const pageLoading = isAdmin && !hasCurrentData;
  const pageError = actionError || (hasCurrentData ? adminData.error : '');
  const dashboard = hasCurrentData ? adminData.dashboard : null;
  const reports = hasCurrentData ? adminData.reports : [];
  const announcements = hasCurrentData ? adminData.announcements : [];

  useEffect(() => {
    let active = true;
    if (!authLoading && isAdmin) {
      Promise.all([
        api.getMetroLiveDashboard(),
        api.getAdminMetroDisruptionReports(reportStatusFilter),
        api.getAdminMetroAnnouncements()
      ])
        .then(([dashboardData, reportData, announcementData]) => {
          if (!active) return;
          setAdminData({
            key: requestKey,
            dashboard: dashboardData,
            reports: reportData.reports,
            announcements: announcementData.announcements,
            error: ''
          });
          setStatusForm({
            status: dashboardData.status.status || 'unknown',
            details: dashboardData.status.details || ''
          });
        })
        .catch(error => {
          if (active) {
            setAdminData({
              key: requestKey,
              dashboard: null,
              reports: [],
              announcements: [],
              error: error.message || 'Unable to load metro administration data.'
            });
          }
        });
    }
    return () => {
      active = false;
    };
  }, [authLoading, isAdmin, reportStatusFilter, requestKey]);

  const refreshAdminData = () => {
    setActionError('');
    setReloadVersion(version => version + 1);
  };

  const moderateReport = async (reportId, action) => {
    setBusyReportId(reportId);
    setActionError('');
    setSuccessMessage('');
    try {
      await api.moderateMetroDisruptionReport(reportId, action);
      setSuccessMessage(`Report ${action === 'remove' ? 'removed' : `${action}d`}.`);
      refreshAdminData();
    } catch (error) {
      setActionError(error.message || 'Unable to moderate this report.');
    } finally {
      setBusyReportId('');
    }
  };

  const saveStatus = async event => {
    event.preventDefault();
    setStatusBusy(true);
    setActionError('');
    setSuccessMessage('');
    try {
      const result = await api.setAdminMetroStatus(statusForm.status, statusForm.details);
      setAdminData(current => current.key === requestKey && current.dashboard
        ? { ...current, dashboard: { ...current.dashboard, status: result.status } }
        : current);
      setSuccessMessage('Administrator-submitted Purple Line status updated.');
    } catch (error) {
      setActionError(error.message || 'Unable to update Purple Line status.');
    } finally {
      setStatusBusy(false);
    }
  };

  const publishAnnouncement = async event => {
    event.preventDefault();
    setAnnouncementBusy(true);
    setActionError('');
    setSuccessMessage('');
    try {
      await api.createAdminMetroAnnouncement({
        ...announcementForm,
        startsAt: toIsoDate(announcementForm.startsAt),
        endsAt: toIsoDate(announcementForm.endsAt)
      });
      setAnnouncementForm({
        title: '',
        message: '',
        category: 'service',
        affectedStations: [],
        startsAt: '',
        endsAt: ''
      });
      setSuccessMessage('Announcement published as administrator-submitted information.');
      refreshAdminData();
    } catch (error) {
      setActionError(error.message || 'Unable to publish the announcement.');
    } finally {
      setAnnouncementBusy(false);
    }
  };

  const cancelAnnouncement = async announcementId => {
    setActionError('');
    setSuccessMessage('');
    try {
      await api.cancelAdminMetroAnnouncement(announcementId);
      setSuccessMessage('Announcement cancelled.');
      refreshAdminData();
    } catch (error) {
      setActionError(error.message || 'Unable to cancel the announcement.');
    }
  };

  if (authLoading) {
    return <main className="min-h-screen bg-paper p-8 text-center text-sm font-bold dark:bg-night">Checking administrator access…</main>;
  }
  if (!isAuthenticated || user?.role !== 'admin') {
    return (
      <main className="min-h-screen bg-paper px-4 py-16 text-center text-ink dark:bg-night dark:text-[#fff8ea]">
        <div className="mx-auto max-w-lg border-2 border-red-600 p-6 text-sm font-bold text-red-700 dark:text-red-300" role="alert">
          Administrator access is required to manage Metro Live information.
        </div>
        <Link to="/metro-live" className="mt-4 inline-block text-xs font-extrabold underline">Return to public dashboard</Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-paper px-4 pb-14 pt-8 text-ink dark:bg-night dark:text-[#fff8ea]">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-4 dark:border-yell/40">
          <div>
            <Link to="/" className="font-extrabold">Campus Scout</Link>
            <h1 className="poster mt-2 text-3xl sm:text-4xl">Metro Live Administration</h1>
          </div>
          <div className="flex items-center gap-4 text-xs font-extrabold">
            <Link to="/metro-live" className="underline">Public dashboard</Link>
            <button type="button" onClick={refreshAdminData} disabled={pageLoading} className="inline-flex items-center gap-2 underline disabled:opacity-50">
              <RefreshCw className={`h-4 w-4 ${pageLoading ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </header>

        {pageError && <p className="mb-4 border-2 border-red-600 p-3 text-xs font-bold text-red-700 dark:text-red-300" role="alert">{pageError}</p>}
        {successMessage && <p className="mb-4 border border-emerald-600 p-3 text-xs font-bold text-emerald-800 dark:text-emerald-300" role="status">{successMessage}</p>}
        {pageLoading && <p className="py-8 text-center text-xs font-bold" role="status">Loading administration data…</p>}

        <section className="grid gap-5 lg:grid-cols-2">
          <article className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div className="flex items-center gap-2">
              <Train className="h-5 w-5 text-purple-700 dark:text-purple-300" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider">Set Purple Line status</h2>
            </div>
            <p className="mt-2 text-[11px] opacity-70">
              This status is administrator-submitted, not an official live feed. Only set it using information you have verified.
            </p>
            <form onSubmit={saveStatus} className="mt-4 space-y-3">
              <label className="block text-[10px] font-extrabold uppercase">
                Status
                <select
                  value={statusForm.status}
                  onChange={event => setStatusForm(form => ({ ...form, status: event.target.value }))}
                  className="mt-1 block w-full border-2 border-ink px-3 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                >
                  {stationStatusOptions.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-[10px] font-extrabold uppercase">
                Supporting details
                <textarea
                  rows={3}
                  maxLength={500}
                  value={statusForm.details}
                  onChange={event => setStatusForm(form => ({ ...form, details: event.target.value }))}
                  className="mt-1 block w-full border-2 border-ink p-3 text-xs font-medium normal-case dark:border-yell/40 dark:bg-night"
                  placeholder="Add context and where the information was verified."
                />
              </label>
              <button type="submit" disabled={statusBusy} className="bg-purple-800 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50">
                {statusBusy ? 'Saving…' : 'Publish administrator status'}
              </button>
            </form>
            <p className="mt-3 text-[10px] opacity-60">Current record last updated: {formatTime(dashboard?.status?.updatedAt)}</p>
          </article>

          <article className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-purple-700 dark:text-purple-300" />
              <h2 className="text-sm font-extrabold uppercase tracking-wider">Publish an announcement</h2>
            </div>
            <p className="mt-2 text-[11px] opacity-70">
              Announcements from this form are always labeled administrator-submitted; this does not post to BMRCL.
            </p>
            <form onSubmit={publishAnnouncement} className="mt-4 space-y-3">
              <label className="block text-[10px] font-extrabold uppercase">
                Title
                <input
                  required
                  maxLength={120}
                  value={announcementForm.title}
                  onChange={event => setAnnouncementForm(form => ({ ...form, title: event.target.value }))}
                  className="mt-1 block w-full border-2 border-ink px-3 py-2 text-xs font-medium normal-case dark:border-yell/40 dark:bg-night"
                />
              </label>
              <label className="block text-[10px] font-extrabold uppercase">
                Category
                <select
                  value={announcementForm.category}
                  onChange={event => setAnnouncementForm(form => ({ ...form, category: event.target.value }))}
                  className="mt-1 block w-full border-2 border-ink px-3 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                >
                  {announcementCategories.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-[10px] font-extrabold uppercase">
                Announcement
                <textarea
                  required
                  minLength={1}
                  maxLength={1200}
                  rows={3}
                  value={announcementForm.message}
                  onChange={event => setAnnouncementForm(form => ({ ...form, message: event.target.value }))}
                  className="mt-1 block w-full border-2 border-ink p-3 text-xs font-medium normal-case dark:border-yell/40 dark:bg-night"
                />
              </label>
              <label className="block text-[10px] font-extrabold uppercase">
                Affected stations (leave unselected for the whole line)
                <select
                  multiple
                  size={4}
                  value={announcementForm.affectedStations}
                  onChange={event => setAnnouncementForm(form => ({
                    ...form,
                    affectedStations: Array.from(event.target.selectedOptions, option => option.value)
                  }))}
                  className="mt-1 block w-full border-2 border-ink p-2 text-xs font-bold dark:border-yell/40 dark:bg-night"
                >
                  {(dashboard?.stations || []).map(station => <option value={station} key={station}>{station}</option>)}
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-[10px] font-extrabold uppercase">
                  Starts (optional)
                  <input type="datetime-local" value={announcementForm.startsAt} onChange={event => setAnnouncementForm(form => ({ ...form, startsAt: event.target.value }))} className="mt-1 block w-full border-2 border-ink px-2 py-2 text-xs dark:border-yell/40 dark:bg-night" />
                </label>
                <label className="text-[10px] font-extrabold uppercase">
                  Ends (optional)
                  <input type="datetime-local" value={announcementForm.endsAt} onChange={event => setAnnouncementForm(form => ({ ...form, endsAt: event.target.value }))} className="mt-1 block w-full border-2 border-ink px-2 py-2 text-xs dark:border-yell/40 dark:bg-night" />
                </label>
              </div>
              <button type="submit" disabled={announcementBusy} className="bg-purple-800 px-4 py-2.5 text-xs font-extrabold text-white disabled:opacity-50">
                {announcementBusy ? 'Publishing…' : 'Publish announcement'}
              </button>
            </form>
          </article>
        </section>

        <section className="mt-8 border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-purple-700 dark:text-purple-300" />
                <h2 className="text-sm font-extrabold uppercase tracking-wider">Community report moderation</h2>
              </div>
              <p className="mt-1 text-[11px] opacity-70">Approval makes a report public; verification is a separate admin action and never makes it an official BMRCL notice.</p>
            </div>
            <label className="text-[10px] font-extrabold uppercase">
              Show
              <select value={reportStatusFilter} onChange={event => setReportStatusFilter(event.target.value)} className="mt-1 block border-2 border-ink px-2 py-2 text-xs font-bold dark:border-yell/40 dark:bg-night">
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="removed">Removed</option>
                <option value="all">All reports</option>
              </select>
            </label>
          </div>
          {reports.length === 0 ? (
            <p className="mt-4 border border-dashed border-ink/25 p-5 text-center text-xs opacity-70 dark:border-yell/30">No reports in this moderation view.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {reports.map(report => (
                <li key={report.id} className="border border-ink/20 p-4 dark:border-yell/30">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-extrabold">{report.station} · {reportCategories[report.category]}</p>
                      <p className="mt-1 whitespace-pre-wrap text-xs">{report.details}</p>
                      <p className="mt-2 text-[10px] opacity-60">Submitted {formatTime(report.createdAt)} · {report.status}{report.isVerified ? ' · admin verified' : ' · unverified'}</p>
                      {report.moderationNote && <p className="mt-2 text-[11px]"><b>Moderation note:</b> {report.moderationNote}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {report.status !== 'approved' && report.status !== 'removed' && (
                        <button type="button" disabled={busyReportId === report.id} onClick={() => moderateReport(report.id, 'approve')} className="bg-emerald-700 px-3 py-2 text-[10px] font-extrabold text-white disabled:opacity-50">Approve</button>
                      )}
                      {report.status === 'approved' && !report.isVerified && (
                        <button type="button" disabled={busyReportId === report.id} onClick={() => moderateReport(report.id, 'verify')} className="inline-flex items-center gap-1 bg-blue-700 px-3 py-2 text-[10px] font-extrabold text-white disabled:opacity-50"><Check className="h-3 w-3" /> Verify</button>
                      )}
                      {report.status !== 'rejected' && report.status !== 'removed' && (
                        <button type="button" disabled={busyReportId === report.id} onClick={() => moderateReport(report.id, 'reject')} className="border border-red-600 px-3 py-2 text-[10px] font-extrabold text-red-700 dark:text-red-300 disabled:opacity-50">Reject</button>
                      )}
                      {report.status !== 'removed' && (
                        <button type="button" disabled={busyReportId === report.id} onClick={() => moderateReport(report.id, 'remove')} className="border border-ink/30 px-3 py-2 text-[10px] font-extrabold disabled:opacity-50 dark:border-yell/30">Remove</button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-8">
          <h2 className="text-sm font-extrabold uppercase tracking-wider">Administrator announcements</h2>
          {announcements.length === 0 ? (
            <p className="mt-3 border border-dashed border-ink/25 p-5 text-center text-xs opacity-70 dark:border-yell/30">No administrator announcements have been published.</p>
          ) : (
            <ul className="mt-3 grid gap-3 md:grid-cols-2">
              {announcements.map(announcement => (
                <li key={announcement.id} className="border border-ink/20 bg-white p-4 dark:border-yell/30 dark:bg-[#1c0c16]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-extrabold">{announcement.title}</p>
                      <p className="mt-1 text-[10px] uppercase opacity-70">{announcement.category.replace(/_/g, ' ')} · {announcement.status}</p>
                    </div>
                    {announcement.status === 'active' && (
                      <button type="button" onClick={() => cancelAnnouncement(announcement.id)} className="border border-red-600 px-2 py-1 text-[10px] font-extrabold text-red-700 dark:text-red-300">Cancel</button>
                    )}
                  </div>
                  <p className="mt-2 text-xs">{announcement.message}</p>
                  <p className="mt-2 text-[10px] opacity-60">Published {formatTime(announcement.createdAt)} · Source: administrator</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="mt-6 flex items-start gap-2 text-[10px] opacity-60">
          <CircleAlert className="h-4 w-4 shrink-0" />
          Admin updates are not official operator data. The official live feed and verified train timetable remain unavailable until an authorized source is integrated.
        </p>
      </div>
    </main>
  );
}
