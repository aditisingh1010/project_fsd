import { ArrowRight, BadgeCheck, Star } from 'lucide-react';
import { getFeaturedPlaceGroups } from '../utils/homeDiscovery.js';

function getListingMeta(group, listing) {
  if (group.id === 'recent') {
    return `Added ${new Date(listing.createdAt).toLocaleDateString('en-IN')}`;
  }
  if (group.id === 'verified') return 'Verified listing';
  const reviews = Math.max(Number(listing.reviewCount) || 0, listing.reviews?.length || 0);
  if (Number(listing.rating) > 0) return `${listing.rating} rating · ${reviews} ${reviews === 1 ? 'review' : 'reviews'}`;
  return `${reviews} ${reviews === 1 ? 'student review' : 'student reviews'}`;
}

export default function FeaturedPlaces({ listings, onSelectListing }) {
  const groups = getFeaturedPlaceGroups(listings);

  return (
    <section aria-labelledby="featured-places-heading" className="space-y-4">
      <div>
        <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-purple-700 dark:text-purple-300">From the board</p>
        <h2 id="featured-places-heading" className="poster mt-1 text-4xl text-ink dark:text-[#fff8ea]">Featured places</h2>
        <p className="mt-1 text-xs opacity-70">Rankings and badges come from recorded reviews, dates and verification—not guesses.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {groups.map(group => (
          <article key={group.id} className="border-2 border-ink bg-white p-4 dark:border-yell/40 dark:bg-[#1c0c16]">
            <h3 className="text-xs font-extrabold uppercase tracking-wider">{group.label}</h3>
            {group.items.length === 0 ? (
              <p className="mt-3 text-[11px] leading-relaxed opacity-70">{group.emptyMessage}</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {group.items.slice(0, 3).map(listing => (
                  <li key={listing.id || listing._id}>
                    <button
                      type="button"
                      onClick={() => onSelectListing(listing)}
                      className="group flex w-full items-start justify-between gap-2 border-t border-ink/15 pt-2 text-left dark:border-yell/20"
                    >
                      <span>
                        <span className="block text-xs font-extrabold group-hover:underline">{listing.title}</span>
                        <span className="mt-1 block text-[10px] opacity-70">{listing.area} · {getListingMeta(group, listing)}</span>
                      </span>
                      <span className="mt-0.5 flex shrink-0 items-center gap-1">
                        {group.id === 'verified' && <BadgeCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-300" aria-label="Verified" />}
                        {group.id === 'community' && <Star className="h-3.5 w-3.5 fill-current text-amber-500" aria-hidden="true" />}
                        <ArrowRight className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
