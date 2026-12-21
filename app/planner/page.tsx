import type { Metadata } from 'next';
import Planner from '../../components/planner/Planner';
import { allPackages } from '../../lib/packages';

export const metadata: Metadata = {
  title: 'Fujin AI trip planner | FujinTrip',
  description:
    'Tell Fujin AI where you want to go. Get a day-by-day plan with a map, live flight and hotel prices, and Cheapest / Best value / Premium options, then refine it in chat.',
  alternates: { canonical: '/planner' },
};

// The AI planner (moved from / on Dec 21, 2026, when / became the travel
// home page). Old links (/?q=, /?reuse=, /?pdf=) still land here: the home
// page redirects them with their query.
export default function PlannerPage() {
  const ready = allPackages().map((p) => ({ id: p.id, title: p.destination, stops: p.stops, nights: p.nights, experiences: p.experiences, photo: p.photo, perPerson: p.best.perTraveler }));
  return <Planner readyTrips={ready} />;
}
