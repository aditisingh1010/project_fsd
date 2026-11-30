import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Train, Car, Users, ArrowRight, X, ArrowLeftRight, LoaderCircle, Ticket, Bookmark, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';

function StationSelector({ label, value, stations, onChange }) {
  const [query, setQuery] = useState('');
  const matches = stations.filter(station => station.name.toLowerCase().includes(query.trim().toLowerCase()));
  const options = matches.some(station => station.name === value)
    ? matches
    : [...stations.filter(station => station.name === value), ...matches];

  return (
    <div>
      <label className="block text-[11px] font-extrabold uppercase mb-1">{label}</label>
      <input
        type="search"
        value={query}
        onChange={event => setQuery(event.target.value)}
        placeholder="Search stations"
        aria-label={`Search ${label.toLowerCase()} stations`}
        className="w-full text-xs py-2 px-2 mb-2"
      />
      <select
        value={value}
        onChange={event => onChange(event.target.value)}
        aria-label={label}
        className="w-full text-xs font-extrabold py-2 px-2"
      >
        {options.map(station => (
          <option key={station.name} value={station.name}>{station.name}</option>
        ))}
        {options.length === 0 && <option value={value}>{value}</option>}
      </select>
      {query && matches.length === 0 && (
        <p className="text-[11px] mt-1 text-red-700 dark:text-red-300">No stations match that search.</p>
      )}
    </div>
  );
}

