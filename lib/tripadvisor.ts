// Tripadvisor Terra Discover — rating, review count, up to 5 reviews and
// photos for one landmark, restaurant or activity, fetched ON DEMAND when
// the traveler opens a "Tripadvisor reviews" fold-out (Dec 18, 2026) —
// never on every chat message, never for the PDF.
// SERVER ONLY: TRIPADVISOR_API_KEY never leaves the server.
//
// Facts from docs.terra.tripadvisor.com (read Dec 18, 2026):
//  - base https://terra.tripadvisor.com/api, `version=1` query param,
//    header `X-API-Key`; 401 bad key, 403 endpoint not in subscription;
//  - GET /locations/search ?query&geo_name&category&search_type&size;
//  - GET /locations/{id} → traveler_ratings.overall {rating, count,
//    icon_url}, rankings[].display_text, price_level, urls.tripadvisor.main;
//  - GET /locations/{id}/reviews ?size&language → data[] {id, publish_ts,
//    rating, title[], text[], url, user.username, rating_icon_url};
//  - GET /locations/{id}/photos ?size → data[].photo.original_size_url.
// Billing: one billable ENTITY per location ID in a successful response;
// reviews and photos are one entity per location per call; 4xx/5xx free.
// Discover's first 1,000 entities are free once per account lifetime;
// the owner treats every entity as paid ($0.015 list price), so a durable
// MONTHLY cap (default 2,000, never above 4,000 — well under 5,000) and a
// PER-PLAN cap (default 30) stop lookups before they start. A fold-out
// costs at most 3 entities (search or details + reviews + photos).
// Caching policy: only the location ID may be cached — name → ID is the
// one thing kept; everything else is fetched fresh for each view.
// Display (Master Terms 3.4.2/3.4.4): mark + link back to Tripadvisor;
// show what the API returned as-is in its order (we ask for 5 reviews and
// show those 5); a review may only be truncated past 200 characters, marked
// as truncated, with a link to read it all on Tripadvisor.

import { usageAdd, usageGet } from './tripStore';

export const TRIPADVISOR_ATTRIBUTION = { text: 'Tripadvisor', url: 'https://www.tripadvisor.com/' };
export const TRIPADVISOR_PRICE_PER_ENTITY_USD = 0.015;
export const TRIPADVISOR_MONTHLY_CEILING = 4000; // hard: an env value can't lift it
export const TRIPADVISOR_FOLDOUT_ENTITIES = 3;
export const REVIEW_TRUNCATE_AT = 600; // always > the 200 the terms protect

export type TaCategory = 'RESTAURANT' | 'ATTRACTION' | 'HOTEL';
export type TaPhoto = { url: string; by: string | null; link: string };
export type TaReview = {
  title: string;
  text: string;
  truncated: boolean;
  rating: number | null;
  ratingImageUrl: string | null;
  by: string | null;
  published: string | null; // YYYY-MM-DD
  url: string;
};
export type TaPlace = {
  locationId: string;
  name: string;
  url: string; // the place's page on tripadvisor.com
  rating: number | null;
  ratingImageUrl: string | null;
  reviewCount: number | null;
  priceLevel: string | null;
  ranking: string | null;
  rankingAsOf: string | null;
  photos: TaPhoto[];
  reviews: TaReview[];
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
// Per-plan spend (in memory; the monthly meter is the durable one).
const perPlan = new Map<string, number>();

type Env = Record<string, string | undefined>;
export function tripadvisorConfigured(env: Env = process.env): boolean {
  return Boolean((env.TRIPADVISOR_API_KEY ?? '').trim());
}
const intEnv = (v: string | undefined, dflt: number) => {
  const t = (v ?? '').trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt;
};
export function tripadvisorMonthlyCap(env: Env = process.env): number {
  return Math.min(intEnv(env.TRIPADVISOR_MONTHLY_ENTITY_CAP, 2000), TRIPADVISOR_MONTHLY_CEILING);
}
export function tripadvisorPlanCap(env: Env = process.env): number {
  return Math.min(intEnv(env.TRIPADVISOR_PLAN_ENTITY_CAP, 30), 100);
}

const month = (d: Date) => d.toISOString().slice(0, 7);
const storeOf = (deps: TaDeps): UsageStore => deps.usage ?? { get: usageGet, add: usageAdd };

/** The meter (server-side; logs and tests — /status shows present/absent only). */
export async function tripadvisorUsage(deps: TaDeps = {}) {
  const m = month(deps.now ?? new Date());
  const u = await storeOf(deps)
    .get(SOURCE, [m])
    .catch(() => ({}) as Record<string, number>);
  const used = u[m] ?? 0;
  const cap = tripadvisorMonthlyCap();
  return { month: m, entities: used, cap, usdAtListPrice: Math.round(used * TRIPADVISOR_PRICE_PER_ENTITY_USD * 100) / 100, blocked: used + TRIPADVISOR_FOLDOUT_ENTITIES > cap };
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
    // Terra: names[] of { language, value, primary } — the primary one first.
    const primary = n.find((x) => rec(x).primary === true && str(rec(x).value));
    if (primary) return str(rec(primary).value);
    for (const x of n) {
      const v = typeof x === 'string' ? x.trim() : str(rec(x).name) || str(rec(x).text) || str(rec(x).value);
      if (v) return v;
    }
    return '';
  }
  const o = rec(n);
  return str(o.primary) || str(o.display) || str(o.name) || str(o.default) || str(Object.values(o).find((v) => typeof v === 'string'));
}

