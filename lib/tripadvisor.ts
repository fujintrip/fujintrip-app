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
// lookups stop at those 1,000 unless TRIPADVISOR_PAID_MONTHLY_ENTITIES is
// set (paid entities a month, never above 4,000). A DAILY cap (default 60)
// and a PER-PLAN cap (default 30) also stop lookups before they start. A
// fold-out costs 3 entities as a rule (search or details + reviews + photos), 6 at most
// (a second, wider search when the first row is another place).
// OFF by default: Master Terms 3.4.5 bar showing this content alongside
// other user ratings/reviews and our cards show Google / Viator ratings, so
// until the owner decides it runs only where TRIPADVISOR_FOLDOUT=on (the
// preview, for debugging).
// Caching policy: only the location ID may be cached — name → ID is the
// one thing kept; everything else is fetched fresh for each view.
// Display (Master Terms 3.4.2/3.4.4): mark + link back to Tripadvisor;
// show what the API returned as-is in its order (we ask for 5 reviews and
// show those 5); a review may only be truncated past 200 characters, marked
// as truncated, with a link to read it all on Tripadvisor.

import { usageAdd, usageGet } from './tripStore';

export const TRIPADVISOR_ATTRIBUTION = { text: 'Tripadvisor', url: 'https://www.tripadvisor.com/' };
export const TRIPADVISOR_PRICE_PER_ENTITY_USD = 0.015;
export const TRIPADVISOR_FREE_ENTITIES = 1000; // once per account lifetime
export const TRIPADVISOR_PAID_CEILING = 4000; // a month; hard: an env value can't lift it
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
/** The fold-out is offered only with a key AND the explicit flag. */
export function tripadvisorEnabled(env: Env = process.env): boolean {
  return tripadvisorConfigured(env) && (env.TRIPADVISOR_FOLDOUT ?? '').trim().toLowerCase() === 'on';
}
const intEnv = (v: string | undefined, dflt: number) => {
  const t = (v ?? '').trim();
  const n = Number(t);
  return t !== '' && Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt;
};
/** Paid entities allowed a month: 0 unless the owner set a number. */
export function tripadvisorPaidCap(env: Env = process.env): number {
  return Math.min(intEnv(env.TRIPADVISOR_PAID_MONTHLY_ENTITIES, 0), TRIPADVISOR_PAID_CEILING);
}
export function tripadvisorDailyCap(env: Env = process.env): number {
  return Math.min(intEnv(env.TRIPADVISOR_DAILY_ENTITY_CAP, 60), 500);
}
export function tripadvisorPlanCap(env: Env = process.env): number {
  return Math.min(intEnv(env.TRIPADVISOR_PLAN_ENTITY_CAP, 30), 100);
}

const LIFETIME = 'lifetime';
const month = (d: Date) => d.toISOString().slice(0, 7);
const day = (d: Date) => d.toISOString().slice(0, 10);
const storeOf = (deps: TaDeps): UsageStore => deps.usage ?? { get: usageGet, add: usageAdd };
// Lookups under way in this process: two fold-outs opened together can't
// both take the last free entities.
let inFlight = 0;

async function spent(deps: TaDeps) {
  const now = deps.now ?? new Date();
  const m = month(now);
  const d = day(now);
  const u = await storeOf(deps).get(SOURCE, [LIFETIME, m, d, `paid-${m}`]);
  return {
    month: m,
    day: d,
    // Entities metered before the lifetime counter existed are in the month's.
    lifetime: Math.max(u[LIFETIME] ?? 0, u[m] ?? 0),
    monthUsed: u[m] ?? 0,
    dayUsed: u[d] ?? 0,
    paidMonth: u[`paid-${m}`] ?? 0,
  };
}

/** Why one more fold-out may not start, or null. */
function capReason(u: Awaited<ReturnType<typeof spent>>, env: Env = process.env): string | null {
  const need = TRIPADVISOR_FOLDOUT_ENTITIES + inFlight;
  if (u.dayUsed + need > tripadvisorDailyCap(env)) return 'daily Tripadvisor cap reached';
  if (u.lifetime + need <= TRIPADVISOR_FREE_ENTITIES) return null;
  const paid = tripadvisorPaidCap(env);
  if (paid === 0) return 'the 1,000 free Tripadvisor lookups are used up';
  return u.paidMonth + need > paid ? 'monthly paid Tripadvisor cap reached' : null;
}

