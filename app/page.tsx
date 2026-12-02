import type { Metadata } from 'next';
import FujinApp from '../components/FujinApp';

export const metadata: Metadata = {
  title: 'FujinTrip — Plan your trip with Fujin AI',
  description: 'Tell Fujin AI where to go — one day-by-day plan in Cheapest, Best value and Premium, with live prices checked before you see them.',
};

// Chat-first landing (Dec 1, 2026 — user direction): fujintrip.com opens
// straight into the new chat, like Layla — no search box, no tabs, no
// destination cards on the landing. The same <Chat2> as /chat, plus the
// slim landing nav (My Trips, Search, category pages). The old search
// homepage stays available at /search as a safety net.
export default function HomePage() {
  return <FujinApp variant="chat" landingNav />;
}
