// "Tokyo" typed while a Lisbon plan is open (Dec 18, 2026): is the message
// just the name of another place? Server only — it reads the airport table,
// which the browser bundle shouldn't carry.
import { airportCodeForCity } from './airportCodes';
import { normPlace as norm } from './offerGuard';
import { namedDates, namedNights } from './sayGuard';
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

const STATES = new Set(
  'alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new hampshire|new jersey|new mexico|north carolina|north dakota|ohio oklahoma oregon pennsylvania rhode island|south carolina|south dakota|tennessee texas utah vermont virginia washington west virginia|wisconsin wyoming'
    .split('|')
    .flatMap((x) => (/^(new|north|south|rhode|west) /.test(x) ? [x] : x.replace(/ (new hampshire|rhode island|west virginia)$/, '|$1').split('|').flatMap((y) => (/^(new|rhode|west) /.test(y) ? [y] : y.split(' ')))))
);
const isPlace = (x: string) => Boolean(airportCodeForCity(x)) || isCountry(x) || STATES.has(norm(x));
/** Words that change the open trip rather than start one. */
const EDITS = /\b(add|adding|also|include|swap|replace|extend|stop ?over|day trip|change|remove|skip|drop|between|after|before|then|instead of|on the way|more|fewer|less|move|shorten|keep|as well|too)\b/i;

/** The places a whole request names ("Florida trip from JFK, Feb 12-16, 2 adults"), not the one it starts from. */
function askedPlaces(text: string): string[] {
  const going = text.replace(/\b(?:from|leaving|departing)\s+(?:\p{Lu}[\p{L}'’.-]*)(?:\s+\p{Lu}[\p{L}'’.-]*)*/gu, ' . ');
  const out: string[] = [];
  for (const run of going.match(/\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*)*/gu) ?? []) {
    const words = run.replace(/[.]+$/, '').split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      for (let n = Math.min(3, words.length - i); n > 0; n--) {
        const x = words.slice(i, i + n).join(' ');
        // "May" and "JFK" are no destinations.
        if (x.length < 4 || (n === 1 && /^(sunday|monday|tuesday|wednesday|thursday|friday|saturday|march|april|june|july|august|september|october|november|december|kids?|children|budget|plan|trip|family|nights?|days?)$/i.test(x)) || !isPlace(x)) continue;
        out.push(x);
        i += n - 1;
        break;
      }
    }
  }
  return [...new Set(out)];
}

/**
 * Another trip asked for while a plan is open: a message that is only a
 * place name ("Tokyo", "what about Japan instead?"), or a whole request
 * with its own dates, nights or party whose places are all new ("Florida
 * trip from JFK, Feb 12-16 2027", typed under a Saudi plan). Null when it is
 * part of this trip, or a bare name while the departure city isn't known
 * (it may be the answer to "where are you flying from?").
 */
export function namedNewPlace(text: string, trip: TripPlan | null): string | null {
  if (!trip) return null;
  const here = [trip.origin, trip.title, ...trip.stops.flatMap((s) => [s.city, s.country]), ...trip.days.map((d) => d.city)].map((x) => norm(x ?? '')).filter(Boolean);
  const onTrip = (x: string) => here.some((h) => h === norm(x) || h.includes(norm(x)) || norm(x).includes(h));
  const place = text
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/^(ok(ay)?|actually|now|hmm)[, ]+/i, '')
    .replace(/^(what about|how about|let'?s (go to|do|try)|i (want|would like) to (go to|visit)|i'd like to (go to|visit)|plan( me)? a trip to|a trip to|trip to)\s+/i, '')
    .replace(/\s+(instead|please|now)$/i, '')
    .trim();
  if (trip.origin && place && place.split(/\s+/).length <= 4 && isPlace(place)) return onTrip(place) ? null : place;
  if (/^(My dates|Travelers|Kids' ages|Flying from|Change my|Show me|Next|Skip|Make this trip mine):?/i.test(text.trim()) || EDITS.test(text)) return null;
  const whole = /\b(trip|vacation|holiday|itinerary|honeymoon|getaway)\b/i.test(text) || namedDates(text) || namedNights(text) !== null || /\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen) (days|adults?|people|travell?ers|kids|children)\b/i.test(text);
  if (!whole) return null;
  const asked = askedPlaces(text);
  return asked.length && !asked.some(onTrip) ? asked.join(', ') : null;
}
