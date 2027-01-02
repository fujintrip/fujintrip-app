// Server-side airport-code resolution — the single place a city
// name becomes the IATA code a fare search needs.
//
// SERVER-ONLY: this module imports the generated dataset
// (~3,300 cities, lib/airportCodes.generated.ts). Never import it
// from a client component — the dataset must stay out of the client
// bundle. API routes (and the chat engine route) resolve here and
// pass the code into the fare functions as an explicit option.
//
// Resolution order — a passed code is source-provided (the place
// picker returned it), never guessed:
//   1. a passed code, when it is a clean 3-letter IATA code;
//   2. the hand-maintained CITY_IATA (lib/duffel.ts) — existing
//      entries win over the generated map, exactly as before;
//   3. the generated map (Travelpayouts cities data);
//   4. the same lookups on a normalized name (case, accents and
//      extra spaces ignored), so 'sao paulo' and 'São Paulo' both
//      find the dataset's 'Sao Paulo'.
// A place with genuinely no airport (a town with no commercial
// service, an ambiguous name like San Jose, a region name) resolves
// to null — the caller keeps the honest 'no_airport_code' message.
import { CITY_IATA, cleanIataCode } from './duffel';
import { AIRPORT_CODES } from './airportCodes.generated';

// Case, accents and spacing ignored — the match the picker and the
// chat's parsed names need ('São Paulo' → 'sao paulo').
export function normalizeCityName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// One normalized index over both maps, hand entries first — so a
// normalized lookup still prefers CITY_IATA over the generated map.
const normalizedIndex = new Map<string, string>();
for (const [name, code] of Object.entries(CITY_IATA)) {
  const n = normalizeCityName(name);
  if (!normalizedIndex.has(n)) normalizedIndex.set(n, code);
}
for (const [name, code] of Object.entries(AIRPORT_CODES)) {
  const n = normalizeCityName(name);
  if (!normalizedIndex.has(n)) normalizedIndex.set(n, code);
}

// Every code the two maps know. A code written in the place name is
// used only when it is one of these, so a typo never becomes a search.
const knownCodes = new Set<string>([...Object.values(CITY_IATA), ...Object.values(AIRPORT_CODES)]);

function lookupCity(name: string): string | null {
  return CITY_IATA[name] ?? AIRPORT_CODES[name] ?? normalizedIndex.get(normalizeCityName(name)) ?? null;
}

// P2 audit (Jan 2 2027): a shared link or a picked place reads
// "New York (JFK)", and that name matched nothing, so the flights page
// showed "No live fares". Now, in order: the name as written; a known
// code in brackets at the end ("(JFK)") or the whole name as a known
// code ("JFK"); then the city with the brackets taken off ("New York").
export function airportCodeForCity(name: string): string | null {
  if (!name || !name.trim()) return null;
  const trimmed = name.trim();
  const direct = lookupCity(trimmed);
  if (direct) return direct;
  const bracket = trimmed.match(/\(([A-Za-z]{3})\)\s*$/);
  const written = (bracket ? bracket[1] : /^[A-Za-z]{3}$/.test(trimmed) ? trimmed : '').toUpperCase();
  if (written && knownCodes.has(written)) return written;
  if (bracket) {
    const city = trimmed.slice(0, bracket.index).trim().replace(/,\s*$/, '');
    if (city) return lookupCity(city);
  }
  return null;
}

// The full resolution: a passed (picker) code wins; otherwise the
// city name resolves through the maps above.
export function resolveAirportCode(name: string, passedCode?: string | null): string | null {
  return cleanIataCode(passedCode) ?? airportCodeForCity(name);
}
