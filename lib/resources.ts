// Your trip resources — chat column rebuild (Dec 9, 2026).
//
// The traveler asked for a resources list they can click and book,
// even when booking happens on another platform. This pure model
// builds that list from the plan + trip card + display totals:
// Flights, one Stay per stop, Activities, Car / Getting around.
// Every resource carries at least one book action — a real outbound
// link, the Ignav fetch-on-tap action, or an honest "no live fare
// yet" state. Nothing dead-ends and nothing is invented: prices are
// the display-total legs (they sum to the one all-in total), photos
// come only from the verified pool via the caller's lookup, and the
// feedback slot is an honest placeholder until review data exists.
import {
  bookLinkLabel,
  bookingSearchUrl,
  civitatisUrl,
  commissionDisclosure,
  discovercarsUrl,
  expediaSearchUrl,
  fareHarborUrl,
  klookUrl,
  getyourguideUrl,
  travelpayoutsUrl,
  viatorSearchUrl,
  walksDevourUrl,
  EMPTY_AFFILIATES,
  type AffiliateConfig,
  type BookSource,
} from './bookLinks';
import { linkAllowed } from './linkSources';
import type { DisplayTotals } from './displayTotals';
import type { Plan } from './planner';
import type { PriceKind } from './priceLabels';
import { ACTIVITY_COMPLAINTS_EMPTY, STAY_COMPLAINTS_EMPTY } from './reviewSlots';
import { formatEstimateRange } from './priceRanges';
import type { TripCard } from './tripCard';

export type ResourceKind = 'flights' | 'stay' | 'activities' | 'car';

export type ResourceBookAction =
  | {
      type: 'link';
      source: BookSource;
      label: string;
      url: string;
      disclosure: string;
      // Secondary book options (more ways to book the same part)
      // render smaller so the card never turns into a link farm.
      secondary?: boolean;
    }
  | { type: 'ignav-fetch'; source: 'ignav'; label: string; disclosure: string }
  | { type: 'none'; reason: string };

export type TripResource = {
  kind: ResourceKind;
  title: string;
  subtitle: string;
  photo: string | null;
  price: number;
  chip: { source: string; kind: PriceKind; checkedAt: string | null };
  // Honest feedback placeholder — never an invented rating.
  feedbackNote: string | null;
  actions: ResourceBookAction[];
};

const isoLocal = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDaysLocal = (d: Date, n: number) => {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c;
};

export type FlightBookingState =
  | { provider: 'letsfg'; url: string }
  | { provider: 'ignav'; hasRequest: boolean }
  | null;

