// Complete packages from our partners, shown on the home page and the
// Packages page (owner decision, Dec 25 2026 22:00 EST: partner packages
// first on home, ready-made plans move to the library).
//
// Every href is an exact tracked link already in the app:
//  - TourRadar: the owner's 8 curated Share links (lib/tourRadarLinks.ts),
//    each opening that very tour → "Book on TourRadar".
//  - Expedia: the CJ link (lib/partnerCatalog.ts expediacj) opens Expedia's
//    home page, not a package → "Search packages on Expedia".
//  - Cruisebound: the Impact link (lib/bookLinks.ts CRUISEBOUND_LINK) opens
//    its home page → "Search cruises on Cruisebound".
// Trip.com packages/cruises: no tracked Trip.com packages link exists
// (only flights and hotels), so there is no card until the owner adds one.
//
// Tour facts were read from each tour's public TourRadar page on
// Dec 25, 2026 (www.tourradar.com/t/{id}, no tracking parameters). Prices
// are NOT shown: each page gives two different figures (a "From" headline
// and a per-person price for a date), so the price is read on TourRadar.
// Ratings are TourRadar's own score and review count on that date.
// Commission rates never appear here: they are internal (lib/tourRadarLinks).
import { TOURRADAR_SHARE_LINKS } from './tourRadarLinks';
import { FIXED_PARTNERS } from './partnerCatalog';
import { CRUISEBOUND_LINK } from './bookLinks';

export const PACKAGES_CHECKED = '2026-12-25';
export type PackageRegion = 'Europe' | 'Africa & Middle East' | 'Asia' | 'Americas' | 'Cruises' | 'Anywhere';
export type PackageStyle = 'Guided tour' | 'Small group' | 'River cruise' | 'Partly guided' | 'Build your own' | 'Cruise';

export type PartnerPackage = {
  id: string;
  partner: 'TourRadar' | 'Expedia' | 'Cruisebound';
  title: string;
  operator?: string;
  /** City/country for the photo and the planner hand-off. */
  destination: string;
  region: PackageRegion;
  style: PackageStyle;
  days: number | null;
  route: string[];
  included: string[];
  excluded: string[];
  /** Honest labels: "Partner package", "Fixed itinerary", "Flights excluded"… */
  labels: string[];
  rating: { score: number; of: 5; reviews: number; source: string; checked: string } | null;
  /** Exact tracked href, never edited. */
  href: string;
  /** "Book on TourRadar" for a link to that very tour; "Search … on X" for a home page. */
  cta: string;
  /** Planner hand-off text: fills the box, nothing is sent until the traveller taps send. */
  customise: string | null;
};

const share = (dest: string) => {
  const l = TOURRADAR_SHARE_LINKS.find((x) => x.destination === dest);
  if (!l) throw new Error(`no TourRadar link for ${dest}`);
  return l.url;
};
const tr = (score: number, reviews: number) => ({ score, of: 5 as const, reviews, source: 'TourRadar', checked: PACKAGES_CHECKED });
const TOUR = ['Partner package', 'Fixed itinerary'];

