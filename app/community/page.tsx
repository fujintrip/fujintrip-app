// The Community page (social/community, Nov 15 2026) — travelers'
// stories and reels, posted from FujinTrip, in one place.
import SiteTop from '../../components/site/SiteTop';
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';
import CommunityPage from '../../components/CommunityPage';

export const metadata: Metadata = {
  title: 'Community — FujinTrip',
  description:
    'Travel stories and reels posted by FujinTrip travelers — share your experience from a trip you took, and see what others shared.',
};

export default function Community() {
  return (
<>
    <SiteTop />
    <div className="wrap" style={{ paddingTop: 24, paddingBottom: 48 }}>
      <h1 style={{ fontSize: 28 }}>Community</h1>
      <p className="plan-muted">
        Travel stories and reels from travelers who took the trip — posted here, from FujinTrip, attached to the trip they belong to. Share
        your own experience from My Trips, or post it here; and share any trip, reel or package out to your own social media from the
        Share button on it.
      </p>
      <CommunityPage />
      <p style={{ marginTop: 24 }}>
        <a href="/planner">Plan a trip with Fujin AI →</a>
      </p>
    </div>
    <SiteFooter />
    </>
  );
}
