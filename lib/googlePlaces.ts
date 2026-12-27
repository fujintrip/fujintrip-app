// Google Places rating chips — connect-sources build (Dec 9, 2026).
//
// The feedback layer the core service asks for: "4.6 ★ (2,300
// reviews) · Google" on stays, landmarks and food places, linking
// out to Google. Rating + review count ONLY — the cheaper,
// compliant launch shape from the provider-pick brief:
//
//  - One Text Search (New) call per place with a field mask of
//    id/displayName/rating/userRatingCount/googleMapsUri. Rating
//    fields make it an Enterprise call: 1,000 free/month, then
//    $20/1,000. Review text is never requested (that is the
//    $25/1,000 Atmosphere tier and needs snippet attribution).
//  - Terms: no caching or storing ratings (only place_id may be
//    stored, and we store nothing), no AI-summarising Google
//    reviews — "what guests complain about" needs our own corpus.
//    Fetch live, attribute Google, link out. That is why there is
//    deliberately NO cache here; the quota guard below is what
//    keeps cost at $0.
//  - Hard quota guard in code: monthly cap (env
//    GOOGLE_PLACES_MONTHLY_CAP, default 1,000 = the free cap) and
//    a daily sub-cap (env GOOGLE_PLACES_DAILY_CAP, default 100).
//    When either is hit, chips simply don't render and the honest
//    placeholder stays. The counter is in-memory and resets on
//    restart — the real backstop is the hard quota the user sets
//    in Google Cloud (files/connect-sources-user-steps.md); this
//    guard keeps normal traffic far from it.
//  - Key from env GOOGLE_PLACES_API_KEY (DigitalOcean, never chat,
//    never to the browser). Unset → configured: false, no chips,
//    exactly today's behavior.
//
// API shape verified against developers.google.com Dec 9, 2026:
// POST https://places.googleapis.com/v1/places:searchText with
// X-Goog-Api-Key + X-Goog-FieldMask headers, body { textQuery }.

export type PlaceRating = {
  placeId: string;
  name: string;
  rating: number;
  reviewCount: number;
  mapsUrl: string | null;
};

export type PlaceRatingResult = {
  configured: boolean;
  rating: PlaceRating | null;
  reason?: string;
};

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const FIELD_MASK = 'places.id,places.displayName,places.rating,places.userRatingCount,places.googleMapsUri';
export const GOOGLE_PLACES_DEFAULT_MONTHLY_CAP = 1000;
export const GOOGLE_PLACES_DEFAULT_DAILY_CAP = 100;

export function googlePlacesConfigured(): boolean {
  return Boolean((process.env.GOOGLE_PLACES_API_KEY ?? '').trim());
}

function capFromEnv(name: string, fallback: number): number {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : fallback;
}

// In-memory quota counters, keyed by UTC month/day. Exported state
// is for tests and honest reporting, never for billing claims.
const quota = { monthKey: '', monthCount: 0, dayKey: '', dayCount: 0 };
export function __resetGooglePlacesQuota(): void {
  quota.monthKey = '';
  quota.monthCount = 0;
  quota.dayKey = '';
  quota.dayCount = 0;
}
export function googlePlacesQuotaState(now = new Date()): {
  monthCount: number;
  monthCap: number;
  dayCount: number;
  dayCap: number;
} {
  const monthKey = now.toISOString().slice(0, 7);
  const dayKey = now.toISOString().slice(0, 10);
  return {
    monthCount: quota.monthKey === monthKey ? quota.monthCount : 0,
    monthCap: capFromEnv('GOOGLE_PLACES_MONTHLY_CAP', GOOGLE_PLACES_DEFAULT_MONTHLY_CAP),
    dayCount: quota.dayKey === dayKey ? quota.dayCount : 0,
    dayCap: capFromEnv('GOOGLE_PLACES_DAILY_CAP', GOOGLE_PLACES_DEFAULT_DAILY_CAP),
  };
}

