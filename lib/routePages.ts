// Route pages for SEO — Rome2rio lesson #4 (Dec 9, 2026).
//
// Rome2rio wins search with an indexable page per A→B pair ("Paris
// to London — 11 ways to travel") plus a per-route FAQ. FujinTrip
// adopts the shape, but only for pairs the repo actually holds data
// for: the between-cities legs of the 17 planner routes (38 legs,
// both directions = 76 pages). No page is generated for a pair with
// no data behind it — quality over quantity, and nothing on the
// page is invented:
//
//  - Ways to travel reuse the chat's own model
//    (lib/waysToGetThere.ts): the plan's chosen leg with its
//    planner-estimate price as a ±15% range (lib/priceRanges.ts),
//    the bus counterpart with operators named only where repo
//    guidance names them, Omio plain links with the earns-nothing
//    disclosure. Ferry legs (Greece) get their chosen ferry way
//    built from the same transportIn data — no invented bus or
//    drive across the sea. The drive way is dropped here: its
//    price is the whole trip's car estimate, not this leg's.
//  - The leg price is the planner's per-traveler budget for this
//    leg inside the whole-trip estimate (the flight leg's
//    intercity split, lib/tripCard.ts) — the page says exactly
//    that, never presenting it as a quoted fare for the leg.
//  - Distance is straight-line from the city coordinates the map
//    uses, labeled approximate. Durations and frequencies are not
//    quoted anywhere in the repo, so the FAQ says so instead of
//    inventing them.
//  - Live fares are NOT fetched for these pages (no billable calls
//    on render); the page sends the traveller into the chat, where
//    Fujin AI re-checks live prices before booking.
import { commissionDisclosure, omioUrl } from './bookLinks';
import { leadPhotoFor } from './data';
import { discoveryDestinations } from './discovery';
import { displayTotals } from './displayTotals';
import { packageFor, type Package } from './packages';
import { buildPlan } from './planner';
import { formatEstimateRange } from './priceRanges';
import { CITY_INFO, buildTripCard, cityCoords } from './tripCard';
import { assignWayBadges, buildWaysToGetThere, type LegWay } from './waysToGetThere';

export const SITE_URL = 'https://fujintrip.com';

export type RouteFaq = { q: string; a: string };

export type RoutePage = {
  slug: string;
  from: string;
  to: string;
  fromCountry: string;
  toCountry: string;
  // The trip this leg belongs to (package display name) and its
  // route line, e.g. "Prague → Vienna → Budapest".
  destination: string;
  routeLine: string;
  nights: number;
  days: number;
  distanceKm: number | null;
  ways: LegWay[];
  // Ground-transport know-how for the chosen leg, when the repo
  // holds guidance for it.
  knowHow: { title: string; lines: string[]; notIncluded: string } | null;
  photo: string | null;
  photoCity: string | null;
  toIntro: string;
  bestNote: string;
  // Whole-trip tiers per traveler (planning estimates), so the page
  // can answer "what does the full trip cost" from package data.
  tiers: Array<{ name: string; range: string }>;
  chatHref: string;
  destinationHref: string;
  reverseSlug: string;
  related: Array<{ slug: string; label: string }>;
  faq: RouteFaq[];
  title: string;
  description: string;
};

export function citySlug(city: string): string {
  return city
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function routeSlug(from: string, to: string): string {
  return `${citySlug(from)}-to-${citySlug(to)}`;
}

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round((2 * R * Math.asin(Math.sqrt(s))) / 10) * 10;
}

type LegSeed = {
  from: string;
  to: string;
  destination: string;
  routeLine: string;
  nights: number;
  days: number;
  bestNote: string;
  pkg: Package;
  ways: LegWay[];
  knowHow: RoutePage['knowHow'];
  chosenLabel: string;
  chosenPrice: number;
};

