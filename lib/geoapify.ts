// Geoapify — nearby places and real walking / transit times (Dec 16, 2026).
//
// Facts from Geoapify's docs and terms (read Dec 16, 2026):
// - Places API v2: GET https://api.geoapify.com/v2/places?categories=…
//   &filter=circle:LON,LAT,RADIUS_M&bias=proximity:LON,LAT&limit=…&lang=en
//   &apiKey=…  → GeoJSON FeatureCollection; features[].properties has
//   name, lat, lon, formatted, address_line2, categories, distance
//   (metres to the bias point), place_id. Docs: "Cache/store results
//   with no limits." Data: OpenStreetMap.
// - Routing API v1: GET https://api.geoapify.com/v1/routing?waypoints=
//   LAT,LON|LAT,LON&mode=walk|approximated_transit&apiKey=…  → GeoJSON
//   FeatureCollection; route properties distance (metres, units=metric
//   default) and time (seconds). The exact JSON path was read from a
//   docs summary, not a live response — the parser accepts only
//   finite numbers and otherwise keeps the labelled estimate.
// - Free plan: 3,000 credits/day, commercial use allowed; attribution
//   required: "Powered by Geoapify" link + OpenStreetMap attribution.
//
// Key GEOAPIFY_API_KEY (in DigitalOcean). No key → nothing, never faked.
// A daily cap (GEOAPIFY_DAILY_CAP, default 2500) keeps us under the
// free 3,000 credits whatever traffic does.

const PLACES = 'https://api.geoapify.com/v2/places';
const ROUTING = 'https://api.geoapify.com/v1/routing';
const CACHE_MS = 24 * 60 * 60 * 1000;

export const GEOAPIFY_ATTRIBUTION = { text: 'Powered by Geoapify', url: 'https://www.geoapify.com/' };
export const GEOAPIFY_OSM_ATTRIBUTION = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };

export const FOOD_CATEGORIES = 'catering.restaurant,catering.cafe';
export const SIGHT_CATEGORIES = 'tourism.sights,tourism.attraction';

export function geoapifyConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.GEOAPIFY_API_KEY ?? '').trim());
}

// ---- daily credit cap ---------------------------------------------------

