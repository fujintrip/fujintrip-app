// Car rental provider cards (Dec 21, 2026): the car tab is never empty.
// Every search gets one card per approved car partner with a tracked
// link, the traveller's own pick-up details, and an honest label.
//
// Prefilling — what is and isn't possible with the links on file:
// - DiscoverCars: city landing pages exist for many cities, but the
//   path's country part is not predictable (italy-mainland/rome,
//   united-kingdom/london), so pages are NEVER built from a name. The
//   list below holds only pages checked Dec 21, 2026: HTTP 200 with no
//   redirect, and the page title names the city (a made-up path is a
//   404). Dates can't be prefilled: DiscoverCars' search needs its own
//   numeric location ids.
// - Economybookings, AutoEurope, QEEQ, Localrent: Travelpayouts short
//   links (tp.st) — fixed links with tracking inside, no room for
//   parameters. They open the partner's site, so they are labelled
//   exactly "Search on <brand>", and the card shows the traveller's
//   details to enter there (with a copy button).
// No prices are shown: none of these partners gives a price feed here.

import { discovercarsTrack, type AffiliateConfig } from './bookLinks';
import { TP_PARTNERS } from './partnerLinks';
import { FIXED_PARTNERS } from './partnerCatalog';

export const DISCOVERCARS_CITY_PAGES: Record<string, string> = {
  Paris: 'https://www.discovercars.com/france/paris',
  Nice: 'https://www.discovercars.com/france/nice',
  Rome: 'https://www.discovercars.com/italy-mainland/rome',
  Florence: 'https://www.discovercars.com/italy-mainland/florence',
  Venice: 'https://www.discovercars.com/italy-mainland/venice',
  London: 'https://www.discovercars.com/united-kingdom/london',
  Edinburgh: 'https://www.discovercars.com/united-kingdom/edinburgh',
  Bath: 'https://www.discovercars.com/united-kingdom/bath',
  Madrid: 'https://www.discovercars.com/spain/madrid',
  Barcelona: 'https://www.discovercars.com/spain/barcelona',
  Seville: 'https://www.discovercars.com/spain/seville',
  Lisbon: 'https://www.discovercars.com/portugal/lisbon',
  Porto: 'https://www.discovercars.com/portugal/porto',
  Sintra: 'https://www.discovercars.com/portugal/sintra',
  Athens: 'https://www.discovercars.com/greece/athens',
  Santorini: 'https://www.discovercars.com/greece/santorini',
  Vienna: 'https://www.discovercars.com/austria/vienna',
  Prague: 'https://www.discovercars.com/czech-republic/prague',
  Budapest: 'https://www.discovercars.com/hungary/budapest',
  Tokyo: 'https://www.discovercars.com/japan/tokyo',
  Kyoto: 'https://www.discovercars.com/japan/kyoto',
  Osaka: 'https://www.discovercars.com/japan/osaka',
  Bali: 'https://www.discovercars.com/indonesia/bali',
  Bangkok: 'https://www.discovercars.com/thailand/bangkok',
  'Chiang Mai': 'https://www.discovercars.com/thailand/chiang-mai',
  Krabi: 'https://www.discovercars.com/thailand/krabi',
  Cairo: 'https://www.discovercars.com/egypt/cairo',
  Luxor: 'https://www.discovercars.com/egypt/luxor',
  Aswan: 'https://www.discovercars.com/egypt/aswan',
  'Sharm El Sheikh': 'https://www.discovercars.com/egypt/sharm-el-sheikh',
  Marrakech: 'https://www.discovercars.com/morocco/marrakech',
  Istanbul: 'https://www.discovercars.com/turkey/istanbul',
  Antalya: 'https://www.discovercars.com/turkey/antalya',
  Cappadocia: 'https://www.discovercars.com/turkey/cappadocia',
  Agra: 'https://www.discovercars.com/india/agra',
  Jaipur: 'https://www.discovercars.com/india/jaipur',
  Tulum: 'https://www.discovercars.com/mexico/tulum',
  Oaxaca: 'https://www.discovercars.com/mexico/oaxaca',
};