// Reserve one call against the caps. Returns false when either cap
// is reached — the caller renders no chip rather than spending.
function reserveQuota(now = new Date()): boolean {
  const monthKey = now.toISOString().slice(0, 7);
  const dayKey = now.toISOString().slice(0, 10);
  if (quota.monthKey !== monthKey) {
    quota.monthKey = monthKey;
    quota.monthCount = 0;
  }
  if (quota.dayKey !== dayKey) {
    quota.dayKey = dayKey;
    quota.dayCount = 0;
  }
  const monthCap = capFromEnv('GOOGLE_PLACES_MONTHLY_CAP', GOOGLE_PLACES_DEFAULT_MONTHLY_CAP);
  const dayCap = capFromEnv('GOOGLE_PLACES_DAILY_CAP', GOOGLE_PLACES_DEFAULT_DAILY_CAP);
  if (quota.monthCount >= monthCap || quota.dayCount >= dayCap) return false;
  quota.monthCount += 1;
  quota.dayCount += 1;
  return true;
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function parsePlaceRating(payload: unknown): PlaceRating | null {
  const places = rec(payload).places;
  const first = rec(Array.isArray(places) ? places[0] : null);
  const placeId = typeof first.id === 'string' ? first.id : null;
  const name = typeof rec(first.displayName).text === 'string' ? (rec(first.displayName).text as string) : null;
  const rating = typeof first.rating === 'number' && Number.isFinite(first.rating) ? first.rating : null;
  const reviewCount =
    typeof first.userRatingCount === 'number' && Number.isFinite(first.userRatingCount)
      ? Math.floor(first.userRatingCount)
      : null;
  // A chip needs a real rating and count; anything less renders
  // nothing rather than a half-invented badge.
  if (!placeId || !name || rating === null || rating <= 0 || reviewCount === null || reviewCount <= 0) {
    return null;
  }
  return {
    placeId,
    name,
    rating,
    reviewCount,
    mapsUrl: typeof first.googleMapsUri === 'string' ? first.googleMapsUri : null,
  };
}

type FetchImpl = typeof fetch;

export async function fetchPlaceRating(
  input: { name: string; city?: string },
  fetchImpl: FetchImpl = fetch
): Promise<PlaceRatingResult> {
  if (!googlePlacesConfigured()) return { configured: false, rating: null, reason: 'not_configured' };
  const name = input.name.trim();
  if (!name) return { configured: true, rating: null, reason: 'no_name' };
  if (!reserveQuota()) return { configured: true, rating: null, reason: 'quota' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': (process.env.GOOGLE_PLACES_API_KEY ?? '').trim(),
        'X-Goog-FieldMask': FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: input.city ? `${name}, ${input.city}` : name,
        pageSize: 1,
      }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { configured: true, rating: null, reason: `upstream_${res.status}` };
    const payload = await res.json().catch(() => null);
    const rating = parsePlaceRating(payload);
    return { configured: true, rating, ...(rating ? {} : { reason: 'no_match' }) };
  } catch {
    return { configured: true, rating: null, reason: 'fetch_failed' };
  }
}

// ---- Place details (Dec 16, 2026) ----------------------------------------
// Hours, price level, one photo and up to 5 reviews, fetched FRESH when a
// traveller opens a place — never cached or stored (Google terms: photo
// names can't be cached; reviews/business data not copied outside the
// service). Field names per Places API (New) docs read Dec 16, 2026.
// Reviews + hours make this the Enterprise + Atmosphere SKU, so it has
// its own daily cap (GOOGLE_PLACES_DETAILS_DAILY_CAP, default 40) on top
// of the shared monthly/daily guard. Attribution: author names on photos
// and reviews, "Google Maps" + googleMapsUri link.

const DETAILS_MASK = [
  'places.id',
  'places.displayName',
  'places.rating',
  'places.userRatingCount',
  'places.googleMapsUri',
  'places.regularOpeningHours',
  'places.priceLevel',
  'places.photos',
  'places.reviews',
].join(',');

export type PlaceReview = { author: string; authorUrl: string | null; rating: number | null; text: string; when: string | null };
export type PlacePhoto = { url: string; authors: { name: string; url: string | null }[] };
export type PlaceDetails = {
  name: string;
  rating: number | null;
  reviewCount: number | null;
  mapsUrl: string | null;
  hours: string[];
  openNow: boolean | null;
  priceLevel: string | null; // "$" … "$$$$" or "Free"
  photo: PlacePhoto | null;
  reviews: PlaceReview[];
  checkedAt: string;
};

