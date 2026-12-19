import type { Metadata } from 'next';
import Planner from '../components/planner/Planner';
import { allPackages } from '../lib/packages';

export const metadata: Metadata = {
  title: 'FujinTrip — Plan your trip with Fujin AI',
  description:
    'Tell Fujin AI where you want to go. Get a day-by-day plan with a map, live flight and hotel prices, and Cheapest / Best value / Premium options in seconds — then refine it in chat.',
};

// AI planner landing: one greeting, one box, then ready trips below the
// fold (our own packages, priced by the planner's estimate). The previous
// chat stays available at /chat and the search homepage at /search.
export default function HomePage() {
  const ready = allPackages().map((p) => ({ id: p.id, title: p.destination, stops: p.stops, nights: p.nights, experiences: p.experiences, photo: p.photo, perPerson: p.best.perTraveler }));
  return <Planner readyTrips={ready} />;
}
