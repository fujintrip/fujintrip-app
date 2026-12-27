// Home section 10, "Explore the world with Fujin" (owner spec, Dec 26 2026):
// three link groups. Hotels in domestic destinations for the traveller's
// country (from the approximate country the hosting edge adds to the
// request, never stored; the traveller can change it on this device),
// hotels internationally, and flight routes from the country's main
// airport city, which open the search with its cached fare calendar.
// Links only: no price is shown here.

export type ExploreCountry = { code: string; name: string; hub: string; cities: string[] };

export const EXPLORE_COUNTRIES: ExploreCountry[] = [
  { code: 'US', name: 'United States', hub: 'New York', cities: ['New York', 'Las Vegas', 'Orlando', 'San Francisco', 'Chicago', 'New Orleans', 'Miami', 'Honolulu'] },
  { code: 'CA', name: 'Canada', hub: 'Toronto', cities: ['Toronto', 'Vancouver', 'Montreal', 'Quebec City', 'Banff', 'Ottawa'] },
  { code: 'MX', name: 'Mexico', hub: 'Mexico City', cities: ['Mexico City', 'Cancun', 'Oaxaca', 'Tulum', 'Guadalajara', 'Puerto Vallarta'] },
  { code: 'GB', name: 'United Kingdom', hub: 'London', cities: ['London', 'Edinburgh', 'Manchester', 'Bath', 'York', 'Liverpool'] },
  { code: 'IE', name: 'Ireland', hub: 'Dublin', cities: ['Dublin', 'Galway', 'Cork', 'Killarney'] },
  { code: 'FR', name: 'France', hub: 'Paris', cities: ['Paris', 'Nice', 'Lyon', 'Bordeaux', 'Marseille', 'Strasbourg'] },
  { code: 'DE', name: 'Germany', hub: 'Frankfurt', cities: ['Berlin', 'Munich', 'Hamburg', 'Cologne', 'Dresden', 'Heidelberg'] },
  { code: 'IT', name: 'Italy', hub: 'Rome', cities: ['Rome', 'Florence', 'Venice', 'Milan', 'Naples', 'Bologna'] },
  { code: 'ES', name: 'Spain', hub: 'Madrid', cities: ['Madrid', 'Barcelona', 'Seville', 'Valencia', 'Granada', 'Malaga'] },
  { code: 'PT', name: 'Portugal', hub: 'Lisbon', cities: ['Lisbon', 'Porto', 'Lagos', 'Funchal', 'Sintra'] },
  { code: 'NL', name: 'Netherlands', hub: 'Amsterdam', cities: ['Amsterdam', 'Rotterdam', 'Utrecht', 'The Hague'] },
  { code: 'TR', name: 'Türkiye', hub: 'Istanbul', cities: ['Istanbul', 'Antalya', 'Cappadocia', 'Izmir', 'Bodrum'] },
  { code: 'EG', name: 'Egypt', hub: 'Cairo', cities: ['Cairo', 'Luxor', 'Aswan', 'Hurghada', 'Sharm El Sheikh', 'Alexandria'] },
  { code: 'AE', name: 'United Arab Emirates', hub: 'Dubai', cities: ['Dubai', 'Abu Dhabi', 'Ras Al Khaimah'] },
  { code: 'IN', name: 'India', hub: 'Delhi', cities: ['Delhi', 'Mumbai', 'Goa', 'Jaipur', 'Agra', 'Bengaluru'] },
  { code: 'JP', name: 'Japan', hub: 'Tokyo', cities: ['Tokyo', 'Kyoto', 'Osaka', 'Hiroshima', 'Sapporo', 'Nara'] },
  { code: 'TH', name: 'Thailand', hub: 'Bangkok', cities: ['Bangkok', 'Chiang Mai', 'Phuket', 'Krabi', 'Koh Samui'] },
  { code: 'AU', name: 'Australia', hub: 'Sydney', cities: ['Sydney', 'Melbourne', 'Brisbane', 'Cairns', 'Perth', 'Hobart'] },
  { code: 'BR', name: 'Brazil', hub: 'São Paulo', cities: ['Rio de Janeiro', 'São Paulo', 'Salvador', 'Florianópolis', 'Foz do Iguaçu'] },
];

export const INTERNATIONAL = ['Rome', 'Tokyo', 'Barcelona', 'Istanbul', 'Lisbon', 'Bangkok', 'London', 'Paris', 'Marrakech', 'Prague', 'Vienna', 'Mexico City'];

export function countryByCode(code: string | null | undefined): ExploreCountry | null {
  const c = (code ?? '').trim().toUpperCase();
  return EXPLORE_COUNTRIES.find((x) => x.code === c) ?? null;
}

/** The approximate country from the hosting edge, if it sent one. Never stored server-side. */
export function countryFromHeaders(get: (name: string) => string | null): string | null {
  for (const h of ['cf-ipcountry', 'x-vercel-ip-country', 'x-country-code', 'x-appengine-country']) {
    const v = (get(h) ?? '').trim().toUpperCase();
    if (/^[A-Z]{2}$/.test(v) && v !== 'XX' && v !== 'T1') return v;
  }
  return null;
}

export const hotelHref = (city: string) => `/search?tab=hotels&dest=${encodeURIComponent(city)}`;
export const flightHref = (from: string, to: string) => `/search?tab=flights&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

/** Flight routes from the hub: abroad first, never the hub itself. */
export function flightRoutes(country: ExploreCountry | null): { from: string; to: string }[] {
  const from = country?.hub ?? 'New York';
  const home = new Set(country?.cities ?? []);
  return INTERNATIONAL.filter((c) => c !== from && !home.has(c))
    .slice(0, 8)
    .map((to) => ({ from, to }));
}