export function buildResources(input: {
  plan: Plan;
  tripCard: TripCard;
  totals: DisplayTotals;
  kids?: number[];
  flightBooking: FlightBookingState;
  flightChip: { source: string; kind: PriceKind; checkedAt: string | null };
  photoForCity: (city: string) => string | null;
  destinationPhoto: string | null;
  // Public affiliate configuration (connect-sources, Dec 9, 2026).
  // Default empty = no accounts yet: every new link is plain and
  // its disclosure says FujinTrip earns nothing.
  affiliates?: AffiliateConfig;
}): TripResource[] {
  const { plan, tripCard, totals } = input;
  const affiliates = input.affiliates ?? EMPTY_AFFILIATES;
  const chosen = totals.chosen;
  const kids = input.kids ?? [];
  const adults = Math.max(1, plan.travelers - kids.length);
  const resources: TripResource[] = [];

  // Flights — price is fare + service fee, so the resource prices
  // sum exactly to the one all-in total.
  const flightActions: ResourceBookAction[] = [];
  if (input.flightBooking?.provider === 'letsfg') {
    flightActions.push({
      type: 'link',
      source: 'letsfg',
      label: bookLinkLabel('letsfg'),
      url: input.flightBooking.url,
      disclosure: commissionDisclosure('letsfg'),
    });
  } else if (input.flightBooking?.provider === 'ignav' && input.flightBooking.hasRequest) {
    flightActions.push({
      type: 'ignav-fetch',
      source: 'ignav',
      label: 'Book on Ignav',
      disclosure: commissionDisclosure('ignav'),
    });
  } else if (input.flightChip.kind === 'test') {
    flightActions.push({
      type: 'none',
      reason: 'This is a Duffel test fare — not a live quote, so there is no booking link for it.',
    });
  } else {
    flightActions.push({
      type: 'none',
      reason: 'No live fare for this route yet — the flight price is a planning estimate.',
    });
  }
  resources.push({
    kind: 'flights',
    title: 'Flights',
    subtitle:
      totals.serviceFee > 0
        ? `Fares $${totals.flightTotal.toLocaleString()} + $${totals.serviceFee.toLocaleString()} service fee, all-in`
        : 'All-in, $0 FujinTrip service fee — you book on the provider’s site',
    photo: input.destinationPhoto,
    price: totals.flightTotal + totals.serviceFee,
    chip: input.flightChip,
    feedbackNote: 'Airline feedback and ratings arrive with a reviews source — none is shown rather than an invented one.',
    actions: flightActions,
  });

  // Stay — one card per stop, Booking.com search with the plan's
  // suggested dates and party. The price is the planning estimate
  // for that stop; the search opens with those dates, changeable
  // on Booking.com.
  const stayLegs = tripCard.legs.filter((l) => l.kind === 'stay');
  for (const leg of stayLegs) {
    const city = leg.city ?? plan.destination;
    resources.push({
      kind: 'stay',
      title: `Stay in ${city}`,
      subtitle: `${leg.detail} · search opens with the plan’s suggested dates — change them on Booking.com`,
      photo: input.photoForCity(city),
      price: leg.price,
      chip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null },
      feedbackNote: STAY_COMPLAINTS_EMPTY,
      actions: [
        {
          type: 'link',
          source: 'booking',
          label: bookLinkLabel('booking', city),
          url: bookingSearchUrl({
            city,
            checkin: isoLocal(leg.startDate),
            // Leg endDate is the last night; checkout is the next day.
            checkout: isoLocal(addDaysLocal(leg.endDate, 1)),
            adults,
            childrenAges: kids,
          }),
          disclosure: commissionDisclosure('booking', affiliates),
        },
        {
          type: 'link',
          source: 'expedia',
          label: bookLinkLabel('expedia', city),
          url: expediaSearchUrl(
            {
              city,
              checkin: isoLocal(leg.startDate),
              checkout: isoLocal(addDaysLocal(leg.endDate, 1)),
            },
            affiliates
          ),
          disclosure: commissionDisclosure('expedia', affiliates),
          secondary: true,
        },
      ],
    });
  }

  // Activities — one card for the tier estimate (never split per
  // city; that would invent a split), with a Viator search link per
  // stop city.
  if (chosen.activities > 0) {
    const cities = tripCard.stops.map((s) => s.city);
    resources.push({
      kind: 'activities',
      title: 'Activities',
      subtitle: `Experiences across ${cities.join(', ')} — planning estimate for the ${chosen.name} option`,
      photo: input.photoForCity(cities[0] ?? plan.destination) ?? input.destinationPhoto,
      price: chosen.activities,
      chip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null },
      feedbackNote: ACTIVITY_COMPLAINTS_EMPTY,
      actions: [
        ...cities.map((city) => ({
          type: 'link' as const,
          source: 'viator' as const,
          label: bookLinkLabel('viator', city),
          url: viatorSearchUrl(city),
          disclosure: commissionDisclosure('viator', affiliates),
        })),
        // More ways to book the same part, secondary so the card
        // stays readable. Live: Klook, GetYourGuide. Pending (Dec 15,
        // 2026 — FareHarbor, Civitatis, Walks & Devour): not shown at
        // all until approved (lib/linkSources.ts), never an earning
        // claim.
        {
          type: 'link' as const,
          source: 'fareharbor' as const,
          label: bookLinkLabel('fareharbor', cities[0]),
          url: fareHarborUrl(cities[0] ?? plan.destination, affiliates),
          disclosure: commissionDisclosure('fareharbor', affiliates),
          secondary: true,
        },
        {
          type: 'link' as const,
          source: 'civitatis' as const,
          label: bookLinkLabel('civitatis', cities[0]),
          url: civitatisUrl(cities[0] ?? plan.destination, affiliates),
          disclosure: commissionDisclosure('civitatis', affiliates),
          secondary: true,
        },
        {
          type: 'link' as const,
          source: 'klook' as const,
          label: bookLinkLabel('klook'),
          url: klookUrl(affiliates),
          disclosure: commissionDisclosure('klook', affiliates),
          secondary: true,
        },
        // GetYourGuide (active Dec 14, 2026, partner ID built in):
        // tracked homepage, may-earn disclosure.
        {
          type: 'link' as const,
          source: 'getyourguide' as const,
          label: bookLinkLabel('getyourguide'),
          url: getyourguideUrl(cities[0] ?? plan.destination, affiliates),
          disclosure: commissionDisclosure('getyourguide', affiliates),
          secondary: true,
        },
        {
          type: 'link' as const,
          source: 'walksdevour' as const,
          label: bookLinkLabel('walksdevour', cities[0]),
          url: walksDevourUrl(cities[0] ?? plan.destination, affiliates),
          disclosure: commissionDisclosure('walksdevour', affiliates),
          secondary: true,
        },
      ].filter((a) => a.source === 'viator' || linkAllowed(a.source, affiliates.slots ?? {})),
    });
  }

  // Car / Getting around — DiscoverCars search when the tier carries
  // a car estimate. Between-city transport lives in the Flights
  // card (its price is inside the flight total), never double-shown
  // here. A tier with no car estimate gets no car card.
  if (chosen.car > 0) {
    const firstCity = tripCard.stops[0]?.city ?? plan.destination;
    const carLegs = tripCard.legs.filter((l) => l.kind === 'car');
    const legLines = carLegs.map((l) => `${l.label} — ${formatEstimateRange(l.price)}`).join(' · ');
    resources.push({
      kind: 'car',
      title: 'Car & getting around',
      subtitle: `Rental car planning estimate for the ${chosen.name} option. DiscoverCars search opens on its homepage — enter pickup in ${firstCity} and your dates there.${legLines ? ` ${legLines}` : ''}`,
      photo: input.photoForCity(firstCity),
      price: chosen.car,
      chip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null },
      feedbackNote: null,
      actions: [
        {
          type: 'link',
          source: 'discovercars',
          label: bookLinkLabel('discovercars'),
          url: discovercarsUrl(affiliates),
          disclosure: commissionDisclosure('discovercars', affiliates),
        },
      ],
    });
  }

  return resources;
}

