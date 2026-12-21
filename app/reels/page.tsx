// Travelers' reels — the feed page (community round, design §6).
import SiteTop from '../../components/site/SiteTop';
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';
import ReelsFeed from '../../components/ReelsFeed';

export const metadata: Metadata = {
  title: "Travelers' reels — FujinTrip",
  description: 'Short reels and feedback from travelers who took the trip — verified trips only on the trip cards, shareable to social media.',
};

export default function ReelsPage() {
  return (
<>
    <SiteTop />
    <div className="wrap" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <h1 style={{ fontSize: 28 }}>Travelers&apos; reels</h1>
      <p className="plan-muted">
        Photos and short reels from travelers who took the trip — not a review site, not a forum: posts from trips, attached to the trip they
        belong to. A post with a “Verified trip” badge is attached to a booked FujinTrip trip; everything else is labeled as a traveler post.
      </p>
      <ReelsFeed />
      <p style={{ marginTop: 24 }}>
        <a href="/community">Visit the Community →</a>{' '}
        <a href="/planner">Plan a trip with Fujin AI →</a>
      </p>
    </div>
    <SiteFooter />
    </>
  );
}
