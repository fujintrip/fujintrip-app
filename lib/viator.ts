// Viator Partner API v2 — live activities for the step-by-step planner
// (Dec 18, 2026). Full Access affiliate; PID P00333805 (8%).
// SERVER ONLY: VIATOR_API_KEY is sent as a header from the server and
// never reaches the browser or the logs.
//
// Facts from docs.viator.com/partner-api/technical (read Dec 18, 2026):
//  - production base https://api.viator.com/partner (sandbox
//    https://api.sandbox.viator.com/partner); headers `exp-api-key`,
//    `Accept: application/json;version=2.0` (missing version → 400),
//    `Accept-Language: en-US`;
//  - POST /search/freetext {searchTerm, searchTypes:[{searchType:
//    'DESTINATIONS', pagination}], currency} → destinations.results[].id;
//    destinations may be cached (refresh weekly);
//  - POST /products/search {filtering:{destination, startDate, endDate},
//    sorting:{sort:'TRAVELER_RATING', order:'DESCENDING'},
//    pagination:{start, count ≤ 50}, currency} → products[] {productCode,
//    title, images[].variants[{url,width,height}], reviews {totalReviews,
//    combinedAverageRating}, duration {fixedDurationInMinutes |
//    variableDurationFromMinutes/ToMinutes}, pricing {summary {fromPrice},
//    currency}, flags[], productUrl}; search results may be cached ≤ 1 h;
//  - fromPrice = the lowest PER-PERSON retail price ("From $99 per
//    person");
//  - for affiliates productUrl already carries the tracking
//    (…?mcid=…&pid=<our PID>&medium=api), so it is used as given — only
//    when it is an https viator.com link that carries our PID;
//  - review text and `viatorUniqueContent` must never appear in page source
//    (search engines): we show neither — only the rating and count, loaded
//    by the browser from /api routes, which robots.txt disallows.
// Key missing, not yet active (401/403) or any failure → the planner falls
// back to the tracked Viator search link, labelled honestly; nothing is
// invented.
import { VIATOR_AFFILIATE_PID } from './bookLinks';

export type ViatorActivity = {
  productCode: string;
  title: string;
  imageUrl: string | null;
  imageUrls?: string[]; // the product's own photos, cover first (carousel)
  rating: number | null;
  reviewCount: number | null;
  fromPriceUsd: number | null; // per person
  durationMinutes: number | null;
  durationText: string | null;
  freeCancellation: boolean;
  bookUrl: string; // productUrl with our PID
};

export type ViatorState = 'ok' | 'not_configured' | 'unauthorized' | 'not_found' | 'unavailable';
/** What went wrong (or right) with the last call — safe to log and show. */
export type ViatorClass =
  | 'ok'
  | 'key_absent'
  | 'auth_refused'
  | 'bad_request'
  | 'rate_limited'
  | 'server_error'
  | 'timeout'
  | 'network'
  | 'no_destination'
  | 'no_products'
  | 'wrong_pid';
export type ViatorResult = {
  state: ViatorState;
  activities: ViatorActivity[];
  destinationId: string | null;
  checkedAt: string;
  reason?: string;
};

type Env = Record<string, string | undefined>;
export type ViatorDeps = { fetch?: typeof fetch; now?: () => number; env?: Env };

const DEFAULT_BASE = 'https://api.viator.com/partner';
const SEARCH_TTL_MS = 60 * 60 * 1000; // the docs allow ≤ 1 hour
const DEST_TTL_MS = 7 * 24 * 60 * 60 * 1000; // weekly refresh

const destCache = new Map<string, { id: string | null; at: number }>();
const searchCache = new Map<string, { result: ViatorResult; at: number }>();
let lastState: { state: ViatorState; cls: ViatorClass; at: string } | null = null;

