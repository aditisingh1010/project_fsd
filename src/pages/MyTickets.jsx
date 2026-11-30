import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { ArrowLeft, Ticket } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

const formatCurrency = paise => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR'
}).format(paise / 100);

const formatDate = value => new Date(value).toLocaleString('en-IN', {
  dateStyle: 'medium',
  timeStyle: 'short'
});

function StatusBadge({ status }) {
  const styles = {
    active: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    redeemed: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    expired: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
  };
  return (
    <span className={`inline-flex px-2 py-1 text-[10px] font-extrabold uppercase ${styles[status] || styles.expired}`}>
      {status}
    </span>
  );
}

function TicketDetails({ ticket }) {
  return (
    <article className="w-full max-w-2xl overflow-hidden border-2 border-ink bg-white text-ink shadow-xl dark:border-yell/40 dark:bg-[#1c0c16] dark:text-[#fff8ea]">
      <div className="bg-purple-800 p-5 text-white">
        <p className="text-[11px] font-extrabold uppercase tracking-[0.2em]">Campus Scout · Simulated Metro Ticket</p>
        <div className="mt-3 flex items-start justify-between gap-3">
          <div>
            <h1 className="poster text-2xl sm:text-3xl">{ticket.origin}</h1>
            <p className="mt-1 text-sm font-bold">to {ticket.destination}</p>
          </div>
          <StatusBadge status={ticket.status} />
        </div>
      </div>

      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto]">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 text-xs">
          <div>
            <dt className="opacity-60">Ticket ID</dt>
            <dd className="mt-1 break-all font-mono font-bold">{ticket.ticketId}</dd>
          </div>
          <div>
            <dt className="opacity-60">Passengers</dt>
            <dd className="mt-1 font-extrabold">{ticket.passengerCount}</dd>
          </div>
          <div>
            <dt className="opacity-60">Fare type</dt>
            <dd className="mt-1 font-extrabold capitalize">{ticket.fareType}</dd>
          </div>
          <div>
            <dt className="opacity-60">Total paid</dt>
            <dd className="mt-1 font-extrabold">{formatCurrency(ticket.totalFarePaise)}</dd>
          </div>
          <div>
            <dt className="opacity-60">Purchased</dt>
            <dd className="mt-1 font-bold">{formatDate(ticket.purchasedAt)}</dd>
          </div>
          <div>
            <dt className="opacity-60">Expires</dt>
            <dd className="mt-1 font-bold">{formatDate(ticket.expiresAt)}</dd>
          </div>
          {ticket.redeemedAt && (
            <div className="col-span-2">
              <dt className="opacity-60">Redeemed</dt>
              <dd className="mt-1 font-bold">{formatDate(ticket.redeemedAt)}</dd>
            </div>
          )}
        </dl>

        <div className="flex flex-col items-center justify-start">
          {ticket.status === 'active' && ticket.qrPayload ? (
            <>
              <div className="bg-white p-2">
                <QRCodeSVG value={ticket.qrPayload} size={176} level="M" includeMargin />
              </div>
              <p className="mt-2 text-center text-[10px] font-bold">Show this QR to the authorized Campus Scout verifier.</p>
            </>
          ) : (
            <div className="flex h-44 w-44 items-center justify-center border border-ink/20 p-5 text-center text-xs opacity-70 dark:border-yell/30">
              QR unavailable for {ticket.status} tickets.
            </div>
          )}
        </div>
      </div>

      <p className="border-t border-ink/15 bg-amber-50 p-4 text-[11px] text-amber-950 dark:border-yell/20 dark:bg-amber-950/30 dark:text-amber-100">
        Demonstration only. This Campus Scout ticket is not issued by BMRCL and is not accepted at actual Namma Metro gates.
      </p>
    </article>
  );
}