export const PARTNER_PACKAGES: PartnerPackage[] = [
  {
    id: 'tr-italy', partner: 'TourRadar', title: 'Italian Discovery', operator: 'Eskapas', destination: 'Italy', region: 'Europe', style: 'Guided tour', days: 11,
    route: ['Rome', 'Assisi', 'Siena', 'Florence', 'Bologna', 'Venice', 'Pompeii'],
    included: ['10 nights in 4★ hotels', '10 breakfasts, 1 lunch, 2 dinners', 'Airport pick-up and drop-off', 'Guide from first day to last'],
    excluded: ['Flights', 'Optional excursions (Vatican, Colosseum, Capri…)'],
    labels: [...TOUR, 'Flights excluded'], rating: tr(4.6, 131), href: share('Italy'), cta: 'Book on TourRadar', customise: 'Rome, Florence and Venice, 10 nights',
  },
  {
    id: 'tr-egypt', partner: 'TourRadar', title: 'Pharaohs Nile Cruise Adventure', operator: 'Beyond The Nile Tours', destination: 'Egypt', region: 'Africa & Middle East', style: 'River cruise', days: 8,
    route: ['Cairo', 'Luxor', 'Edfu', 'Kom Ombo', 'Aswan', 'Cairo'],
    included: ['Cairo hotel + 4 nights on a Nile cruise ship', '7 breakfasts, 5 lunches, 4 dinners', 'Cairo airport transfers', 'Guided visits: Giza, Grand Egyptian Museum, Karnak, Valley of the Kings', 'Flights listed as included by TourRadar (check which)'],
    excluded: ['Insurance', 'Optional extras'],
    labels: [...TOUR, 'Some flights included'], rating: tr(4.7, 1804), href: share('Egypt'), cta: 'Book on TourRadar', customise: 'Cairo, a Nile cruise from Luxor to Aswan, 7 nights',
  },
  {
    id: 'tr-japan', partner: 'TourRadar', title: 'Japan Classic 10 Day', operator: 'One Life Adventures', destination: 'Japan', region: 'Asia', style: 'Guided tour', days: 10,
    route: ['Tokyo', 'Hakone', 'Takayama', 'Kyoto', 'Osaka'],
    included: ['Hostels, a temple stay and a 3★ hotel', 'Guide for the whole tour', 'Sushi class, tea ceremony, sake tasting, Gion walk'],
    excluded: ['Flights', 'Insurance'],
    labels: [...TOUR, 'Flights excluded', 'Ages 18–59'], rating: tr(4.8, 2317), href: share('Japan'), cta: 'Book on TourRadar', customise: 'Tokyo, Hakone, Kyoto and Osaka, 9 nights',
  },
  {
    id: 'tr-morocco', partner: 'TourRadar', title: 'Morocco Kasbahs & Desert', operator: 'G Adventures', destination: 'Morocco', region: 'Africa & Middle East', style: 'Small group', days: 8,
    route: ['Casablanca', 'Fes', 'Merzouga', 'Todra Gorge', 'Aït Ben Haddou', 'Marrakech'],
    included: ['7 nights in hotels', '7 breakfasts, 1 lunch, 1 dinner', 'Group leader throughout', 'Sahara camel ride, Fes and Marrakech medina tours'],
    excluded: ['Flights', 'Airport transfers', 'Insurance'],
    labels: [...TOUR, 'Flights excluded'], rating: tr(4.8, 342), href: share('Morocco'), cta: 'Book on TourRadar', customise: 'Casablanca, Fes, the Sahara and Marrakech, 7 nights',
  },
  {
    id: 'tr-iceland', partner: 'TourRadar', title: '5 Days Land of Northern Lights', operator: 'GJ Travel', destination: 'Iceland', region: 'Europe', style: 'Guided tour', days: 5,
    route: ['Reykjavik', 'Blue Lagoon', 'South Coast', 'Golden Circle'],
    included: ['4 nights in hotels', '4 breakfasts', 'Keflavík airport shuttles', 'Blue Lagoon, Northern Lights programme, Golden Circle'],
    excluded: ['Flights', 'Insurance', 'Optional ice cave tour'],
    labels: [...TOUR, 'Flights excluded'], rating: tr(4.6, 181), href: share('Iceland'), cta: 'Book on TourRadar', customise: 'Reykjavik, the South Coast and the Golden Circle, 4 nights',
  },
  {
    id: 'tr-peru', partner: 'TourRadar', title: 'Inca Adventures — 7 Days', operator: 'Waman Adventures', destination: 'Peru', region: 'Americas', style: 'Guided tour', days: 7,
    route: ['Lima', 'Paracas', 'Huacachina', 'Cusco', 'Machu Picchu', 'Rainbow Mountain'],
    included: ['6 nights in 3★ hotels', '6 breakfasts, 2 lunches', 'Domestic flights, train and transfers', 'Machu Picchu entry and guided tour'],
    excluded: ['International flights', 'Insurance', 'Optional Huayna Picchu hike'],
    labels: [...TOUR, 'International flights excluded'], rating: tr(4.8, 256), href: share('Peru'), cta: 'Book on TourRadar', customise: 'Lima, Cusco and Machu Picchu, 6 nights',
  },
  {
    id: 'tr-thailand', partner: 'TourRadar', title: 'Amazing Thailand In 9 Days', operator: 'Realistic Asia', destination: 'Thailand', region: 'Asia', style: 'Partly guided', days: 9,
    route: ['Bangkok', 'Chiang Mai', 'Chiang Rai', 'Doi Inthanon', 'Phuket'],
    included: ['8 nights, 3–5★ hotels, resort and a sleeper berth', '8 breakfasts, 2 lunches', 'Local guides for selected visits'],
    excluded: ['International flights', 'A local payment due on the tour (see TourRadar)', 'Optional elephant sanctuary, Phi Phi boat'],
    labels: [...TOUR, 'International flights excluded'], rating: tr(4.8, 121), href: share('Thailand'), cta: 'Book on TourRadar', customise: 'Bangkok, Chiang Mai and Phuket, 8 nights',
  },
  {
    id: 'tr-spain', partner: 'TourRadar', title: 'Spain in Style (Small Group)', operator: 'Eskapas', destination: 'Spain', region: 'Europe', style: 'Small group', days: 9,
    route: ['Barcelona', 'Valencia', 'Granada', 'Seville', 'Córdoba', 'Madrid'],
    included: ['8 nights in 4★ hotels', '8 breakfasts, 4 dinners', 'Guide from first day to last', 'Sagrada Família, Alhambra, Seville Cathedral, Córdoba Mosque entries'],
    excluded: ['Flights', 'Insurance'],
    labels: [...TOUR, 'Flights excluded'], rating: tr(4.7, 74), href: share('Spain'), cta: 'Book on TourRadar', customise: 'Barcelona, Granada, Seville and Madrid, 8 nights',
  },
  {
    id: 'expedia-packages', partner: 'Expedia', title: 'Flight + hotel packages', destination: 'Anywhere', region: 'Anywhere', style: 'Build your own', days: null,
    route: [],
    included: ['You choose the flight and the hotel together', 'Dates and places of your choice'],
    excluded: ['Prices and what is included depend on the package you pick on Expedia'],
    labels: ['Partner search', 'Flexible dates'], rating: null, href: FIXED_PARTNERS.expediacj.url, cta: 'Search packages on Expedia', customise: null,
  },
  {
    id: 'cruisebound', partner: 'Cruisebound', title: 'Cruises from every major line', destination: 'Cruises', region: 'Cruises', style: 'Cruise', days: null,
    route: [],
    included: ['Cabin, meals on board and the ports of the itinerary (per cruise line)'],
    excluded: ['Flights to the port', 'Drinks packages, tips and shore excursions unless stated'],
    labels: ['Partner search', 'Flights excluded'], rating: null, href: CRUISEBOUND_LINK, cta: 'Search cruises on Cruisebound', customise: null,
  },
];

