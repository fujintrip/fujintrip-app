// "Ways to get there" per leg — Rome2rio lesson #1 (Dec 9, 2026).
//
// Rome2rio shows alternatives for every leg (train vs bus vs drive)
// with best/cheapest badges and never hides a leg that cannot be
// booked through it. This pure model does the same for the plan's
// between-cities legs, from data the repo actually holds:
//
//  - The chosen way is the plan's own leg (lib/tripCard.ts LEG_MODE)
//    with its planner-estimate price, shown as a range
//    (lib/priceRanges.ts). It is the way inside the all-in total.
//  - The bus/train counterpart comes from the ground-transport
//    guidance (lib/groundTransport.ts): operators are named only
//    where that guidance or the route prose names them (FlixBus as
//    the largest European coach network, Amtrak/Greyhound/Megabus
//    in the US, ADO in Mexico). No price or duration is quoted for
//    it — the repo holds none. Omio is pending Impact approval
//    (Dec 15, 2026), so there is no Omio link until its tracked link
//    is configured; the way says to check with the operator.
//  - Drive appears only when the tier carries a rental-car
//    estimate: the car is already in the plan total, so the way is
//    labeled "included in the car estimate" with fuel/tolls/parking
//    honestly excluded, linking to DiscoverCars (affiliate a_aid,
//    approved Dec 15, 2026 — disclosed as "may earn").
//  - Distance is the straight-line distance between the city
//    coordinates the map already uses (lib/tripCard.ts CITY_INFO),
//    labeled approximate. Durations are never invented: where no
//    source quotes one, the way says so.
//
// Picking an alternative is display-only comparison: the plan total
// keeps using the chosen leg, so lib/displayTotals.ts arithmetic is
// untouched and every surface keeps the one all-in total. The UI
// states that plainly.
//
// Badges are computed from the shown data: "Cheapest" is the lowest
// priced way shown; "Best" is the way already inside the plan total
// (the plan's pick for this leg). When Omio inventory lands, real
// alternative prices/durations slot into the same model.
import {
  bookLinkLabel,
  commissionDisclosure,
  discovercarsUrl,
  type BookSource,
} from './bookLinks';
import { knowHowForLeg } from './groundTransport';
import { slotLink } from './linkSources';
import { EMPTY_AFFILIATES, type AffiliateConfig } from './bookLinks';
import { formatEstimateRange } from './priceRanges';
import { cityCoords, type TripCard } from './tripCard';
import type { DisplayTotals } from './displayTotals';

export type WayMode = 'fly' | 'train' | 'bus' | 'ferry' | 'drive';

export type LegWay = {
  mode: WayMode;
  icon: string;
  label: string;
  // Operator or booking channel, only where repo data names one.
  operator: string | null;
  // Never invented: null renders "Duration not quoted".
  durationLabel: string | null;
  // Point estimate inside the total for the chosen way; null when no
  // price is quoted (bus counterpart, drive-included).
  price: number | null;
  priceText: string;
  inPlan: boolean;
  badges: Array<'best' | 'cheapest'>;
  note: string;
  action: { source: BookSource; label: string; url: string; disclosure: string } | null;
};

export type LegWays = {
  id: string;
  from: string;
  to: string;
  distanceKm: number | null;
  ways: LegWay[];
};

export const WAYS_COMPARISON_NOTE =
  'Comparison only — your plan total still uses the way marked “In your plan”. Booking a different way changes what you pay the provider, not the total shown.';

function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Math.round((2 * R * Math.asin(Math.sqrt(s))) / 10) * 10;
}

function modeOf(modeLabel: string): WayMode {
  if (/ferry/i.test(modeLabel)) return 'ferry';
  if (/flight|fly/i.test(modeLabel)) return 'fly';
  if (/bus|coach/i.test(modeLabel)) return 'bus';
  return 'train';
}

const MODE_ICON: Record<WayMode, string> = {
  fly: '✈️',
  train: '🚆',
  bus: '🚌',
  ferry: '⛴️',
  drive: '🚗',
};

// Bus operator naming, only where repo data names operators:
// groundTransport bus-europe (FlixBus largest European network),
// train-usa guidance (Greyhound, Megabus), Mexico route prose (ADO).
function busOperator(routeKey: string): string {
  if (routeKey === 'usa') return 'Greyhound, Megabus and other intercity buses';
  if (routeKey === 'mexico') return 'ADO and other intercity buses';
  const europe = ['europe', 'centraleurope', 'portugal', 'france', 'italy', 'spain', 'uk', 'greece'];
  if (europe.includes(routeKey)) return 'Coach operators — FlixBus runs the largest European network';
  return 'Intercity bus operators';
}

