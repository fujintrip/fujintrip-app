// Tripadvisor Content API — restaurant ratings & reviews (Dec 16, 2026).
// SERVER ONLY: TRIPADVISOR_API_KEY never leaves the server.
//
// Facts from the API reference (tripadvisor-content-api.readme.io, read
// Dec 16, 2026):
//  - base api.content.tripadvisor.com/api; the key goes in the `key`
//    query parameter;
//  - GET /v1/location/search ?searchQuery&category=restaurants&latLong
//    &language → up to 10 locations (location_id, name, address_obj);
//  - GET /v1/location/{id}/details → name, web_url, rating,
//    rating_image_url, num_reviews (string), price_level, cuisine[].name,
//    ranking_data.ranking_string;
//  - GET /v1/location/{id}/reviews → up to 5 recent reviews (text, title,
//    rating, published_date, user.username).
//  - The reference says the legacy Content API "is no longer being
//    updated" (successor: Terra) — this module degrades to "no rating"
//    the moment it stops answering.
// Display rules (display-requirements page): use the bubble image from
// the API (rating_image_url), Tripadvisor attribution next to the data,
// quote a review only when its rating is ≥ 4, in quotation marks, with
// its date and "Reviewed by a Tripadvisor traveler"; a ranking must
// carry the month and year.
//
// Cost: pricing could not be read from public docs. The owner's figure
// is $0.015 per call (TRIPADVISOR_COST_PER_CALL overrides); every call
// is metered against TRIPADVISOR_DAILY_BUDGET_USD (default $0.50 ≈ 33
// calls) and refused past it, so a day can't cost more than the budget.
// One restaurant = search + details (+ reviews) = 2–3 calls ≤ $0.045.
// Results are kept 24 h in memory (storage terms not confirmed: kept
// short, never written to disk).

export const TRIPADVISOR_ATTRIBUTION = { text: 'Ratings and reviews from Tripadvisor', url: 'https://www.tripadvisor.com/' };

export type TaReview = { title: string; text: string; rating: number; date: string; by: string };
export type TaPlace = {
  locationId: string;
  name: string;
  url: string; // web_url on tripadvisor.com
  rating: number | null;
  ratingImageUrl: string | null;
  reviewCount: number | null;
  priceLevel: string | null;
  cuisine: string[];
  ranking: string | null; // with its month/year in rankingAsOf
  rankingAsOf: string | null; // "December 2026"
  review: TaReview | null; // one quotable review (rating ≥ 4), or null
  source: 'Tripadvisor';
  checkedAt: string;
};
export type TaResult =
  | { state: 'ok'; place: TaPlace }
  | { state: 'not_configured' | 'budget' | 'not_found' | 'unavailable'; reason: string };

const BASE = 'https://api.content.tripadvisor.com/api/v1';
const CACHE_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: TaResult }>();
const spend = { day: '', usd: 0, calls: 0 };

export function tripadvisorConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean((env.TRIPADVISOR_API_KEY ?? '').trim());
}

export function tripadvisorCostPerCall(env: Record<string, string | undefined> = process.env): number {
  const n = Number((env.TRIPADVISOR_COST_PER_CALL ?? '').trim());
  return Number.isFinite(n) && n > 0 && n < 1 ? n : 0.015;
}

export function tripadvisorDailyBudget(env: Record<string, string | undefined> = process.env): number {
  const n = Number((env.TRIPADVISOR_DAILY_BUDGET_USD ?? '').trim());
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : 0.5;
}

/** Reserve one call against today's budget; false = over budget. */
function takeCall(): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (spend.day !== today) Object.assign(spend, { day: today, usd: 0, calls: 0 });
  const cost = tripadvisorCostPerCall();
  if (spend.usd + cost > tripadvisorDailyBudget() + 1e-9) return false;
  spend.usd += cost;
  spend.calls += 1;
  return true;
}

export function tripadvisorSpendToday() {
  return { ...spend };
}

export function __resetTripadvisor() {
  cache.clear();
  Object.assign(spend, { day: '', usd: 0, calls: 0 });
}

const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, n = 300) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');

export function searchUrl(name: string, city: string, latLng: { lat: number; lng: number } | null, key: string): string {
  const p = new URLSearchParams({ key, searchQuery: city ? `${name} ${city}` : name, category: 'restaurants', language: 'en' });
  if (latLng && Number.isFinite(latLng.lat) && Number.isFinite(latLng.lng)) p.set('latLong', `${latLng.lat},${latLng.lng}`);
  return `${BASE}/location/search?${p.toString()}`;
}

/** The best search hit: a name match, never just the first row. */
export function pickLocation(payload: unknown, name: string): string | null {
  const rows = Array.isArray(rec(payload).data) ? (rec(payload).data as unknown[]) : [];
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const want = norm(name);
  for (const r of rows.map(rec)) {
    const n = norm(str(r.name));
    if (n && (n === want || n.includes(want) || want.includes(n))) {
      const id = r.location_id;
      return typeof id === 'string' || typeof id === 'number' ? String(id) : null;
    }
  }
  return null;
}

