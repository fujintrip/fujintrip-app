// Partner catalogue (owner, Dec 24, 2026): tracked links the owner
// supplied, used exactly as given. Two kinds:
//
//  1. Stay22 Allez links (AID fujintrip). Stay22's documented deep link
//     https://www.stay22.com/allez/{provider}?aid=fujintrip&address=…
//     &checkin=YYYY-MM-DD&checkout=YYYY-MM-DD&adults=n opens the partner's
//     own search for that place. Only values from the traveller's own
//     search are filled in; an empty field is left out, never guessed.
//     Stay22's live-price API is waitlist-only and is NOT called, so no
//     Stay22 card shows a price: "Check price on {provider}".
//  2. Fixed click links (CJ: Carla, Expedia, VIP Cars; Awin: Alternative
//     Airlines; Bounce). They open the partner's site, not this search,
//     so they read "Search on X" and show the traveller's details to
//     enter there. Nothing is prefilled and no price is claimed.
//
// Commission: every link here carries the owner's tracking, so copy may
// say "may earn a commission". No rate is ever printed to travellers.
// Expedia's CJ link pays nothing on air or cruises (owner, Dec 24), so it
// is never offered on the flights or cruises tabs.
// Not here on purpose: Lufthansa / Brussels Airlines (pending approval).
// Booking.com's CJ link pays per session only; no car commission is claimed.

export const STAY22_AID = 'fujintrip';

export const STAY22_PROVIDERS = {
  booking: { name: 'Booking.com', what: 'Hotels and apartments' },
  expedia: { name: 'Expedia', what: 'Hotels and vacation rentals' },
  hotels: { name: 'Hotels.com', what: 'Hotels' },
  vrbo: { name: 'Vrbo', what: 'Whole homes and vacation rentals' },
  agoda: { name: 'Agoda', what: 'Hotels, strong in Asia' },
  klook: { name: 'Klook', what: 'Tours, tickets and passes' },
  getyourguide: { name: 'GetYourGuide', what: 'Tours and tickets' },
  viator: { name: 'Viator', what: 'Tours and experiences' },
  tripadvisor: { name: 'Tripadvisor', what: 'Things to do, with traveller reviews' },
  omio: { name: 'Omio', what: 'Trains, buses and ferries' },
  kiwi: { name: 'Kiwi.com', what: 'Flights and ground combinations' },
  airalo: { name: 'Airalo', what: 'Travel eSIM' },
} as const;

export type Stay22Provider = keyof typeof STAY22_PROVIDERS;

/** Which Stay22 providers each search tab offers, in order. */
export const STAY22_BY_TAB: Record<string, Stay22Provider[]> = {
  // Booking.com on stays is its CJ link now (addendum 2); Stay22's Booking
  // path was the interim and is dropped there to avoid two Booking cards.
  hotels: ['expedia', 'hotels', 'vrbo', 'agoda'],
  tours: ['getyourguide', 'viator', 'klook', 'tripadvisor'],
  buses: ['omio', 'kiwi'],
  extras: ['airalo'],
  // Planner stay step (owner, Dec 29, 2026: "Build the cards"): Agoda only.
  // Expedia and Vrbo already have their own links in that step.
  planStay: ['agoda'],
};

