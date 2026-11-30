import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowRight, BarChart3, Download, Route, Ticket } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import {
  buildMetroAnalyticsQuery,
  getMetroAnalyticsTrendBars,
  triggerCsvDownload,
  METRO_ANALYTICS_TIME_ZONE
} from '../utils/metroTravelAnalytics.js';

const formatCurrency = paise => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2
}).format((Number(paise) || 0) / 100);

const formatDateTime = value => new Intl.DateTimeFormat('en-IN', {
  timeZone: METRO_ANALYTICS_TIME_ZONE,
  dateStyle: 'medium',
  timeStyle: 'short'
}).format(new Date(value));

function formatMonth(value) {
  const date = new Date(`${value}-01T00:00:00.000+05:30`);
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: METRO_ANALYTICS_TIME_ZONE,
    month: 'short',
    year: '2-digit'
  }).format(date);
}

function formatWeek(value) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: METRO_ANALYTICS_TIME_ZONE,
    day: 'numeric',
    month: 'short'
  }).format(new Date(value));
}

function StatusBadge({ status }) {
  const style = status === 'redeemed'
    ? 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
    : status === 'expired'
      ? 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300';
  return (
    <span className={`inline-flex rounded-full px-2 py-1 text-[10px] font-extrabold uppercase ${style}`}>
      {status}
    </span>
  );
}

function MetricCard({ label, value, note, icon: Icon }) {
  return (
    <article className="border-2 border-ink bg-white p-4 shadow-sm dark:border-yell/40 dark:bg-[#1c0c16]">
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wide opacity-65">{label}</p>
        <Icon className="h-4 w-4 shrink-0 text-purple-700 dark:text-purple-300" aria-hidden="true" />
      </div>
      <p className="poster mt-3 text-2xl sm:text-3xl">{value}</p>
      <p className="mt-2 text-[10px] leading-relaxed opacity-65">{note}</p>
    </article>
  );
}

