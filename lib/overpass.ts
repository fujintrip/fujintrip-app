// OpenStreetMap via Overpass (Dec 16, 2026) — opening hours, official
// websites, nearby restaurants and markets. ODbL: storable with
// attribution "© OpenStreetMap contributors".
//
// The public overpass-api.de server states "Usage in commercial apps
// and websites is against the usage policy in pretty much all cases"
// (wiki.openstreetmap.org/wiki/Overpass_API, read Dec 16, 2026), so
// there is NO default endpoint: OVERPASS_URL must point at a
// self-hosted or paid Overpass instance. Unset → off.

const CACHE_MS = 7 * 24 * 60 * 60 * 1000;
export const OSM_ATTRIBUTION = { text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright' };

export type OsmPlace = {
  id: string;
  name: string;
  kind: string; // restaurant, cafe, marketplace, attraction, museum…
  cuisine: string | null;
  openingHours: string | null; // raw OSM opening_hours, shown as-is
  website: string | null;
  lat: number;
  lng: number;
};

export function overpassUrl(env: Record<string, string | undefined> = process.env): string | null {
  const v = (env.OVERPASS_URL ?? '').trim();
  return /^https:\/\/[^\s]+$/i.test(v) ? v : null;
}

// Overpass QL for named food places, markets and sights around a point.
export function overpassQuery(lat: number, lng: number, radiusM: number): string {
  const r = Math.min(2000, Math.max(100, Math.round(radiusM)));
  const at = `(around:${r},${lat},${lng})`;
  return `[out:json][timeout:15];(
node["amenity"~"^(restaurant|cafe)$"]["name"]${at};
node["amenity"="marketplace"]["name"]${at};
way["amenity"="marketplace"]["name"]${at};
node["tourism"~"^(attraction|museum|viewpoint)$"]["name"]${at};
way["tourism"~"^(attraction|museum)$"]["name"]${at};
);out center 60;`;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export function parseOverpass(payload: unknown): OsmPlace[] {
  const list = rec(payload).elements;
  if (!Array.isArray(list)) return [];
  const out: OsmPlace[] = [];
  for (const raw of list) {
    const e = rec(raw);
    const tags = rec(e.tags);
    const name = str(tags.name).slice(0, 100);
    const lat = typeof e.lat === 'number' ? e.lat : Number(rec(e.center).lat);
    const lng = typeof e.lon === 'number' ? e.lon : Number(rec(e.center).lon);
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const website = str(tags.website) || str(tags['contact:website']);
    out.push({
      id: `${str(e.type)}/${String(e.id)}`,
      name,
      kind: str(tags.amenity) || str(tags.tourism) || 'place',
      cuisine: str(tags.cuisine) ? str(tags.cuisine).replace(/;/g, ', ').replace(/_/g, ' ') : null,
      openingHours: str(tags.opening_hours).slice(0, 200) || null,
      website: /^https?:\/\//i.test(website) ? website : null,
      lat,
      lng,
    });
  }
  return out;
}

const cache = new Map<string, { at: number; places: OsmPlace[] }>();

export async function osmAround(lat: number, lng: number, radiusM = 600, fetchImpl: typeof fetch = fetch): Promise<{ configured: boolean; places: OsmPlace[]; checkedAt: string | null }> {
  const url = overpassUrl();
  if (!url || !Number.isFinite(lat) || !Number.isFinite(lng)) return { configured: Boolean(url), places: [], checkedAt: null };
  const key = `${lat.toFixed(3)}|${lng.toFixed(3)}|${radiusM}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return { configured: true, places: hit.places, checkedAt: new Date(hit.at).toISOString() };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'FujinTrip/1.0 (https://fujintrip.com)' },
      body: `data=${encodeURIComponent(overpassQuery(lat, lng, radiusM))}`,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { configured: true, places: [], checkedAt: null };
    const places = parseOverpass(await res.json().catch(() => null));
    if (places.length) cache.set(key, { at: Date.now(), places });
    return { configured: true, places, checkedAt: new Date().toISOString() };
  } catch {
    return { configured: true, places: [], checkedAt: null };
  }
}

// Best OSM match for a named plan stop (opening hours / website).
export function matchOsm(name: string, places: OsmPlace[]): OsmPlace | null {
  const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s]/g, '').replace(/\s+/g, ' ').trim();
  const want = norm(name);
  if (!want) return null;
  const exact = places.find((p) => norm(p.name) === want);
  if (exact) return exact;
  // Partial match only for distinctive names (≥ 6 characters both ways).
  return places.find((p) => { const n = norm(p.name); return n.length >= 6 && want.length >= 6 && (n.includes(want) || want.includes(n)); }) ?? null;
}
