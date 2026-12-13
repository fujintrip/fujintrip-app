// Trip library (Dec 12, 2026): trips earlier travelers planned with
// Fujin AI, took, and chose to share — free to reuse, ranked by their
// post-trip reviews.
import type { Metadata } from 'next';
import LibraryHeader from '../../components/library/LibraryHeader';
import TripLibrary from '../../components/library/TripLibrary';
import s from '../../components/library/Library.module.css';

export const metadata: Metadata = {
  title: 'Trip library — real itineraries from real travelers | FujinTrip',
  description:
    'Day-by-day trip plans other travelers took and shared, with honest post-trip reviews: did it go as planned, was the budget right, what would they change. Reuse any trip free.',
};

export default function TripsPage({ searchParams }: { searchParams: { tab?: string; q?: string } }) {
  const tab = searchParams.tab === 'mine' ? 'mine' : 'library';
  return (
    <div className={s.page}>
      <LibraryHeader active={tab} />
      <div className={s.wrap}>
        <div className={s.hero}>
          <h1>Trips real travelers took</h1>
          <p>
            Every plan here was built with Fujin AI and shared by the traveler who used it. After the trip they tell us how it really went — so
            you can start from what worked, and reuse any trip free.
          </p>
          <div className={s.trust}>
            <span>✍️ Reviews only from the traveler who took the trip</span>
            <span>📊 “Went as planned” and budget scores</span>
            <span>🆓 Reuse any trip free</span>
          </div>
        </div>
        <TripLibrary initialTab={tab} initialQuery={(searchParams.q ?? '').slice(0, 80)} />
      </div>
    </div>
  );
}
