// Nearby restaurants & cafés — Foursquare Places API (Dec 16, 2026).
//
// Current API per Foursquare's migration guide (read Dec 16, 2026):
// GET https://places-api.foursquare.com/places/search
// headers Authorization: Bearer <SERVICE_KEY>, X-Places-Api-Version:
// 2025-06-17; params ll=lat,lng, radius (m), query, sort=DISTANCE,
// limit. Response results[].{fsq_place_id, name, location.formatted_address,
// latitude, longitude, distance, categories[].name}. rating and price are
// Places PREMIUM fields — not requested (no invented ratings either).
//
// Key FOURSQUARE_API_KEY (Muse supplies). No key → nothing. Storage
// terms to be confirmed at sign-up; cached in memory only (24 h).

const ENDPOINT = 'https://places-api.foursquare.com/places/search';
const API_VERSION = '2025-06-17';
const CACHE_MS = 24 * 60 * 60 * 1000;

export type NearbyPlace = { id: string; name: string; category: string | null; address: string | null; distanceM: number | null; lat: number | null; lng: number | null };
export type NearbyResult =
  | { state: 'ok'; source: 'Foursquare' | 'OpenStreetMap' | 'Geoapify'; places: NearbyPlace[]; checkedAt: string }
  | { state: 'not_configured' | 'unavailable'; reason: string };

export function foursquareConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.FOURSQUARE_API_KEY ?? '').trim());
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function parseFoursquare(payload: unknown): NearbyPlace[] {
  const list = rec(payload).results;
  if (!Array.isArray(list)) return [];
  const out: NearbyPlace[] = [];
  for (const raw of list) {
    const p = rec(raw);
    const id = str(p.fsq_place_id);
    const name = str(p.name).slice(0, 100);
    if (!id || !name) continue;
    const cats = Array.isArray(p.categories) ? p.categories : [];
    out.push({
      id,
      name,
      category: str(rec(cats[0]).name) || null,
      address: str(rec(p.location).formatted_address) || null,
      distanceM: numOrNull(p.distance),
      lat: numOrNull(p.latitude),
      lng: numOrNull(p.longitude),
    });
  }
  return out;
}

const cache = new Map<string, { at: number; value: NearbyResult }>();

export async function foursquareFoodNear(lat: number, lng: number, fetchImpl: typeof fetch = fetch): Promise<NearbyResult> {
  if (!foursquareConfigured()) return { state: 'not_configured', reason: 'Foursquare is not connected yet.' };
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return { state: 'unavailable', reason: 'No coordinates.' };
  const key = `${lat.toFixed(3)}|${lng.toFixed(3)}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const params = new URLSearchParams({ ll: `${lat},${lng}`, radius: '600', query: 'restaurant', sort: 'DISTANCE', limit: '5' });
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetchImpl(`${ENDPOINT}?${params}`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${(process.env.FOURSQUARE_API_KEY ?? '').trim()}`,
        'X-Places-Api-Version': API_VERSION,
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { state: 'unavailable', reason: `Foursquare answered ${res.status}` };
    const value: NearbyResult = { state: 'ok', source: 'Foursquare', places: parseFoursquare(await res.json().catch(() => null)), checkedAt: new Date().toISOString() };
    cache.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return { state: 'unavailable', reason: 'Foursquare lookup failed.' };
  }
}
