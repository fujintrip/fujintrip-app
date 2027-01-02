// "Book it" for a whole plan — one list of TRACKED links (Dec 16, 2026).
//
// Owner rule: every plan shows Book it by default, each step of the trip
// has a link that can earn Fujin a commission, every link carries its
// disclosure, and no plain / no-income link is ever labelled "book".
// Since Dec 19, 2026 no page shows this list: every card and plan line
// carries its own link (chosenBookLink below). The list stays as the check
// that each partner is tracked.
//
// Steps, in trip order: airport transfer → flights → stays → activities
// → food → between cities / car → extras. A step whose partner isn't
// tracked under the current config is LEFT OUT (with a reason the page
// can show), never filled with an untracked link.
//
// Deep links are built only from verified patterns (lib/bookLinks.ts).
// Where only the partner's tracked homepage is verified, the label says
// what to search there — a destination URL is never guessed.
import { LIVE_FOR_MS } from './priceLabel';
import { isKnownPaidSight } from './paidSights';
import { TP_BY_CATEGORY, TP_PARTNERS, tpLabel, type TpPartner } from './partnerLinks';
import { FIXED_PARTNERS, isCityPassCity, stay22Cards, stay22Url, type PartnerCard } from './partnerCatalog';
import { OMIO_PROMO, omioPromoActive } from './omioPromo';
import { trackedProductUrl } from './viator';
import {
  BOOK_SOURCE_NAMES,
  type AffiliateConfig,
  type BookSource,
  bookingSearchUrl,
  commissionDisclosure,
  discovercarsUrl,
  expediaSearchUrl,
  getyourguideUrl,
  klookSearchUrl,
  linkCarriesTracking,
  travelpayoutsUrl,
  aviasalesUrl,
  tripInvolvesDriving,
  viatorSearchUrl,
  tiqetsSearchUrl,
  cruiseboundUrl,
} from './bookLinks';
import { CITY_IATA } from './duffel';
import { slotLink } from './linkSources';
import { omioSells, railFor, railLegs, TRAIN } from './railRoutes';
import { normPlace } from './normPlace';
import type { TripPlan } from './tripPlan';
import { stopDates } from './tripPlan';
import { dayLabel } from './displayDate';

export type BookStep = 'transfer' | 'flights' | 'stays' | 'activities' | 'cruise' | 'food' | 'ground' | 'extras';

export const BOOK_STEP_TITLES: Record<BookStep, string> = {
  transfer: 'Airport transfer',
  flights: 'Flights',
  stays: 'Stays',
  activities: 'Things to do',
  cruise: 'Cruise',
  food: 'Food',
  ground: 'Getting around',
  extras: 'Travel extras',
};

export type BookItem = {
  step: BookStep;
  source: BookSource;
  provider: string;
  city?: string;
  label: string; // button text, ends with ↗
  url: string;
  hint?: string; // what to do on the partner's site, when it's a homepage
  offer?: string; // a partner promo, shown only inside its valid window
  exact?: boolean; // opens that very offer; everything else is a search
  disclosure: string;
};

export type FlightOfferLink = { airline: string; price: number; currency: string; bookUrl?: string };

export type PlanBookings = {
  items: BookItem[];
  missing: { step: BookStep; reason: string }[];
};

function item(step: BookStep, source: BookSource, url: string, label: string, config: AffiliateConfig, extra: Partial<BookItem> = {}): BookItem {
  return { step, source, provider: BOOK_SOURCE_NAMES[source], url, label, disclosure: commissionDisclosure(source, config), ...extra };
}