export default function MyTickets() {
  const { ticketId } = useParams();
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [responseState, setResponseState] = useState({ key: '', tickets: [], ticket: null, error: '' });
  const requestKey = `${user?.id || ''}:${ticketId || 'list'}`;

  useEffect(() => {
    let active = true;
    if (authLoading || !isAuthenticated) return undefined;
    const request = ticketId
      ? api.getMetroTicket(ticketId).then(result => ({ ticket: result }))
      : api.getMetroTickets().then(result => ({ tickets: result }));

    request
      .then(result => {
        if (!active) return;
        setResponseState({
          key: requestKey,
          ticket: result.ticket || null,
          tickets: result.tickets || [],
          error: ''
        });
      })
      .catch(requestError => {
        if (active) {
          setResponseState({
            key: requestKey,
            ticket: null,
            tickets: [],
            error: requestError.message || 'Unable to load your tickets.'
          });
        }
      });

    return () => {
      active = false;
    };
  }, [ticketId, isAuthenticated, authLoading, requestKey]);

  const hasCurrentResponse = responseState.key === requestKey;
  const loading = authLoading || (isAuthenticated && !hasCurrentResponse);
  const error = hasCurrentResponse ? responseState.error : '';
  const ticket = hasCurrentResponse ? responseState.ticket : null;
  const tickets = hasCurrentResponse ? responseState.tickets : [];

  return (
    <main className="min-h-screen bg-paper px-4 pb-12 pt-8 text-ink dark:bg-night dark:text-[#fff8ea]">
      <div className="mx-auto max-w-5xl">
        <header className="mb-8 flex items-center justify-between gap-4 border-b-2 border-ink pb-4 dark:border-yell/40">
          <Link to="/" className="font-extrabold">Campus Scout</Link>
          <nav className="flex items-center gap-4 text-xs font-extrabold">
            <Link to="/tickets" className="underline">My Tickets</Link>
            <Link to="/metro-analytics" className="underline">Travel analytics</Link>
          </nav>
        </header>

        {!isAuthenticated && !authLoading ? (
          <section className="mx-auto max-w-lg border-2 border-ink p-6 text-center dark:border-yell/40">
            <Ticket className="mx-auto mb-3 h-8 w-8" />
            <h1 className="poster text-2xl">Sign in to view your tickets</h1>
            <Link to="/login" className="mt-4 inline-block bg-yell px-5 py-3 text-xs font-extrabold text-ink">Sign in</Link>
          </section>
        ) : loading ? (
          <p className="py-16 text-center text-sm font-bold" role="status">Loading your tickets…</p>
        ) : error ? (
          <section className="mx-auto max-w-lg border-2 border-red-600 p-6 text-center text-sm font-bold text-red-700 dark:text-red-300" role="alert">
            {error}
          </section>
        ) : ticketId ? (
          <section className="flex flex-col items-center">
            <Link to="/tickets" className="mb-4 inline-flex items-center gap-2 self-start text-xs font-extrabold underline">
              <ArrowLeft className="h-4 w-4" /> All tickets
            </Link>
            {ticket && <TicketDetails ticket={ticket} />}
          </section>
        ) : (
          <section>
            <div className="mb-6">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-purple-700 dark:text-purple-300">Campus Scout Wallet</p>
              <h1 className="poster mt-1 text-4xl">My Tickets</h1>
            </div>
            {tickets.length === 0 ? (
              <div className="border-2 border-dashed border-ink/30 p-10 text-center dark:border-yell/30">
                <Ticket className="mx-auto mb-3 h-8 w-8 opacity-60" />
                <p className="font-extrabold">No tickets yet.</p>
                <Link to="/" className="mt-3 inline-block text-xs font-extrabold underline">Plan a metro journey</Link>
              </div>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {tickets.map(item => (
                  <li key={item.ticketId}>
                    <Link
                      to={`/tickets/${encodeURIComponent(item.ticketId)}`}
                      className="block border-2 border-ink p-4 transition hover:-translate-y-0.5 dark:border-yell/40"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-extrabold">{item.origin} → {item.destination}</p>
                          <p className="mt-1 text-[11px] opacity-70">{item.ticketId}</p>
                        </div>
                        <StatusBadge status={item.status} />
                      </div>
                      <div className="mt-4 flex justify-between text-xs">
                        <span>{item.passengerCount} passenger(s) · {item.fareType}</span>
                        <span className="font-extrabold">{formatCurrency(item.totalFarePaise)}</span>
                      </div>
                      <p className="mt-2 text-[10px] opacity-60">Purchased {formatDate(item.purchasedAt)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
