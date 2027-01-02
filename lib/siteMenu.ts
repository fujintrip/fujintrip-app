import { CATEGORY_NAMES } from './categoryNames';

// The booking menu every header shows (owner, Dec 20, 2026): one direct
// page per category, the ready-made packages and the trip library.
export const BOOK_MENU: { href: string; label: string }[] = [
  { href: '/flights', label: 'Flights' },
  { href: '/hotels', label: 'Hotels' },
  { href: '/activities', label: 'Activities' },
  { href: '/cars', label: 'Cars' },
  { href: '/cruises', label: 'Cruises' },
  { href: CATEGORY_NAMES.trains.href, label: CATEGORY_NAMES.trains.label },
  { href: CATEGORY_NAMES.buses.href, label: CATEGORY_NAMES.buses.label },
  { href: CATEGORY_NAMES.taxis.href, label: CATEGORY_NAMES.taxis.label },
  { href: '/food', label: 'Food' },
  { href: '/packages', label: 'Packages' },
  { href: '/trips', label: 'Trips' },
];

// The header's one "Travel" menu (owner, Dec 25 2026): every booking
// section behind a single button, each with a one-line description. The
// hrefs are exactly the BOOK_MENU pages above — no new or guessed routes.
export type TravelIcon = 'plane' | 'bed' | 'ticket' | 'car' | 'ship' | 'train' | 'bus' | 'taxi' | 'food' | 'package' | 'map';
export const TRAVEL_MENU: { href: string; label: string; short: string; description: string; icon: TravelIcon }[] = [
  { href: '/flights', label: 'Flights', short: 'Flights', description: 'Compare fares from many sellers', icon: 'plane' },
  { href: '/hotels', label: 'Stays & hotels', short: 'Stays', description: 'Hotels and places to stay', icon: 'bed' },
  { href: '/activities', label: 'Activities', short: 'Activities', description: 'Tours, tickets and things to do', icon: 'ticket' },
  { href: '/cars', label: 'Cars', short: 'Cars', description: 'Rental cars from tracked sites', icon: 'car' },
  { href: '/cruises', label: 'Cruises', short: 'Cruises', description: 'Sailings by region and month', icon: 'ship' },
  { href: CATEGORY_NAMES.trains.href, label: CATEGORY_NAMES.trains.label, short: CATEGORY_NAMES.trains.short, description: CATEGORY_NAMES.trains.description, icon: 'train' },
  { href: CATEGORY_NAMES.buses.href, label: CATEGORY_NAMES.buses.label, short: CATEGORY_NAMES.buses.short, description: CATEGORY_NAMES.buses.description, icon: 'bus' },
  { href: CATEGORY_NAMES.taxis.href, label: CATEGORY_NAMES.taxis.label, short: CATEGORY_NAMES.taxis.short, description: CATEGORY_NAMES.taxis.description, icon: 'taxi' },
  { href: '/food', label: 'Food', short: 'Food', description: 'Eat like a local on your trip', icon: 'food' },
  { href: '/packages', label: 'Packages', short: 'Packages', description: 'Ready-made trips and tours', icon: 'package' },
  { href: '/trips', label: 'Trips', short: 'Trips', description: 'Public plans other travelers shared', icon: 'map' },
];

/** The Travel item a page belongs to (exact href or a sub-page of it). */
export function activeTravelItem(active: string | undefined) {
  if (!active) return undefined;
  const path = active.split('?')[0];
  return TRAVEL_MENU.find((m) => path === m.href || path.startsWith(`${m.href}/`));
}