function classOf(e: unknown): ViatorClass {
  if (e instanceof ViatorHttp) {
    if (e.status === 401 || e.status === 403) return 'auth_refused';
    if (e.status === 429) return 'rate_limited';
    return e.status >= 500 ? 'server_error' : 'bad_request';
  }
  return e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'timeout' : 'network';
}

/** The key as sent: trimmed, and without quotes or a pasted header name around it. */
export function viatorKey(env: Env = process.env): string {
  return (env.VIATOR_API_KEY ?? '')
    .trim()
    .replace(/^exp-api-key\s*:\s*/i, '')
    .replace(/^["'](.*)["']$/, '$1')
    .trim();
}
export function viatorConfigured(env: Env = process.env): boolean {
  return Boolean(viatorKey(env));
}
function base(env: Env): string {
  const b = (env.VIATOR_API_BASE ?? '').trim();
  return /^https:\/\/api(\.sandbox)?\.viator\.com\/partner$/.test(b) ? b : DEFAULT_BASE;
}
/** For /status: did the last call work (no key, no body, ever). */
export function viatorLastState(): { state: ViatorState; cls: ViatorClass; at: string } | null {
  return lastState;
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

class ViatorHttp extends Error {
  status: number;
  constructor(status: number) {
    super(`Viator answered ${status}`);
    this.status = status;
  }
}

async function post(path: string, body: unknown, deps: ViatorDeps): Promise<unknown> {
  const env = deps.env ?? process.env;
  const res = await (deps.fetch ?? fetch)(`${base(env)}${path}`, {
    method: 'POST',
    headers: {
      'exp-api-key': viatorKey(env),
      Accept: 'application/json;version=2.0',
      'Accept-Language': 'en-US',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new ViatorHttp(res.status);
  return res.json();
}

/** The best image variant around 720 px wide (cover image first). */
export function pickImage(images: unknown): string | null {
  const list = Array.isArray(images) ? images.map(rec) : [];
  const img = list.find((i) => i.isCover === true) ?? list[0];
  const variants = (Array.isArray(img?.variants) ? img.variants : []).map(rec).filter((v) => /^https:\/\//.test(str(v.url)));
  if (!variants.length) return null;
  const score = (v: Record<string, unknown>) => Math.abs((num(v.width) ?? 0) - 720);
  return str([...variants].sort((a, b) => score(a) - score(b))[0].url);
}

/** Up to `max` of the product's photos, cover first. */
export function pickImages(images: unknown, max = 5): string[] {
  const list = Array.isArray(images) ? images.map(rec) : [];
  const ordered = [...list.filter((i) => i.isCover === true), ...list.filter((i) => i.isCover !== true)];
  return [...new Set(ordered.map((i) => pickImage([i])).filter((u): u is string => Boolean(u)))].slice(0, max);
}

function durationOf(d: Record<string, unknown>): { minutes: number | null; text: string | null } {
  const fixed = num(d.fixedDurationInMinutes);
  const from = num(d.variableDurationFromMinutes);
  const to = num(d.variableDurationToMinutes);
  const fmt = (m: number) => (m >= 60 * 24 ? `${Math.round(m / 60 / 24)} days` : m >= 60 ? `${Math.round((m / 60) * 2) / 2} h` : `${m} min`);
  if (fixed) return { minutes: fixed, text: fmt(fixed) };
  if (from && to) return { minutes: from, text: `${fmt(from)}–${fmt(to)}` };
  return { minutes: null, text: null };
}

/** A tracked product link: https viator.com, our PID — else none. */
export function trackedProductUrl(u: string): string | null {
  try {
    const url = new URL(u.trim());
    if (url.protocol !== 'https:' || !/(^|\.)viator\.com$/.test(url.hostname)) return null;
    if (url.searchParams.get('pid') !== VIATOR_AFFILIATE_PID) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function parseProduct(raw: unknown): ViatorActivity | null {
  const p = rec(raw);
  const code = str(p.productCode);
  const title = str(p.title);
  const bookUrl = trackedProductUrl(str(p.productUrl));
  if (!code || !title || !bookUrl) return null;
  const reviews = rec(p.reviews);
  const pricing = rec(p.pricing);
  const from = num(rec(pricing.summary).fromPrice);
  const rating = num(reviews.combinedAverageRating);
  const count = num(reviews.totalReviews);
  const d = durationOf(rec(p.duration));
  return {
    productCode: code,
    title: title.slice(0, 140),
    imageUrl: pickImage(p.images),
    ...(pickImages(p.images).length > 1 ? { imageUrls: pickImages(p.images) } : {}),
    rating: rating !== null && rating > 0 && rating <= 5 && count ? rating : null,
    reviewCount: count !== null && count > 0 ? Math.round(count) : null,
    // Only USD prices are shown as dollars (we ask for USD).
    fromPriceUsd: from !== null && from > 0 && str(pricing.currency) === 'USD' ? Math.round(from * 100) / 100 : null,
    durationMinutes: d.minutes,
    durationText: d.text,
    freeCancellation: Array.isArray(p.flags) && p.flags.includes('FREE_CANCELLATION'),
    bookUrl,
  };
}

async function destinationId(city: string, deps: ViatorDeps): Promise<string | null> {
  // "Lisbon, Portugal" → "Lisbon": Viator's destinations are plain names.
  const term = city.split(',')[0].trim() || city;
  const key = city.toLowerCase();
  const now = (deps.now ?? Date.now)();
  const hit = destCache.get(key);
  if (hit && now - hit.at < DEST_TTL_MS) return hit.id;
  const body = await post(
    '/search/freetext',
    { searchTerm: term, searchTypes: [{ searchType: 'DESTINATIONS', pagination: { start: 1, count: 3 } }], currency: 'USD' },
    deps
  );
  const results = rec(rec(body).destinations).results;
  const rows = (Array.isArray(results) ? results : []).map(rec);
  // The destination of that very name when it is there, else Viator's best match.
  const first = rows.find((r) => str(r.name).toLowerCase() === term.toLowerCase()) ?? rec(rows[0]);
  const id = num(first.id) !== null ? String(first.id) : str(first.id) || null;
  destCache.set(key, { id, at: now });
  return id;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Top-rated activities in a city (dates optional), live from Viator. */
export async function viatorActivities(
  input: { city: string; startDate?: string | null; endDate?: string | null; count?: number },
  deps: ViatorDeps = {}
): Promise<ViatorResult> {
  const now = (deps.now ?? Date.now)();
  const checkedAt = new Date(now).toISOString();
  const empty = (state: ViatorState, reason: string): ViatorResult => ({ state, activities: [], destinationId: null, checkedAt, reason });
  if (!viatorConfigured(deps.env ?? process.env)) return empty('not_configured', 'Viator API key absent');
  const city = input.city.trim().slice(0, 80);
  if (!city) return empty('not_found', 'no city');
  const start = input.startDate && ISO.test(input.startDate) ? input.startDate : null;
  const end = input.endDate && ISO.test(input.endDate) && start && input.endDate >= start ? input.endDate : null;
  const count = Math.min(Math.max(input.count ?? 6, 1), 10);
  const key = `${city.toLowerCase()}|${start}|${end}|${count}`;
  const hit = searchCache.get(key);
  if (hit && now - hit.at < SEARCH_TTL_MS) return hit.result;
  try {
    const dest = await destinationId(city, deps);
    if (!dest) {
      lastState = { state: 'ok', cls: 'no_destination', at: checkedAt };
      console.warn('[viator] no_destination');
      return empty('not_found', 'Viator has no destination by that name');
    }
    const body = await post(
      '/products/search',
      {
        filtering: { destination: dest, ...(start ? { startDate: start } : {}), ...(end ? { endDate: end } : {}) },
        sorting: { sort: 'TRAVELER_RATING', order: 'DESCENDING' },
        pagination: { start: 1, count },
        currency: 'USD',
      },
      deps
    );
    const products = rec(body).products;
    const raw = Array.isArray(products) ? products : [];
    const activities = raw.map(parseProduct).filter((a): a is ViatorActivity => a !== null);
    const result: ViatorResult = activities.length
      ? { state: 'ok', activities, destinationId: dest, checkedAt }
      : { state: 'not_found', activities: [], destinationId: dest, checkedAt, reason: 'no products returned' };
    // Products came back but none carried our PID: the key belongs to another
    // Viator account. They are never shown — and the log says why.
    const otherPid = !activities.length && raw.some((p) => str(rec(p).productUrl) && !trackedProductUrl(str(rec(p).productUrl)));
    const cls: ViatorClass = activities.length ? 'ok' : otherPid ? 'wrong_pid' : 'no_products';
    if (cls !== 'ok') console.warn('[viator]', cls, `products=${raw.length}`);
    lastState = { state: 'ok', cls, at: checkedAt };
    searchCache.set(key, { result, at: now });
    return result;
  } catch (e) {
    const cls = classOf(e);
    if (e instanceof ViatorHttp && cls === 'auth_refused') {
      lastState = { state: 'unauthorized', cls, at: checkedAt };
      console.error('[viator]', cls, e.status);
      return empty('unauthorized', `Viator refused the key (${e.status})`);
    }
    lastState = { state: 'unavailable', cls, at: checkedAt };
    console.error('[viator]', cls, e instanceof ViatorHttp ? e.status : '');
    return empty('unavailable', 'Viator could not be reached');
  }
}

/** /status probe: one destination lookup (cached a week once it works). */
export async function viatorProbe(deps: ViatorDeps = {}): Promise<ViatorState> {
  if (!viatorConfigured(deps.env ?? process.env)) return 'not_configured';
  try {
    await destinationId('Lisbon', deps);
    lastState = { state: 'ok', cls: 'ok', at: new Date().toISOString() };
    return 'ok';
  } catch (e) {
    const s: ViatorState = e instanceof ViatorHttp && (e.status === 401 || e.status === 403) ? 'unauthorized' : 'unavailable';
    lastState = { state: s, cls: classOf(e), at: new Date().toISOString() };
    return s;
  }
}

export function __resetViator(): void {
  destCache.clear();
  searchCache.clear();
  lastState = null;
}

// ---- key diagnostic (Dec 18, 2026) --------------------------------------
// The preview's planner got 401 from Viator. This says why, without ever
// showing the key: its shape (length, UUID-like, stray characters) and
// what production and sandbox each answer to the same cheap call.

export type ViatorKeyShape = { length: number; uuidLike: boolean; hadWrapping: boolean; innerWhitespace: boolean; nonAscii: boolean };
export type ViatorEndpointCheck = { base: 'production' | 'sandbox'; status: number | null; ok: boolean; code: string | null; message: string | null };
export type ViatorDiagnosis = {
  configured: boolean;
  configuredBase: 'production' | 'sandbox';
  key: ViatorKeyShape | null;
  checks: ViatorEndpointCheck[];
  verdict: string;
  checkedAt: string;
};

export function viatorKeyShape(env: Env = process.env): ViatorKeyShape | null {
  const raw = env.VIATOR_API_KEY ?? '';
  const k = viatorKey(env);
  if (!k) return null;
  return {
    length: k.length,
    uuidLike: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(k),
    hadWrapping: raw.trim() !== k,
    innerWhitespace: /\s/.test(k),
    nonAscii: /[^\x21-\x7e]/.test(k),
  };
}

async function checkBase(which: 'production' | 'sandbox', deps: ViatorDeps): Promise<ViatorEndpointCheck> {
  const env = deps.env ?? process.env;
  const key = viatorKey(env);
  const url = which === 'production' ? 'https://api.viator.com/partner' : 'https://api.sandbox.viator.com/partner';
  try {
    const res = await (deps.fetch ?? fetch)(`${url}/search/freetext`, {
      method: 'POST',
      headers: { 'exp-api-key': key, Accept: 'application/json;version=2.0', 'Accept-Language': 'en-US', 'Content-Type': 'application/json' },
      body: JSON.stringify({ searchTerm: 'Lisbon', searchTypes: [{ searchType: 'DESTINATIONS', pagination: { start: 1, count: 1 } }], currency: 'USD' }),
      signal: AbortSignal.timeout(8000),
    });
    let code: string | null = null;
    let message: string | null = null;
    if (!res.ok) {
      const body = rec(await res.json().catch(() => null));
      code = str(body.code).slice(0, 60) || null;
      // Viator's own words, with the key scrubbed should it ever be echoed.
      message = (str(body.message) || null)?.split(key).join('[key]').slice(0, 160) ?? null;
    }
    return { base: which, status: res.status, ok: res.ok, code, message };
  } catch {
    return { base: which, status: null, ok: false, code: null, message: 'unreachable' };
  }
}

let diagCache: { at: number; result: ViatorDiagnosis } | null = null;

/** Present or absent + one result class: all that /status and /api/viator-status say. */
export async function viatorHealth(deps: ViatorDeps = {}): Promise<{ present: boolean; lastResult: ViatorClass | 'sandbox_key'; checkedAt: string }> {
  const d = await viatorDiagnose(deps);
  if (!d.configured) return { present: false, lastResult: 'key_absent', checkedAt: d.checkedAt };
  const mine = d.checks.find((c) => c.base === d.configuredBase);
  const sandbox = d.checks.find((c) => c.base === 'sandbox');
  if (mine?.ok) {
    // The key works; a later planner search may still have found a problem.
    const last = viatorLastState();
    return last && last.cls !== 'ok' ? { present: true, lastResult: last.cls, checkedAt: last.at } : { present: true, lastResult: 'ok', checkedAt: d.checkedAt };
  }
  if (d.configuredBase === 'production' && sandbox?.ok) return { present: true, lastResult: 'sandbox_key', checkedAt: d.checkedAt };
  return { present: true, lastResult: mine?.status ? classOf(new ViatorHttp(mine.status)) : 'network', checkedAt: d.checkedAt };
}

export async function viatorDiagnose(deps: ViatorDeps = {}): Promise<ViatorDiagnosis> {
  const env = deps.env ?? process.env;
  const now = (deps.now ?? Date.now)();
  if (!deps.fetch && diagCache && now - diagCache.at < 5 * 60 * 1000) return diagCache.result;
  const configuredBase = base(env).includes('sandbox') ? 'sandbox' : 'production';
  const key = viatorKeyShape(env);
  const checkedAt = new Date(now).toISOString();
  if (!key) {
    return { configured: false, configuredBase, key: null, checks: [], verdict: 'VIATOR_API_KEY is not set on this server.', checkedAt };
  }
  const checks = await Promise.all([checkBase('production', deps), checkBase('sandbox', deps)]);
  const [prod, sand] = checks;
  const verdict = prod.ok
    ? configuredBase === 'production'
      ? 'The key works on production: live activities should show.'
      : 'The key works on production, but VIATOR_API_BASE points at the sandbox.'
    : sand.ok
      ? 'This is a SANDBOX key: production refuses it. Ask Viator for the production key (or set VIATOR_API_BASE to the sandbox to test with sandbox data).'
      : prod.status === 401 || prod.status === 403
        ? 'Both production and sandbox refuse the key: it is not active yet, or the value pasted is not the API key (check it in the Viator partner portal under API access).'
        : 'Viator could not be reached from this server.';
  const result: ViatorDiagnosis = { configured: true, configuredBase, key, checks, verdict, checkedAt };
  if (!deps.fetch) diagCache = { at: now, result };
  return result;
}