export default function MetroFareCalculator({ isOpen, onClose, initialRoute = null }) {
  const { isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const [fromStation, setFromStation] = useState(() => initialRoute?.fromStation || 'Pattanagere');
  const [toStation, setToStation] = useState(() => initialRoute?.toStation || 'Nadaprabhu Kempegowda Stn (Majestic)');
  const [metroResult, setMetroResult] = useState(null);
  const [stations, setStations] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [metroError, setMetroError] = useState('');
  const [ticketType, setTicketType] = useState('token');
  const [ticketPassengerCount, setTicketPassengerCount] = useState(1);
  const [walletBalancePaise, setWalletBalancePaise] = useState(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [purchaseReview, setPurchaseReview] = useState(false);
  const [purchaseKey, setPurchaseKey] = useState('');
  const [purchaseBusy, setPurchaseBusy] = useState(false);
  const [ticketError, setTicketError] = useState('');
  const [savedRoutes, setSavedRoutes] = useState([]);
  const [storageMode, setStorageMode] = useState('');
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [saveBusy, setSaveBusy] = useState(false);

  // Auto split calculator
  const [autoDistance, setAutoDistance] = useState(3.5);
  const [autoPassengerCount, setAutoPassengerCount] = useState(3);
  const [autoResult, setAutoResult] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadRoute() {
      if (fromStation === toStation) {
        setIsLoading(false);
        setMetroResult(null);
        setMetroError('Origin and destination must be different stations.');
        return;
      }

      setIsLoading(true);
      setMetroError('');
      try {
        const data = await api.getMetroInfo(fromStation, toStation);
        if (!active) return;
        setStations(data.stations || []);
        setMetroResult(data.lookup || null);
      } catch (error) {
        if (active) {
          setMetroResult(null);
          setMetroError(error.message || 'Unable to calculate this route.');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    }
    if (isOpen) loadRoute();
    return () => {
      active = false;
    };
  }, [isOpen, fromStation, toStation]);

  useEffect(() => {
    let active = true;
    if (!isOpen || !isAuthenticated) {
      setWalletBalancePaise(null);
      setWalletLoading(false);
      return undefined;
    }

    setWalletLoading(true);
    api.getMetroWallet()
      .then(wallet => {
        if (active) setWalletBalancePaise(wallet.balancePaise);
      })
      .catch(error => {
        if (active) setTicketError(error.message || 'Unable to load Campus Scout Wallet.');
      })
      .finally(() => {
        if (active) setWalletLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, isAuthenticated, user?.id]);

  useEffect(() => {
    let active = true;
    if (!isOpen) return undefined;
    api.getAutoFare(autoDistance, autoPassengerCount)
      .then(result => {
        if (active) setAutoResult(result);
      })
      .catch(error => {
        if (active) setAutoResult(null);
        console.error('Auto fare calculation failed:', error);
      });
    return () => {
      active = false;
    };
  }, [isOpen, autoDistance, autoPassengerCount]);

  useEffect(() => {
    let active = true;
    if (!isOpen || !isAuthenticated) return undefined;
    Promise.resolve()
      .then(() => {
        if (!active) return undefined;
        setSavedRoutes([]);
        setSavedError('');
        setSavedLoading(true);
        return api.getSavedMetroRoutes();
      })
      .then(routes => {
        if (active && routes) {
          setSavedRoutes(routes.routes);
          setStorageMode(routes.storageMode);
        }
      })
      .catch(error => {
        if (active) setSavedError(error.message || 'Unable to load saved journeys.');
      })
      .finally(() => {
        if (active) setSavedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, isAuthenticated, user?.id]);

  const resetPurchaseReview = () => {
    setPurchaseReview(false);
    setPurchaseKey('');
    setTicketError('');
  };

  const changeFromStation = station => {
    resetPurchaseReview();
    setFromStation(station);
  };

  const changeToStation = station => {
    resetPurchaseReview();
    setToStation(station);
  };

  const beginPaymentReview = () => {
    setTicketError('');
    if (purchaseKey) {
      setPurchaseReview(true);
      return;
    }
    try {
      if (!window.crypto?.getRandomValues) {
        throw new Error('Secure browser randomness is required to create a ticket.');
      }
      const bytes = new Uint8Array(24);
      window.crypto.getRandomValues(bytes);
      setPurchaseKey(Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join(''));
      setPurchaseReview(true);
    } catch (error) {
      setTicketError(error.message);
    }
  };

  const confirmTicketPurchase = async () => {
    if (!purchaseKey || purchaseBusy) return;
    setPurchaseBusy(true);
    setTicketError('');
    try {
      const result = await api.purchaseMetroTicket({
        origin: fromStation,
        destination: toStation,
        passengerCount: ticketPassengerCount,
        fareType: ticketType
      }, purchaseKey);
      setWalletBalancePaise(result.walletBalancePaise);
      setPurchaseKey('');
      setPurchaseReview(false);
      onClose();
      navigate(`/tickets/${encodeURIComponent(result.ticket.ticketId)}`);
    } catch (error) {
      setTicketError(error.message || 'Ticket purchase failed. Check My Tickets before retrying.');
    } finally {
      setPurchaseBusy(false);
    }
  };

  const saveCurrentRoute = async () => {
    if (!metroResult || saveBusy) return;
    setSaveBusy(true);
    setSavedError('');
    setSaveMessage('');
    try {
      const saved = await api.saveMetroRoute(fromStation, toStation);
      setSavedRoutes(routes => [saved, ...routes]);
      setStorageMode(saved.storageMode);
      setSaveMessage(saved.storageMode === 'memory'
        ? 'Saved temporarily in local memory; it will be cleared when the backend restarts.'
        : 'Journey saved to your account.');
    } catch (error) {
      setSavedError(error.message || 'Unable to save this journey.');
    } finally {
      setSaveBusy(false);
    }
  };

  const removeSavedRoute = async (routeId) => {
    setSavedError('');
    setSaveMessage('');
    try {
      await api.deleteSavedMetroRoute(routeId);
      setSavedRoutes(routes => routes.filter(route => route.id !== routeId));
      setSaveMessage('Saved journey removed.');
    } catch (error) {
      setSavedError(error.message || 'Unable to remove this journey.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="transit-planner-title"
        className="w-full max-w-3xl glass-card p-6 relative max-h-[90vh] overflow-y-auto text-ink dark:text-[#fff8ea]"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 border-2 border-ink dark:border-yell/40"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <p className="sticker inline-block mb-3">MYSORE ROAD</p>
        <h3 id="transit-planner-title" className="poster text-4xl pr-10">Purple Line journey planner</h3>
        <p className="text-xs font-semibold mt-2 mb-6 opacity-80">
          Find your route, compare fares, and save journeys. Travel times are estimates, not live BMRCL timings.
        </p>

        <div className="p-4 border-2 border-ink dark:border-yell/40 mb-5 bg-paper dark:bg-night">
          <div className="flex items-center gap-2 mb-3">
            <Train className="w-4 h-4" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider">
              Namma Metro, Purple Line
            </h4>
          </div>

          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2 mb-4">
            <StationSelector key={`from-${fromStation}`} label="From" value={fromStation} stations={stations} onChange={changeFromStation} />
            <button
              type="button"
              onClick={() => {
                changeFromStation(toStation);
                changeToStation(fromStation);
              }}
              className="mb-1 h-10 w-10 flex items-center justify-center border-2 border-ink dark:border-yell/40 rounded-full bg-yell text-ink"
              aria-label="Swap stations"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>
            <StationSelector key={`to-${toStation}`} label="To" value={toStation} stations={stations} onChange={changeToStation} />
          </div>

          {isLoading && (
            <div className="p-3 border-2 border-ink dark:border-yell/40 flex items-center gap-2">
              <LoaderCircle className="w-4 h-4 animate-spin" />
              <span className="text-xs font-bold">Calculating route...</span>
            </div>
          )}

          {!isLoading && metroError && (
            <div className="p-3 border-2 border-red-600 text-red-700 dark:text-red-300 text-xs font-bold">
              {metroError}
            </div>
          )}

          {!isLoading && !metroError && metroResult && (
            <div className="space-y-4">
              <div className="p-3 border-2 border-ink dark:border-yell/40 flex items-center justify-between gap-3 bg-white dark:bg-[#1c0c16]">
                <div>
                  <p className="text-xs font-extrabold">
                    {metroResult.from} <ArrowRight className="w-3 h-3 inline mx-1" /> {metroResult.to}
                  </p>
                  <p className="text-xs mt-1 opacity-70">
                    {metroResult.distanceKm} km · {metroResult.stationCount} known station segments
                  </p>
                  <p className="text-xs mt-1 font-bold">{metroResult.estimatedTravelTime} estimated</p>
                  <p className="text-[10px] mt-1 opacity-70">{metroResult.durationNote}</p>
                </div>
              </div>

              <section aria-labelledby="metro-stops-heading" className="border-2 border-purple-700/40 bg-white dark:bg-[#1c0c16] p-3">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <h5 id="metro-stops-heading" className="text-xs font-extrabold uppercase">Journey stations</h5>
                  <span className="text-[10px] font-bold text-purple-800 dark:text-purple-300">
                    {metroResult.stations.length} recorded stops
                  </span>
                </div>
                <p className="text-[10px] mt-1 opacity-70">{metroResult.dataNote}</p>
                <ol className="flex items-start overflow-x-auto py-4" aria-label="Purple Line route diagram" tabIndex={0}>
                  {metroResult.stations.map((station, index) => {
                    const isOrigin = index === 0;
                    const isDestination = index === metroResult.stations.length - 1;
                    return (
                      <li key={station.name} className="flex shrink-0">
                        <div className="w-36">
                          <div className="flex items-center">
                            <span
                              className={`h-5 w-5 shrink-0 rounded-full border-4 ${
                                isOrigin || isDestination
                                  ? 'border-purple-800 bg-yell'
                                  : 'border-purple-700 bg-white dark:bg-night'
                              }`}
                              aria-hidden="true"
                            />
                            {index < metroResult.stations.length - 1 && (
                              <span className="h-1 w-[7.25rem] bg-purple-700" aria-hidden="true" />
                            )}
                          </div>
                          <p className="mt-2 text-[11px] leading-tight font-extrabold">{station.name}</p>
                          <p className="text-[10px] mt-1 text-purple-800 dark:text-purple-300 font-bold">
                            {isOrigin ? 'ORIGIN' : isDestination ? 'DESTINATION' : 'INTERMEDIATE'}
                          </p>
                          <div className="mt-2 flex gap-1">
                            <button
                              type="button"
                              onClick={() => changeFromStation(station.name)}
                              aria-label={`Set ${station.name} as origin`}
                              className="text-[9px] px-1.5 py-1 border border-ink dark:border-yell/40 font-bold"
                            >
                              From
                            </button>
                            <button
                              type="button"
                              onClick={() => changeToStation(station.name)}
                              aria-label={`Set ${station.name} as destination`}
                              className="text-[9px] px-1.5 py-1 border border-ink dark:border-yell/40 font-bold"
                            >
                              To
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>

              <section className="p-4 border-2 border-ink dark:border-yell/40">
                <div className="flex items-center gap-2 mb-3">
                  <Ticket className="w-4 h-4" />
                  <h5 className="text-xs font-extrabold uppercase tracking-wider">Fare comparison</h5>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                  {[
                    ['token', 'Token', metroResult.tokenFare],
                    ['smartcard', 'Smartcard / NCMC', metroResult.smartCardFare]
                  ].map(([value, label, fare]) => (
                    <button
                      type="button"
                      key={value}
                      onClick={() => {
                        resetPurchaseReview();
                        setTicketType(value);
                      }}
                      aria-pressed={ticketType === value}
                      className={`p-3 border-2 text-left ${ticketType === value
                        ? 'border-purple-700 bg-purple-50 dark:bg-purple-950/30'
                        : 'border-slate-300 dark:border-slate-700'}`}
                    >
                      <span className="block text-[11px] font-extrabold">{label} · each</span>
                      <span className="poster text-2xl">₹{fare}</span>
                      <span className="block text-[10px] mt-1">Group total: ₹{fare * ticketPassengerCount}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between gap-3 mb-3">
                  <span className="text-xs font-extrabold">Passengers</span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => {
                      resetPurchaseReview();
                      setTicketPassengerCount(count => Math.max(1, count - 1));
                    }} aria-label="Decrease passengers" className="h-8 w-8 border-2 border-ink dark:border-yell/40 font-extrabold">-</button>
                    <span className="w-6 text-center text-sm font-extrabold" aria-live="polite">{ticketPassengerCount}</span>
                    <button type="button" onClick={() => {
                      resetPurchaseReview();
                      setTicketPassengerCount(count => Math.min(6, count + 1));
                    }} aria-label="Increase passengers" className="h-8 w-8 border-2 border-ink dark:border-yell/40 font-extrabold">+</button>
                  </div>
                </div>
                {!isAuthenticated ? (
                  <p className="text-xs">
                    <Link to="/login" onClick={onClose} className="font-extrabold underline">Sign in</Link>
                    {' '}to buy a simulated ticket with your Campus Scout Wallet.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 mb-3 text-xs">
                      <span className="font-bold">Campus Scout Wallet</span>
                      <span className="font-extrabold" role="status">
                        {walletLoading ? 'Loading…' : walletBalancePaise === null
                          ? 'Balance unavailable'
                          : `₹${(walletBalancePaise / 100).toFixed(2)}`}
                      </span>
                    </div>
                    {!purchaseReview ? (
                      <button
                        type="button"
                        onClick={beginPaymentReview}
                        disabled={walletLoading || walletBalancePaise === null || isLoading}
                        className="w-full py-3 bg-purple-700 text-white font-extrabold text-xs uppercase tracking-wider disabled:opacity-50"
                      >
                        Review simulated purchase
                      </button>
                    ) : (
                      <div className="p-3 border-2 border-purple-700 bg-purple-50 dark:bg-purple-950/30">
                        <h6 className="text-xs font-extrabold uppercase">Confirm your ticket</h6>
                        <p className="mt-2 text-xs">{fromStation} → {toStation}</p>
                        <p className="text-xs">{ticketPassengerCount} passenger(s) · {ticketType}</p>
                        <p className="text-sm font-extrabold mt-1">
                          Estimated total: ₹{(ticketPassengerCount * (ticketType === 'token' ? metroResult.tokenFare : metroResult.smartCardFare)).toFixed(2)}
                        </p>
                        <p className="text-[10px] mt-2 opacity-75">
                          The server recalculates the fare before charging. This simulated ticket is not accepted at actual Namma Metro gates.
                        </p>
                        <div className="grid grid-cols-2 gap-2 mt-3">
                          <button
                            type="button"
                            onClick={() => setPurchaseReview(false)}
                            disabled={purchaseBusy}
                            className="py-2 border-2 border-ink dark:border-yell/40 text-xs font-extrabold disabled:opacity-50"
                          >
                            Back
                          </button>
                          <button
                            type="button"
                            onClick={confirmTicketPurchase}
                            disabled={purchaseBusy}
                            className="py-2 bg-purple-700 text-white text-xs font-extrabold disabled:opacity-50"
                          >
                            {purchaseBusy ? 'Processing…' : 'Confirm simulated payment'}
                          </button>
                        </div>
                      </div>
                    )}
                    <Link to="/tickets" onClick={onClose} className="block mt-3 text-xs font-extrabold underline">
                      View My Tickets
                    </Link>
                  </>
                )}
                {ticketError && (
                  <p className="mt-3 text-xs font-bold text-red-700 dark:text-red-300" role="alert">{ticketError}</p>
                )}
              </section>

              <section className="p-4 border-2 border-ink dark:border-yell/40">
                <div className="flex items-center gap-2 mb-3">
                  <Bookmark className="w-4 h-4" />
                  <h5 className="text-xs font-extrabold uppercase tracking-wider">Saved journeys</h5>
                </div>
                {!isAuthenticated ? (
                  <p className="text-xs">
                    <Link to="/login" onClick={onClose} className="font-extrabold underline">Sign in</Link>
                    {' '}to save journeys to your account.
                  </p>
                ) : (
                  <>
                    {storageMode === 'memory' && (
                      <p className="text-[11px] mb-3 opacity-75" role="note">
                        Local memory mode is active. Journeys will not survive a backend restart until MongoDB is configured.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={saveCurrentRoute}
                      disabled={saveBusy || savedRoutes.some(route => route.fromStation === fromStation && route.toStation === toStation)}
                      className="px-3 py-2 bg-yell text-ink text-xs font-extrabold disabled:opacity-50"
                    >
                      {saveBusy ? 'Saving…' : 'Save this journey'}
                    </button>
                    {savedLoading && <p className="text-xs mt-3" role="status">Loading your saved journeys…</p>}
                    {!savedLoading && savedRoutes.length === 0 && (
                      <p className="text-xs mt-3 opacity-70">No saved journeys yet.</p>
                    )}
                    {savedRoutes.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {savedRoutes.map(route => (
                          <li key={route.id} className="flex items-center justify-between gap-2 border border-ink/20 dark:border-yell/30 p-2">
                            <button
                              type="button"
                              className="text-left text-xs font-bold"
                              onClick={() => {
                                changeFromStation(route.fromStation);
                                changeToStation(route.toStation);
                              }}
                            >
                              {route.fromStation} → {route.toStation}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSavedRoute(route.id)}
                              aria-label={`Remove saved journey ${route.fromStation} to ${route.toStation}`}
                              className="p-2 text-red-700 dark:text-red-300"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
                {(savedError || saveMessage) && (
                  <p className={`mt-3 text-xs font-bold ${savedError ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`} role="status">
                    {savedError || saveMessage}
                  </p>
                )}
              </section>
            </div>
          )}
        </div>

        <div className="p-4 border-2 border-ink bg-[#1a1204] text-white mb-5">
          <div className="flex items-center gap-2 mb-3">
            <Car className="w-4 h-4 text-yell" />
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-yell">
              Auto meter, split the ride
            </h4>
          </div>
          <p className="text-[11px] mb-4 text-white/70">
            ₹30 for the first 2 km, then ₹15 each extra km. Rounded, then split.
          </p>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-[11px] font-extrabold uppercase mb-1">
                Distance {autoDistance} km
              </label>
              <input
                type="range"
                min="1"
                max="15"
                step="0.5"
                value={autoDistance}
                onChange={(e) => setAutoDistance(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
            </div>
            <div>
              <label className="flex items-center gap-1 text-[11px] font-extrabold uppercase mb-1">
                <Users className="w-3.5 h-3.5" /> {autoPassengerCount} students
              </label>
              <input
                type="range"
                min="1"
                max="4"
                value={autoPassengerCount}
                onChange={(e) => setAutoPassengerCount(Number(e.target.value))}
                className="w-full cursor-pointer"
              />
            </div>
          </div>

          {autoResult && (
            <div className="p-3 bg-yell text-ink flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold uppercase">Meter</p>
                <p className="poster text-4xl">₹{autoResult.totalAutoFare}</p>
                <p className="text-[11px] font-semibold mt-1">{autoResult.studentTip}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-extrabold uppercase">Each</p>
                <span className="poster text-5xl">₹{autoResult.perPersonCost}</span>
              </div>
            </div>
          )}
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 bg-yell text-ink font-extrabold text-xs uppercase tracking-wider"
        >
          Close
        </button>
      </div>
    </div>
  );
}
