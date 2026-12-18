// Tripadvisor Terra Discover — ratings, review counts and photos for
// restaurants, attractions and hotels (Dec 18, 2026).
// SERVER ONLY: TRIPADVISOR_API_KEY never leaves the server.
//
// The legacy Content API (api.content.tripadvisor.com) was deprecated
// and its keys stopped on Aug 31, 2026; Terra needs its own key from the
// Terra Dashboard. Facts from docs.terra.tripadvisor.com (read Dec 18,
// 2026):
//  - base https://terra.tripadvisor.com/api, `version=1` query param,
//    header `X-API-Key`; 401 bad key, 403 endpoint not in subscription;
//  - GET /locations/search ?query&geo_name&category=RESTAURANT|
//    ATTRACTION|HOTEL&search_type=NAME&size → data[] of Location;
//  - GET /locations/{id} → Location: id, names, traveler_ratings.overall
//    {rating, count, icon_url}, rankings[].display_text, price_level,
//    urls.tripadvisor.main;
//  - GET /locations/{id}/photos ?size → data[].photo.original_size_url,
//    source.name, user.
// Billing (usage-based-pricing): one billable ENTITY per location ID in a
// successful response (photos: one per location per call); 4xx/5xx are
// free. The first 1,000 entities are free ONCE per account (not
// monthly); after that $0.015 per entity, falling with volume.
// Hard cap: this module stops at the free 1,000 (a durable count that
// survives deploys) and spends past it only up to
// TRIPADVISOR_PAID_MONTHLY_ENTITIES a month — 0 unless the owner approves.
// Caching policy: nothing may be cached except the location ID — so only
// name → ID is remembered; ratings are fetched fresh for each view.
// Linking policy: the name, review count and photos link back to the
// Tripadvisor page; ratings carry Tripadvisor attribution.

import { usageAdd, usageGet } from './tripStore';

export const TRIPADVISOR_ATTRIBUTION = { text: 'Ratings from Tripadvisor', url: 'https://www.tripadvisor.com/' };
export const TRIPADVISOR_PRICE_PER_ENTITY_USD = 0.015;

export type TaCategory = 'RESTAURANT' | 'ATTRACTION' | 'HOTEL';
export type TaPhoto = { url: string; by: string | null; link: string };
export type TaPlace = {
  locationId: string;
  name: string;
  url: string; // the place's page on tripadvisor.com
  rating: number | null;
  ratingImageUrl: string | null;
  reviewCount: number | null;
  priceLevel: string | null;
  ranking: string | null;
  rankingAsOf: string | null; // "December 2026" — a ranking carries its date
  photo: TaPhoto | null;
  source: 'Tripadvisor';
  checkedAt: string;
};
export type TaResult =
  | { state: 'ok'; place: TaPlace }
  | { state: 'not_configured' | 'cap' | 'not_found' | 'unavailable'; reason: string };

type UsageStore = { get: typeof usageGet; add: typeof usageAdd };
export type TaDeps = { fetch?: typeof fetch; usage?: UsageStore; now?: Date };

const BASE = 'https://terra.tripadvisor.com/api';
const SOURCE = 'tripadvisor';
// name|city|category → location ID: the one thing the policy lets us keep.
const ids = new Map<string, string>();

type Env = Record<string, string | undefined>;
export function tripadvisorConfigured(env: Env = process.env): boolean {
  return Boolean((env.TRIPADVISOR_API_KEY ?? '').trim());
}
const intEnv = (v: string | undefined, dflt: number) => {
  const t = (v ?? '').trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt;
};
export function tripadvisorFreeEntities(env: Env = process.env): number {
  return intEnv(env.TRIPADVISOR_FREE_ENTITIES, 1000);
}
export function tripadvisorPaidMonthly(env: Env = process.env): number {
  return intEnv(env.TRIPADVISOR_PAID_MONTHLY_ENTITIES, 0);
}

const month = (d: Date) => d.toISOString().slice(0, 7);
const storeOf = (deps: TaDeps): UsageStore => deps.usage ?? { get: usageGet, add: usageAdd };

/** Where the meter stands — for /status. */
export async function tripadvisorUsage(deps: TaDeps = {}) {
  const m = month(deps.now ?? new Date());
  const u = await storeOf(deps)
    .get(SOURCE, ['all', `paid-${m}`])
    .catch(() => ({}) as Record<string, number>);
  const entities = u.all ?? 0;
  const paid = u[`paid-${m}`] ?? 0;
  const free = tripadvisorFreeEntities();
  const paidCap = tripadvisorPaidMonthly();
  return {
    entities,
    free,
    paidThisMonth: paid,
    paidCap,
    paidUsdThisMonth: Math.round(paid * TRIPADVISOR_PRICE_PER_ENTITY_USD * 100) / 100,
    blocked: entities >= free && paid >= paidCap,
  };
}

/** May we spend `n` more entities? Then the periods they count in. */
async function allow(n: number, deps: TaDeps): Promise<string[] | null> {
  const m = month(deps.now ?? new Date());
  const u = await storeOf(deps).get(SOURCE, ['all', `paid-${m}`]);
  if ((u.all ?? 0) + n <= tripadvisorFreeEntities()) return ['all'];
  if ((u[`paid-${m}`] ?? 0) + n <= tripadvisorPaidMonthly()) return ['all', `paid-${m}`];
  return null;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/,/g, '')) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** `names` isn't fully specified in the docs: accept a string, an object or a list. */
