// Homepage tabs (direction v2, Nov 13, 2026; direction v3, Nov 14:
// the tabs are now the SEARCH WIDGET's category switcher — Booking /
// Expedia pattern. They switch the form; results appear only after a
// search. The tab order and labels follow the spec: Flights first
// (airline booking is the first window, Nov 15 2026), then Stays,
// Car rental, Attractions, Cruises, Buses, Taxis. The ?tab= ids are
// unchanged, so old deep links still land on the right tab.
//
// Every number here comes from an existing source and is labeled as
// what it is:
//
// - Flights: live Duffel test fares (via POST /api/price-check) +
//   the cached competitor fare (GET /api/competitor-fares), both
//   labeled; the per-route flight legs below are planner estimates.
// - Hotels / cars / tours: the planner's own Best value leg for the
//   route (comparisonFor), per traveler, labeled planning estimate.
// - Cruises / buses / taxis: the planner breaks out no leg for these,
//   so the rows show the FULL TRIP total per traveler and say so —
//   never a cruise/bus/taxi price invented from a trip total, and a
//   note that live comparison arrives as suppliers connect.
//
// No numbers are invented anywhere in this file: every row derives
// from comparisonFor / discoveryDestinations, and a destination the
// planner cannot price never gets a row (discovery only lists priced
// trips — see lib/discovery.ts).

import { CATEGORY_NAMES } from './categoryNames';
import { comparisonFor } from './planner';
import { discoveryDestinations, routeLineFor } from './discovery';
import { bestTimeFor } from './bestTime';
import type { Tab } from './data';
import type { IconName } from '../components/icons';

export type HomeTabId = 'tours' | 'flights' | 'hotels' | 'cars' | 'cruises' | 'buses' | 'taxis';

// The icon is a Lucide key (components/icons.tsx), never an emoji —
// the header nav, the widget tabs and the category tiles all render
// the same key, so the three can never disagree about a category.
// One tab set for the home page and /search (review #14, Dec 27
// 2026): the same names in the owner's home order (Dec 26) —
// Flights, Stays, Activities, Cars, Cruises. The home hero takes its
// search-tab labels from here (components/home/HeroSearch.tsx), and
// adds Trains, Food and Packages, which open their own pages; /search
// keeps Buses and Taxis, which have their own search forms.
export const HOME_TABS: { id: HomeTabId; label: string; icon: IconName; tab: Tab }[] = [
  { id: 'flights', label: 'Flights', icon: 'plane', tab: 'Flights' },
  { id: 'hotels', label: 'Stays', icon: 'bed', tab: 'Hotels' },
  { id: 'tours', label: 'Activities', icon: 'ticket', tab: 'Sightseeing' },
  { id: 'cars', label: 'Cars', icon: 'car', tab: 'Car rental' },
  { id: 'cruises', label: 'Cruises', icon: 'ship', tab: 'Cruises' },
  { id: 'buses', label: CATEGORY_NAMES.buses.label, icon: 'bus', tab: 'Buses' },
  { id: 'taxis', label: CATEGORY_NAMES.taxis.label, icon: 'taxi', tab: 'Taxis & transfers' },
];

export const DEFAULT_HOME_TAB: HomeTabId = 'flights';

// The ?tab= deep link: only a real tab id wins — anything else (or
// nothing) is the Flights default, so a bad link never renders an
// empty panel.
const TAB_ALIASES: Record<string, HomeTabId> = {
  activities: 'tours',
  activity: 'tours',
  stays: 'hotels',
  stay: 'hotels',
  flight: 'flights',
  car: 'cars',
  cruise: 'cruises',
  bus: 'buses',
  taxi: 'taxis',
};

export function homeTabIdFromQuery(q: string | string[] | null | undefined): HomeTabId {
  const given = (Array.isArray(q) ? q[0] : q) ?? '';
  // Page names people type or share map to their tab (page test, Dec 28
  // 2026: ?tab=activities fell back to Flights).
  const raw = TAB_ALIASES[given.toLowerCase()] ?? given;
  const found = HOME_TABS.find((t) => t.id === raw);
  return found ? found.id : DEFAULT_HOME_TAB;
}

// The ?tab= deep link: only a real tab id wins — anything else (or
// nothing) is the Flights default, so a bad link never renders an
// empty panel. (The null-returning variant for the old landing shelf
// is gone with the shelf — UX direction, Nov 19 2026, P1-1.)

export type TabRow = {
  destination: string;
  routeLine: string;
  // Per traveler, for the party the planner priced (Best value).
  pricePerTraveler: number;
  // 'leg' = this category's own planner leg; 'full-trip' = the whole
  // trip total, shown only where the planner breaks out no leg.
  kind: 'leg' | 'full-trip';
};

const LEG_FOR_TAB: Partial<Record<HomeTabId, 'flight' | 'hotel' | 'car' | 'activities'>> = {
  flights: 'flight',
  hotels: 'hotel',
  cars: 'car',
  tours: 'activities',
};

// One result row per discovery destination — the price table the
// planner already publishes, per traveler, for this category. A
// destination with no planner price never reaches this list.
export function tabRowsFor(tab: HomeTabId, travelers: number): TabRow[] {
  const party = Math.min(9, Math.max(1, Math.floor(travelers) || 2));
  const leg = LEG_FOR_TAB[tab];
  return discoveryDestinations()
    .map((e) => {
      const best = comparisonFor(e.destination, party).best;
      const amount = leg ? best[leg] : best.total;
      return {
        destination: e.destination,
        routeLine: routeLineFor(e.stops),
        pricePerTraveler: Math.round(amount / party),
        kind: leg ? ('leg' as const) : ('full-trip' as const),
      };
    })
    .filter((r) => Number.isFinite(r.pricePerTraveler) && r.pricePerTraveler > 0);
}

