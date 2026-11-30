import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

function CameraScanner({ onScan }) {
  const onScanRef = useRef(onScan);
  const [scannerError, setScannerError] = useState('');

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    let scanner;
    let handled = false;
    let disposed = false;
    import('html5-qrcode')
      .then(({ Html5QrcodeScanner }) => {
        if (disposed) return;
        try {
          scanner = new Html5QrcodeScanner('metro-ticket-qr-reader', {
            fps: 8,
            qrbox: { width: 240, height: 240 },
            rememberLastUsedCamera: true
          }, false);
          scanner.render(decodedText => {
            if (handled) return;
            handled = true;
            onScanRef.current(decodedText);
            const activeScanner = scanner;
            scanner = null;
            activeScanner.clear().catch(error => {
              console.error('Unable to stop metro ticket QR scanner:', error);
            });
          }, () => {});
        } catch (error) {
          setScannerError(error.message || 'Unable to start the QR scanner.');
        }
      })
      .catch(error => {
        if (!disposed) setScannerError(error.message || 'Unable to load the QR scanner.');
      });

    return () => {
      disposed = true;
      if (scanner) {
        scanner.clear().catch(error => {
          console.error('Unable to stop metro ticket QR scanner:', error);
        });
      }
    };
  }, []);

  return (
    <div>
      <div id="metro-ticket-qr-reader" className="w-full overflow-hidden" />
      {scannerError && <p className="mt-2 text-xs font-bold text-red-700 dark:text-red-300" role="alert">{scannerError}</p>}
      <p className="mt-2 text-[11px] opacity-70">Camera access requires HTTPS or localhost. You can also paste the QR contents below.</p>
    </div>
  );
}

export default function MetroTicketVerification() {
  const { isAuthenticated, user, loading: authLoading } = useAuth();
  const [qrPayload, setQrPayload] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const validateTicket = useCallback(async payload => {
    if (!payload || busy) return;
    setQrPayload(payload);
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const validation = await api.validateMetroTicket(payload);
      setResult(validation);
    } catch (validationError) {
      setError(validationError.message || 'Ticket validation failed.');
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const isAdmin = user?.role === 'admin';

  return (
    <main className="min-h-screen bg-paper px-4 pb-12 pt-8 text-ink dark:bg-night dark:text-[#fff8ea]">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8 flex items-center justify-between gap-4 border-b-2 border-ink pb-4 dark:border-yell/40">
          <Link to="/" className="font-extrabold">Campus Scout</Link>
          <Link to="/tickets" className="text-xs font-extrabold underline">My Tickets</Link>
        </header>

        {authLoading ? (
          <p className="py-16 text-center text-sm font-bold" role="status">Checking access…</p>
        ) : !isAuthenticated ? (
          <section className="border-2 border-ink p-6 text-center dark:border-yell/40">
            <h1 className="poster text-2xl">Sign in to verify tickets</h1>
            <Link to="/login" className="mt-4 inline-block bg-yell px-5 py-3 text-xs font-extrabold text-ink">Sign in</Link>
          </section>
        ) : !isAdmin ? (
          <section className="border-2 border-red-600 p-6 text-center text-sm font-bold text-red-700 dark:text-red-300" role="alert">
            Ticket verification is restricted to Campus Scout administrators.
          </section>
        ) : (
          <section className="border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-purple-700 dark:text-purple-300">Administrator tool</p>
            <h1 className="poster mt-1 text-3xl">Verify Metro Ticket</h1>
            <p className="mt-2 text-xs opacity-70">Scanning consumes the QR once. Redeemed or expired tickets cannot be used again.</p>

            <div className="mt-5 grid gap-6 md:grid-cols-2">
              <CameraScanner onScan={validateTicket} />
              <form
                onSubmit={event => {
                  event.preventDefault();
                  validateTicket(qrPayload.trim());
                }}
              >
                <label htmlFor="ticket-qr-payload" className="block text-xs font-extrabold">Or enter QR contents manually</label>
                <textarea
                  id="ticket-qr-payload"
                  value={qrPayload}
                  onChange={event => setQrPayload(event.target.value)}
                  rows={7}
                  maxLength={4096}
                  className="mt-2 w-full border-2 border-ink p-3 font-mono text-xs dark:border-yell/40 dark:bg-night"
                  placeholder="Paste the complete QR token"
                />
                <button
                  type="submit"
                  disabled={busy || !qrPayload.trim()}
                  className="mt-3 w-full bg-purple-800 py-3 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {busy ? 'Validating…' : 'Validate and redeem ticket'}
                </button>
              </form>
            </div>

            {error && <p className="mt-5 border-2 border-red-600 p-3 text-sm font-bold text-red-700 dark:text-red-300" role="alert">{error}</p>}
            {result && (
              <div className="mt-5 border-2 border-emerald-600 bg-emerald-50 p-4 dark:bg-emerald-950/30" role="status">
                <p className="text-xs font-extrabold uppercase text-emerald-800 dark:text-emerald-300">Ticket validated and redeemed</p>
                <p className="mt-2 text-sm font-extrabold">{result.origin} → {result.destination}</p>
                <p className="mt-1 text-xs">{result.ticketId} · {result.passengerCount} passenger(s)</p>
                <p className="mt-1 text-xs">Redeemed {new Date(result.redeemedAt).toLocaleString('en-IN')}</p>
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