export const PACKAGE_REGIONS = Array.from(new Set(PARTNER_PACKAGES.map((p) => p.region)));
export const PACKAGE_STYLES = Array.from(new Set(PARTNER_PACKAGES.map((p) => p.style)));
export const DAY_BANDS = [
  { id: 'short', label: 'Up to 7 days', test: (d: number | null) => d !== null && d <= 7 },
  { id: 'long', label: '8+ days', test: (d: number | null) => d !== null && d >= 8 },
] as const;

export type PackageFilter = { region?: string | null; style?: string | null; days?: string | null; sort?: 'rating' | 'days' | null };

/** Filter and sort. Rating sort only uses real ratings; unrated cards keep their place after the rated ones. */
export function filterPackages(list: PartnerPackage[], f: PackageFilter): PartnerPackage[] {
  const band = DAY_BANDS.find((b) => b.id === f.days);
  const out = list.filter((p) => (!f.region || p.region === f.region) && (!f.style || p.style === f.style) && (!band || band.test(p.days)));
  if (f.sort === 'rating') return [...out].sort((a, b) => (b.rating?.score ?? -1) - (a.rating?.score ?? -1) || (b.rating?.reviews ?? 0) - (a.rating?.reviews ?? 0));
  if (f.sort === 'days') return [...out].sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  return out;
}

/** "Customise with Fujin AI": the planner opens with the route in the box; no AI is spent until the traveller sends it. */
export function customiseHref(p: PartnerPackage): string | null {
  return p.customise ? `/planner?q=${encodeURIComponent(`Plan my own version of "${p.title}": ${p.customise}`)}` : null;
}