/** The meter (server-side; logs and tests — /status shows present/absent only). */
export async function tripadvisorUsage(deps: TaDeps = {}) {
  const u = await spent(deps);
  return {
    month: u.month,
    entities: u.monthUsed,
    lifetime: u.lifetime,
    today: u.dayUsed,
    paidThisMonth: u.paidMonth,
    usdAtListPrice: Math.round(u.paidMonth * TRIPADVISOR_PRICE_PER_ENTITY_USD * 100) / 100,
    blocked: capReason(u) !== null,
  };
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

/** Every name Terra gives a place, in all its languages. */
export function locationNames(loc: Record<string, unknown>): string[] {
  const n = loc.names ?? loc.name;
  const all = Array.isArray(n) ? n.map((x) => (typeof x === 'string' ? x.trim() : str(rec(x).value) || str(rec(x).name) || str(rec(x).text))) : [locationName(loc)];
  return [...new Set(all.filter(Boolean))];
}

// Words for the kind of place, in the languages our trips meet most.
const KIND_WORD = /^(tower|torre|tour|castle|castelo|castillo|castello|chateau|palace|palacio|palazzo|palais|museum|museu|museo|musee|monastery|mosteiro|monasterio|monastere|cathedral|catedral|cathedrale|duomo|church|igreja|iglesia|eglise|chiesa|basilica|square|praca|plaza|piazza|place|bridge|ponte|puente|pont|market|mercado|marche|mercato|park|parque|parc|parco|garden|gardens|jardim|jardin|fort|fortress|fortaleza|of|de|da|do|dos|das|del|della|di|du|des|la|le|el|al|o|a|and|e|y)$/;
const core = (s: string) => norm(s).split(' ').filter((w) => w && !KIND_WORD.test(w)).sort().join(' ');
/** "Belém Tower" is "Torre de Belém": the same own name once the kind word is set aside. */
export function samePlaceName(names: string[], wanted: string): boolean {
  if (names.some((n) => sameName(n, wanted))) return true;
  const w = core(wanted);
  return w.length >= 4 && names.some((n) => core(n) === w);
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
 * up to 5 reviews and 3 photos, all linked back. At most 6 entities;
 * refused before any call when the free, paid, daily or plan cap would be passed.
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
  if (!tripadvisorEnabled()) return { state: 'not_configured', reason: tripadvisorConfigured() ? 'the fold-out flag is off' : 'no key' };
  const name = input.name.trim().slice(0, 120);
  const city = input.city.trim().slice(0, 80);
  if (!name) return { state: 'not_found', reason: 'no name' };
  const store = storeOf(deps);
  const plan = (input.planKey ?? '').trim().slice(0, 80) || 'anonymous';
  const key = `${norm(name)}|${norm(city)}|${input.category}`;
  let reserved = 0;
  try {
    // Can't read the meter → no lookup (the catch below), never an unmetered one.
    const u = await spent(deps);
    const capped = capReason(u);
    if (capped) return { state: 'cap', reason: capped };
    if ((perPlan.get(plan) ?? 0) + TRIPADVISOR_FOLDOUT_ENTITIES > tripadvisorPlanCap()) return { state: 'cap', reason: 'Tripadvisor cap for this plan reached' };
    inFlight += TRIPADVISOR_FOLDOUT_ENTITIES;
    reserved = TRIPADVISOR_FOLDOUT_ENTITIES;
    let total = u.lifetime;
    if (total > 0 && u.lifetime === u.monthUsed) {
      // First use of the lifetime counter: carry over what the month holds.
      const had = (await store.get(SOURCE, [LIFETIME]))[LIFETIME] ?? 0;
      if (had < total) await store.add(SOURCE, [LIFETIME], total - had);
    }
    const spend = async (n: number) => {
      if (n <= 0) return;
      perPlan.set(plan, (perPlan.get(plan) ?? 0) + n);
      const paid = Math.max(0, total + n - TRIPADVISOR_FREE_ENTITIES) - Math.max(0, total - TRIPADVISOR_FREE_ENTITIES);
      total += n;
      await store.add(SOURCE, [LIFETIME, u.month, u.day], n);
      if (paid > 0) await store.add(SOURCE, [`paid-${u.month}`], paid);
    };

    let loc: Omit<TaPlace, 'photos' | 'reviews'> | null = null;
    const known = ids.get(key);
    if (known) {
      const r = await call(`/locations/${encodeURIComponent(known)}`, deps);
      if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
      await spend(1);
      loc = parseLocation(r.body, deps.now);
    } else {
      // One row first. When that row is another place, look at three before
      // giving up: the only case that costs more than 3 entities.
      let sawRow = false;
      for (const size of ['1', '3']) {
        if (size === '3') {
          // The wider search spends up to 3 more: only when every cap has room.
          if (capReason(await spent(deps)) || (perPlan.get(plan) ?? 0) + 5 > tripadvisorPlanCap()) break;
          inFlight += 3;
          reserved += 3;
        }
        const q = new URLSearchParams({ query: name, category: input.category, search_type: 'NAME', size });
        if (city) q.set('geo_name', city);
        const r = await call(`/locations/search?${q}`, deps);
        if (!r.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${r.status}` };
        const data = rec(r.body).data;
        const rows = Array.isArray(data) ? data : [];
        await spend(rows.length);
        sawRow = rows.length > 0;
        // Each search row is { location, matched_value } (Terra docs, Dec 18, 2026).
        const hit = rows.map((x) => rec(rec(x).location ?? x)).find((x) => samePlaceName(locationNames(x), name));
        loc = hit ? parseLocation(hit, deps.now) : null;
        if (loc || !sawRow) break;
      }
      if (loc) ids.set(key, loc.locationId);
    }
    if (!loc) return { state: 'not_found', reason: 'no Tripadvisor match' };
    const id = encodeURIComponent(loc.locationId);
    const [rv, ph] = await Promise.all([call(`/locations/${id}/reviews?size=5&language=en`, deps), call(`/locations/${id}/photos?size=3`, deps)]);
    // A successful response is billed whether or not it held anything.
    await spend((rv.ok ? 1 : 0) + (ph.ok ? 1 : 0));
    const reviews = rv.ok ? parseReviews(rv.body) : [];
    const photos = ph.ok ? parsePhotos(ph.body, loc.url) : [];
    // Nothing to show is not a fold-out: the block goes away.
    if (loc.rating === null && !reviews.length && !photos.length) return { state: 'not_found', reason: 'matched, but Tripadvisor returned no rating, review or photo' };
    return { state: 'ok', place: { ...loc, reviews, photos } };
  } catch (e) {
    console.error('[tripadvisor] lookup failed', e);
    return { state: 'unavailable', reason: 'Tripadvisor could not be reached' };
  } finally {
    inFlight -= reserved;
  }
}

export function __resetTripadvisor(): void {
  ids.clear();
  perPlan.clear();
  inFlight = 0;
  lastLookup = null;
}
