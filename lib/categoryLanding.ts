// Category landing pages (Nov 25, 2026): one route per homepage
// section — /flights, /hotels, /cars, /activities, /cruises, /buses,
// /taxis. The route follows the app's existing naming: the tab id
// ('hotels', 'tours') is the source of truth, and the route is the
// URL the tab already owns in spirit — /hotels matches the existing
// /hotels/[code] detail route, /activities matches /activities/[code].
// The stays page lives at /hotels (not /stays) for the same reason.
//
// Referral-first (user, Nov 25 2026 — Google Flights / Skyscanner
// model): the pages compare and the traveler books on the seller's
// site; Fujin takes an affiliate percentage. No page promises
// on-site booking. Flights already have live referral
// fares (Ignav + LetsFG, labelled live with source + checked time);
// every other category has no live supplier yet beyond Hotelbeds
// sandbox (labelled test data), so those pages show the planner's
// Best value leg as a labelled planning estimate and say live
// comparison arrives as suppliers connect. Nothing is invented:
// hero photos come from the verified pool in lib/data.ts only, and
// every price comes from tabRowsFor (lib/homeTabs) or a live fare
// response — never a hand-written number.

import { CITY_PHOTOS, GLOBAL_DESTINATIONS, HIDDEN_GEMS } from './data';
import type { HomeTabId } from './homeTabs';
import type { FieldId } from './fieldPhotos';
import type { GuideId } from './fieldGuides';

export type CategoryLandingConfig = {
  tab: HomeTabId;
  route: string;
  /** The label the header nav and footer already use for this tab. */
  label: string;
  h1: string;
  eyebrow: string;
  sub: string;
  /** Verified pool URL only — never an invented photo. */
  heroPhoto: string;
  heroAlt: string;
  /** The mascot scene for this page's hero (owner, Dec 26 2026), else the photo. */
  // The page-top photo (lib/fieldPhotos) and the guide band at the bottom (lib/fieldGuides).
  field?: FieldId;
  // A guide band without a page-top field photo (taxis).
  guide?: GuideId;
  metaTitle: string;
  metaDescription: string;
  introTitle: string;
  intro: string;
  /** The honest line about what is live for this category today. */
  liveNote: string;
  steps: { title: string; text: string }[];
  trust: { title: string; text: string }[];
};

const photo = (name: string): string =>
  GLOBAL_DESTINATIONS.find((d) => d.name === name)?.image ??
  HIDDEN_GEMS.find((d) => d.name === name)?.image ??
  CITY_PHOTOS[name] ??
  '';