// Trip extras — connect-sources build (Dec 9, 2026). Optional
// add-ons that complete the plan (travel eSIM, airport taxi,
// lounge access) via the Travelpayouts bundle. Deliberately NOT
// part of the resources array: they carry no price in the plan, so
// they must never touch the one all-in total or the booking sheet
// arithmetic. Rendered as their own card under the resources.
// Plain brand links earning nothing until TRAVELPAYOUTS_MARKER is
// configured; the disclosure switches with the marker.
export type TripExtra = {
  source: BookSource;
  label: string;
  detail: string;
  url: string;
  disclosure: string;
};

export function buildTripExtras(input: {
  firstCity: string;
  affiliates?: AffiliateConfig;
}): TripExtra[] {
  const affiliates = input.affiliates ?? EMPTY_AFFILIATES;
  return [
    {
      source: 'airalo',
      label: bookLinkLabel('airalo'),
      detail: 'Data eSIM for the trip — install before you fly, no roaming bill.',
      url: travelpayoutsUrl('airalo', affiliates),
      disclosure: commissionDisclosure('airalo', affiliates),
    },
    {
      source: 'welcomepickups',
      label: bookLinkLabel('welcomepickups', input.firstCity),
      detail: `Pre-booked airport taxi in ${input.firstCity} — driver waits with a name sign.`,
      url: travelpayoutsUrl('welcomepickups', affiliates),
      disclosure: commissionDisclosure('welcomepickups', affiliates),
    },
    {
      source: 'prioritypass',
      label: bookLinkLabel('prioritypass'),
      detail: 'Airport lounge membership — quiet seat, food and showers between flights.',
      url: travelpayoutsUrl('prioritypass', affiliates),
      disclosure: commissionDisclosure('prioritypass', affiliates),
    },
  ];
}
