import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Search, Compass, Train, ShieldAlert, PlusCircle, RotateCcw, Map as MapIcon, LayoutGrid, ArrowRight } from 'lucide-react';
import Header from '../components/Header.jsx';
import Footer from '../components/Footer.jsx';
import ListingCard from '../components/ListingCard.jsx';
import ListingDetailModal from '../components/ListingDetailModal.jsx';
import CampusMap from '../components/CampusMap.jsx';
import WeatherWidget from '../components/WeatherWidget.jsx';
import MetroFareCalculator from '../components/MetroFareCalculator.jsx';
import ScamLedgerModal from '../components/ScamLedgerModal.jsx';
import SubmitListingModal from '../components/SubmitListingModal.jsx';
import FeaturedPlaces from '../components/FeaturedPlaces.jsx';
import StudentCommuteHub from '../components/StudentCommuteHub.jsx';
import { api } from '../services/api.js';
import { filterAndSortListings, getSupportedCategoryOptions } from '../utils/homeDiscovery.js';

export default function Home() {
  const [allListings, setAllListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listingError, setListingError] = useState('');
  const [listingRefreshKey, setListingRefreshKey] = useState(0);
  const [selectedListing, setSelectedListing] = useState(null);
  
  // Modals state
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);
  const [isTransitOpen, setIsTransitOpen] = useState(false);
  const [isScamsOpen, setIsScamsOpen] = useState(false);
  const [isSubmitOpen, setIsSubmitOpen] = useState(false);
  const [viewMode, setViewMode] = useState('grid'); // 'grid' | 'map' | 'both'
  const [plannerInitialRoute, setPlannerInitialRoute] = useState(null);

  const [weatherData, setWeatherData] = useState(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [weatherError, setWeatherError] = useState('');

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedArea, setSelectedArea] = useState('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState('featured');

  const fetchListings = () => {
    setListingError('');
    setLoading(true);
    setListingRefreshKey(key => key + 1);
  };

  useEffect(() => {
    let active = true;
    async function loadListings() {
      try {
        const data = await api.getListings();
        if (active) setAllListings(Array.isArray(data) ? data : []);
      } catch (error) {
        if (active) {
          setAllListings([]);
          setListingError(error.message || 'Unable to load Campus Scout listings.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadListings();
    return () => {
      active = false;
    };
  }, [listingRefreshKey]);

  useEffect(() => {
    let active = true;
    async function loadWeather() {
      try {
        const data = await api.getWeather();
        if (active) setWeatherData(data);
      } catch (error) {
        if (active) setWeatherError(error.message || 'Weather information is unavailable.');
      } finally {
        if (active) setWeatherLoading(false);
      }
    }
    loadWeather();
    return () => {
      active = false;
    };
  }, []);

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('all');
    setSelectedArea('all');
    setVerifiedOnly(false);
    setSortBy('featured');
  };

  const categories = useMemo(() => getSupportedCategoryOptions(allListings), [allListings]);
  const listings = useMemo(() => filterAndSortListings(allListings, {
    category: selectedCategory,
    area: selectedArea,
    verifiedOnly,
    search: searchQuery,
    sortBy
  }), [allListings, selectedCategory, selectedArea, verifiedOnly, searchQuery, sortBy]);
  const openTransitPlanner = route => {
    setPlannerInitialRoute(route || null);
    setIsTransitOpen(true);
  };

  const areas = [
    { id: 'all', label: 'All Pockets' },
    { id: 'Pattanagere', label: 'Pattanagere' },
    { id: 'Kengeri', label: 'Kengeri' },
    { id: 'RR Nagar', label: 'RR Nagar' },
    { id: 'Banashankari', label: 'Banashankari' },
    { id: 'Global City', label: 'Global City' }
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Header 
        onOpenWeather={() => setIsWeatherOpen(true)}
        onOpenTransit={() => openTransitPlanner()}
        onOpenScams={() => setIsScamsOpen(true)}
        onOpenSubmit={() => setIsSubmitOpen(true)}
        weatherData={weatherData}
      />

      <section className="hero-screen">
        <div className="flex flex-wrap gap-2">
          <span className="sticker">NO BROKER FEE</span>
          <span className="sticker-line">THE CATCH IS ON THE CARD</span>
        </div>
        <h1 className="poster text-5xl sm:text-7xl lg:text-8xl max-w-4xl mt-4">
          Find a place<br />worth your rent.
        </h1>
        <p className="max-w-xl mt-3 text-white/85">
          Find student accommodation, neighbourhood essentials and honest campus-pocket recommendations, then plan the Purple Line commute between them.
        </p>
        <form
          className="mt-5 flex items-center max-w-xl bg-black/50 border border-white/40 p-1.5 pl-4"
          onSubmit={(e) => {
            e.preventDefault();
            document.getElementById('filters')?.scrollIntoView({ behavior: 'smooth' });
          }}
        >
          <Search className="w-4 h-4 text-white/70 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Mingo's, Jumbo Xerox, Banashankari…"
            className="w-full bg-transparent border-0 text-sm text-white placeholder-white/60 focus:ring-0 focus:outline-none"
          />
          <button type="submit" className="bg-yell text-ink font-extrabold text-sm px-4 py-2">
            Search
          </button>
        </form>
        <div className="mt-4 flex flex-wrap gap-2">
          <a href="#filters" className="inline-flex items-center gap-2 border-2 border-yell bg-yell px-4 py-2 text-xs font-extrabold text-ink">
            Explore Places <ArrowRight className="h-4 w-4" />
          </a>
          <button type="button" onClick={() => openTransitPlanner()} className="inline-flex items-center gap-2 border-2 border-white/70 bg-black/30 px-4 py-2 text-xs font-extrabold text-white">
            <Train className="h-4 w-4" /> Plan Metro Journey
          </button>
          <Link to="/metro-live" className="inline-flex items-center gap-2 border-2 border-white/70 bg-black/30 px-4 py-2 text-xs font-extrabold text-white">
            Check Metro Status <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <main className="flex-grow max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-10">

        {/* CAMPUS POCKETS & FILTER BAR */}
        <section id="filters" className="space-y-4 sticky top-16 z-30 bg-paper dark:bg-night py-3 scroll-mt-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex items-center gap-2 flex-wrap">
              {categories.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-2 text-xs font-extrabold whitespace-nowrap border-2 border-ink dark:border-yell/40 ${
                    selectedCategory === cat.id
                      ? 'bg-yell text-ink'
                      : 'bg-white dark:bg-[#1c0c16] text-ink dark:text-[#fff8ea]'
                  }`}
                >
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center border-2 border-ink dark:border-yell/40 self-start md:self-auto shrink-0">
              <button
                onClick={() => setViewMode('grid')}
                className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 ${
                  viewMode === 'grid' ? 'bg-yell text-ink' : 'text-ink dark:text-[#fff8ea]'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                Cards
              </button>
              <button
                onClick={() => setViewMode('map')}
                className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 border-l-2 border-ink dark:border-yell/40 ${
                  viewMode === 'map' ? 'bg-yell text-ink' : 'text-ink dark:text-[#fff8ea]'
                }`}
              >
                <MapIcon className="w-4 h-4" />
                Map
              </button>
              <button
                onClick={() => setViewMode('both')}
                className={`px-3 py-2 text-xs font-extrabold flex items-center gap-1.5 border-l-2 border-ink dark:border-yell/40 ${
                  viewMode === 'both' ? 'bg-yell text-ink' : 'text-ink dark:text-[#fff8ea]'
                }`}
              >
                <Compass className="w-4 h-4" />
                Split
              </button>
            </div>
          </div>

          <div className="p-4 border-2 border-ink dark:border-yell/40 bg-white dark:bg-[#1c0c16] flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-extrabold mr-1">Area</span>
              {areas.map(area => (
                <button
                  key={area.id}
                  onClick={() => setSelectedArea(area.id)}
                  className={`px-3 py-1 text-xs font-extrabold border-2 border-ink dark:border-yell/40 ${
                    selectedArea === area.id
                      ? 'bg-yell text-ink'
                      : 'bg-paper dark:bg-night text-ink dark:text-[#fff8ea]'
                  }`}
                >
                  {area.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3 flex-wrap text-xs">
              <label className="flex items-center gap-1.5 cursor-pointer font-extrabold">
                <input
                  type="checkbox"
                  checked={verifiedOnly}
                  onChange={(e) => setVerifiedOnly(e.target.checked)}
                  className="w-4 h-4"
                />
                <span>Verified only</span>
              </label>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="text-xs font-extrabold border-2 border-ink dark:border-yell/40 bg-paper dark:bg-night text-ink dark:text-[#fff8ea] py-1.5 pl-2.5 pr-8"
              >
                <option value="featured">Featured</option>
                <option value="price-low">Price: low to high</option>
                <option value="price-high">Price: high to low</option>
                <option value="rating">Top rated</option>
              </select>

              {(selectedCategory !== 'all' || selectedArea !== 'all' || verifiedOnly || searchQuery) && (
                <button
                  onClick={resetFilters}
                  className="p-1.5 border-2 border-ink dark:border-yell/40"
                  title="Reset filters"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* MAP RADAR VIEW (when mode is 'map' or 'both') */}
        {(viewMode === 'map' || viewMode === 'both') && (
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="poster text-3xl text-ink dark:text-[#fff8ea]">
                {selectedArea === 'all' ? 'Around campus' : selectedArea}
              </h2>
              <span className="text-xs font-extrabold">
                {listings.filter((item) => item.pinned !== false).length} pins
              </span>
            </div>
            {selectedArea === 'all' && (
              <p className="text-xs font-semibold text-ink/70 dark:text-[#fff8ea]/70">
                The opening frame is the campus gate, including the Global City back-gate strip. Kengeri, RR Nagar, and Banashankari each have their own chip.
              </p>
            )}
            <CampusMap listings={listings} onSelectListing={(l) => setSelectedListing(l)} />
          </section>
        )}

        {/* LISTINGS SECTION (when mode is 'grid' or 'both') */}
        {(viewMode === 'grid' || viewMode === 'both') && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="poster text-4xl text-ink dark:text-[#fff8ea] flex items-center gap-3">
                  The board
                  <span className="sticker text-[11px]">{listings.length} up</span>
                </h2>
                <p className="text-xs font-semibold mt-2 text-ink/70 dark:text-[#fff8ea]/70">
                  Flip a card. Campus and the pockets past the gate. Pictures stand in until someone uploads the real counter. Each pin is the mapped shop or station.
                </p>
              </div>

              <button
                onClick={() => setIsSubmitOpen(true)}
                className="hidden sm:flex items-center gap-1.5 text-xs font-extrabold border-2 border-ink dark:border-yell/40 px-3 py-2 bg-yell text-ink"
              >
                <PlusCircle className="w-4 h-4" />
                Know a good place? Add it
              </button>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {[1, 2, 3, 4, 5, 6].map(n => (
                  <div key={n} className="rounded-3xl h-80 glass-card animate-pulse p-4 flex flex-col justify-between">
                    <div className="w-full h-44 bg-slate-200 dark:bg-slate-800 rounded-2xl"></div>
                    <div className="space-y-2">
                      <div className="w-3/4 h-4 bg-slate-200 dark:bg-slate-800 rounded"></div>
                      <div className="w-1/2 h-3 bg-slate-200 dark:bg-slate-800 rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            ) : listingError ? (
              <div className="border-2 border-red-600 p-5 text-xs font-bold text-red-700 dark:text-red-300" role="alert">
                <p>{listingError}</p>
                <button type="button" onClick={fetchListings} className="mt-2 underline">Try loading places again</button>
              </div>
            ) : listings.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {listings.map(listing => (
                  <ListingCard
                    key={listing.id || listing._id}
                    listing={listing}
                    onSelect={(l) => setSelectedListing(l)}
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-16 p-8 border-2 border-ink dark:border-yell/40">
                <Search className="w-10 h-10 mx-auto mb-3" />
                <h3 className="poster text-3xl mb-2">
                  Nothing in this pocket
                </h3>
                <p className="text-xs max-w-sm mx-auto mb-4">
                  {selectedCategory === 'pg'
                    ? 'No owner-direct PG yet. Broker numbers stay off this board. If you pay the owner, add the rent and the catch.'
                    : selectedCategory === 'fix'
                      ? 'No repair shop yet. Add the one you have used, and write what they leave off the quote.'
                      : 'Nothing logged here yet. Clear the filters, or add a place you have actually used.'}
                </p>
                <button
                  onClick={resetFilters}
                  className="px-4 py-2 text-xs font-extrabold bg-yell text-ink border-2 border-ink"
                >
                  Reset filters
                </button>
              </div>
            )}
          </section>
        )}

        <FeaturedPlaces listings={allListings} onSelectListing={setSelectedListing} />

        <StudentCommuteHub
          weather={weatherData}
          weatherLoading={weatherLoading}
          weatherError={weatherError}
          onOpenPlanner={openTransitPlanner}
        />

        <section aria-labelledby="community-shortcuts-heading" className="grid gap-3 md:grid-cols-2">
          <article className="flex flex-col justify-between gap-4 border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div>
              <ShieldAlert className="mb-2 h-5 w-5 text-rose-700 dark:text-rose-300" />
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-rose-700 dark:text-rose-300">Community safety</p>
              <h2 id="community-shortcuts-heading" className="poster mt-1 text-2xl">Check a place before you pay</h2>
              <p className="mt-2 text-xs opacity-70">Read community scam reports and deposit warnings already recorded in Campus Scout.</p>
            </div>
            <button type="button" onClick={() => setIsScamsOpen(true)} className="inline-flex items-center gap-2 self-start bg-yell px-4 py-2 text-xs font-extrabold text-ink">
              Open Scam Radar <ArrowRight className="h-4 w-4" />
            </button>
          </article>
          <article className="flex flex-col justify-between gap-4 border-2 border-ink bg-white p-5 dark:border-yell/40 dark:bg-[#1c0c16]">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-700 dark:text-purple-300">Community submissions</p>
              <h2 className="poster mt-1 text-2xl">Add a place you know</h2>
              <p className="mt-2 text-xs opacity-70">Share a student-used place with an honest verdict and the catch. New listings are not marked verified automatically.</p>
            </div>
            <button type="button" onClick={() => setIsSubmitOpen(true)} className="inline-flex items-center gap-2 self-start border-2 border-ink px-4 py-2 text-xs font-extrabold dark:border-yell/40">
              <PlusCircle className="h-4 w-4" /> Submit a place
            </button>
          </article>
        </section>

        {/* METHODOLOGY: WHY CAMPUS SCOUT EXISTS */}
        <section className="p-8 sm:p-10 border-2 border-ink dark:border-yell/40 space-y-6">
          <div className="max-w-2xl">
            <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">
              House rule
            </h3>
            <h2 className="poster text-4xl text-ink dark:text-[#fff8ea]">
              Why we never accept broker listings.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-4 border-2 border-ink dark:border-yell/40 space-y-2">
              <span className="poster text-4xl text-ink dark:text-yell">01</span>
              <h4 className="text-sm font-extrabold">
                Public facts, or someone who went
              </h4>
              <p className="text-xs leading-relaxed">
                The starter board comes from the university's own pages and the metro map. A PG goes up when a student adds the owner, the rent, and the catch.
              </p>
            </div>

            <div className="p-4 border-2 border-ink dark:border-yell/40 space-y-2">
              <span className="poster text-4xl text-ink dark:text-yell">02</span>
              <h4 className="text-sm font-extrabold">
                The catch is mandatory
              </h4>
              <p className="text-xs leading-relaxed">
                A pretty room with a 9:30 gate is how people get stuck. The back of the card is the part the poster leaves out.
              </p>
            </div>

            <div className="p-4 border-2 border-ink dark:border-yell/40 space-y-2">
              <span className="poster text-4xl text-ink dark:text-yell">03</span>
              <h4 className="text-sm font-extrabold">
                No invented phone numbers
              </h4>
              <p className="text-xs leading-relaxed">
                If the owner's number is not in hand, the card leaves it blank. Brokers stay off the board.
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* FOOTER */}
      <Footer 
        onOpenWeather={() => setIsWeatherOpen(true)}
        onOpenTransit={() => openTransitPlanner()}
        onOpenScams={() => setIsScamsOpen(true)}
      />

      {/* MODALS */}
      <ListingDetailModal 
        listing={selectedListing} 
        onClose={() => setSelectedListing(null)}
        onReviewAdded={fetchListings}
      />

      <WeatherWidget
        isOpen={isWeatherOpen}
        onClose={() => setIsWeatherOpen(false)}
        weatherData={weatherData}
        onRefresh={async () => {
          const fresh = await api.getWeather();
          setWeatherData(fresh);
        }}
      />

      <MetroFareCalculator
        key={plannerInitialRoute?.id || 'default'}
        isOpen={isTransitOpen}
        onClose={() => setIsTransitOpen(false)}
        initialRoute={plannerInitialRoute}
      />

      <ScamLedgerModal
        isOpen={isScamsOpen}
        onClose={() => setIsScamsOpen(false)}
      />

      <SubmitListingModal
        isOpen={isSubmitOpen}
        onClose={() => setIsSubmitOpen(false)}
        onListingCreated={fetchListings}
      />
    </div>
  );
}
