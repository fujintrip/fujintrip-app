import type { Metadata } from 'next';
import Planner from '../components/planner/Planner';

export const metadata: Metadata = {
  title: 'FujinTrip — Plan your trip with Fujin AI',
  description:
    'Tell Fujin AI where you want to go. Get a day-by-day plan with a map, live flight and hotel prices, and Cheapest / Best value / Premium options in seconds — then refine it in chat.',
};

// AI planner landing (Dec 11, 2026 rebuild): chat on the left, the live
// trip (itinerary, map, prices) on the right. The previous chat stays
// available at /chat and the search homepage at /search.
export default function HomePage() {
  return <Planner />;
}