// One seed per data-backed leg, in the direction the route travels
// it. Built from the same plan/card/ways the chat renders, for one
// traveler at Best value, so the page can never disagree with the
// plan it links into.
function legSeeds(): LegSeed[] {
  const seeds: LegSeed[] = [];
  const seen = new Set<string>();
  for (const entry of discoveryDestinations()) {
    if (entry.kind !== 'route') continue;
    const pkg = packageFor(entry.destination);
    if (!pkg) continue;
    const plan = buildPlan(entry.destination, 1, entry.days);
    const card = buildTripCard({
      destination: entry.destination,
      travelers: 1,
      days: entry.days,
      month: entry.bestMonth,
      origin: '',
      tier: 1,
    });
    if (!card) continue;
    const waysByLeg = new Map(
      buildWaysToGetThere(card, displayTotals(plan, card, 1)).map((l) => [`${l.from}→${l.to}`, l.ways])
    );
    for (let i = 1; i < card.stops.length; i++) {
      const from = card.stops[i - 1].city;
      const to = card.stops[i].city;
      const slug = routeSlug(from, to);
      if (seen.has(slug)) continue;
      seen.add(slug);
      const transportIn = card.stops[i].transportIn;
      const chosenLabel = transportIn.mode.replace(/^\S+\s+/, '');
      // The chat's ways for this leg, minus drive (its price is the
      // whole trip's car estimate, not this leg's). Ferry legs have
      // no chat ways block, so their chosen ferry is built here
      // from the same transportIn data.
      let ways = (waysByLeg.get(`${from}→${to}`) ?? []).filter((w) => w.mode !== 'drive');
      if (!ways.length) {
        ways = assignWayBadges([
          {
            mode: 'ferry',
            icon: '⛴️',
            label: chosenLabel,
            operator: null,
            durationLabel: null,
            price: transportIn.price,
            priceText: `${formatEstimateRange(transportIn.price)} planning estimate`,
            inPlan: true,
            badges: [],
            note:
              transportIn.knowHow?.lines[0] ??
              'Planning estimate — live times and fares arrive with live inventory.',
            action: {
              source: 'omio',
              label: 'Check ferries on Omio ↗',
              url: omioUrl(),
              disclosure: commissionDisclosure('omio'),
            },
          },
        ]);
      }
      seeds.push({
        from,
        to,
        destination: entry.destination,
        routeLine: pkg.stops.join(' → '),
        nights: entry.nights,
        days: entry.days,
        bestNote: entry.bestNote,
        pkg,
        ways,
        knowHow: transportIn.knowHow
          ? {
              title: transportIn.knowHow.title,
              lines: transportIn.knowHow.lines,
              notIncluded: transportIn.knowHow.notIncluded,
            }
          : null,
        chosenLabel,
        chosenPrice: transportIn.price,
      });
    }
  }
  return seeds;
}

function faqFor(seed: LegSeed, from: string, to: string, distanceKm: number | null): RouteFaq[] {
  const range = formatEstimateRange(seed.chosenPrice);
  const chosen = seed.chosenLabel.toLowerCase();
  const hasBus = seed.ways.some((w) => w.mode === 'bus');
  const faq: RouteFaq[] = [
    {
      q: `What is the cheapest way to get from ${from} to ${to}?`,
      a:
        `In our ${seed.destination} plan this leg is budgeted at ${range} per traveler by ${chosen} — a planning estimate (±15% band), not a quoted fare. ` +
        (hasBus
          ? `A coach may work out cheaper, but we don't quote a bus fare here — check live bus prices on Omio before you book. `
          : '') +
        `Fujin AI re-checks live prices in the chat, so the fare you book is the fare you see.`,
    },
    {
      q: `What is the fastest way to get from ${from} to ${to}?`,
      a: `Our plan uses the ${chosen} for this leg. We don't quote journey times on this page — times and frequencies come from the operator's timetable, so check them on Omio or with the operator for your date before you book.`,
    },
    {
      q: `Is there a direct ${chosen} from ${from} to ${to}?`,
      a: `Our ${seed.destination} route treats ${from} → ${to} as one leg by ${chosen}. Whether a given departure runs direct or needs a change depends on the operator and the date — the timetable you book from will show it.`,
    },
  ];
  if (distanceKm !== null) {
    faq.push({
      q: `How far is ${from} from ${to}?`,
      a: `About ${distanceKm.toLocaleString()} km (${Math.round(distanceKm * 0.621371).toLocaleString()} miles) in a straight line between the two city centers — the travelled route is longer.`,
    });
  }
  faq.push(
    {
      q: `How do I book ${from} to ${to} tickets?`,
      a: `You book and pay on the provider's site — for trains, buses and ferries the links on this page go to Omio, and FujinTrip earns nothing on them. Or open Fujin AI: it builds the whole ${seed.destination} trip (${seed.routeLine}) with this leg inside one all-in total and live prices checked before you book.`,
    },
    {
      q: `What does the full ${seed.destination} trip cost?`,
      a: `Our ${seed.days}-day ${seed.destination} plan (${seed.routeLine}) is ${seed.pkg.tiers
        .map((t) => `${t.name} ${formatEstimateRange(t.perTraveler)}`)
        .join(', ')} per traveler — planning estimates (±15% band) covering flights, stay, car and activities. Live fares replace the estimates in the chat.`,
    }
  );
  return faq;
}

