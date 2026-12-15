// LiteAPI / Nuitee Connect hotels — connect-sources build (Dec 9, 2026).
//
// Live stay inventory for the plan, tier-aware (Cheapest / Best
// value / Premium picks via lib/tierRank.ts). Plain REST with our
// own client — NEVER their MCP server or Node SDK (obfuscated-code
// incidents reported in both during 2026; provider-pick brief).
//
// Wiring rules (hard rules + brief):
//  - Key from env LITEAPI_API_KEY, set by the user in DigitalOcean,
//    never in chat, never sent to the browser. Unset → configured:
//    false and the stay card keeps today's planning estimate +
//    Booking.com/Expedia links, byte-for-byte the old behavior.
//  - Environment: LITEAPI_ENV=sandbox|production, else the key
//    prefix decides (san… — sand_/sandbox_/san_ — = sandbox, prod_ =
//    production; Nuitée sandbox keys start with "san", Dec 14).
//    Any doubt resolves to sandbox, so test data is never labeled
//    live. Sandbox rates render labeled "sandbox test data".
//  - Margin: LITEAPI_MARGIN_PERCENT, default 5 — modest on purpose
//    (affordable before profit). Sent explicitly on every rates
//    call; margin 0 would silently earn nothing.
//  - Search discipline: one search per stop per plan signature,
//    cached server-side 10 minutes, fetched when a plan exists —
//    never per keystroke. Core flow is free within their 5,000:1
//    search-to-book ratio; the cache keeps us far inside it.
//  - Booking: LiteAPI's flow is on-site checkout (prebook → payment
//    SDK → book), which referral-first does not do today. So this
//    build stops at showing real rates with an honest "booking
//    opens soon" state — no checkout, no prebook, no payment. The
//    stay price in the all-in total stays the planning estimate
//    (display-only comparison, like ways-to-get-there), so
//    lib/displayTotals.ts arithmetic is untouched and every surface
//    keeps the one all-in total.
//  - Production needs a credit card attached (reported, unverified)
//    — before production, get written confirmation the card never
//    funds guest bookings under Nuitee-as-merchant-of-record
//    (no-prepayment rule). See files/connect-sources-user-steps.md.
//
// API shape verified against docs.nuitee.com Dec 9, 2026:
// POST https://api.liteapi.travel/v3.0/hotels/rates, X-API-Key
// header; required checkin/checkout/currency/guestNationality/
// occupancies + one location method (latitude/longitude/radius
// here — the plan's stop coordinates, no country guessing);
// margin is a percentage number. Response data[] entries carry
// hotelId + roomTypes[].rates[].retailRate.total[{amount,currency}];
// hotel names/stars/ratings ride in a sibling directory when
// searching by filters. The parser below is deliberately tolerant
// of nesting variants and only surfaces fields actually present —
// a hotel without a name or price does not render.

import { tierPicks, type TierKey } from './tierRank';

export type LiteApiEnv = 'sandbox' | 'production';

export type LiteApiStay = {
  hotelId: string;
  name: string;
  starClass: number | null;
  rating: number | null;
  reviewCount: number | null;
  // Whole-stay total for the searched dates/party, USD.
  price: number;
  nightlyPrice: number;
  currency: string;
  refundable: boolean | null;
};

export type LiteApiStaysResult = {
  configured: boolean;
  env: LiteApiEnv | null;
  available: boolean;
  stays: LiteApiStay[];
  picks: Record<TierKey, string | null>; // hotelId per tier
  checkedAt: string | null;
  reason?: string;
};

const BASE = 'https://api.liteapi.travel/v3.0';
export const LITEAPI_DEFAULT_MARGIN_PERCENT = 5;
const CACHE_MS = 10 * 60 * 1000;
const SEARCH_RADIUS_METERS = 8000;
const RESULT_LIMIT = 30;

export function liteApiKey(): string {
  return (process.env.LITEAPI_API_KEY ?? '').trim();
}

export function liteApiConfigured(): boolean {
  return Boolean(liteApiKey());
}

export function liteApiEnv(): LiteApiEnv | null {
  const key = liteApiKey();
  if (!key) return null;
  const declared = (process.env.LITEAPI_ENV ?? '').trim().toLowerCase();
  if (declared === 'sandbox') return 'sandbox';
  if (declared === 'production') {
    // A sandbox key can never be production, whatever the env says.
    return /^san/i.test(key) ? 'sandbox' : 'production';
  }
  return key.startsWith('prod_') ? 'production' : 'sandbox';
}

export function liteApiMarginPercent(): number {
  const raw = Number(process.env.LITEAPI_MARGIN_PERCENT);
  return Number.isFinite(raw) && raw >= 0 && raw <= 30 ? raw : LITEAPI_DEFAULT_MARGIN_PERCENT;
}

// --- tolerant parsing -------------------------------------------------

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : (v as number);
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// Cheapest rate total (USD) inside one hotel entry, or null.
function cheapestRate(entry: Record<string, unknown>): { amount: number; refundable: boolean | null } | null {
  let best: { amount: number; refundable: boolean | null } | null = null;
  for (const roomType of arr(entry.roomTypes)) {
    for (const rateRaw of arr(rec(roomType).rates)) {
      const rate = rec(rateRaw);
      const retail = rec(rate.retailRate);
      const totals = arr(retail.total);
      const usd = totals.map(rec).find((t) => str(t.currency) === 'USD') ?? rec(totals[0]);
      const amount = num(usd.amount);
      if (amount === null || amount <= 0) continue;
      if (str(usd.currency) && str(usd.currency) !== 'USD') continue;
      const tag = str(rec(arr(rate.cancellationPolicies)[0]).refundableTag) ?? str(rate.refundableTag);
      const refundable = tag === 'RFN' ? true : tag === 'NRFN' ? false : null;
      if (!best || amount < best.amount) best = { amount, refundable };
    }
  }
  return best;
}