const PRICE: Record<string, string> = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

export function priceLevelLabel(v: unknown): string | null {
  return typeof v === 'string' ? PRICE[v] ?? null : null;
}

const detailsDay = { key: '', count: 0 };
function reserveDetails(now = new Date()): boolean {
  const key = now.toISOString().slice(0, 10);
  if (detailsDay.key !== key) {
    detailsDay.key = key;
    detailsDay.count = 0;
  }
  if (detailsDay.count >= capFromEnv('GOOGLE_PLACES_DETAILS_DAILY_CAP', 40)) return false;
  if (!reserveQuota(now)) return false;
  detailsDay.count += 1;
  return true;
}

// Parses one place from a searchText response. photoUri is resolved
// separately (media endpoint); here the photo resource name is returned.
export function parsePlaceDetails(payload: unknown): (Omit<PlaceDetails, 'photo' | 'checkedAt'> & { photoName: string | null; photoAuthors: PlacePhoto['authors'] }) | null {
  const places = rec(payload).places;
  const p = rec(Array.isArray(places) ? places[0] : null);
  const name = typeof rec(p.displayName).text === 'string' ? (rec(p.displayName).text as string) : '';
  if (!name) return null;
  const hoursObj = rec(p.regularOpeningHours);
  const hours = Array.isArray(hoursObj.weekdayDescriptions) ? (hoursObj.weekdayDescriptions as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 7) : [];
  const photos = Array.isArray(p.photos) ? p.photos : [];
  const firstPhoto = rec(photos[0]);
  const photoName = typeof firstPhoto.name === 'string' && /^places\/[^/]+\/photos\/[^/]+$/.test(firstPhoto.name) ? firstPhoto.name : null;
  const photoAuthors = (Array.isArray(firstPhoto.authorAttributions) ? firstPhoto.authorAttributions : [])
    .map((a) => rec(a))
    .map((a) => ({ name: typeof a.displayName === 'string' ? a.displayName : '', url: typeof a.uri === 'string' && /^https:\/\//.test(a.uri) ? a.uri : null }))
    .filter((a) => a.name);
  const reviews: PlaceReview[] = (Array.isArray(p.reviews) ? p.reviews : [])
    .slice(0, 5)
    .map((raw) => {
      const r = rec(raw);
      const author = rec(r.authorAttribution);
      const text = rec(r.text).text;
      return {
        author: typeof author.displayName === 'string' ? author.displayName : '',
        authorUrl: typeof author.uri === 'string' && /^https:\/\//.test(author.uri) ? author.uri : null,
        rating: typeof r.rating === 'number' ? r.rating : null,
        text: typeof text === 'string' ? text.slice(0, 600) : '',
        when: typeof r.relativePublishTimeDescription === 'string' ? r.relativePublishTimeDescription : null,
      };
    })
    .filter((r) => r.author && r.text); // a review is shown only with its author
  return {
    name,
    rating: typeof p.rating === 'number' ? p.rating : null,
    reviewCount: typeof p.userRatingCount === 'number' ? Math.floor(p.userRatingCount) : null,
    mapsUrl: typeof p.googleMapsUri === 'string' ? p.googleMapsUri : null,
    hours,
    openNow: typeof hoursObj.openNow === 'boolean' ? hoursObj.openNow : null,
    priceLevel: priceLevelLabel(p.priceLevel),
    reviews,
    photoName,
    photoAuthors,
  };
}

export async function fetchPlaceDetails(
  input: { name: string; city?: string },
  fetchImpl: FetchImpl = fetch
): Promise<{ configured: boolean; details: PlaceDetails | null; reason?: string }> {
  if (!googlePlacesConfigured()) return { configured: false, details: null, reason: 'not_configured' };
  const name = input.name.trim().slice(0, 120);
  if (!name) return { configured: true, details: null, reason: 'no_name' };
  if (!reserveDetails()) return { configured: true, details: null, reason: 'quota' };
  const key = (process.env.GOOGLE_PLACES_API_KEY ?? '').trim();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': DETAILS_MASK },
      body: JSON.stringify({ textQuery: input.city ? `${name}, ${input.city}` : name, pageSize: 1 }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { configured: true, details: null, reason: `upstream_${res.status}` };
    const parsed = parsePlaceDetails(await res.json().catch(() => null));
    if (!parsed) return { configured: true, details: null, reason: 'no_match' };
    let photo: PlacePhoto | null = null;
    if (parsed.photoName && parsed.photoAuthors.length && reserveQuota()) {
      // skipHttpRedirect=true → JSON { photoUri } without exposing the key.
      const media = await fetchImpl(
        `https://places.googleapis.com/v1/${parsed.photoName}/media?maxWidthPx=640&skipHttpRedirect=true&key=${encodeURIComponent(key)}`
      ).catch(() => null);
      const uri = media && media.ok ? rec(await media.json().catch(() => null)).photoUri : null;
      if (typeof uri === 'string' && /^https:\/\//.test(uri)) photo = { url: uri, authors: parsed.photoAuthors };
    }
    const { photoName: _n, photoAuthors: _a, ...rest } = parsed;
    return { configured: true, details: { ...rest, photo, checkedAt: new Date().toISOString() } };
  } catch {
    return { configured: true, details: null, reason: 'fetch_failed' };
  }
}

// ---- Top-rated restaurants for /food (Dec 26, 2026) ----------------------
// One Text Search (New) call for "restaurants in {city}": name, rating,
// review count, address and the Google Maps link. Fetched fresh for each
// traveller request and never cached or stored (Google terms), under the
// same monthly/daily quota guard as the rating chips. A place without a
// real rating and count is left out, never given an invented one.
const TOP_MASK = 'places.id,places.displayName,places.rating,places.userRatingCount,places.googleMapsUri,places.formattedAddress';

export type TopRestaurant = PlaceRating & { address: string | null };
export type TopRestaurantsResult = { configured: boolean; places: TopRestaurant[]; checkedAt: string | null; reason?: string };

/** A city name as a traveller types it: letters (any script), spaces, and . ' - , only. */
export function cleanCityQuery(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.replace(/\s+/g, ' ').trim();
  if (c.length < 2 || c.length > 60) return null;
  return /^[\p{L}\p{M} .'’,-]+$/u.test(c) ? c : null;
}

export function parseTopRestaurants(payload: unknown, max = 6): TopRestaurant[] {
  const places = rec(payload).places;
  if (!Array.isArray(places)) return [];
  const out: TopRestaurant[] = [];
  for (const p of places) {
    const one = parsePlaceRating({ places: [p] });
    if (!one) continue;
    const address = typeof rec(p).formattedAddress === 'string' ? (rec(p).formattedAddress as string) : null;
    out.push({ ...one, address });
    if (out.length >= max) break;
  }
  return out;
}

export async function fetchTopRestaurants(city: string, fetchImpl: FetchImpl = fetch): Promise<TopRestaurantsResult> {
  if (!googlePlacesConfigured()) return { configured: false, places: [], checkedAt: null, reason: 'not_configured' };
  const c = cleanCityQuery(city);
  if (!c) return { configured: true, places: [], checkedAt: null, reason: 'bad_city' };
  if (!reserveQuota()) return { configured: true, places: [], checkedAt: null, reason: 'quota' };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': (process.env.GOOGLE_PLACES_API_KEY ?? '').trim(),
        'X-Goog-FieldMask': TOP_MASK,
      },
      body: JSON.stringify({ textQuery: `restaurants in ${c}`, includedType: 'restaurant', pageSize: 10 }),
      signal: controller.signal,
      cache: 'no-store',
    }).finally(() => clearTimeout(timer));
    if (!res.ok) return { configured: true, places: [], checkedAt: null, reason: `upstream_${res.status}` };
    const places = parseTopRestaurants(await res.json().catch(() => null));
    places.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
    return { configured: true, places, checkedAt: new Date().toISOString(), ...(places.length ? {} : { reason: 'no_match' }) };
  } catch {
    return { configured: true, places: [], checkedAt: null, reason: 'fetch_failed' };
  }
}