export function locationName(loc: Record<string, unknown>): string {
  const n = loc.names ?? loc.name;
  if (typeof n === 'string') return n.trim();
  if (Array.isArray(n)) {
    for (const x of n) {
      const v = typeof x === 'string' ? x.trim() : str(rec(x).name) || str(rec(x).text) || str(rec(x).value);
      if (v) return v;
    }
    return '';
  }
  const o = rec(n);
  return str(o.primary) || str(o.display) || str(o.name) || str(o.default) || str(Object.values(o).find((v) => typeof v === 'string'));
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(the|restaurant|restaurante|cafe|bar|hotel)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The same place, not a namesake: one name must contain the other's core. */
export function sameName(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
}

export function parseLocation(raw: unknown, now = new Date()): Omit<TaPlace, 'photo'> | null {
  const loc = rec(raw);
  const id = str(loc.id) || (typeof loc.id === 'number' ? String(loc.id) : '');
  const url = str(rec(rec(loc.urls).tripadvisor).main);
  const name = locationName(loc);
  if (!id || !name || !/^https:\/\/([a-z0-9-]+\.)*tripadvisor\.[a-z.]+\//i.test(url)) return null;
  const overall = rec(rec(loc.traveler_ratings).overall);
  const rating = num(overall.rating);
  const count = num(overall.count);
  const icon = str(overall.icon_url);
  const rank = Array.isArray(loc.rankings) ? str(rec(loc.rankings[0]).display_text) : '';
  return {
    locationId: id,
    name,
    url,
    rating: rating !== null && rating >= 0 && rating <= 5 ? rating : null,
    ratingImageUrl: /^https:\/\//.test(icon) ? icon : null,
    reviewCount: count !== null && count >= 0 ? Math.round(count) : null,
    priceLevel: str(loc.price_level) || null,
    ranking: rank || null,
    rankingAsOf: rank ? now.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null,
    source: 'Tripadvisor',
    checkedAt: now.toISOString(),
  };
}

export function parsePhoto(raw: unknown, link: string): TaPhoto | null {
  const data = rec(raw).data;
  const first = rec(Array.isArray(data) ? data[0] : null);
  const url = str(rec(first.photo).original_size_url);
  if (!/^https:\/\//.test(url)) return null;
  const user = rec(first.user);
  const by = str(user.username) || str(user.display_name) || str(rec(first.source).name) || null;
  return { url, by, link };
}

async function call(path: string, deps: TaDeps): Promise<{ ok: true; body: unknown } | { ok: false; status: number }> {
  const f = deps.fetch ?? fetch;
  const key = (process.env.TRIPADVISOR_API_KEY ?? '').trim();
  const res = await f(`${BASE}${path}${path.includes('?') ? '&' : '?'}version=1`, {
    headers: { 'X-API-Key': key, Accept: 'application/json' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, body: await res.json().catch(() => null) };
}

/**
 * One place, fresh: rating, review count, ranking, link (and a photo when
 * asked). Costs 1 entity (search or details), plus 1 for a photo.
 */
export async function tripadvisorPlace(
  input: { name: string; city: string; category: TaCategory; photo?: boolean },
  deps: TaDeps = {}
): Promise<TaResult> {
  if (!tripadvisorConfigured()) return { state: 'not_configured', reason: 'Tripadvisor is off' };
  const name = input.name.trim().slice(0, 120);
  const city = input.city.trim().slice(0, 80);
  if (!name) return { state: 'not_found', reason: 'no name' };
  const store = storeOf(deps);
  const key = `${norm(name)}|${norm(city)}|${input.category}`;
  try {
    const periods = await allow(input.photo ? 2 : 1, deps);
    if (!periods) return { state: 'cap', reason: 'Tripadvisor usage cap reached' };
    let loc: Omit<TaPlace, 'photo'> | null = null;
    const known = ids.get(key);
    if (known) {
      const r = await call(`/locations/${encodeURIComponent(known)}`, deps);
      if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
      await store.add(SOURCE, periods, 1);
      loc = parseLocation(r.body, deps.now);
    } else {
      const q = new URLSearchParams({ query: name, category: input.category, search_type: 'NAME', size: '1' });
      if (city) q.set('geo_name', city);
      const r = await call(`/locations/search?${q}`, deps);
      if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
      const data = rec(r.body).data;
      const rows = Array.isArray(data) ? data : [];
      await store.add(SOURCE, periods, rows.length);
      loc = rows.map((x) => parseLocation(x, deps.now)).find((x) => x && sameName(x.name, name)) ?? null;
      if (loc) ids.set(key, loc.locationId);
    }
    if (!loc) return { state: 'not_found', reason: 'no Tripadvisor match' };
    let photo: TaPhoto | null = null;
    if (input.photo) {
      const p = await call(`/locations/${encodeURIComponent(loc.locationId)}/photos?size=1`, deps);
      if (p.ok) {
        photo = parsePhoto(p.body, loc.url);
        await store.add(SOURCE, periods, 1);
      }
    }
    return { state: 'ok', place: { ...loc, photo } };
  } catch (e) {
    console.error('[tripadvisor] lookup failed', e);
    return { state: 'unavailable', reason: 'Tripadvisor could not be reached' };
  }
}

/** A restaurant, no photo (the food section). */
export function tripadvisorRestaurant(input: { name: string; city: string }, deps: TaDeps = {}): Promise<TaResult> {
  return tripadvisorPlace({ ...input, category: 'RESTAURANT' }, deps);
}

export function __resetTripadvisor(): void {
  ids.clear();
}