export function parseLiteApiRates(payload: unknown, nights: number): LiteApiStay[] {
  const root = rec(payload);
  const dataField = root.data;
  // Two nestings seen in the wild: { data: [...] } and
  // { data: { data: [...], hotels: [...] } } with the name directory
  // as a sibling of the rated entries.
  const entries = Array.isArray(dataField) ? dataField : arr(rec(dataField).data);
  const directoryRaw = [
    ...arr(root.hotels),
    ...(Array.isArray(dataField) ? [] : arr(rec(dataField).hotels)),
  ];
  const directory = new Map<string, Record<string, unknown>>();
  for (const raw of directoryRaw) {
    const h = rec(raw);
    const id = str(h.id) ?? str(h.hotelId);
    if (id) directory.set(id, h);
  }

  const stays: LiteApiStay[] = [];
  for (const raw of entries) {
    const entry = rec(raw);
    const hotelId = str(entry.hotelId) ?? str(entry.id);
    if (!hotelId) continue;
    const info = { ...directory.get(hotelId), ...rec(entry.hotel), ...entry };
    const name = str(info.name) ?? str(rec(entry.hotel).name);
    if (!name) continue; // never render an unnamed hotel
    const rate = cheapestRate(entry);
    if (!rate) continue;
    const total = Math.round(rate.amount);
    stays.push({
      hotelId,
      name,
      starClass: num(info.stars) ?? num(info.starRating) ?? num(info.star_rating),
      rating: num(info.rating) ?? num(info.reviewRating) ?? num(info.guestRating),
      reviewCount: num(info.reviewCount) ?? num(info.review_count) ?? num(info.reviewsCount),
      price: total,
      nightlyPrice: Math.round(total / Math.max(1, nights)),
      currency: 'USD',
      refundable: rate.refundable,
    });
  }
  return stays;
}

// --- search ------------------------------------------------------------

export type LiteApiSearchInput = {
  city: string;
  lat: number;
  lng: number;
  checkin: string; // YYYY-MM-DD
  checkout: string; // YYYY-MM-DD
  adults: number;
  childrenAges?: number[];
};

type FetchImpl = typeof fetch;
const cache = new Map<string, { at: number; result: LiteApiStaysResult }>();
export function __clearLiteApiCache(): void {
  cache.clear();
}

const empty = (reason: string): LiteApiStaysResult => ({
  configured: liteApiConfigured(),
  env: liteApiEnv(),
  available: false,
  stays: [],
  picks: { cheapest: null, best_value: null, premium: null },
  checkedAt: null,
  reason,
});

export async function searchLiteApiStays(
  input: LiteApiSearchInput,
  fetchImpl: FetchImpl = fetch
): Promise<LiteApiStaysResult> {
  if (!liteApiConfigured()) return empty('not_configured');
  const nights = Math.max(
    1,
    Math.round((Date.parse(input.checkout) - Date.parse(input.checkin)) / 86400000) || 1
  );
  const cacheKey = [
    input.city.toLowerCase(),
    input.checkin,
    input.checkout,
    input.adults,
    (input.childrenAges ?? []).join('.'),
    liteApiMarginPercent(),
  ].join('|');
  const hit = cache.get(cacheKey);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.result;

  const body = {
    checkin: input.checkin,
    checkout: input.checkout,
    currency: 'USD',
    guestNationality: 'US',
    occupancies: [
      {
        adults: Math.max(1, input.adults),
        children: (input.childrenAges ?? []).filter((a) => a >= 0 && a <= 17),
      },
    ],
    latitude: input.lat,
    longitude: input.lng,
    radius: SEARCH_RADIUS_METERS,
    limit: RESULT_LIMIT,
    maxRatesPerHotel: 1,
    includeHotelData: true,
    margin: liteApiMarginPercent(),
  };

  let result: LiteApiStaysResult;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetchImpl(`${BASE}/hotels/rates`, {
      method: 'POST',
      headers: {
        'X-API-Key': liteApiKey(),
        accept: 'application/json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    if (!res.ok) {
      result = empty(`upstream_${res.status}`);
    } else {
      const payload = await res.json().catch(() => null);
      const stays = parseLiteApiRates(payload, nights);
      const picks = tierPicks(stays);
      result = {
        configured: true,
        env: liteApiEnv(),
        available: stays.length > 0,
        stays,
        picks: {
          cheapest: picks.cheapest?.hotelId ?? null,
          best_value: picks.best_value?.hotelId ?? null,
          premium: picks.premium?.hotelId ?? null,
        },
        checkedAt: new Date().toISOString(),
        ...(stays.length ? {} : { reason: 'no_stays' }),
      };
    }
  } catch {
    result = empty('fetch_failed');
  }
  // Cache successes and honest empties alike — a failing upstream
  // must not be hammered by every plan render.
  cache.set(cacheKey, { at: Date.now(), result });
  return result;
}