// Badges from the shown numbers: cheapest = lowest priced way;
// best = the way inside the plan total. Pure, so tests can pin the
// computation on synthetic priced ways too.
export function assignWayBadges(ways: LegWay[]): LegWay[] {
  const priced = ways.filter((w) => w.price !== null);
  const cheapestPrice = priced.length ? Math.min(...priced.map((w) => w.price as number)) : null;
  return ways.map((w) => ({
    ...w,
    badges: [
      ...(w.inPlan ? (['best'] as const) : []),
      ...(cheapestPrice !== null && w.price === cheapestPrice ? (['cheapest'] as const) : []),
    ],
  }));
}

// Omio is pending Impact approval (Dec 15, 2026): no Omio link at all
// until the tracked link from Impact is in OMIO_AFFILIATE_LINK.
function omioAction(label: string, affiliates: AffiliateConfig): LegWay['action'] {
  const url = slotLink('omio', affiliates.slots ?? {});
  if (!url) return null;
  return { source: 'omio', label, url, disclosure: commissionDisclosure('omio', affiliates) };
}

export function buildWaysToGetThere(
  tripCard: TripCard,
  totals: DisplayTotals,
  affiliates: AffiliateConfig = EMPTY_AFFILIATES
): LegWays[] {
  const legs: LegWays[] = [];
  const routeKey = tripCard.routeKey;
  for (let i = 1; i < tripCard.stops.length; i++) {
    const from = tripCard.stops[i - 1].city;
    const to = tripCard.stops[i].city;
    const transportIn = tripCard.stops[i].transportIn;
    const chosenMode = modeOf(transportIn.mode);
    // Ferry legs (Greek islands) have no data-backed alternative in
    // the repo — no invented bus/drive across the sea. The chosen
    // ferry stays visible in the Flights card and day strip.
    if (chosenMode === 'ferry') continue;

    const ways: LegWay[] = [];
    const chosenLabel = transportIn.mode.replace(/^\S+\s+/, '');
    ways.push({
      mode: chosenMode,
      icon: MODE_ICON[chosenMode],
      label: chosenLabel,
      operator:
        chosenMode === 'train'
          ? 'National railway, or an aggregator (Trainline, Omio)'
          : chosenMode === 'fly'
            ? null
            : busOperator(routeKey),
      durationLabel: null,
      price: transportIn.price,
      priceText: `${formatEstimateRange(transportIn.price)} planning estimate`,
      inPlan: true,
      badges: [],
      note:
        transportIn.knowHow?.lines[0] ??
        'Planning estimate — live times and fares arrive with live inventory.',
      action:
        chosenMode === 'fly' ? null : omioAction(`Check this ${chosenMode === 'bus' ? 'bus' : 'train'} on Omio ↗`, affiliates),
    });

    // The ground counterpart: bus for train/flight legs. Guidance
    // and operator naming come from lib/groundTransport.ts; price
    // and duration are not quoted anywhere in the repo, so the way
    // says so (an Omio link only once Omio is approved).
    if (chosenMode !== 'bus') {
      const busKnowHow = knowHowForLeg(routeKey, 'transport', 'Bus');
      ways.push({
        mode: 'bus',
        icon: MODE_ICON.bus,
        label: 'Bus',
        operator: busOperator(routeKey),
        durationLabel: null,
        price: null,
        priceText: slotLink('omio', affiliates.slots ?? {}) ? 'Price not quoted — check on Omio' : 'Price not quoted — check with the bus operator',
        inPlan: false,
        badges: [],
        note: busKnowHow?.lines[0] ?? 'Book intercity buses online ahead of time — the cheapest fares sell first.',
        action: omioAction('Check buses on Omio ↗', affiliates),
      });
    }

    // Drive, only when the tier already carries a rental-car
    // estimate — the car is in the plan total, so this way adds no
    // second price; fuel, tolls and parking are honestly excluded.
    if (totals.chosen.car > 0) {
      ways.push({
        mode: 'drive',
        icon: MODE_ICON.drive,
        label: 'Drive',
        operator: 'Rental car (already in your plan)',
        durationLabel: null,
        price: null,
        priceText: `Included in the ${formatEstimateRange(totals.chosen.car)} car estimate`,
        inPlan: false,
        badges: [],
        note: 'Fuel, tolls and parking are not included in the plan total. DiscoverCars search opens on its homepage — enter pickup city and dates there.',
        action: {
          source: 'discovercars',
          label: bookLinkLabel('discovercars'),
          url: discovercarsUrl(),
          disclosure: commissionDisclosure('discovercars'),
        },
      });
    }

    const a = cityCoords(from);
    const b = cityCoords(to);
    legs.push({
      id: `ways-${i}`,
      from,
      to,
      distanceKm: a && b ? haversineKm(a, b) : null,
      ways: assignWayBadges(ways),
    });
  }
  return legs;
}