export function discovercarsCityPage(city: string): string | null {
  const key = Object.keys(DISCOVERCARS_CITY_PAGES).find((k) => k.toLowerCase() === city.trim().toLowerCase());
  return key ? DISCOVERCARS_CITY_PAGES[key] : null;
}

export type CarSearchDetails = {
  city: string;
  depart: string;
  ret: string;
  pickupTime: string;
  dropoffTime: string;
  sameLocation: boolean;
  dropoff: string;
};

export type CarProviderCard = {
  id: 'discovercars' | 'economybookings' | 'autoeurope' | 'qeeq' | 'localrent' | 'carla' | 'vipcars' | 'expediacj';
  name: string;
  what: string;
  href: string;
  label: string;
  prefilled: 'city' | null;
  enterThere: string;
  disclosure: string;
};

function shortDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// The traveller's own details, in one line, to type into the partner's
// search box. Only what they entered; nothing filled in for them.
export function carDetailsLine(q: CarSearchDetails): string {
  const parts: string[] = [];
  if (q.city.trim()) parts.push(`Pick-up ${q.city.trim()}`);
  const from = shortDate(q.depart);
  const to = shortDate(q.ret);
  if (from) parts.push(`${from}${q.pickupTime ? ` ${q.pickupTime}` : ''}`);
  if (to) parts.push(`to ${to}${q.dropoffTime ? ` ${q.dropoffTime}` : ''}`);
  if (!q.sameLocation && q.dropoff.trim()) parts.push(`drop-off ${q.dropoff.trim()}`);
  return parts.join(' · ');
}

const COMMISSION = (name: string) =>
  `You book and pay on ${name}. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.`;

export function carProviderCards(q: CarSearchDetails, config: AffiliateConfig = {}): CarProviderCard[] {
  const details = carDetailsLine(q);
  const cityPage = q.city.trim() ? discovercarsCityPage(q.city) : null;
  const dcEnter = cityPage
    ? [shortDate(q.depart) ? 'your dates' : '', q.pickupTime || q.dropoffTime ? 'times' : '', !q.sameLocation && q.dropoff.trim() ? 'drop-off' : '']
        .filter(Boolean)
        .join(', ')
    : '';
  const cards: CarProviderCard[] = [
    {
      id: 'discovercars',
      name: 'DiscoverCars',
      what: 'Compares many rental companies, free cancellation on most cars',
      href: discovercarsTrack(cityPage ?? 'https://www.discovercars.com/', config),
      label: cityPage ? `See ${q.city.trim()} car rental on DiscoverCars ↗` : 'Search on DiscoverCars ↗',
      prefilled: cityPage ? 'city' : null,
      enterThere: cityPage ? (dcEnter ? `Opens ${q.city.trim()}: add ${dcEnter} there.` : `Opens ${q.city.trim()}.`) : details ? `Enter there: ${details}` : 'Enter your pick-up city and dates there.',
      disclosure: COMMISSION('DiscoverCars'),
    },
  ];
  for (const id of ['economybookings', 'autoeurope', 'qeeq', 'localrent'] as const) {
    const p = TP_PARTNERS[id];
    cards.push({
      id,
      name: p.name,
      what: p.what,
      href: p.url,
      label: `Search on ${p.name} ↗`,
      prefilled: null,
      enterThere: details ? `Enter there: ${details}` : 'Enter your pick-up city and dates there.',
      disclosure: COMMISSION(p.name),
    });
  }
  // CJ click links (owner, Dec 24, 2026): fixed links, nothing prefilled.
  for (const id of ['carla', 'vipcars', 'expediacj'] as const) {
    const p = FIXED_PARTNERS[id];
    cards.push({
      id,
      name: p.name,
      what: id === 'expediacj' ? 'Rental cars, plus hotels and packages' : p.what,
      href: p.url,
      label: `Search on ${p.name} ↗`,
      prefilled: null,
      enterThere: details ? `Enter there: ${details}` : 'Enter your pick-up city and dates there.',
      disclosure: COMMISSION(p.name),
    });
  }
  return cards;
}