function pageFor(seed: LegSeed, reverse: boolean, all: LegSeed[]): RoutePage {
  const from = reverse ? seed.to : seed.from;
  const to = reverse ? seed.from : seed.to;
  const a = cityCoords(from);
  const b = cityCoords(to);
  const distanceKm = a && b ? haversineKm(a, b) : null;
  const modes = [...new Set(seed.ways.map((w) => w.mode))];
  const modeWords = modes
    .map((m) => ({ fly: 'plane', train: 'train', bus: 'bus', ferry: 'ferry', drive: 'car' })[m])
    .join(', ');
  const photo = leadPhotoFor(to, [to, from]);
  const related = all
    .filter((s) => s !== seed && (s.from === to || s.to === from || s.destination === seed.destination))
    .slice(0, 6)
    .map((s) => ({ slug: routeSlug(s.from, s.to), label: `${s.from} to ${s.to}` }));
  return {
    slug: routeSlug(from, to),
    from,
    to,
    fromCountry: CITY_INFO[from]?.country ?? '',
    toCountry: CITY_INFO[to]?.country ?? '',
    destination: seed.destination,
    routeLine: seed.routeLine,
    nights: seed.nights,
    days: seed.days,
    distanceKm,
    ways: seed.ways,
    knowHow: seed.knowHow,
    photo,
    photoCity: photo ? to : null,
    toIntro: CITY_INFO[to]?.intro ?? '',
    bestNote: seed.bestNote,
    tiers: seed.pkg.tiers.map((t) => ({ name: t.name, range: formatEstimateRange(t.perTraveler) })),
    chatHref: `/?plan=${encodeURIComponent(seed.destination)}`,
    destinationHref: `/destination/${encodeURIComponent(seed.destination)}`,
    reverseSlug: routeSlug(to, from),
    related,
    faq: faqFor(seed, from, to, distanceKm),
    title: `${from} to ${to}: ways to travel by ${modeWords} | FujinTrip`,
    description:
      `${seed.ways.length} way${seed.ways.length > 1 ? 's' : ''} to get from ${from} to ${to}` +
      (distanceKm ? ` (about ${distanceKm.toLocaleString()} km)` : '') +
      `: ${seed.chosenLabel.toLowerCase()} budgeted at ${formatEstimateRange(seed.chosenPrice)} per traveler in our ${seed.destination} plan — a planning estimate. Fujin AI checks live prices and builds the whole trip.`,
  };
}

// Every route page: each data-backed leg in both directions (the
// estimate is the same either way; search intent is directional).
// Deterministic order: route order, then leg order, forward before
// reverse.
export function allRoutePages(): RoutePage[] {
  const seeds = legSeeds();
  const pages: RoutePage[] = [];
  for (const seed of seeds) {
    pages.push(pageFor(seed, false, seeds));
    pages.push(pageFor(seed, true, seeds));
  }
  return pages;
}

export function routePageForSlug(slug: string): RoutePage | null {
  return allRoutePages().find((p) => p.slug === slug) ?? null;
}

// The footer/internal-linking shelf: recognizable legs, all real
// pages. Curation is this list; every entry must resolve to a
// generated page (test-pinned).
const POPULAR_SLUGS = [
  'prague-to-vienna',
  'rome-to-florence',
  'paris-to-rome',
  'tokyo-to-kyoto',
  'barcelona-to-seville',
  'athens-to-santorini',
  'bangkok-to-chiang-mai',
  'new-york-to-san-francisco',
];

export function popularRoutePages(): RoutePage[] {
  const bySlug = new Map(allRoutePages().map((p) => [p.slug, p]));
  return POPULAR_SLUGS.map((s) => bySlug.get(s)).filter((p): p is RoutePage => Boolean(p));
}

// JSON-LD FAQPage schema, built only from the page's real FAQ.
export function routeFaqJsonLd(page: RoutePage): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: page.faq.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  });
}