function TrendChart({ title, rows, valueKey, formatValue, formatLabel, emptyLabel }) {
  const bars = getMetroAnalyticsTrendBars(rows, valueKey);
  return (
    <section className="border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
      <h2 className="font-extrabold">{title}</h2>
      {bars.length === 0 ? (
        <p className="py-10 text-center text-xs opacity-60">{emptyLabel}</p>
      ) : (
        <div
          className="mt-5 grid auto-cols-[minmax(3.5rem,1fr)] grid-flow-col items-end gap-2 overflow-x-auto pb-2"
          role="img"
          aria-label={`${title}: ${bars.map(bar => `${formatLabel(bar.period)} ${formatValue(bar.value)}`).join(', ')}`}
        >
          {bars.map((bar, index) => (
            <div key={`${bar.period}-${index}`} className="min-w-14 text-center">
              <p className="mb-1 truncate text-[9px] font-bold" title={formatValue(bar.value)}>
                {formatValue(bar.value)}
              </p>
              <div className="flex h-36 items-end justify-center border-b border-ink/15 dark:border-yell/20">
                <div
                  className="w-7 rounded-t bg-purple-700 dark:bg-purple-400"
                  style={{ height: `${bar.value > 0 ? Math.max(bar.heightPercent, 4) : 0}%` }}
                />
              </div>
              <p className="mt-2 text-[9px] font-bold opacity-65">{formatLabel(bar.period)}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function RouteLabel({ route }) {
  if (!route) return <span className="opacity-60">No validated route yet</span>;
  return <span>{route.origin} <span aria-hidden="true">→</span> {route.destination}</span>;
}

export default function MetroTravelAnalytics() {
  const { isAuthenticated, loading: authLoading, user } = useAuth();
  const [draftFilters, setDraftFilters] = useState({ fromDate: '', toDate: '', route: '' });
  const [filters, setFilters] = useState({ fromDate: '', toDate: '', route: null, page: 1 });
  const [responseState, setResponseState] = useState({ key: '', data: null, error: '' });
  const [filterError, setFilterError] = useState('');
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [exportSuccess, setExportSuccess] = useState('');

  const query = useMemo(() => buildMetroAnalyticsQuery(filters), [filters]);
  const requestKey = `${user?.id || ''}:${query}`;

  useEffect(() => {
    if (authLoading || !isAuthenticated) return undefined;
    let active = true;
    api.getMetroTravelAnalytics(filters)
      .then(data => {
        if (active) setResponseState({ key: requestKey, data, error: '' });
      })
      .catch(error => {
        if (active) {
          setResponseState({
            key: requestKey,
            data: null,
            error: error.message || 'Unable to load your metro travel analytics.'
          });
        }
      });
    return () => {
      active = false;
    };
  }, [authLoading, filters, isAuthenticated, requestKey]);

  const hasCurrentResponse = responseState.key === requestKey;
  const loading = authLoading || (isAuthenticated && !hasCurrentResponse);
  const error = hasCurrentResponse ? responseState.error : '';
  const data = hasCurrentResponse ? responseState.data : null;
  const summary = data?.summary || {};
  const monthlySummary = data?.monthlySummary || {};
  const fareComparison = data?.fareComparison || {};
  const history = data?.history || { records: [], page: 1, totalRecords: 0, totalPages: 0 };
  const routeOptions = data?.routeOptions || [];

  const handleApplyFilters = event => {
    event.preventDefault();
    if (draftFilters.fromDate && draftFilters.toDate && draftFilters.fromDate > draftFilters.toDate) {
      setFilterError('The start date must be on or before the end date.');
      return;
    }
    let route = null;
    if (draftFilters.route) {
      try {
        const [origin, destination] = JSON.parse(draftFilters.route);
        route = { origin, destination };
      } catch {
        setFilterError('Choose a valid journey route.');
        return;
      }
    }
    setFilterError('');
    setFilters({
      fromDate: draftFilters.fromDate,
      toDate: draftFilters.toDate,
      route,
      page: 1
    });
  };

  const clearFilters = () => {
    setDraftFilters({ fromDate: '', toDate: '', route: '' });
    setFilters({ fromDate: '', toDate: '', route: null, page: 1 });
    setFilterError('');
  };

  const handleExport = async () => {
    setExporting(true);
    setExportError('');
    setExportSuccess('');
    try {
      const blob = await api.exportMetroTravelHistory(filters);
      triggerCsvDownload(blob, 'metro-travel-history.csv');
      setExportSuccess('Your filtered ticket purchase history was downloaded as CSV.');
    } catch (requestError) {
      setExportError(requestError.message || 'Unable to export your metro travel history.');
    } finally {
      setExporting(false);
    }
  };

  const changePage = page => setFilters(current => ({ ...current, page }));
  const monthlySpendRows = data?.trends?.monthlySpend || [];
  const weeklySpendRows = data?.trends?.weeklySpend || [];
  const weeklyTravelRows = data?.trends?.weeklyTravel || [];

  return (
    <main className="min-h-screen bg-paper px-4 pb-12 pt-6 text-ink dark:bg-night dark:text-[#fff8ea]">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7 flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-4 dark:border-yell/40">
          <Link to="/" className="font-extrabold">Campus Scout</Link>
          <nav className="flex items-center gap-4 text-xs font-extrabold">
            <Link to="/tickets" className="underline">My Tickets</Link>
            <Link to="/" className="underline">Plan a metro journey</Link>
          </nav>
        </header>

        {!isAuthenticated && !authLoading ? (
          <section className="mx-auto max-w-lg border-2 border-ink p-7 text-center dark:border-yell/40">
            <BarChart3 className="mx-auto mb-3 h-8 w-8" aria-hidden="true" />
            <h1 className="poster text-2xl">Sign in to view your travel analytics</h1>
            <p className="mt-2 text-sm opacity-70">Your ticket history and wallet expenditure are private to your account.</p>
            <Link to="/login" className="mt-4 inline-block bg-yell px-5 py-3 text-xs font-extrabold text-ink">Sign in</Link>
          </section>
        ) : loading ? (
          <p className="py-16 text-center text-sm font-bold" role="status">Loading your metro travel analytics…</p>
        ) : error ? (
          <section className="border-2 border-red-600 p-6 text-center text-sm font-bold text-red-700 dark:text-red-300" role="alert">
            {error}
          </section>
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-purple-700 dark:text-purple-300">Personal dashboard</p>
                <h1 className="poster mt-1 text-4xl sm:text-5xl">Metro travel & analytics</h1>
                <p className="mt-2 max-w-3xl text-xs leading-relaxed opacity-70">
                  Spending reflects successful Campus Scout wallet ticket purchases. Journey counts and distance include only tickets validated in Campus Scout’s simulated verifier—not BMRCL gate data.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExport}
                disabled={exporting || history.totalRecords === 0}
                className="inline-flex items-center gap-2 border-2 border-ink bg-yell px-4 py-3 text-xs font-extrabold text-ink disabled:cursor-not-allowed disabled:opacity-50 dark:border-yell/40"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                {exporting ? 'Preparing CSV…' : 'Export filtered CSV'}
              </button>
            </div>

            {(exportError || exportSuccess) && (
              <p className={`mb-4 text-xs font-bold ${exportError ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`} role={exportError ? 'alert' : 'status'}>
                {exportError || exportSuccess}
              </p>
            )}

            <form onSubmit={handleApplyFilters} className="mb-6 grid gap-3 border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16] sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr_auto_auto] lg:items-end">
              <label className="text-[11px] font-extrabold">
                From (IST)
                <input
                  type="date"
                  value={draftFilters.fromDate}
                  onChange={event => setDraftFilters(current => ({ ...current, fromDate: event.target.value }))}
                  className="mt-1 block w-full border border-ink/30 bg-transparent p-2 text-xs dark:border-yell/30"
                />
              </label>
              <label className="text-[11px] font-extrabold">
                To (IST)
                <input
                  type="date"
                  value={draftFilters.toDate}
                  onChange={event => setDraftFilters(current => ({ ...current, toDate: event.target.value }))}
                  className="mt-1 block w-full border border-ink/30 bg-transparent p-2 text-xs dark:border-yell/30"
                />
              </label>
              <label className="text-[11px] font-extrabold">
                Route
                <select
                  value={draftFilters.route}
                  onChange={event => setDraftFilters(current => ({ ...current, route: event.target.value }))}
                  className="mt-1 block w-full border border-ink/30 bg-transparent p-2 text-xs dark:border-yell/30"
                >
                  <option value="">All routes</option>
                  {routeOptions.map(route => {
                    const value = JSON.stringify([route.origin, route.destination]);
                    return (
                      <option key={value} value={value}>
                        {route.origin} → {route.destination}
                      </option>
                    );
                  })}
                </select>
              </label>
              <button type="submit" className="border-2 border-ink bg-ink px-4 py-2.5 text-xs font-extrabold text-white dark:border-yell/40 dark:bg-yell dark:text-ink">
                Apply filters
              </button>
              <button type="button" onClick={clearFilters} className="border-2 border-ink px-4 py-2.5 text-xs font-extrabold dark:border-yell/40">
                Clear
              </button>
              {filterError && <p className="text-xs font-bold text-red-700 dark:text-red-300 sm:col-span-2 lg:col-span-5" role="alert">{filterError}</p>}
              <p className="text-[10px] opacity-60 sm:col-span-2 lg:col-span-5">Date filtering uses ticket purchase time in Asia/Kolkata (IST).</p>
            </form>

            {data && (
              <p className="mb-4 text-[10px] opacity-60">
                Showing {history.totalRecords} ticket purchase{history.totalRecords === 1 ? '' : 's'} matching these filters.
              </p>
            )}

            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label="Travel summary">
              <MetricCard
                label="Trips this month"
                value={monthlySummary.validatedJourneyCount || 0}
                note={`${monthlySummary.month || 'Current month'} · ${summary.validatedJourneyCount || 0} validated in selected period`}
                icon={Activity}
              />
              <MetricCard
                label="Total expenditure"
                value={formatCurrency(summary.actualSpendPaise)}
                note={`${monthlySummary.purchaseCount || 0} matching purchases this month · ${formatCurrency(monthlySummary.actualSpendPaise)} spent this month`}
                icon={Ticket}
              />
              <MetricCard
                label="Validated passengers"
                value={summary.validatedPassengerCount || 0}
                note={`${summary.purchasedPassengers || 0} passengers included across purchased tickets`}
                icon={Activity}
              />
              <MetricCard
                label="Estimated distance"
                value={`${Number(summary.distanceKm || 0).toFixed(1)} km`}
                note="Redeemed routes only; based on recorded Purple Line fare data"
                icon={Route}
              />
              <MetricCard
                label="Potential savings"
                value={formatCurrency(summary.estimatedPotentialSavingsPaise)}
                note="Hypothetical smartcard comparison for token purchases; not a refund"
                icon={BarChart3}
              />
            </section>

            <section className="mt-6 grid gap-3 lg:grid-cols-3">
              <TrendChart
                title="Monthly ticket expenditure"
                rows={monthlySpendRows}
                valueKey="spendPaise"
                formatValue={formatCurrency}
                formatLabel={formatMonth}
                emptyLabel="No purchase spending in this date range."
              />
              <TrendChart
                title="Weekly ticket expenditure"
                rows={weeklySpendRows}
                valueKey="spendPaise"
                formatValue={formatCurrency}
                formatLabel={formatWeek}
                emptyLabel="No purchase spending in this date range."
              />
              <TrendChart
                title="Weekly validated journeys"
                rows={weeklyTravelRows}
                valueKey="journeys"
                formatValue={value => `${value} journey${value === 1 ? '' : 's'}`}
                formatLabel={formatWeek}
                emptyLabel="No validated journeys in this date range."
              />
            </section>

            <section className="mt-6 grid gap-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
              <article className="border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
                <h2 className="font-extrabold">Token vs smartcard comparison</h2>
                <p className="mt-1 text-[10px] leading-relaxed opacity-65">{fareComparison.assumptions}</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="border border-ink/15 p-3 dark:border-yell/20">
                    <p className="text-[10px] font-bold uppercase opacity-60">Actual token purchases</p>
                    <p className="poster mt-1 text-xl">{formatCurrency(fareComparison.actualTokenSpendPaise)}</p>
                  </div>
                  <div className="border border-ink/15 p-3 dark:border-yell/20">
                    <p className="text-[10px] font-bold uppercase opacity-60">Actual smartcard purchases</p>
                    <p className="poster mt-1 text-xl">{formatCurrency(fareComparison.actualSmartcardSpendPaise)}</p>
                  </div>
                  <div className="border border-ink/15 p-3 dark:border-yell/20">
                    <p className="text-[10px] font-bold uppercase opacity-60">Estimated if all used token fare</p>
                    <p className="poster mt-1 text-xl">{formatCurrency(fareComparison.estimatedTokenSpendPaise)}</p>
                  </div>
                  <div className="border border-ink/15 p-3 dark:border-yell/20">
                    <p className="text-[10px] font-bold uppercase opacity-60">Estimated if all used smartcard fare</p>
                    <p className="poster mt-1 text-xl">{formatCurrency(fareComparison.estimatedSmartcardSpendPaise)}</p>
                  </div>
                </div>
                <p className="mt-3 text-[10px] opacity-60">
                  Trip-pass comparison unavailable: {fareComparison.tripPass?.note || 'No verified trip-pass pricing is configured.'}
                </p>
              </article>
              <article className="border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
                <h2 className="font-extrabold">Frequently travelled routes</h2>
                {data?.frequentRoutes?.length ? (
                  <ol className="mt-3 space-y-3">
                    {data.frequentRoutes.map((route, index) => (
                      <li key={`${route.origin}-${route.destination}`} className="flex items-start justify-between gap-3 border-t border-ink/10 pt-3 first:border-0 first:pt-0 dark:border-yell/15">
                        <div>
                          {index === 0 && <p className="mb-1 text-[9px] font-extrabold uppercase tracking-wide text-purple-700 dark:text-purple-300">Most-used route</p>}
                          <p className="text-sm font-extrabold"><RouteLabel route={route} /></p>
                          <p className="mt-1 text-[10px] opacity-60">{route.journeys} validated journey{route.journeys === 1 ? '' : 's'} · {route.passengers} passengers</p>
                        </div>
                        <p className="shrink-0 text-xs font-bold">{Number(route.distanceKm || 0).toFixed(1)} km</p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="mt-3 text-xs opacity-65">Routes appear after tickets are validated in Campus Scout.</p>
                )}
              </article>
            </section>

            <section className="mt-6 border-2 border-ink bg-white dark:border-yell/40 dark:bg-[#1c0c16]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink/15 p-4 dark:border-yell/20">
                <div>
                  <h2 className="font-extrabold">Ticket purchase history</h2>
                  <p className="mt-1 text-[10px] opacity-60">All successful paid tickets are included in expenditure; status identifies simulated validation.</p>
                </div>
                {history.totalRecords > 0 && (
                  <p className="text-[10px] font-bold opacity-65">
                    Page {history.page} of {history.totalPages}
                  </p>
                )}
              </div>
              {history.records.length === 0 ? (
                <div className="p-10 text-center">
                  <Ticket className="mx-auto mb-3 h-8 w-8 opacity-50" aria-hidden="true" />
                  <p className="font-extrabold">No ticket history for these filters.</p>
                  <p className="mt-2 text-xs opacity-65">Successful Campus Scout ticket purchases will appear here. No sample statistics are shown.</p>
                  <Link to="/" className="mt-4 inline-block bg-yell px-4 py-2 text-xs font-extrabold text-ink">Plan a metro journey</Link>
                </div>
              ) : (
                <ul className="divide-y divide-ink/10 dark:divide-yell/15">
                  {history.records.map(ticket => (
                    <li key={ticket.ticketId} className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                      <div>
                        <Link to={`/tickets/${encodeURIComponent(ticket.ticketId)}`} className="text-sm font-extrabold underline">
                          {ticket.origin} <span aria-hidden="true">→</span> {ticket.destination}
                        </Link>
                        <p className="mt-1 text-[10px] opacity-60">
                          {ticket.ticketId} · {ticket.passengerCount} passenger{ticket.passengerCount === 1 ? '' : 's'} · {ticket.fareType} · Purchased {formatDateTime(ticket.purchasedAt)}
                        </p>
                        <p className="mt-1 text-[10px] opacity-60">
                          {ticket.distanceKm === null ? 'Route distance unavailable' : `${ticket.distanceKm.toFixed(1)} km estimated route distance`}
                          {ticket.redeemedAt ? ` · Validated ${formatDateTime(ticket.redeemedAt)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center justify-between gap-4 sm:justify-end">
                        <span className="font-extrabold">{formatCurrency(ticket.totalFarePaise)}</span>
                        <StatusBadge status={ticket.status} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {history.totalPages > 1 && (
                <div className="flex items-center justify-between border-t border-ink/15 p-4 dark:border-yell/20">
                  <button
                    type="button"
                    onClick={() => changePage(history.page - 1)}
                    disabled={history.page <= 1}
                    className="inline-flex items-center gap-1 text-xs font-extrabold disabled:opacity-40"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => changePage(history.page + 1)}
                    disabled={history.page >= history.totalPages}
                    className="inline-flex items-center gap-1 text-xs font-extrabold disabled:opacity-40"
                  >
                    Next <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </section>

            <p className="mt-4 text-[10px] leading-relaxed opacity-55">
              Route distances are estimates from Campus Scout’s existing Purple Line station-distance dataset, not GPS tracking. The dataset includes only recorded stations. Trip-pass prices are omitted because no verified pass pricing rules are configured.
            </p>
          </>
        )}
      </div>
    </main>
  );
}