export function parseDetails(payload: unknown, now = new Date()): Omit<TaPlace, 'review' | 'checkedAt'> | null {
  const d = rec(payload);
  const id = d.location_id;
  const name = str(d.name, 120);
  const url = str(d.web_url, 500);
  if ((typeof id !== 'string' && typeof id !== 'number') || !name || !/^https:\/\/([a-z0-9-]+\.)*tripadvisor\.[a-z.]+\//i.test(url)) return null;
  const rating = typeof d.rating === 'number' || typeof d.rating === 'string' ? Number(d.rating) : NaN;
  const count = Number(str(d.num_reviews).replace(/[^\d]/g, ''));
  const img = str(d.rating_image_url, 500);
  const ranking = str(rec(d.ranking_data).ranking_string, 120);
  return {
    locationId: String(id),
    name,
    url,
    rating: Number.isFinite(rating) && rating > 0 && rating <= 5 ? rating : null,
    ratingImageUrl: /^https:\/\//.test(img) ? img : null,
    reviewCount: Number.isFinite(count) && count > 0 ? count : null,
    priceLevel: str(d.price_level, 8) || null,
    cuisine: (Array.isArray(d.cuisine) ? d.cuisine : []).map((c) => str(rec(c).localized_name || rec(c).name, 40)).filter(Boolean).slice(0, 4),
    ranking: ranking || null,
    rankingAsOf: ranking ? now.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null,
    source: 'Tripadvisor',
  };
}

/** One quotable review: rating ≥ 4, with a date (display rules). */
export function pickReview(payload: unknown): TaReview | null {
  const rows = Array.isArray(rec(payload).data) ? (rec(payload).data as unknown[]) : [];
  for (const r of rows.map(rec)) {
    const rating = Number(r.rating);
    const date = str(r.published_date, 40).slice(0, 10);
    const text = str(r.text, 280);
    if (rating >= 4 && /^\d{4}-\d{2}-\d{2}$/.test(date) && text) {
      return { title: str(r.title, 100), text, rating, date, by: str(rec(r.user).username, 60) };
    }
  }
  return null;
}

async function getJson(url: string, fetchImpl: typeof fetch): Promise<{ ok: true; body: unknown } | { ok: false; status: number | string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    // The API reference shows a Referer/Origin-free GET with the key in the query.
    const res = await fetchImpl(url, { headers: { accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, body: await res.json().catch(() => null) };
  } catch (e) {
    return { ok: false, status: e instanceof Error && e.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** Rating + one quotable review for a named restaurant, budget-capped. */
export async function tripadvisorRestaurant(
  input: { name: string; city: string; lat?: number | null; lng?: number | null; withReview?: boolean },
  fetchImpl: typeof fetch = fetch
): Promise<TaResult> {
  if (!tripadvisorConfigured()) return { state: 'not_configured', reason: 'Tripadvisor is not connected yet.' };
  const name = input.name.trim().slice(0, 100);
  const city = input.city.trim().slice(0, 80);
  if (!name) return { state: 'not_found', reason: 'No restaurant name.' };
  const ck = `${name}|${city}`.toLowerCase();
  const hit = cache.get(ck);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  const key = (process.env.TRIPADVISOR_API_KEY ?? '').trim();
  const done = (value: TaResult) => {
    if (value.state === 'ok' || value.state === 'not_found') cache.set(ck, { at: Date.now(), value });
    return value;
  };

  if (!takeCall()) return { state: 'budget', reason: "Today's Tripadvisor budget is used up." };
  const ll = typeof input.lat === 'number' && typeof input.lng === 'number' ? { lat: input.lat, lng: input.lng } : null;
  const s = await getJson(searchUrl(name, city, ll, key), fetchImpl);
  if (!s.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${s.status}` };
  const id = pickLocation(s.body, name);
  if (!id) return done({ state: 'not_found', reason: `${name} isn’t listed on Tripadvisor.` });

  if (!takeCall()) return { state: 'budget', reason: "Today's Tripadvisor budget is used up." };
  const d = await getJson(`${BASE}/location/${encodeURIComponent(id)}/details?${new URLSearchParams({ key, language: 'en', currency: 'USD' })}`, fetchImpl);
  if (!d.ok) return { state: 'unavailable', reason: `Tripadvisor answered ${d.status}` };
  const details = parseDetails(d.body);
  if (!details) return done({ state: 'not_found', reason: `${name} has no Tripadvisor details.` });

  let review: TaReview | null = null;
  if (input.withReview !== false && takeCall()) {
    const r = await getJson(`${BASE}/location/${encodeURIComponent(id)}/reviews?${new URLSearchParams({ key, language: 'en' })}`, fetchImpl);
    if (r.ok) review = pickReview(r.body);
  }
  return done({ state: 'ok', place: { ...details, review, checkedAt: new Date().toISOString() } });
}