/** Terra's localized text: [{language, primary, value}] — the primary (or first) value. */
function localized(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (!Array.isArray(v)) return '';
  const rows = v.map(rec);
  return str((rows.find((r) => r.primary === true) ?? rows[0])?.value);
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

const TA_URL = /^https:\/\/([a-z0-9-]+\.)*tripadvisor\.[a-z.]+\//i;

export function parseLocation(raw: unknown, now = new Date()): Omit<TaPlace, 'photos' | 'reviews'> | null {
  const loc = rec(raw);
  const id = str(loc.id) || (typeof loc.id === 'number' ? String(loc.id) : '');
  const url = str(rec(rec(loc.urls).tripadvisor).main);
  const name = locationName(loc);
  if (!id || !name || !TA_URL.test(url)) return null;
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

export function parsePhotos(raw: unknown, link: string, max = 3): TaPhoto[] {
  const data = rec(raw).data;
  const out: TaPhoto[] = [];
  for (const row of Array.isArray(data) ? data : []) {
    const r = rec(row);
    const url = str(rec(r.photo).original_size_url) || str(r.original_size_url);
    if (!/^https:\/\//.test(url)) continue;
    const user = rec(r.user);
    out.push({ url, by: str(user.username) || str(rec(r.source).name) || null, link });
    if (out.length >= max) break;
  }
  return out;
}

/** Reviews exactly as returned, in their order; long text truncated only past 600 chars, marked. */
export function parseReviews(raw: unknown, max = 5): TaReview[] {
  const data = rec(raw).data;
  const out: TaReview[] = [];
  for (const row of Array.isArray(data) ? data : []) {
    const r = rec(row);
    const url = str(r.url);
    const full = localized(r.text);
    if (!TA_URL.test(url) || !full) continue;
    const truncated = full.length > REVIEW_TRUNCATE_AT;
    const rating = num(r.rating);
    const ts = str(r.publish_ts);
    const icon = str(r.rating_icon_url);
    out.push({
      title: localized(r.title),
      text: truncated ? `${full.slice(0, REVIEW_TRUNCATE_AT).trimEnd()}…` : full,
      truncated,
      rating: rating !== null && rating >= 1 && rating <= 5 ? rating : null,
      ratingImageUrl: /^https:\/\//.test(icon) ? icon : null,
      by: str(rec(r.user).username) || null,
      published: /^\d{4}-\d{2}-\d{2}/.test(ts) ? ts.slice(0, 10) : null,
      url,
    });
    if (out.length >= max) break;
  }
  return out;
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
 * One place, fresh, for an opened fold-out: rating, review count, ranking,
 * up to 5 reviews and 3 photos, all linked back. At most 3 entities;
 * refused before any call when the monthly or the plan cap would be passed.
 */
// The last fold-out lookup's outcome (state + reason, never a key or
// content) for GET /api/tripadvisor, so a silent empty box can be explained.
let lastLookup: { state: TaResult['state']; reason: string | null; at: string } | null = null;
export function tripadvisorLastLookup() {
  return lastLookup;
}

export async function tripadvisorPlace(
  input: { name: string; city: string; category: TaCategory; planKey?: string },
  deps: TaDeps = {}
): Promise<TaResult> {
  const r = await lookupPlace(input, deps);
  lastLookup = { state: r.state, reason: r.state === 'ok' ? null : r.reason, at: new Date().toISOString() };
  return r;
}

async function lookupPlace(
  input: { name: string; city: string; category: TaCategory; planKey?: string },
  deps: TaDeps
): Promise<TaResult> {
  if (!tripadvisorConfigured()) return { state: 'not_configured', reason: 'Tripadvisor is off' };
  const name = input.name.trim().slice(0, 120);
  const city = input.city.trim().slice(0, 80);
  if (!name) return { state: 'not_found', reason: 'no name' };
  const store = storeOf(deps);
  const m = month(deps.now ?? new Date());
  const plan = (input.planKey ?? '').trim().slice(0, 80) || 'anonymous';
  const key = `${norm(name)}|${norm(city)}|${input.category}`;
  try {
    const used = (await store.get(SOURCE, [m]))[m] ?? 0;
    if (used + TRIPADVISOR_FOLDOUT_ENTITIES > tripadvisorMonthlyCap()) return { state: 'cap', reason: 'monthly Tripadvisor cap reached' };
    if ((perPlan.get(plan) ?? 0) + TRIPADVISOR_FOLDOUT_ENTITIES > tripadvisorPlanCap()) return { state: 'cap', reason: 'Tripadvisor cap for this plan reached' };
    const spend = async (n: number) => {
      if (n <= 0) return;
      perPlan.set(plan, (perPlan.get(plan) ?? 0) + n);
      await store.add(SOURCE, [m], n);
    };

    let loc: Omit<TaPlace, 'photos' | 'reviews'> | null = null;
    const known = ids.get(key);
    if (known) {
      const r = await call(`/locations/${encodeURIComponent(known)}`, deps);
      if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
      await spend(1);
      loc = parseLocation(r.body, deps.now);
    } else {
      const q = new URLSearchParams({ query: name, category: input.category, search_type: 'NAME', size: '1' });
      if (city) q.set('geo_name', city);
      const r = await call(`/locations/search?${q}`, deps);
      if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
      const data = rec(r.body).data;
      const rows = Array.isArray(data) ? data : [];
      await spend(rows.length);
      // Each search row is { location, matched_value } (Terra docs, Dec 18, 2026).
      loc = rows.map((x) => parseLocation(rec(x).location ?? x, deps.now)).find((x) => x && sameName(x.name, name)) ?? null;
      if (loc) ids.set(key, loc.locationId);
    }
    if (!loc) return { state: 'not_found', reason: 'no Tripadvisor match' };
    const id = encodeURIComponent(loc.locationId);
    const [rv, ph] = await Promise.all([call(`/locations/${id}/reviews?size=5&language=en`, deps), call(`/locations/${id}/photos?size=3`, deps)]);
    // A successful response is billed whether or not it held anything.
    await spend((rv.ok ? 1 : 0) + (ph.ok ? 1 : 0));
    return {
      state: 'ok',
      place: { ...loc, reviews: rv.ok ? parseReviews(rv.body) : [], photos: ph.ok ? parsePhotos(ph.body, loc.url) : [] },
    };
  } catch (e) {
    console.error('[tripadvisor] lookup failed', e);
    return { state: 'unavailable', reason: 'Tripadvisor could not be reached' };
  }
}

export function __resetTripadvisor(): void {
  ids.clear();
  perPlan.clear();
  lastLookup = null;
}