let quotaDay = '';
let quotaUsed = 0;
function dailyCap(): number {
  const n = Number(process.env.GEOAPIFY_DAILY_CAP);
  return Number.isFinite(n) && n >= 0 ? n : 2500;
}
function takeCredit(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== quotaDay) {
    quotaDay = today;
    quotaUsed = 0;
  }
  if (quotaUsed >= dailyCap()) return false;
  quotaUsed++;
  return true;
}
export function __resetGeoapifyQuota() {
  quotaDay = '';
  quotaUsed = 0;
  placeCache.clear();
  routeCache.clear();
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const fin = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// ---- places -------------------------------------------------------------

export type GeoPlace = { id: string; name: string; category: string | null; address: string | null; distanceM: number | null; lat: number | null; lng: number | null };
export type GeoPlacesResult =
  | { state: 'ok'; source: 'Geoapify'; places: GeoPlace[]; checkedAt: string }
  | { state: 'not_configured' | 'unavailable'; reason: string };

// "catering.restaurant.italian" → "Italian restaurant"; "catering.cafe" → "Café".
export function categoryLabel(categories: unknown): string | null {
  const list = Array.isArray(categories) ? categories.filter((c): c is string => typeof c === 'string') : [];
  const deepest = (prefix: string) => list.filter((c) => c.startsWith(prefix)).sort((a, b) => b.split('.').length - a.split('.').length)[0];
  const r = deepest('catering.restaurant');
  if (r) {
    const cuisine = r.split('.')[2];
    return cuisine ? `${cuisine.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())} restaurant` : 'Restaurant';
  }
  if (list.some((c) => c.startsWith('catering.cafe'))) return 'Café';
  const sight = deepest('tourism.sights') || deepest('tourism.attraction');
  if (sight) {
    const leaf = sight.split('.').slice(2).join(' ');
    return leaf ? leaf.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : sight.startsWith('tourism.sights') ? 'Sight' : 'Attraction';
  }
  return null;
}

export function parsePlaces(payload: unknown): GeoPlace[] {
  const features = rec(payload).features;
  if (!Array.isArray(features)) return [];
  const out: GeoPlace[] = [];
  const seen = new Set<string>();
  for (const f of features) {
    const p = rec(rec(f).properties);
    const name = str(p.name).trim().slice(0, 100);
    if (!name || seen.has(name.toLowerCase())) continue; // unnamed POIs are useless to a traveler
    seen.add(name.toLowerCase());
    const dist = fin(p.distance);
    out.push({
      id: str(p.place_id) || `${name}|${fin(p.lat)}|${fin(p.lon)}`,
      name,
      category: categoryLabel(p.categories),
      address: str(p.address_line2) || str(p.formatted) || null,
      distanceM: dist === null ? null : Math.round(dist),
      lat: fin(p.lat),
      lng: fin(p.lon),
    });
  }
  return out;
}

export function placesUrl(lat: number, lng: number, categories: string, radiusM: number, limit: number, apiKey: string): string {
  const params = new URLSearchParams({
    categories,
    filter: `circle:${lng},${lat},${radiusM}`, // lon first, per the docs
    bias: `proximity:${lng},${lat}`,
    limit: String(limit),
    lang: 'en',
    apiKey,
  });
  return `${PLACES}?${params}`;
}

const placeCache = new Map<string, { at: number; value: GeoPlacesResult }>();

export async function geoapifyPlacesNear(
  lat: number,
  lng: number,
  categories: string = FOOD_CATEGORIES,
  fetchImpl: typeof fetch = fetch,
  radiusM = 700
): Promise<GeoPlacesResult> {
  if (!geoapifyConfigured()) return { state: 'not_configured', reason: 'Walking and transit times aren’t available right now.' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { state: 'unavailable', reason: 'No coordinates.' };
  const key = `${categories}|${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusM}`;
  const hit = placeCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (!takeCredit()) return { state: 'unavailable', reason: 'Daily Geoapify limit reached.' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(placesUrl(lat, lng, categories, radiusM, 12, (process.env.GEOAPIFY_API_KEY ?? '').trim()), {
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { state: 'unavailable', reason: `Geoapify answered ${res.status}` };
    const places = parsePlaces(await res.json().catch(() => null)).slice(0, 6);
    const value: GeoPlacesResult = { state: 'ok', source: 'Geoapify', places, checkedAt: new Date().toISOString() };
    placeCache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return { state: 'unavailable', reason: 'Geoapify lookup failed.' };
  }
}

// ---- routing ------------------------------------------------------------

export type RouteMode = 'walk' | 'approximated_transit';
export type RoutedLeg = { minutes: number; km: number; mode: RouteMode; source: 'Geoapify'; checkedAt: string };

// Accepts the GeoJSON shape (features[0].properties) and the json shape
// (results[0]); anything that isn't a finite positive number → null.
export function parseRoute(payload: unknown): { seconds: number; meters: number } | null {
  const root = rec(payload);
  const first = Array.isArray(root.features) ? rec(rec(root.features[0]).properties) : Array.isArray(root.results) ? rec(root.results[0]) : {};
  const seconds = fin(first.time);
  const meters = fin(first.distance);
  if (seconds === null || meters === null || seconds <= 0 || meters < 0) return null;
  return { seconds, meters };
}

export function routingUrl(a: { lat: number; lng: number }, b: { lat: number; lng: number }, mode: RouteMode, apiKey: string): string {
  const params = new URLSearchParams({ waypoints: `${a.lat},${a.lng}|${b.lat},${b.lng}`, mode, apiKey }); // lat,lon per the docs
  return `${ROUTING}?${params}`;
}

const routeCache = new Map<string, { at: number; value: RoutedLeg | null }>();

export async function geoapifyRoute(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  mode: RouteMode,
  fetchImpl: typeof fetch = fetch
): Promise<RoutedLeg | null> {
  if (!geoapifyConfigured()) return routeMiss('not_configured', 'Walking and transit times aren’t available right now.');
  if (![a.lat, a.lng, b.lat, b.lng].every(Number.isFinite)) return null;
  const key = `${mode}|${a.lat.toFixed(4)},${a.lng.toFixed(4)}|${b.lat.toFixed(4)},${b.lng.toFixed(4)}`;
  const hit = routeCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (!takeCredit()) return routeMiss('unavailable', "Today's Geoapify allowance is used up.");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(routingUrl(a, b, mode, (process.env.GEOAPIFY_API_KEY ?? '').trim()), { signal: controller.signal }).finally(() =>
      clearTimeout(timer)
    );
    if (!res.ok) return routeMiss('unavailable', `Geoapify answered ${res.status}`);
    const r = parseRoute(await res.json().catch(() => null));
    if (!r) return routeMiss('unavailable', 'Geoapify returned no route for these points');
    lastRouteIssue = null;
    const value: RoutedLeg | null = r
      ? { minutes: Math.max(1, Math.round(r.seconds / 60)), km: Math.round(r.meters / 100) / 10, mode, source: 'Geoapify', checkedAt: new Date().toISOString() }
      : null;
    routeCache.set(key, { at: Date.now(), value });
    return value;
  } catch (e) {
    return routeMiss('unavailable', e instanceof Error && e.name === 'AbortError' ? 'Geoapify timed out' : 'Geoapify could not be reached');
  }
}

/** Why the latest route came back empty (null after a success), so the
 * day guide can say so honestly instead of silently dropping times. */
let lastRouteIssue: { state: 'not_configured' | 'unavailable'; reason: string } | null = null;
function routeMiss(state: 'not_configured' | 'unavailable', reason: string): null {
  lastRouteIssue = { state, reason };
  return null;
}
export function lastGeoapifyRouteIssue() {
  return lastRouteIssue;
}