export function planBookings(
  trip: TripPlan,
  config: AffiliateConfig,
  opts: { flightOffers?: FlightOfferLink[]; originIata?: string | null; destinationIata?: string | null } = {}
): PlanBookings {
  const items: BookItem[] = [];
  const missing: PlanBookings['missing'] = [];
  const first = trip.stops[0]?.city ?? trip.days[0]?.city ?? '';
  const cities = trip.stops.length ? trip.stops.map((s) => s.city) : [...new Set(trip.days.map((d) => d.city).filter(Boolean))];

  // 1 — airport transfer (Welcome Pickups via Travelpayouts).
  if (first && linkCarriesTracking('welcomepickups', config)) {
    items.push(
      item('transfer', 'welcomepickups', travelpayoutsUrl('welcomepickups', config), `Airport transfer in ${first} on Welcome Pickups ↗`, config, {
        city: first,
        hint: `Enter your arrival airport in ${first}, your flight and your hotel.`,
      })
    );
  } else if (first) missing.push({ step: 'transfer', reason: 'Airport transfers aren’t available yet.' });

  // 2 — flights: the live offers' own links (LetsFG), then a tracked search.
  const offers = (opts.flightOffers ?? []).filter((o) => typeof o.bookUrl === 'string' && /^https:\/\//.test(o.bookUrl));
  for (const o of offers.slice(0, 3)) {
    items.push(
      item('flights', 'letsfg', o.bookUrl as string, `${o.airline} · ${o.currency === 'USD' ? `$${o.price.toLocaleString('en-US')}` : `${o.price.toLocaleString()} ${o.currency}`} on LetsFG ↗`, config)
    );
  }
  if (linkCarriesTracking('aviasales', config)) {
    const deep = aviasalesUrl(
      {
        origin: opts.originIata ?? null,
        destination: opts.destinationIata ?? null,
        depart: trip.startDate,
        ret: trip.endDate,
        adults: trip.adults,
      },
      config
    );
    items.push(
      item('flights', 'aviasales', deep.url, `Compare flights on Aviasales ↗`, config, {
        hint: deep.deep ? undefined : `Search ${trip.origin ? `${trip.origin} → ` : ''}${first}${trip.startDate ? ` for ${new Date(`${trip.startDate}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}` : ''} there.`,
      })
    );
  } else if (!offers.length) missing.push({ step: 'flights', reason: 'Flight booking isn’t available yet.' });

  // 3 — stays per stop: Expedia (camref) and Booking.com (aid) only when tracked.
  const legs = stopDates(trip);
  for (const city of cities) {
    const leg = legs.find((l) => l.city === city);
    const before = items.length;
    if (linkCarriesTracking('expedia', config)) {
      const url = leg ? expediaSearchUrl({ city, checkin: leg.checkin, checkout: leg.checkout }, config) : expediaSearchUrl({ city, checkin: '', checkout: '' }, config);
      items.push(item('stays', 'expedia', url, `Hotels in ${city} on Expedia ↗`, config, { city }));
    }
    if (linkCarriesTracking('booking', config) && leg) {
      items.push(item('stays', 'booking', bookingSearchUrl({ city, checkin: leg.checkin, checkout: leg.checkout, adults: trip.adults, childrenAges: trip.childAges }, config), `Hotels in ${city} on Booking.com ↗`, config, { city }));
    }
    if (items.length === before) missing.push({ step: 'stays', reason: `Hotel booking for ${city} isn’t available yet.` });
  }

  // 4 — activities per city: Viator (search), Klook (search), GetYourGuide (home).
  for (const city of cities) {
    items.push(item('activities', 'viator', viatorSearchUrl(city), `Tours & tickets in ${city} on Viator ↗`, config, { city }));
    items.push(item('activities', 'klook', klookSearchUrl(city, config), `Activities in ${city} on Klook ↗`, config, { city }));
    items.push(item('activities', 'getyourguide', getyourguideUrl(city, config), `Activities on GetYourGuide ↗`, config, { city, hint: `Search “${city}” there.` }));
    items.push(item('activities', 'tiqets', tiqetsSearchUrl(city, config), `Museum & attraction tickets in ${city} on Tiqets ↗`, config, { city }));
  }

  // 4b — a cruise trip: Cruisebound's tracked link, as given.
  const cruise = cruiseboundUrl(config);
  if (tripInvolvesCruise(trip)) {
    if (cruise) items.push(item('cruise', 'cruisebound', cruise, 'Cruises on Cruisebound ↗', config, { hint: 'Search your cruise line, dates and departure port there.' }));
    else missing.push({ step: 'cruise', reason: 'Cruise booking isn’t available yet.' });
  }

  // 5 — food: tours with a tracked partner (Viator food tours search).
  for (const city of cities) {
    items.push(item('food', 'viator', viatorSearchUrl(`${city} food tour`), `Food tours in ${city} on Viator ↗`, config, { city }));
  }

  // 6 — getting around: Omio between cities, a car when the plan drives.
  const omio = slotLink('omio', config.slots ?? {});
  if (cities.length > 1 && omio && linkCarriesTracking('omio', config)) {
    items.push(
      item('ground', 'omio', omio, 'Trains & buses on Omio ↗', config, {
        hint: `Enter ${cities.slice(0, 2).join(' → ')} and your date there.`,
        ...(omioPromoActive(Boolean(config.omioPromo)) ? { offer: OMIO_PROMO.text } : {}),
      })
    );
  } else if (cities.length > 1) missing.push({ step: 'ground', reason: 'Train and bus booking isn’t available yet.' });
  if (tripInvolvesDriving(trip)) {
    items.push(item('ground', 'discovercars', discovercarsUrl(config), 'Rental cars on DiscoverCars ↗', config, { hint: `Enter pickup in ${first} and your dates there.` }));
  }

  // 7 — extras: travel eSIM.
  if (linkCarriesTracking('airalo', config)) {
    items.push(item('extras', 'airalo', travelpayoutsUrl('airalo', config), 'Travel eSIM on Airalo ↗', config));
  }

  // Never a link that earns nothing labelled "book": drop any that slipped in.
  return { items: items.filter((i) => i.source === 'letsfg' || linkCarriesTracking(i.source, config)), missing };
}

/** A cruise was chosen, or the trip itself is one (not a dinner or river-boat outing). */
export function tripInvolvesCruise(trip: Pick<TripPlan, 'title' | 'summary' | 'chosen'>): boolean {
  const pick = (trip.chosen ?? []).find((c) => c.step === 'cruise');
  if (pick) return !pick.own;
  const OUTING = /\b(dinner|lunch|sunset|river|harbou?r|bay|canal|boat|island|seine|thames|bosphorus|day|night|evening|champagne|sightseeing) cruises?\b/gi;
  return /\bcruises?\b/i.test(`${trip.title} ${trip.summary}`.replace(OUTING, ''));
}

/** The steps of the chat flow, in planBookings' words. */
const STEP_TO_BOOK: Record<string, BookStep> = {
  arrival: 'transfer',
  flights: 'flights',
  stay: 'stays',
  activities: 'activities',
  food: 'food',
  ground: 'ground',
  cruise: 'cruise',
};

// A ticketed sight (museum, palace, tower…) books best on Tiqets; tours,
// walks and experiences on Viator.
const TICKETED = /\b(museum|museu|musée|museo|gallery|galleria|palace|palácio|palacio|castle|castelo|tower|torre|cathedral|basilica|church|monastery|mosteiro|abbey|zoo|aquarium|oceanário|oceanarium|gardens?|park|tombs?|temple|shrine|observatory|observation deck|monument|fortress|ruins|archaeological|ticket|tickets|entry|admission|pass)\b/i;
const TOURISH = /\b(tour|walk|walking|class|cooking|tasting|cruise|boat|sail|hike|trek|day trip|excursion|safari|kayak|dinner|experience|guided)\b/i;
export function prefersTiqets(place: string): boolean {
  return TICKETED.test(place) && !TOURISH.test(place);
}

/** Links that open the very thing on the card: a LetsFG fare, or a Viator product with our PID. */
export function exactLink(step: string, url: string | null | undefined): { source: BookSource; url: string } | null {
  if (!url) return null;
  if (step === 'flights' && /^https:\/\/([a-z0-9-]+\.)*letsfg\.co\//i.test(url)) return { source: 'letsfg', url };
  if (step === 'activities' || step === 'food') {
    const tracked = trackedProductUrl(url);
    if (tracked && !/\/searchResults\//i.test(tracked)) return { source: 'viator', url: tracked };
  }
  return null;
}

// "Book on X" only for a link to that very offer. Every other tracked link
// is a search (or the partner's front page), and its button says so.
function link(step: BookStep, source: BookSource, url: string, config: AffiliateConfig, extra: Partial<BookItem> & { exact?: boolean; what?: string } = {}): BookItem {
  const { exact = false, what, ...rest } = extra;
  const name = BOOK_SOURCE_NAMES[source];
  return { ...item(step, source, url, exact ? `Book on ${name} ↗` : `Search ${what ? `${what} ` : ''}on ${name} ↗`, config), exact, ...rest };
}

/** Airport codes for the trip: looked up by the server, else the built-in table. */
export function tripAirports(trip: TripPlan): { from: string | null; to: string | null } {
  const known = CITY_IATA as Record<string, string | undefined>;
  const first = trip.stops[0]?.city ?? '';
  return { from: trip.airports?.from ?? known[trip.origin ?? ''] ?? null, to: trip.airports?.to ?? known[first] ?? null };
}

function flightSearch(trip: TripPlan, config: AffiliateConfig): BookItem | null {
  // Without the Aviasales marker, flights still reach an earning site: the
  // Alternative Airlines fixed link, with the route and dates to enter there.
  if (!linkCarriesTracking('aviasales', config)) {
    const dest = trip.stops[0]?.city;
    const route = trip.origin && dest ? `${trip.origin} to ${dest}` : '';
    const when = trip.startDate ? `, ${trip.startDate}${trip.endDate ? ` to ${trip.endDate}` : ''}` : '';
    return link('flights', 'alternativeairlines', FIXED_PARTNERS.alternativeairlines.url, config, { hint: route ? `Enter ${route}${when} there.` : 'Enter your route and dates there.' });
  }
  const code = tripAirports(trip);
  // Children of 2 and older (or of unknown age) need a seat.
  const seats = trip.adults + Math.max(0, trip.children - (trip.childAges ?? []).filter((a) => a < 2).length);
  const deep = aviasalesUrl({ origin: code.from, destination: code.to, depart: trip.startDate, ret: trip.endDate, adults: Math.min(9, seats) }, config);
  return link('flights', 'aviasales', deep.url, config, deep.deep ? {} : { hint: 'Enter your route and dates there.' });
}

const CAR = /\b(rental car|car rental|car hire|hire car|rent a car|self-drive)\b/i;
const ON_THE_SPOT = /\b(metro|subway|underground|tram|public (transport|transit|bus)|city bus|local bus|on my own|walk|walking|airport (bus|train|express)|train|bus|ferry|rail)\b/i;
const PASS = /\b(pass|passes|metro card|travel ?card|metro|subway|tram|city card)\b/i;

/** The stay alternative offered beside the cards while the Vrbo link is set. */
export const VRBO_CHOICE = 'A whole home on Vrbo';

/** checkedAt: when the live price behind liveUrl was checked. A fare link older than 30 minutes is never "Book it now" (P0, Jan 2 2027). */
export type LinkChoice = { step: string; label?: string; place?: string | null; city?: string | null; liveUrl?: string | null; usd?: number | null; checkedAt?: string | null };

/** A fare link (LetsFG) is bookable as that exact fare only while its price is live. */
export function fareLinkStale(checkedAt: string | null | undefined, now = Date.now()): boolean {
  if (checkedAt === undefined) return false;
  const at = checkedAt ? Date.parse(checkedAt) : NaN;
  return !(Number.isFinite(at) && now - at <= LIVE_FOR_MS);
}

// A free sight — a park, a square, a viewpoint, a stroll — has nothing to
// book: never a Viator search (owner, Dec 25 2026).
const FREE_SIGHT = /\b(park|parque|garden|gardens|jardin|jardim|square|plaza|praça|piazza|place des|viewpoint|miradouro|mirador|lookout|belvedere|beach|promenade|stroll|wander|neighbou?rhood walk|old town walk|waterfront|riverside|boardwalk|free (entry|museum|admission))\b/i;
const PAID_THING = /\b(tour|guided|tickets?|skip|class|cruise|admission|entry ticket|pass|tasting|show)\b/i;
/** Free to visit. Never a known ticketed sight (Park Güell, Tram 28), whatever its words or a $0 estimate say (P0, Jan 2 2027). */
export const isFreeSight = (text: string, usd?: number | null): boolean => !isKnownPaidSight(text) && (usd === 0 || (FREE_SIGHT.test(text) && !PAID_THING.test(text)));

/** The leg a ground pick names ("Train Madrid → Barcelona"): the two adjacent stops in the text, in order. */
export function legOfText(text: string, trip: TripPlan | null): { from: string; to: string } | null {
  const stops = trip?.stops ?? [];
  const t = normPlace(text);
  for (let i = 0; i < stops.length - 1; i++) {
    const a = t.indexOf(normPlace(stops[i].city));
    const b = t.indexOf(normPlace(stops[i + 1].city));
    if (a >= 0 && b > a) return { from: stops[i].city, to: stops[i + 1].city };
  }
  return null;
}

/** The transfer company a pick's words name, if any (P0, Jan 2 2027). */
export function namedTransferProvider(text: string): 'kiwitaxi' | 'welcomepickups' | 'gettransfer' | null {
  if (/\bkiwi\s*taxi\b/i.test(text)) return 'kiwitaxi';
  if (/\bwelcome\s*pick\s*-?\s*ups?\b/i.test(text)) return 'welcomepickups';
  if (/\bget\s*transfer\b/i.test(text)) return 'gettransfer';
  return null;
}

/**
 * The tracked link for ONE choice, on its card and later on its plan line.
 * The live offer's own page when there is one, else a tracked search for
 * that very thing. Null when nothing is tracked for it, or when there is
 * nothing to book (the metro from the airport): never an untracked link.
 */
export function chosenBookLink(choice: LinkChoice, trip: TripPlan | null, config: AffiliateConfig): BookItem | null {
  const found = exactLink(choice.step, choice.liveUrl);
  const exact = found && found.source === 'letsfg' && fareLinkStale(choice.checkedAt) ? null : found;
  const step = STEP_TO_BOOK[choice.step];
  if (exact && step) return link(step, exact.source, exact.url, config, { exact: true, city: choice.city ?? undefined });
  const city = choice.city || trip?.stops[0]?.city || '';
  const place = (choice.place ?? '').trim();
  const text = `${choice.label ?? ''} ${place}`;
  const near = (x: string) => (city && !x.toLowerCase().includes(city.toLowerCase()) ? `${x} ${city}` : x);
  switch (choice.step) {
    case 'arrival':
      if (CAR.test(text)) return link('transfer', 'discovercars', discovercarsUrl(config), config, { hint: `Enter pickup in ${city} and your dates there.` });
      if (ON_THE_SPOT.test(text)) return null;
    {
      // P0 (Jan 2 2027): a pick that names its provider opens that provider,
      // or nothing: "Kiwitaxi" on the card never books on Welcome Pickups.
      const named = namedTransferProvider(text);
      const welcome = () => link('transfer', 'welcomepickups', travelpayoutsUrl('welcomepickups', config), config, { city, hint: `Enter your arrival airport in ${city}, your flight and your hotel.` });
      const tp = (id: 'kiwitaxi' | 'gettransfer') => item('transfer', id, TP_PARTNERS[id].url, tpLabel(id), config, { city, hint: city ? `Enter your arrival airport and your hotel in ${city} there.` : 'Enter your arrival airport and your hotel there.' });
      if (named === 'welcomepickups') return linkCarriesTracking('welcomepickups', config) ? welcome() : null;
      if (named) return linkCarriesTracking(named, config) ? tp(named) : null;
      if (linkCarriesTracking('welcomepickups', config)) return welcome();
      // Dec 31, 2026: without Welcome Pickups a booked transfer still earns, on Kiwitaxi.
      if (linkCarriesTracking('kiwitaxi', config)) return tp('kiwitaxi');
      return null;
    }
    case 'flights':
      return trip ? flightSearch(trip, config) : null;
    case 'stay': {
      const leg = trip ? stopDates(trip).find((l) => l.city === city) : undefined;
      const homes = choice.label === VRBO_CHOICE ? slotLink('vrbo', config.slots ?? {}) : null;
      if (homes) return link('stays', 'vrbo', homes, config, { city, hint: `Enter ${city}, your dates and your party there.` });
      const where = place && city && !place.toLowerCase().includes(city.toLowerCase()) ? `${place}, ${city}` : place || city;
      if (linkCarriesTracking('expedia', config)) return link('stays', 'expedia', expediaSearchUrl({ city: where, checkin: leg?.checkin ?? '', checkout: leg?.checkout ?? '' }, config), config, { city });
      if (linkCarriesTracking('booking', config) && leg && trip) return link('stays', 'booking', bookingSearchUrl({ city: where, checkin: leg.checkin, checkout: leg.checkout, adults: trip.adults, childrenAges: trip.childAges }, config), config, { city });
      // Dec 31, 2026: Booking.com's tracked CJ link, so a stay pick always earns.
      return link('stays', 'bookingcj', FIXED_PARTNERS.bookingcj.url, config, { city, what: 'hotels', hint: enterThere(where, leg?.checkin, leg?.checkout) });
    }
    case 'activities': {
      const q = place || choice.label || '';
      if (isFreeSight(text, choice.usd)) return null;
      if (q && prefersTiqets(q)) return link('activities', 'tiqets', tiqetsSearchUrl(near(q), config), config, { city });
      return link('activities', 'viator', viatorSearchUrl(near(q || city)), config, { city });
    }
    case 'food':
      // No restaurant-booking partner yet, so this is a food tour search and says so.
      // A restaurant is never sent to a food-tour search (owner, Dec 25 2026): no link until a restaurant partner exists.
      if (TOURISH.test(text) && !/\bdinner\b/i.test(text)) return link('food', 'viator', viatorSearchUrl(near(place || choice.label || '')), config, { city });
      return null;
    case 'ground': {
      // The train of THIS leg only: a line that serves one end isn't the leg's
      // (Dec 25 audit: Lisbon → Madrid said "Enter Madrid to Barcelona").
      const named = legOfText(text, trip);
      const anyRail = TRAIN.test(text) && !CAR.test(choice.label ?? '') ? railFor(trip, text) : null;
      const rail = anyRail && (!named || (normPlace(anyRail.from) === normPlace(named.from) && normPlace(anyRail.to) === normPlace(named.to)) || (normPlace(anyRail.from) === normPlace(named.to) && normPlace(anyRail.to) === normPlace(named.from))) && ` ${normPlace(text)} `.includes(` ${normPlace(anyRail.from)} `) && ` ${normPlace(text)} `.includes(` ${normPlace(anyRail.to)} `) ? anyRail : (trip?.stops.length ?? 0) <= 1 || (!named && (trip?.stops.length ?? 0) === 2) ? anyRail : null;
      if (rail?.line.url) {
        // Omio doesn't sell this line: the railway's own site, called what it is.
        return { ...link('ground', 'rail', rail.line.url, config, { city, hint: `Enter ${rail.from} to ${rail.to} and your date there.` }), provider: `the official ${rail.line.site} site`, label: `Search on the official ${rail.line.site} site ↗`, disclosure: 'You book and pay on the railway’s official site. Fujin earns nothing on this link.' };
      }
      if (!rail && (CAR.test(text) || /\bcar\b/i.test(text))) return link('ground', 'discovercars', discovercarsUrl(config), config, { hint: `Enter pickup in ${city} and your dates there.` });
      if (PASS.test(text)) return link('ground', 'klook', klookSearchUrl(`${city} transport pass`, config), config, { city });
      const omio = slotLink('omio', config.slots ?? {});
      const covered = !trip?.stops.length || trip.stops.some((x) => omioSells(x.country ?? ''));
      if (omio && covered && linkCarriesTracking('omio', config)) {
        // The leg this pick is for, never the trip's first two cities (Dec 25: the hint named the wrong route).
        const legs = rail ? `${rail.from} to ${rail.to}` : named ? `${named.from} to ${named.to}` : (trip?.stops.length ?? 0) === 2 ? trip!.stops.map((x) => x.city).join(' to ') : '';
        return link('ground', 'omio', omio, config, { hint: legs ? `Enter ${legs} and your date there.` : undefined, ...(omioPromoActive(Boolean(config.omioPromo)) ? { offer: OMIO_PROMO.text } : {}) });
      }
      return null;
    }
    case 'cruise': {
      const url = cruiseboundUrl(config);
      return url ? link('cruise', 'cruisebound', url, config, { hint: place ? `Search “${place}” there.` : undefined }) : null;
    }
    case 'extras':
      return tripExtras(config, trip?.stops?.[0]?.city).find((x) => x.label === choice.label)?.link ?? null;
    default:
      return null;
  }
}

/**
 * Hotel sites to compare in the planner stay step (owner, Dec 29, 2026:
 * "Build the cards"). Agoda through Stay22, prefilled with this stop's city,
 * the plan's dates for it and the adults. Empty without a trip or a city.
 */
export function stayPartnerCards(trip: TripPlan | null, city: string): PartnerCard[] {
  const place = (city ?? '').trim();
  if (!trip || !place) return [];
  const leg = stopDates(trip).find((l) => l.city === place);
  return stay22Cards('planStay', { city: place, checkin: leg?.checkin, checkout: leg?.checkout, adults: trip.adults });
}

/** What to type on a partner's own search: the place and, when known, the dates. */
function enterThere(place: string, checkin?: string, checkout?: string): string {
  const where = place ? `“${place}”` : 'your city';
  return checkin && checkout ? `Enter ${where}, ${dayLabel(checkin, false)} to ${dayLabel(checkout)} there.` : `Enter ${where} and your dates there.`;
}

/** Other partners for the same step, folded into a card's details. */
export function otherLinks(step: string, city: string, trip: TripPlan | null, config: AffiliateConfig, shown: BookSource | null): BookItem[] {
  const out: BookItem[] = [];
  if (step === 'flights' && trip) {
    const f = flightSearch(trip, config);
    if (f) out.push(f);
    // Dec 31, 2026: every approved flight seller beside the card, so the
    // traveler can compare and every booking still earns.
    const dest = trip.stops[0]?.city ?? city;
    const route = trip.origin && dest ? `${trip.origin} to ${dest}` : '';
    const hint = route ? `Enter ${route}${trip.startDate ? `, ${dayLabel(trip.startDate)}${trip.endDate ? ` to ${dayLabel(trip.endDate)}` : ''}` : ''} there.` : 'Enter your route and dates there.';
    const kiwi = dest ? stay22Url('kiwi', { city: dest, checkin: trip.startDate ?? undefined, checkout: trip.endDate ?? undefined, adults: trip.adults }) : null;
    out.push(link('flights', 'tripcom', FIXED_PARTNERS.tripcomflights.url, config, { what: 'flights', hint }));
    if (kiwi) out.push(link('flights', 'kiwi', kiwi, config, { what: 'flights', hint: trip.origin ? `Enter ${trip.origin} as your departure there.` : undefined }));
    out.push(link('flights', 'bookingcj', FIXED_PARTNERS.bookingcj.url, config, { what: 'flights', hint }));
    if (f?.source !== 'alternativeairlines') out.push(link('flights', 'alternativeairlines', FIXED_PARTNERS.alternativeairlines.url, config, { what: 'flights', hint }));
  }
  if (step === 'stay' && city) {
    const all = chosenBookLink({ step, city }, trip, config);
    if (all && all.source !== shown) out.push(all);
    const leg = trip ? stopDates(trip).find((l) => l.city === city) : undefined;
    const hint = enterThere(city, leg?.checkin, leg?.checkout);
    if (all?.source !== 'bookingcj') out.push(link('stays', 'bookingcj', FIXED_PARTNERS.bookingcj.url, config, { city, what: 'hotels', hint }));
    out.push(link('stays', 'tripcom', FIXED_PARTNERS.tripcomhotels.url, config, { city, what: 'hotels', hint }));
  }
  if (step === 'ground') {
    // Dec 31, 2026: Trip.com sells trains in Europe and Asia; offered beside a real train leg only.
    const leg = railLegs(trip)[0];
    if (leg) out.push(link('ground', 'tripcom', FIXED_PARTNERS.tripcomtrains.url, config, { what: 'trains', hint: `Enter ${leg.from} to ${leg.to} and your date there.` }));
    if (trip && tripInvolvesDriving(trip)) {
      out.push(...tpLinks('ground', TP_BY_CATEGORY.cars, city, config));
      // Partner wiring (Jan 2 2027): the CJ car links from the car search results, fixed links used as given.
      const carHint = city ? `Enter pickup in ${city} and your dates there.` : 'Enter your pickup city and dates there.';
      out.push(link('ground', 'carla', FIXED_PARTNERS.carla.url, config, { what: 'rental cars', hint: carHint }));
      out.push(link('ground', 'vipcars', FIXED_PARTNERS.vipcars.url, config, { what: 'rental cars', hint: carHint }));
    }
  }
  if (step === 'activities' && city) {
    out.push(
      link('activities', 'viator', viatorSearchUrl(city), config, { city }),
      link('activities', 'tiqets', tiqetsSearchUrl(city, config), config, { city }),
      link('activities', 'klook', klookSearchUrl(city, config), config, { city }),
      link('activities', 'getyourguide', getyourguideUrl(city, config), config, { city, hint: `Enter “${city}” there.` }),
      ...tpLinks('activities', TP_BY_CATEGORY.activities, city, config)
    );
    // Partner wiring (Jan 2 2027): CityPASS, only in the cities it covers.
    if (isCityPassCity(city)) out.push(link('activities', 'citypass', FIXED_PARTNERS.citypass.url, config, { what: 'city passes', city, hint: `Pick the ${city} pass there.` }));
  }
  if (step === 'arrival') {
    out.push(...tpLinks('transfer', TP_BY_CATEGORY.transfers, city, config));
    // Dec 26, 2026: Welcome Pickups through the existing Travelpayouts wiring, only when the marker makes it tracked.
    if (linkCarriesTracking('welcomepickups', config)) out.push(link('transfer', 'welcomepickups', travelpayoutsUrl('welcomepickups', config), config, { what: 'airport pickups', hint: city ? `Enter your flight and “${city}” there.` : undefined }));
    out.push(link('transfer', 'bookingcj', FIXED_PARTNERS.bookingcj.url, config, { what: 'airport taxis', hint: city ? `Open Airport taxis there and enter your flight and “${city}”.` : 'Open Airport taxis there and enter your flight.' }));
  }
  // Dec 26, 2026: food tours on the food step, from the approved activity partners' own search builders.
  if (step === 'food' && city) {
    out.push(
      link('food', 'tiqets', tiqetsSearchUrl(`${city} food tour`, config), config, { what: 'food tours', city }),
      link('food', 'klook', klookSearchUrl(`${city} food tour`, config), config, { what: 'food tours', city }),
      link('food', 'viator', viatorSearchUrl(`${city} food tour`), config, { what: 'food tours', city }),
      link('food', 'getyourguide', getyourguideUrl(city, config), config, { what: 'food tours', city, hint: `Enter “${city} food tour” there.` })
    );
  }
  return out.filter((l) => l.source !== shown);
}

/** Travelpayouts short links: the partner's site, labelled "Search on X". */
function tpLinks(step: BookStep, ids: TpPartner[], city: string, config: AffiliateConfig): BookItem[] {
  return ids
    .filter((id) => linkCarriesTracking(id, config))
    .map((id) => item(step, id, TP_PARTNERS[id].url, tpLabel(id), config, { hint: city ? `${TP_PARTNERS[id].what}. Enter “${city}” there.` : `${TP_PARTNERS[id].what}.` }));
}

export type Extra = { label: string; detail: string; source: BookSource; link: BookItem };
/**
 * Extras with a tracked link right now. A program that is still pending has
 * no link, so its card does not exist. No price is claimed for any of them.
 */
export function tripExtras(config: AffiliateConfig, city?: string): Extra[] {
  const slots = config.slots ?? {};
  const out: Extra[] = [];
  const add = (source: BookSource, url: string | null, label: string, detail: string) => {
    if (url) out.push({ label, detail, source, link: link('extras', source, url, config) });
  };
  // Airalo: the Travelpayouts link when its marker is set, else Stay22's
  // Allez link for the trip's first city (owner, Dec 24, 2026).
  add('airalo', linkCarriesTracking('airalo', config) ? travelpayoutsUrl('airalo', config) : city ? stay22Url('airalo', { city }) : null, 'Travel eSIM', 'Mobile data from the moment you land, without a new SIM card.');
  add('safetywing', slotLink('safetywing', slots), 'Travel medical insurance', 'Read what the policy covers and excludes before you buy.');
  add('bounce', FIXED_PARTNERS.bounce.url, 'Luggage storage', 'Leave your bags near the sights on your first or last day.');
  add('prioritypass', linkCarriesTracking('prioritypass', config) && config.travelpayoutsPrograms?.prioritypass ? travelpayoutsUrl('prioritypass', config) : null, 'Airport lounge', 'A quiet seat before the flight. Check which lounges your airport has.');
  // Travelpayouts short links (Dec 20, 2026): each opens the partner's site.
  const tp = (id: TpPartner, label: string, detail: string) => {
    if (linkCarriesTracking(id, config)) out.push({ label, detail, source: id, link: item('extras', id, TP_PARTNERS[id].url, tpLabel(id), config) });
  };
  if (!out.some((x) => x.label === 'Luggage storage')) tp('radicalstorage', 'Luggage storage', 'Leave your bags near the sights on your first or last day.');
  tp('gocity', 'City pass', 'Many sights for one price. Worth it when you plan three or more paid sights a day.');
  if (!out.some((x) => x.label === 'Travel eSIM')) tp('yesim', 'Travel eSIM', 'Mobile data from the moment you land, without a new SIM card.');
  tp('airhelp', 'If your flight is late', 'A delay of 3 hours or more, or a cancellation, can mean compensation. Check your flight.');
  // Dec 26, 2026 (owner: wire every approved extra): a second eSIM, a second claims service and bike hire.
  tp('saily', 'Travel eSIM, another option', 'Compare data plans before you pick one.');
  tp('compensair', 'Flight delay claims, another option', 'Compare the share each service keeps before you claim.');
  tp('bikesbooking', 'Scooter or bike rental', 'Get around on two wheels where the city allows it.');
  return out;
}

/**
 * One disclosure for links shown together. Commission is claimed only for
 * the links whose own disclosure claims it (supplier audit, Jan 2 2027:
 * "You book and pay on LetsFG, Expedia… Fujin may earn a commission on these
 * links" read as a claim on the LetsFG fare, which earns nothing). Links that
 * earn nothing (LetsFG, Ignav, untracked links) and official railway links
 * are named apart.
 */
export function disclosureText(links: Pick<BookItem, 'source' | 'provider' | 'disclosure'>[]): string {
  if (!links.length) return '';
  const uniq = (xs: string[]) => [...new Set(xs)];
  const names = uniq(links.map((l) => l.provider));
  const earns = (l: Pick<BookItem, 'source' | 'disclosure'>) => l.source !== 'rail' && /may earn a commission/i.test(l.disclosure);
  const earning = uniq(links.filter(earns).map((l) => l.provider));
  const nothing = uniq(links.filter((l) => l.source !== 'rail' && !earns(l) && /earns nothing/i.test(l.disclosure)).map((l) => l.provider)).filter((n) => !earning.includes(n));
  const official = links.some((l) => l.source === 'rail');
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  const claim = !earning.length
    ? ''
    : earning.length < names.length
      ? ` Fujin may earn a commission on the ${list(earning)} link${earning.length === 1 ? '' : 's'}. It costs you nothing extra.`
      : ' Fujin may earn a commission on these links. It costs you nothing extra.';
  const none = nothing.length ? ` Fujin earns nothing on the ${list(nothing)} link${nothing.length === 1 ? '' : 's'}.` : '';
  return `You book and pay on ${names.join(', ')}.${claim}${none}${official ? ' Fujin earns nothing on the official railway link.' : ''}`;
}
