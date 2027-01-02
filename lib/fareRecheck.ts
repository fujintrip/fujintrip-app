// P0 (Jan 2 2027): a fare picked from a LetsFG search was still offered as
// "Book it now" days later, at its old price. An exact fare link is now
// bookable only while its price is live (checked in the last 30 minutes).
// After that the pick shows "Cached · checked <date, time>", the book button
// falls back to a flight search, and "Check price again" runs the same
// search once: the same flight at its current price, or a plain "no longer
// offered" so the traveler picks again.
import { exactLink } from './planBookings';
import { priceTag } from './priceLabel';
import type { LetsfgItinerary } from './letsfg';
import type { ChosenItem, TripPlan } from './tripPlan';

type PickedFare = Pick<ChosenItem, 'step' | 'own' | 'usd' | 'priceKind' | 'source' | 'checkedAt' | 'bookUrl' | 'label'>;

/** An exact LetsFG fare whose price is no longer live: recheck before booking. */
export function needsRecheck(item: PickedFare, now = Date.now()): boolean {
  if (item.own || item.step !== 'flights' || item.priceKind !== 'live') return false;
  if (!exactLink('flights', item.bookUrl)) return false;
  return priceTag(item, now) === 'Cached';
}

const TIME = /\b(\d{1,2}):(\d{2})\s*([AP]M)\b/i;
const minutes = (t: string | undefined): number | null => {
  const m = t ? TIME.exec(t) : null;
  if (!m) return null;
  return ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0)) * 60 + Number(m[2]);
};

/**
 * The same flight in a fresh search: the pick's airline (named in its label)
 * and, when the label gives one, its departure time. The cheapest such fare
 * wins. Null when the flight is no longer offered.
 */
export function matchRecheckedFare(item: PickedFare, itineraries: LetsfgItinerary[]): LetsfgItinerary | null {
  const label = item.label.toLowerCase();
  const wantTime = minutes(item.label);
  const same = itineraries.filter((it) => {
    const out = it.legs[0];
    if (!out || !it.bookingUrl || it.currency !== 'USD') return false;
    if (!label.includes(out.airline.toLowerCase())) return false;
    return wantTime === null || minutes(out.departTime) === wantTime;
  });
  if (!same.length) return null;
  return same.reduce((a, b) => (b.price < a.price ? b : a));
}

/** The pick after a recheck: the new price, link and time; or null when it is gone. */
export function recheckedPick<T extends PickedFare>(item: T, fresh: LetsfgItinerary | null, checkedAt: string): T | null {
  if (!fresh || !fresh.bookingUrl) return null;
  return { ...item, usd: fresh.price, bookUrl: fresh.bookingUrl, checkedAt, priceKind: 'live' };
}

/** The search body for the plan's flight leg (the same one the pick came from). */
export function recheckRequest(trip: Pick<TripPlan, 'origin' | 'startDate' | 'endDate' | 'adults' | 'stops'> & Partial<Pick<TripPlan, 'airports' | 'childAges'>>): Record<string, unknown> | null {
  const to = trip.stops[0]?.city;
  if (!trip.origin || !to || !trip.startDate) return null;
  const seats = trip.adults + (trip.childAges ?? []).filter((a) => a >= 2).length;
  return {
    tripType: trip.endDate ? 'roundtrip' : 'oneway',
    origin: trip.origin,
    destination: to,
    ...(trip.airports?.from ? { originIata: trip.airports.from } : {}),
    ...(trip.airports?.to ? { destinationIata: trip.airports.to } : {}),
    depart: trip.startDate,
    ...(trip.endDate ? { return: trip.endDate } : {}),
    travelers: Math.min(9, Math.max(1, seats)),
  };
}
