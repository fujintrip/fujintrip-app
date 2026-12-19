// "Tokyo" typed while a Lisbon plan is open (Dec 18, 2026): is the message
// just the name of another place? Server only — it reads the airport table,
// which the browser bundle shouldn't carry.
import { airportCodeForCity } from './airportCodes';
import { normPlace as norm } from './offerGuard';
import type { TripPlan } from './tripPlan';

let countries: Set<string> | null = null;
function isCountry(name: string): boolean {
  if (!countries) {
    countries = new Set();
    const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    for (let a = 65; a <= 90; a++) {
      for (let b = 65; b <= 90; b++) {
        const n = names.of(String.fromCharCode(a, b));
        if (n) countries.add(norm(n));
      }
    }
  }
  return countries.has(norm(name));
}

/**
 * A message that is only a place name ("Tokyo", "what about Japan
 * instead?") while a plan for somewhere else is open: that place is a new
 * trip. Null when the departure city isn't known yet (the name may be the
 * answer to "where are you flying from?"), or when it is part of this trip.
 */
export function namedNewPlace(text: string, trip: TripPlan | null): string | null {
  if (!trip?.origin) return null;
  const place = text
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(ok(ay)?|actually|now|hmm)[, ]+/i, '')
    .replace(/^(what about|how about|let'?s (go to|do|try)|i (want|would like) to (go to|visit)|i'd like to (go to|visit)|plan( me)? a trip to|a trip to|trip to)\s+/i, '')
    .replace(/\s+(instead|please|now)$/i, '')
    .trim();
  if (!place || place.split(/\s+/).length > 4) return null;
  if (!airportCodeForCity(place) && !isCountry(place)) return null;
  const p = norm(place);
  const here = [trip.origin, ...trip.stops.flatMap((s) => [s.city, s.country]), ...trip.days.map((d) => d.city)].map(norm).filter(Boolean);
  return here.some((h) => h === p || h.includes(p) || p.includes(h)) ? null : place;
}