export const CATEGORY_LANDING: Record<HomeTabId, CategoryLandingConfig> = {
  flights: {
    tab: 'flights',
    field: 'flights',
    route: '/flights',
    label: 'Flights',
    h1: 'Flights',
    eyebrow: 'Flights · Compare fares from many sellers',
    sub: 'Search once, compare live fares from different sellers — then book on the seller’s site. The fare you see is the seller’s fare: no hidden margin, no surprise fees.',
    heroPhoto: CITY_PHOTOS['New York'],
    heroAlt: 'New York skyline from Liberty Island',
    metaTitle: 'Fujin — Flights: compare live fares from many sellers',
    metaDescription:
      'Compare live flight fares from Ignav and LetsFG side by side, then book on the seller’s site. Live fares labelled with their source — Fujin, ride the wind, pay less.',
    introTitle: 'Live fares, side by side',
    intro:
      'Fujin works like Google Flights: we show fares from different sellers in one list, each labelled with its source and when it was checked. You pick a fare and book on the seller’s own site — Fujin never takes your payment.',
    liveNote:
      'Fares from Ignav and LetsFG, each labelled live or cached with its source and the time it was checked.',
    steps: [
      { title: 'Search', text: 'Tell us where you’re flying from, where to, and when.' },
      { title: 'Compare', text: 'Live fares from Ignav and LetsFG in one list, cheapest first — each with its source and checked time.' },
      { title: 'Book on the seller’s site', text: 'Pick a fare and finish booking where the seller sells it. Fujin takes an affiliate percentage — you pay the seller’s fare.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Live fares are labelled live, with their source. You book on the seller’s site, which shows the final price with taxes and fees.' },
      { title: 'Fares from many sellers', text: 'Ignav and LetsFG live, plus a cached competitor fare — never mixed, never averaged.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the flight becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  hotels: {
    tab: 'hotels',
    field: 'stays',
    route: '/hotels',
    label: 'Stays',
    h1: 'Stays',
    eyebrow: 'Stays · Hotels for every trip',
    sub: 'Hotels and stays for every trip — plan with honest estimates while live hotel prices connect. Every price is labelled as what it is.',
    heroPhoto: photo('Santorini'),
    heroAlt: 'Santorini — white villages above the caldera',
    metaTitle: 'Fujin — Stays: hotels with honest planning estimates',
    metaDescription:
      'Hotels and stays for every trip, with Best value planning estimates per traveler while live hotel prices connect. Live prices where we have them, estimates labelled as estimates — Fujin.',
    introTitle: 'Plan the stay, honestly',
    intro:
      'Live hotel prices aren’t shown here yet — the stay for each trip shows the planner’s Best value estimate, labelled a planning estimate, never a live quote. Hotelbeds sandbox data, where shown, is labelled test data.',
    liveNote:
      'Live hotel prices aren’t shown here yet; sample results are labelled test data.',
    steps: [
      { title: 'Search', text: 'Tell us the destination, dates and how many are travelling.' },
      { title: 'Compare estimates', text: 'The Best value stay estimate per traveler for each trip — labelled a planning estimate, never a live quote.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the stay becomes part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Planning estimates say so. Test data says so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the stay becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  cars: {
    tab: 'cars',
    field: 'cars',
    route: '/cars',
    label: 'Car rental',
    h1: 'Car rental',
    eyebrow: 'Car rental · Drive the trip yourself',
    sub: 'A car for the open road — plan with honest estimates while live car prices connect. Every price is labelled as what it is.',
    heroPhoto: photo('St. George'),
    heroAlt: 'St. George, Utah — red-rock desert road',
    metaTitle: 'Fujin — Car rental: plan with honest estimates',
    metaDescription:
      'Car rental for every trip, with Best value planning estimates per traveler while live car prices connect. Live prices where we have them, estimates labelled as estimates — Fujin.',
    introTitle: 'Plan the drive, honestly',
    intro:
      'Live car prices aren’t shown here yet — the car for each trip shows the planner’s Best value estimate, labelled a planning estimate, never a live quote.',
    liveNote:
      'Live car prices aren’t shown here yet.',
    steps: [
      { title: 'Search', text: 'Tell us where you’re picking up, when, and where you’re headed.' },
      { title: 'Compare estimates', text: 'The Best value car estimate per traveler for each trip — labelled a planning estimate, never a live quote.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the car becomes part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Planning estimates say so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the drive becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  tours: {
    tab: 'tours',
    field: 'activities',
    route: '/activities',
    label: 'Attractions',
    h1: 'Attractions & activities',
    eyebrow: 'Attractions · Sightseeing and tours',
    sub: 'Tours, tickets and local experiences — plan with honest estimates while live attraction prices connect. Every price is labelled as what it is.',
    heroPhoto: photo('Kyoto'),
    heroAlt: 'Kyoto — temples and bamboo groves',
    metaTitle: 'Fujin — Attractions & activities: tours with honest estimates',
    metaDescription:
      'Tours, tickets and local experiences for every trip, with Best value planning estimates per traveler while live attraction prices connect. Fujin.',
    introTitle: 'Plan what you’ll do, honestly',
    intro:
      'Live attraction prices aren’t shown here yet — the activities for each trip show the planner’s Best value estimate, labelled a planning estimate, never a live quote. Hotelbeds sandbox activities, where shown, are labelled test data.',
    liveNote:
      'Live attractions prices aren’t shown here yet; sample results are labelled test data.',
    steps: [
      { title: 'Search', text: 'Tell us the destination and when you’ll be there.' },
      { title: 'Compare estimates', text: 'The Best value activities estimate per traveler for each trip — labelled a planning estimate, never a live quote.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the activities become part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Planning estimates say so. Test data says so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the day’s activities become one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  cruises: {
    tab: 'cruises',
    field: 'cruises',
    route: '/cruises',
    label: 'Cruises',
    h1: 'Cruises',
    eyebrow: 'Cruises · Slow travel by sea',
    sub: 'Ocean and river cruises — plan with honest estimates while live cruise prices connect. Every price is labelled as what it is.',
    heroPhoto: photo('Caribbean'),
    heroAlt: 'Caribbean — turquoise water and island hopping',
    metaTitle: 'Fujin — Cruises: plan with honest estimates',
    metaDescription:
      'Ocean and river cruises for every trip, with full-trip planning estimates per traveler while live cruise prices connect. Live prices where we have them, estimates labelled as estimates — Fujin.',
    introTitle: 'Plan the cruise, honestly',
    intro:
      'The planner does not break out a cruise leg yet, so the rows below are the full-trip planning estimates for each route — they are not cruise prices, and they say so. Live cruise prices aren’t shown here yet.',
    liveNote:
      'Live cruise prices aren’t shown here yet.',
    steps: [
      { title: 'Search', text: 'Tell us where you’d like to sail and when.' },
      { title: 'Compare trips', text: 'Full-trip planning estimates per traveler for each route — labelled as full-trip estimates, never as cruise prices.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the cruise becomes part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Full-trip estimates say so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the sailing becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  buses: {
    tab: 'buses',
    field: 'buses',
    route: '/buses',
    label: 'Buses',
    h1: 'Buses',
    eyebrow: 'Buses · Overland, the slow way',
    sub: 'Bus travel between cities — plan with honest estimates while live bus prices connect. Every price is labelled as what it is.',
    heroPhoto: CITY_PHOTOS['Lisbon'],
    heroAlt: 'Lisbon — Tram 28 climbing the old town',
    metaTitle: 'Fujin — Buses: plan with honest estimates',
    metaDescription:
      'Bus travel between cities, with full-trip planning estimates per traveler while live bus prices connect. Live prices where we have them, estimates labelled as estimates — Fujin.',
    introTitle: 'Plan the bus, honestly',
    intro:
      'The planner does not break out a bus leg yet, so the rows below are the full-trip planning estimates for each route — they are not bus prices, and they say so. Live bus prices aren’t shown here yet.',
    liveNote:
      'Live bus prices aren’t shown here yet.',
    steps: [
      { title: 'Search', text: 'Tell us where you’re leaving from, where to, and when.' },
      { title: 'Compare trips', text: 'Full-trip planning estimates per traveler for each route — labelled as full-trip estimates, never as bus prices.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the bus becomes part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Full-trip estimates say so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the overland leg becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
  taxis: {
    tab: 'taxis',
    guide: 'taxis',
    route: '/taxis',
    label: 'Taxis',
    h1: 'Taxis & transfers',
    eyebrow: 'Taxis · Door to door, on arrival',
    sub: 'Taxis and airport transfers — plan with honest estimates while live transfer prices connect. Every price is labelled as what it is.',
    heroPhoto: CITY_PHOTOS['London'],
    heroAlt: 'London — Big Ben at sunset',
    metaTitle: 'Fujin — Taxis & transfers: plan with honest estimates',
    metaDescription:
      'Taxis and airport transfers for every trip, with full-trip planning estimates per traveler while live transfer prices connect. Fujin.',
    introTitle: 'Plan the transfer, honestly',
    intro:
      'The planner does not break out a taxi leg yet, so the rows below are the full-trip planning estimates for each route — they are not taxi prices, and they say so. Live transfer prices aren’t shown here yet.',
    liveNote:
      'Live taxi prices aren’t shown here yet.',
    steps: [
      { title: 'Search', text: 'Tell us where you’re picked up, where to, and when.' },
      { title: 'Compare trips', text: 'Full-trip planning estimates per traveler for each route — labelled as full-trip estimates, never as taxi prices.' },
      { title: 'Plan it with AI', text: 'Ask Fujin AI and the transfer becomes part of one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
    trust: [
      { title: 'Honest prices', text: 'Estimates are labelled estimates until a live price connects. You book on the partner’s site, which shows the final price.' },
      { title: 'Labelled, never dressed up', text: 'Full-trip estimates say so. A live price will say live.' },
      { title: 'One plan, three ways', text: 'Ask Fujin AI and the transfer becomes one day-by-day trip in Cheapest, Best value or Premium.' },
    ],
  },
};

export function categoryRouteFor(tab: HomeTabId): string {
  return CATEGORY_LANDING[tab].route;
}

export function categoryTabForRoute(route: string): HomeTabId | null {
  const found = (Object.keys(CATEGORY_LANDING) as HomeTabId[]).find(
    (tab) => CATEGORY_LANDING[tab].route === route,
  );
  return found ?? null;
}

// The featured live-fare strip on the flights page: New York →
// London, the route already verified live (Ignav $1,615, LetsFG
// $1,743 ITA Airways, Dec 10–17 2026, 2 pax). The dates roll forward
// — 28 days out, a 7-day trip — so the strip never shows a stale
// date as a live fare. Pure, so the tests can pin the shape.
export function featuredFlightDates(now: Date = new Date()): { depart: string; return: string } {
  const fmt = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const depart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 28);
  const ret = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 35);
  return { depart: fmt(depart), return: fmt(ret) };
}

export const FEATURED_FLIGHT_ROUTE = { from: 'New York', to: 'London', travelers: 2 } as const;
