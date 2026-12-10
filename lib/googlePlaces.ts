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
