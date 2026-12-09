// Book links + commission disclosure — chat column rebuild (Dec 9, 2026).
//
// Every resource in the plan carries a real outbound book link. The
// disclosure is PER SOURCE and only claims what is verified:
//
//  - Ignav: booking URLs earn NO commission (verified Nov 2026,
//    lib/ignav.ts) — the old blanket "FujinTrip earns a commission"
//    label overclaimed for Ignav and is gone.
//  - LetsFG: commission UNVERIFIED (no facts on file) — no claim
//    either way, just where the traveler books and pays.
//  - Viator: Affiliate program active (PID P00333805, 8% confirmed
//    Nov 24, 2026) but the portal API setup is still pending and the
//    MCID that completes link tracking is not on file — disclose
//    with "may earn" until tracking is verified end to end.
//  - Booking.com: affiliate needs the Awin signup (not done) — no
//    commission claim.
//  - Omio: partner/affiliate application pending (form submitted
//    Nov 19, 2026, no affiliate ID yet) — plain link to omio.com,
//    no commission claim. No deep-link pattern is invented; the
//    traveler enters the route and dates on Omio.
//  - DiscoverCars: signup not done — no commission claim. It also
//    has no GET deep link (search needs numeric location IDs via
//    its autocomplete + a POST), so the link goes to its homepage
//    search and the label says so honestly.
//
// Search URLs are built deterministically from the traveler's own
// destination / dates / party — never invented parameters. Viator
// and Booking.com search patterns verified Dec 9, 2026.

export type BookSource = 'ignav' | 'letsfg' | 'viator' | 'booking' | 'discovercars' | 'omio';

export const VIATOR_AFFILIATE_PID = 'P00333805';

export const BOOK_SOURCE_NAMES: Record<BookSource, string> = {
  ignav: 'Ignav',
  letsfg: 'LetsFG',
  viator: 'Viator',
  booking: 'Booking.com',
  discovercars: 'DiscoverCars',
  omio: 'Omio',
};

// The disclosure line under every book link. Never a blanket claim:
// commission is claimed only where a program is verified active.
export function commissionDisclosure(source: BookSource): string {
  switch (source) {
    case 'ignav':
      return 'You book and pay on the provider’s site — FujinTrip earns nothing on this link.';
    case 'letsfg':
      return 'You book and pay on LetsFG’s site.';
    case 'viator':
      return 'You book and pay on Viator. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.';
    case 'booking':
      return 'You book and pay on Booking.com — FujinTrip earns nothing on this link.';
    case 'discovercars':
      return 'You book and pay on DiscoverCars — FujinTrip earns nothing on this link.';
    case 'omio':
      return 'You book and pay on Omio — FujinTrip earns nothing on this link.';
  }
}

// True only where commission may be claimed in copy. Ignav, Booking.com
// and DiscoverCars earn nothing today; LetsFG is unverified, so no
// claim; Viator's program is active (disclosed with "may").
export function earnsCommission(source: BookSource): boolean {
  return source === 'viator';
}

export function bookLinkLabel(source: BookSource, place?: string): string {
  const name = BOOK_SOURCE_NAMES[source];
  if (source === 'discovercars') return `Book a car on ${name} ↗`;
  return place ? `Book in ${place} on ${name} ↗` : `Book on ${name} ↗`;
}

// Viator activity search for one city, carrying the Affiliate PID.
// Pattern verified Dec 9, 2026 (viator.com/searchResults/all?text=…).
// The MCID that completes tracking is set in the Viator portal and is
// not on file yet — hence the cautious "may earn" disclosure above.
export function viatorSearchUrl(city: string): string {
  const params = new URLSearchParams({
    text: city,
    pid: VIATOR_AFFILIATE_PID,
    medium: 'link',
  });
  return `https://www.viator.com/searchResults/all?${params.toString()}`;
}

// Booking.com stay search for one stop: city, the plan's suggested
// check-in/check-out dates, and the party. Pattern verified Dec 9,
// 2026. ss is free text — Booking.com resolves the place itself.
export function bookingSearchUrl(input: {
  city: string;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  adults: number;
  childrenAges?: number[];
}): string {
  const params = new URLSearchParams({
    ss: input.city,
    checkin: input.checkin,
    checkout: input.checkout,
    group_adults: String(Math.max(1, input.adults)),
    no_rooms: '1',
    selected_currency: 'USD',
    lang: 'en-us',
  });
  const ages = (input.childrenAges ?? []).filter((a) => a >= 0 && a <= 17).slice(0, 6);
  if (ages.length) {
    params.set('group_children', String(ages.length));
    for (const age of ages) params.append('age', String(age));
  }
  return `https://www.booking.com/searchresults.html?${params.toString()}`;
}

// DiscoverCars has no GET deep link — its search needs numeric
// country/city/location IDs from its own autocomplete. Link to the
// homepage search; the card tells the traveler to enter the pickup
// city and dates there. Never guess parameters.
export function discoverCarsUrl(): string {
  return 'https://www.discovercars.com/';
}

// Omio train/bus search. No affiliate ID yet (application pending)
// and no verified deep-link pattern on file, so this is the plain
// homepage — the card tells the traveler to enter the route and
// dates there. Never guess parameters.
export function omioUrl(): string {
  return 'https://www.omio.com/';
}
