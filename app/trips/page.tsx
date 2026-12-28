// Trip library (Dec 12, 2026): trips earlier travelers planned with
// Fujin AI, took, and chose to share — free to reuse, ranked by their
// post-trip reviews.
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';
import LibraryHeader from '../../components/library/LibraryHeader';
import TripLibrary from '../../components/library/TripLibrary';
import Link from 'next/link';
import s from '../../components/library/Library.module.css';
import { listDestinations, listPublicTrips, reviewsForRoots } from '../../lib/tripStore';
import { libraryCard, sortCards, type LibraryCard } from '../../lib/tripLibrary';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Fujin — Trip library: shared itineraries',
  description:
    'Day-by-day trip plans other travelers took and shared, with honest post-trip reviews: did it go as planned, was the budget right, what would they change. Reuse any trip free.',
};

export default async function TripsPage({ searchParams }: { searchParams: { tab?: string; q?: string } }) {
  const tab = searchParams.tab === 'mine' ? 'mine' : 'library';
  const destinations = tab === 'library' ? (await listDestinations(24).catch(() => [])) : [];
  // The first page of public trips, read on the server (same query as
  // /api/library), so the list is there without the browser's fetch.
  const q = (searchParams.q ?? '').slice(0, 80);
  let initialCards: LibraryCard[] | null = null;
  let initialError = '';
  if (tab === 'library') {
    try {
      const trips = await listPublicTrips(q, 60, 'top');
      const reviews = await reviewsForRoots(trips.map((t) => t.id));
      initialCards = sortCards(trips.map((t) => libraryCard(t, reviews.get(t.id) ?? [])), 'top').slice(0, 60);
    } catch (e) {
      console.error('[trips] library list failed', e);
      initialCards = [];
      initialError = 'The library is unavailable right now.';
    }
  }
  return (
    <div className={s.page}>
      <LibraryHeader active={tab} />
      <div className={s.wrap}>
        <div className={s.hero}>
          {/* No claim of "real trips" until the library actually has some. */}
          {/* Page test, Dec 28 2026: "My saved trips" showed the public-library
              heading. Saved trips are the traveler's own, so they get their own. */}
          {tab === 'mine' ? (
            <>
              <h1>My saved trips</h1>
              <p>Plans you built with Fujin AI on this device. They stay private unless you choose to share one.</p>
            </>
          ) : tab === 'library' && destinations.length === 0 ? (
            <>
              <h1>Trip library</h1>
              <p>
                Plans travelers build with Fujin AI and choose to share appear here, with their post-trip reviews. Reuse any of them free.
              </p>
            </>
          ) : (
            <>
              <h1>Trips real travelers took</h1>
              <p>
                Plans here were built with Fujin AI and shared by travelers who chose to make them public; every plan is private unless its
                traveler shares it. A shared plan hides names, contact details, home city and exact dates. After the trip travelers tell us
                how it really went, so you can start from what worked, and reuse any trip free.
              </p>
            </>
          )}
          <div className={s.trust}>
            <span>Reviews only from the traveler who took the trip</span>
            <span>“Went as planned” and budget scores</span>
            <span>Reuse any trip free</span>
          </div>
        </div>
        {destinations.length > 0 && (
          <nav className={s.trust} aria-label="Popular destinations" style={{ marginBottom: 18 }}>
            {destinations.map((d) => (
              <Link key={d.slug} href={`/trips/d/${d.slug}`} className={s.ghost}>
                {d.city} · {d.count}
              </Link>
            ))}
          </nav>
        )}
        <TripLibrary initialTab={tab} initialQuery={q} initialCards={initialCards} initialError={initialError} />
      </div>
      <SiteFooter />
    </div>
  );
}
