// P0 (Jan 2 2027): a New York → Lisbon plan showed an Athens → New York
// fare on its flight step. The page kept one flight search result (the
// latest the assistant ran) and priced the flight cards from it, whatever
// route and dates it was for. A result is now used for the plan's flight
// step only when it is for that leg: the plan's origin to its first stop,
// on the plan's dates. Anything else prices nothing and books nothing.
import { sameAirportArea } from './airportArea';
import type { FlightsResult } from './plannerAgent';
import type { TripPlan } from './tripPlan';

const norm = (x: string) =>
  x
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, ' ')
    .split(',')[0]
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Two names for the same city ("New York" and "New York City", "Lisbon, Portugal" and "Lisbon"). */
export function samePlaceName(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  return x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `);
}

type Leg = Pick<TripPlan, 'origin' | 'startDate' | 'endDate' | 'stops'> & Partial<Pick<TripPlan, 'airports'>>;
type Searched = Pick<FlightsResult, 'from' | 'to' | 'departDate' | 'returnDate' | 'originIata' | 'destIata'>;

/** Is this flight search for the plan's own flight leg (origin → first stop, on the plan's dates)? */
export function flightsFitTrip(flights: Searched, trip: Leg): boolean {
  const to = trip.stops[0]?.city ?? '';
  if (!trip.origin || !to) return false;
  if (trip.startDate && flights.departDate !== trip.startDate) return false;
  if (flights.returnDate && trip.endDate && flights.returnDate !== trip.endDate) return false;
  const end = (name: string, code: string | null | undefined, gotName: string, gotCode: string | undefined) =>
    samePlaceName(gotName, name) || Boolean(code && gotCode && sameAirportArea(code, gotCode));
  return end(trip.origin, trip.airports?.from, flights.from, flights.originIata) && end(to, trip.airports?.to, flights.to, flights.destIata);
}

/** The flight result the plan's flight step may use, or null. With no plan yet, the result stands. */
export function flightsForTrip<T extends Searched>(flights: T | null, trip: Leg | null): T | null {
  if (!flights) return null;
  if (!trip) return flights;
  return flightsFitTrip(flights, trip) ? flights : null;
}
