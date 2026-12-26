// Nightly stay floors for planning estimates (owner, Dec 25 2026): a
// "Best value" central stay is never priced below what the cheapest
// central 3-star double actually cost, unless a live rate proves it.
//
// Source: Cheaphotels.org Hotel Price Index 2025, "a comparison of hotel
// rates in 100 cities" (published Oct 10 2025), read Dec 25 2026:
// https://cheaphotels.org/press/cities-world-2025.html
// Each figure is "the average rate for each city's cheapest available
// double room in a centrally located hotel with at least 3 stars, for the
// period October 1–31, 2025". October is shoulder season in most of these
// cities, like May. One room, whole room price, USD, before city tax.
// Update: replace the table and STAY_FLOOR_SOURCE together.
import { normPlace } from './normPlace';

export const STAY_FLOOR_SOURCE = {
  name: 'Cheaphotels.org Hotel Price Index 2025',
  url: 'https://cheaphotels.org/press/cities-world-2025.html',
  period: 'October 1–31, 2025',
  measure: 'cheapest available double room, central hotel, 3+ stars, per night',
  checked: '2026-12-25',
} as const;

export const STAY_FLOORS: readonly { city: string; usd: number }[] = [
  { city: "Boston", usd: 375 },
  { city: "New York City", usd: 338 },
  { city: "Zurich", usd: 274 },
  { city: "Milan", usd: 268 },
  { city: "Paris", usd: 257 },
  { city: "Detroit", usd: 240 },
  { city: "Washington DC", usd: 227 },
  { city: "Rome", usd: 224 },
  { city: "Vienna", usd: 205 },
  { city: "Amsterdam", usd: 204 },
  { city: "Lisbon", usd: 204 },
  { city: "Madrid", usd: 197 },
  { city: "Dublin", usd: 197 },
  { city: "Edinburgh", usd: 195 },
  { city: "Toronto", usd: 192 },
  { city: "Munich", usd: 184 },
  { city: "Austin", usd: 184 },
  { city: "Florence", usd: 182 },
  { city: "Barcelona", usd: 179 },
  { city: "London", usd: 178 },
  { city: "Berlin", usd: 178 },
  { city: "Bordeaux", usd: 178 },
  { city: "Chicago", usd: 176 },
  { city: "San Diego", usd: 175 },
  { city: "Venice", usd: 174 },
  { city: "Frankfurt", usd: 174 },
  { city: "Stockholm", usd: 172 },
  { city: "Hamburg", usd: 170 },
  { city: "Reykjavik", usd: 167 },
  { city: "Valencia", usd: 165 },
  { city: "Seattle", usd: 164 },
  { city: "Vancouver", usd: 162 },
  { city: "Los Angeles", usd: 158 },
  { city: "Atlanta", usd: 158 },
  { city: "Philadelphia", usd: 158 },
  { city: "Lyon", usd: 157 },
  { city: "Brussels", usd: 157 },
  { city: "Oslo", usd: 150 },
  { city: "New Orleans", usd: 148 },
  { city: "Denver", usd: 148 },
  { city: "Athens", usd: 145 },
  { city: "Ottawa", usd: 145 },
  { city: "Cairo", usd: 145 },
  { city: "Sydney", usd: 142 },
  { city: "Dallas", usd: 139 },
  { city: "Montreal", usd: 137 },
  { city: "Houston", usd: 137 },
  { city: "Dubai", usd: 135 },
  { city: "Mumbai", usd: 135 },
  { city: "Miami", usd: 134 },
  { city: "San Francisco", usd: 134 },
  { city: "Hong Kong", usd: 134 },
  { city: "Prague", usd: 132 },
  { city: "Marrakech", usd: 127 },
  { city: "Singapore", usd: 125 },
  { city: "Porto", usd: 125 },
  { city: "Tokyo", usd: 123 },
  { city: "Perth", usd: 121 },
  { city: "Osaka", usd: 120 },
  { city: "Orlando", usd: 116 },
  { city: "Marseille", usd: 114 },
  { city: "Rio de Janeiro", usd: 114 },
  { city: "Calgary", usd: 110 },
  { city: "Las Vegas", usd: 107 },
  { city: "Brisbane", usd: 107 },
  { city: "Portland", usd: 105 },
  { city: "Birmingham", usd: 105 },
  { city: "Glasgow", usd: 105 },
  { city: "Abu Dhabi", usd: 104 },
  { city: "Tel Aviv", usd: 104 },
  { city: "Belfast", usd: 103 },
  { city: "Shanghai", usd: 98 },
  { city: "Riyadh", usd: 97 },
  { city: "Johannesburg", usd: 97 },
  { city: "Helsinki", usd: 94 },
  { city: "Manchester", usd: 94 },
  { city: "Cardiff", usd: 92 },
  { city: "Liverpool", usd: 90 },
  { city: "Melbourne", usd: 87 },
  { city: "Taipei City", usd: 87 },
  { city: "Mexico City", usd: 86 },
  { city: "Beijing", usd: 85 },
  { city: "Sao Paulo", usd: 84 },
  { city: "Wellington", usd: 84 },
  { city: "Seoul", usd: 83 },
  { city: "Santiago", usd: 77 },
  { city: "Manama", usd: 76 },
  { city: "Cape Town", usd: 74 },
  { city: "Lagos", usd: 73 },
  { city: "Cancun", usd: 72 },
  { city: "Lima", usd: 64 },
  { city: "Istanbul", usd: 62 },
  { city: "Kuala Lumpur", usd: 62 },
  { city: "Bogota", usd: 61 },
  { city: "Buenos Aires", usd: 54 },
  { city: "Doha", usd: 47 },
  { city: "Manila", usd: 44 },
  { city: "Bangkok", usd: 39 },
  { city: "Hanoi", usd: 34 },
  { city: "Phnom Penh", usd: 31 },
];

const ALIASES: Record<string, string> = { 'new york': 'New York City', nyc: 'New York City', lisboa: 'Lisbon', roma: 'Rome', firenze: 'Florence', venezia: 'Venice', milano: 'Milan', 'washington': 'Washington DC', taipei: 'Taipei City', marrakesh: 'Marrakech', athina: 'Athens', wien: 'Vienna', münchen: 'Munich', munchen: 'Munich', praha: 'Prague' };

/** The per-room, per-night floor for a city, or null when the index has no figure. */
export function stayFloor(city: string | null | undefined): { city: string; usd: number } | null {
  const n = normPlace(city ?? '');
  if (!n) return null;
  const name = ALIASES[n] ?? n;
  return STAY_FLOORS.find((r) => normPlace(r.city) === normPlace(name)) ?? null;
}

/** Rooms a party needs (2 adults per room; children share). */
export function roomsFor(adults: number): number {
  return Math.max(1, Math.ceil(Math.max(1, adults) / 2));
}