export type TravellerSearch = {
  city: string;
  checkin?: string; // YYYY-MM-DD, only when the traveller entered it
  checkout?: string; // YYYY-MM-DD, only when the traveller entered it
  adults?: number; // only when the traveller entered it
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The Stay22 Allez link, or null without a city (no address is guessed). */
export function stay22Url(provider: Stay22Provider, s: TravellerSearch): string | null {
  const city = (s.city ?? '').trim();
  if (!city || !(provider in STAY22_PROVIDERS)) return null;
  const p = new URLSearchParams({ aid: STAY22_AID, address: city });
  if (s.checkin && ISO_DAY.test(s.checkin)) p.set('checkin', s.checkin);
  if (s.checkout && ISO_DAY.test(s.checkout) && (!s.checkin || s.checkout > s.checkin)) p.set('checkout', s.checkout);
  if (s.adults && Number.isInteger(s.adults) && s.adults >= 1 && s.adults <= 30) p.set('adults', String(s.adults));
  return `https://www.stay22.com/allez/${provider}?${p.toString()}`;
}

export const FIXED_PARTNERS = {
  carla: {
    name: 'Carla Car Rental',
    url: 'https://www.dpbolvw.net/click-101959577-17094338',
    what: 'Rental cars from many companies',
    network: 'CJ',
  },
  vipcars: {
    name: 'VIP Cars',
    url: 'https://www.dpbolvw.net/click-101959577-17257114',
    what: 'Rental cars',
    network: 'CJ',
  },
  expediacj: {
    name: 'Expedia',
    url: 'https://www.tkqlhce.com/click-101959577-12639039',
    what: 'Hotels, cars, activities and packages',
    network: 'CJ',
  },
  alternativeairlines: {
    name: 'Alternative Airlines',
    url: 'https://www.awin1.com/cread.php?awinmid=28351&awinaffid=3193770',
    what: 'Flights from many airlines, with flexible payment options',
    network: 'Awin',
  },
  // Addendum, Dec 24 late (owner-verified CJ / Trip.com links, used as given;
  // no destination URL is hand-built even where CJ allows deep links).
  iberia: {
    name: 'Iberia',
    url: 'https://www.anrdoezrs.net/click-101959577-15736018',
    what: 'Flights on Iberia, the Spanish airline',
    network: 'CJ',
  },
  citypass: {
    name: 'CityPASS',
    url: 'https://www.tkqlhce.com/click-101959577-15733674',
    what: 'Save with a pass: several top attractions for one ticket',
    network: 'CJ',
  },
  tripcomflights: {
    name: 'Trip.com',
    url: 'https://www.trip.com/flights/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    what: 'Flights from many airlines',
    network: 'Trip.com',
  },
  tripcomhotels: {
    name: 'Trip.com',
    url: 'https://www.trip.com/hotels/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    what: 'Hotels worldwide',
    network: 'Trip.com',
  },
  bookingcj: {
    name: 'Booking.com',
    url: 'https://www.kqzyfj.com/click-101959577-17293139',
    what: 'Hotels, flights, attractions and airport taxis',
    network: 'CJ',
  },
  // Dec 26, 2026: Trip.com trains, generated from the owner-verified Trip.com
  // affiliate parameters above (same Allianceid / SID / trip_sub3) on Trip.com's
  // own trains page (checked live Dec 26: "Train Tickets … | Trip.com").
  // To confirm against the Trip.com dashboard (flagged in the report).
  tripcomtrains: {
    name: 'Trip.com',
    url: 'https://www.trip.com/trains/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    what: 'Train tickets in Europe and Asia',
    network: 'Trip.com',
  },
  bounce: {
    name: 'Bounce',
    url: 'https://go.bounce.com/FUJINTRIP85682564936',
    what: 'Luggage storage near the sights',
    network: 'Bounce',
  },
} as const;

export type FixedPartner = keyof typeof FIXED_PARTNERS;

/** Omio's tracked Impact link, owner-given Dec 26, 2026. Used exactly as given. */
export const OMIO_LINK = 'https://omio.sjv.io/Agb55R';

/** Haramain High Speed Railway, owner-given Dec 26, 2026: the railway's own site, no commission. */
export const HARAMAIN_URL = 'https://www.hhr.sa/en';

/** Tabs where Expedia's CJ link may appear (it pays nothing on air or cruises). */
export const EXPEDIA_CJ_TABS = ['hotels', 'cars', 'tours', 'packages'] as const;

export function partnerDisclosure(name: string): string {
  return `You book and pay on ${name}. Fujin may earn a commission if you book through this link — it costs you nothing extra.`;
}

export type PartnerCard = {
  id: string;
  name: string;
  what: string;
  href: string;
  label: string;
  /** Fixed links: the traveller's own details to type in there. */
  enterThere?: string;
  prefilled: boolean;
  disclosure: string;
};

export function stay22Cards(tab: string, s: TravellerSearch): PartnerCard[] {
  return (STAY22_BY_TAB[tab] ?? []).flatMap((id) => {
    const href = stay22Url(id, s);
    if (!href) return [];
    const { name, what } = STAY22_PROVIDERS[id];
    return [{ id: `stay22-${id}`, name, what, href, label: `Check price on ${name} ↗`, prefilled: true, disclosure: partnerDisclosure(name) }];
  });
}

export function fixedCard(id: FixedPartner, details: string): PartnerCard {
  const p = FIXED_PARTNERS[id];
  return {
    id,
    name: p.name,
    what: p.what,
    href: p.url,
    label: `Search on ${p.name} ↗`,
    enterThere: details ? `Enter there: ${details}` : 'Enter your trip details there.',
    prefilled: false,
    disclosure: partnerDisclosure(p.name),
  };
}

const fmtDay = (iso: string) => {
  if (!ISO_DAY.test(iso)) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
};

/** "Rome · Mar 10 – Mar 13 · 2 adults" from typed values only. */
export function tripDetailsLine(s: TravellerSearch): string {
  const parts: string[] = [];
  if (s.city?.trim()) parts.push(s.city.trim());
  const a = s.checkin ? fmtDay(s.checkin) : '';
  const b = s.checkout ? fmtDay(s.checkout) : '';
  if (a || b) parts.push(a && b ? `${a} – ${b}` : a || `until ${b}`);
  if (s.adults && s.adults >= 1) parts.push(`${s.adults} adult${s.adults > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

// ---- flights (owner, Dec 24, 2026) ----------------------------------------
// Earning flight sites: Alternative Airlines (Awin, fixed link) and Kiwi.com
// through Stay22 (prefilled with the destination, dates and adults the
// traveller entered). Neither shows a price. Expedia is never a flight card
// here: its CJ air commission is 0%.

export type FlightSearchTyped = {
  from: string;
  to: string;
  depart?: string | null;
  ret?: string | null;
  adults?: number;
};

/** "New York → Rome · Mar 10 – Mar 17 · 1 adult", typed values only. */
export function flightDetailsLine(f: FlightSearchTyped): string {
  const route = [f.from?.trim(), f.to?.trim()].filter(Boolean).join(' → ');
  const a = f.depart ? fmtDay(f.depart) : '';
  const b = f.ret ? fmtDay(f.ret) : '';
  const parts = [route];
  if (a) parts.push(b ? `${a} – ${b}` : `${a}, one way`);
  if (f.adults && f.adults >= 1) parts.push(`${f.adults} adult${f.adults > 1 ? 's' : ''}`);
  return parts.filter(Boolean).join(' · ');
}

/** CityPASS cities named by the owner (Dec 24); no other city is guessed. */
export const CITYPASS_CITIES = ['New York', 'Chicago', 'Boston', 'Seattle', 'San Francisco', 'Houston'];

export function isCityPassCity(city: string): boolean {
  const c = (city ?? '').trim().toLowerCase().replace(/,.*$/, '').replace(/^nyc$|^new york city$/, 'new york');
  return CITYPASS_CITIES.some((x) => x.toLowerCase() === c);
}

export function flightPartnerCards(f: FlightSearchTyped): PartnerCard[] {
  const details = flightDetailsLine(f);
  const out: PartnerCard[] = [];
  const kiwi = stay22Url('kiwi', { city: f.to, checkin: f.depart ?? undefined, checkout: f.ret ?? undefined, adults: f.adults });
  if (kiwi) {
    out.push({
      id: 'stay22-kiwi',
      name: 'Kiwi.com',
      what: 'Flights, including combinations of airlines other sites miss',
      href: kiwi,
      label: 'Check price on Kiwi.com ↗',
      enterThere: f.from?.trim() ? `Opens flights to ${f.to.trim()}: set ${f.from.trim()} as your departure there.` : undefined,
      prefilled: true,
      disclosure: partnerDisclosure('Kiwi.com'),
    });
  }
  for (const id of ['alternativeairlines', 'iberia', 'tripcomflights', 'bookingcj'] as const) {
    out.push({ ...fixedCard(id, details), ...(id === 'bookingcj' ? { what: 'Flights' } : {}), enterThere: details ? `Enter there: ${details}` : 'Enter your route and dates there.' });
  }
  return out;
}