/**
 * The "Popular trips" cards on a landing page (P1, Jan 2 2027): only for a
 * tab with its own planner leg. A tab without one (cruises, buses, taxis)
 * would list full-trip totals that are not its prices, so it lists none.
 */
export function landingTripRows(tab: HomeTabId, travelers: number): TabRow[] {
  return LEG_FOR_TAB[tab] ? tabRowsFor(tab, travelers) : [];
}

// The note above the rows for a tab with no planner leg: the honest
// gap, named, plus what the rows below actually are.
export function noLegNote(tab: HomeTabId): string | null {
  const name =
    tab === 'cruises' ? 'Cruise' : tab === 'buses' ? 'Bus' : tab === 'taxis' ? 'Taxi' : null;
  if (!name) return null;
  return (
    `${name} prices aren't broken out in the planner yet — live ${name.toLowerCase()} prices aren't shown here yet. ` +
    `Below are the full-trip planning estimates for each route, so you can still compare trips; they are not ${name.toLowerCase()} prices.`
  );
}

export type FlightContext = {
  destination: string;
  travelers: number;
  origin: string;
  month: number;
  durationDays: number;
};

// The trip the Flights tab fetches live fares for: the traveler's own
// trip when one is persisted (destination, travelers, origin, month,
// length), else the sensible default — Central Europe from New York,
// in its best month, 14 days (the planner's default trip length).
export function flightContextFor(
  trip: { destination?: unknown; travelers?: unknown; origin?: unknown; month?: unknown; durationDays?: unknown } | null
): FlightContext {
  const destination =
    trip && typeof trip.destination === 'string' && trip.destination.trim()
      ? trip.destination.trim()
      : 'Central Europe';
  const travelers =
    trip && typeof trip.travelers === 'number' && trip.travelers >= 1 && trip.travelers <= 9
      ? Math.floor(trip.travelers)
      : 2;
  const origin =
    trip && typeof trip.origin === 'string' && trip.origin.trim() ? trip.origin.trim() : 'New York';
  const month =
    trip && typeof trip.month === 'number' && trip.month >= 1 && trip.month <= 12
      ? Math.floor(trip.month)
      : bestTimeFor(destination).bestMonth;
  const durationDays =
    trip && typeof trip.durationDays === 'number' && trip.durationDays >= 2
      ? Math.floor(trip.durationDays)
      : 14;
  return { destination, travelers, origin, month, durationDays };
}

// The one label every Duffel fare in the tabs carries — test mode,
// never a live bookable quote.
export const DUFFEL_TEST_LABEL =
  'Duffel test fare — test mode, not a live bookable quote. Real bookable fares need Duffel live mode.';

// The unmissable test-fare warning on every Duffel test-fare card
// (UX direction, Nov 19 2026 — P0-4): a test fare must never be
// mistaken for a real price. Unlike the small source tag, this line
// never hides behind a filter — the same exemption as the Hotelbeds
// sandbox labels.
export const DUFFEL_TEST_FARE_WARNING = 'Test fare — not bookable, not a real price';

// The label once the live key is in (DUFFEL_API_KEY = duffel_live_…):
// a real-time price — but booking through Fujin still opens only
// once checkout is built, so it never promises a booking today.
export const DUFFEL_LIVE_LABEL =
  'Live Duffel fare — a real-time price. Booking through Fujin opens once checkout is ready.';

// The fare label follows the configured key (see duffelMode in
// lib/duffel.ts), so swapping test → live needs no code change.
export function duffelFareLabel(mode: string | undefined): string {
  return mode === 'live' ? DUFFEL_LIVE_LABEL : DUFFEL_TEST_LABEL;
}

// The honest line when /api/price-check has no live fare: the reason
// is named, the plan's own flight budget stands in — never a fake fare.
// The qualifier names the estimate: 'planning estimate' for economy,
// 'economy planning estimate' when the traveler searched a higher
// cabin — the budget is an economy figure (see flightBudgetCopy in
// lib/searchPlaces.ts; homeTabs cannot import it, searchPlaces
// already imports homeTabs, so the qualifier arrives as a plain
// string from the caller).
export function noFareMessage(reason: string | undefined, plannerFlight: number, qualifier = 'planning estimate'): string {
  const budget =
    plannerFlight > 0
      ? ` The plan's flight budget for this trip is $${plannerFlight.toLocaleString()} (${qualifier}).`
      : '';
  if (reason === 'no_airport_code')
    return `No live fare was looked up — the departure city or the destination has no airport code on file (codes are never guessed).${budget}`;
  if (reason === 'no_offers')
    return `Duffel returned no fares for these dates.${budget}`;
  if (reason === 'missing_slots')
    return `Live fares need a departure city, a destination and trip dates.${budget}`;
  return `Live fares aren't available right now.${budget}`;
}

// True when Ignav or LetsFG has finished and is showing at least one
// live fare. The general no-fare line (noFareMessage) speaks for the
// Duffel price check only, so it is hidden while this is true — it
// must never sit under live fares and contradict them (owner request,
// Dec 25 2026).
type LiveSourceState = { status: string; data: { live: boolean; itineraries?: unknown[] } | null };
export function liveFaresShown(...sources: LiveSourceState[]): boolean {
  return sources.some(
    (s) => s.status === 'done' && Boolean(s.data?.live) && (s.data?.itineraries?.length ?? 0) > 0,
  );
}
