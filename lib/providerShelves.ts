// Approved providers, per category (owner, Dec 26 2026: "wire all approved
// providers; no section empty if a provider exists").
//
// Every href comes from a link the owner supplied (lib/partnerLinks.ts,
// lib/partnerCatalog.ts) or from an existing verified builder in
// lib/bookLinks.ts. Nothing here assembles a tracking parameter of its
// own. These links open the partner's site or its search, never a single
// bookable item, so the button reads "Search deals" with the partner named
// small (components/home/BookCta). A provider whose tracking is not active
// under the current config (SafetyWing without its slot, Airalo and Welcome
// Pickups without the Travelpayouts marker) is left out, not shown
// untracked. Pending programs (Rail Europe, 12Go, Mozio, HolidayTaxis) have
// no entry at all. Haramain is the railway's own site: listed with a
// no-commission label.
import { FIXED_PARTNERS, HARAMAIN_URL, OMIO_LINK, CITYPASS_CITIES, partnerDisclosure } from './partnerCatalog';
import { TP_PARTNERS, type TpPartner } from './partnerLinks';
import {
  getyourguideUrl,
  klookUrl,
  linkCarriesTracking,
  tiqetsSearchUrl,
  travelpayoutsUrl,
  viatorSearchUrl,
  type AffiliateConfig,
} from './bookLinks';
import { OMIO_PROMO, omioPromoActive } from './omioPromo';

export type ProviderItem = {
  id: string;
  name: string;
  what: string;
  href: string;
  /** false: Fujin earns nothing on this link, and the card says so. */
  earns: boolean;
  note?: string;
};

export type ProviderShelf = { id: string; title: string; intro: string; items: ProviderItem[] };

export type ShelfId = 'ground' | 'transfers' | 'food' | 'activities' | 'extras' | 'luggage' | 'claims' | 'cars';

const tp = (id: TpPartner, what?: string): ProviderItem => ({ id, name: TP_PARTNERS[id].name, what: what ?? TP_PARTNERS[id].what, href: TP_PARTNERS[id].url, earns: true });
const fixed = (id: keyof typeof FIXED_PARTNERS, what?: string, note?: string): ProviderItem => ({
  id,
  name: FIXED_PARTNERS[id].name,
  what: what ?? FIXED_PARTNERS[id].what,
  href: FIXED_PARTNERS[id].url,
  earns: true,
  ...(note ? { note } : {}),
});

export function omioItem(now: Date = new Date()): ProviderItem {
  return { id: 'omio', name: 'Omio', what: 'Trains, buses and ferries across Europe and beyond', href: OMIO_LINK, earns: true, ...(omioPromoActive(true, now) ? { note: OMIO_PROMO.text } : {}) };
}

export function shelfItems(id: ShelfId, config: AffiliateConfig, now: Date = new Date()): ProviderItem[] {
  switch (id) {
    case 'ground':
      return [
        omioItem(now),
        fixed('tripcomtrains'),
        { id: 'haramain', name: 'Haramain High Speed Railway', what: 'Makkah, Jeddah and Madinah by high-speed train (Saudi Arabia)', href: HARAMAIN_URL, earns: false, note: 'The railway’s own site. Fujin earns nothing on this link.' },
      ];
    case 'transfers': {
      const out: ProviderItem[] = [fixed('bookingcj', 'Airport taxis at a fixed price'), tp('kiwitaxi'), tp('gettransfer')];
      if (linkCarriesTracking('welcomepickups', config)) out.push({ id: 'welcomepickups', name: 'Welcome Pickups', what: 'Airport pickups with an English-speaking driver', href: travelpayoutsUrl('welcomepickups', config), earns: true });
      return out;
    }
    case 'food':
      return [
        { id: 'getyourguide', name: 'GetYourGuide', what: 'Food tours, tastings and cooking classes. Search your city there.', href: getyourguideUrl(undefined, config), earns: true },
        { id: 'klook', name: 'Klook', what: 'Food tours and dining experiences. Search your city there.', href: klookUrl(config), earns: true },
        { id: 'tiqets', name: 'Tiqets', what: 'Food tours and market visits', href: tiqetsSearchUrl('food tour', config), earns: true },
        { id: 'viator', name: 'Viator', what: 'Food tours and cooking classes. Add your city in the search there.', href: viatorSearchUrl('food tour'), earns: true },
      ];
    case 'activities':
      return [
        { id: 'getyourguide', name: 'GetYourGuide', what: 'Tours, tickets and day trips. Search your city there.', href: getyourguideUrl(undefined, config), earns: true },
        { id: 'klook', name: 'Klook', what: 'Tours, tickets and passes. Search your city there.', href: klookUrl(config), earns: true },
        { id: 'tiqets', name: 'Tiqets', what: 'Museum and attraction tickets', href: tiqetsSearchUrl('tickets', config), earns: true },
        { id: 'viator', name: 'Viator', what: 'Tours and experiences. Add your city in the search there.', href: viatorSearchUrl('tours'), earns: true },
        tp('gocity'),
        tp('kkday'),
        tp('wegotrip'),
        fixed('citypass', undefined, `Only for ${CITYPASS_CITIES.join(', ')}.`),
      ];
    case 'extras': {
      const out: ProviderItem[] = [];
      if (linkCarriesTracking('airalo', config)) out.push({ id: 'airalo', name: 'Airalo', what: 'Travel eSIM', href: travelpayoutsUrl('airalo', config), earns: true });
      out.push(tp('yesim'), tp('saily'), fixed('bounce'), tp('radicalstorage'));
      const sw = (config.slots?.SAFETYWING_AFFILIATE_LINK ?? '').trim();
      if (linkCarriesTracking('safetywing', config)) out.push({ id: 'safetywing', name: 'SafetyWing', what: 'Travel medical insurance. Read what it covers and excludes.', href: sw, earns: true });
      out.push(tp('airhelp'), tp('compensair'), tp('bikesbooking'));
      return out;
    }
    case 'luggage':
      return [fixed('bounce'), tp('radicalstorage')];
    case 'claims':
      return [tp('airhelp'), tp('compensair')];
    case 'cars':
      return [tp('economybookings'), tp('autoeurope'), tp('qeeq'), tp('localrent'), tp('bikesbooking')];
  }
}

const SHELF_TEXT: Record<ShelfId, { title: string; intro: string }> = {
  ground: { title: 'Search trains, buses and ferries', intro: 'Each opens the company’s own search: enter your route and date there.' },
  transfers: { title: 'Book a transfer ahead', intro: 'Airport and city transfers with a price you see before you book.' },
  food: { title: 'Food tours and cooking classes', intro: 'Each opens the company’s own site: search your city there.' },
  activities: { title: 'More places for tours and tickets', intro: 'Each opens the company’s own site: search your city there.' },
  extras: { title: 'Travel extras', intro: 'Mobile data, bag storage, insurance, flight-delay claims and bike hire, from our partners.' },
  luggage: { title: 'Leaving bags for a few hours?', intro: 'Luggage storage near the sights, for the hours between check-out and your train.' },
  claims: { title: 'If your flight is late or cancelled', intro: 'A delay of 3 hours or more, or a cancellation, can mean compensation. These services check your flight and claim it for a share.' },
  cars: { title: 'More places to compare rental cars', intro: 'Each opens the company’s own search: enter your city and dates there.' },
};

export function providerShelf(id: ShelfId, config: AffiliateConfig, now: Date = new Date()): ProviderShelf {
  return { id, ...SHELF_TEXT[id], items: shelfItems(id, config, now) };
}

/** The shelves each category page shows, in order. */
export const SHELVES_BY_PAGE: Record<string, ShelfId[]> = {
  flights: ['claims', 'extras'],
  hotels: ['luggage'],
  cars: ['cars'],
  tours: ['activities'],
  cruises: ['extras'],
  buses: ['ground'],
  taxis: ['transfers'],
  trains: ['ground'],
  food: ['food'],
  packages: ['extras'],
};

export function shelvesFor(page: string, config: AffiliateConfig, now: Date = new Date()): ProviderShelf[] {
  return (SHELVES_BY_PAGE[page] ?? []).map((id) => providerShelf(id, config, now)).filter((s) => s.items.length > 0);
}

/** A shelf provider as a search-results card (components/PartnerCardList). */
export function asPartnerCard(p: ProviderItem, details: string): import('./partnerCatalog').PartnerCard {
  return {
    id: p.id,
    name: p.name,
    what: p.note ? `${p.what}. ${p.note}` : p.what,
    href: p.href,
    label: `Search on ${p.name} ↗`,
    enterThere: details ? `Enter there: ${details}` : 'Enter your trip details there.',
    prefilled: false,
    disclosure: p.earns ? partnerDisclosure(p.name) : `You book and pay on ${p.name}. Fujin earns nothing on this link.`,
  };
}
