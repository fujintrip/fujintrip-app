import { NextRequest, NextResponse } from 'next/server';
import { liteApiConfigured, liteApiEnv, searchLiteApiStays } from '../../../lib/liteapi';
import { rankForTier } from '../../../lib/tierRank';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';

/**
 * POST /api/stays — LiteAPI live stay options per plan stop
 * (connect-sources build, Dec 9, 2026).
 *
 * Body: { stops: [{ city, lat, lng, checkin, checkout }], adults?,
 * childrenAges? } — at most 4 stops, dates YYYY-MM-DD.
 *
 * Returns { configured, env, checkedAt, byCity } where byCity maps
 * each stop city to { available, stays (top 6, best-value order),
 * picks: { cheapest, best_value, premium } hotelIds, reason? }.
 * The response is always 200: no key, an upstream error, or no
 * stays is an honest available:false — the stay card keeps its
 * planning estimate and book links. LITEAPI_API_KEY never leaves
 * the server. Sandbox rates are labeled via env:'sandbox' so the
 * client renders them as test data, never as live prices.
 */
export async function POST(req: NextRequest) {
  if (!rateLimitOk(`stays:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({
      configured: liteApiConfigured(),
      env: liteApiEnv(),
      checkedAt: null,
      byCity: {},
      reason: 'rate_limited',
    });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const adults =
    typeof body.adults === 'number' && body.adults >= 1 && body.adults <= 9 ? Math.floor(body.adults) : 2;
  const childrenAges = Array.isArray(body.childrenAges)
    ? body.childrenAges.filter((a): a is number => typeof a === 'number' && a >= 0 && a <= 17).slice(0, 6)
    : [];
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const stops = (Array.isArray(body.stops) ? body.stops : [])
    .map((s) => {
      const r = (s ?? {}) as Record<string, unknown>;
      return {
        city: typeof r.city === 'string' ? r.city.trim() : '',
        lat: typeof r.lat === 'number' && Number.isFinite(r.lat) ? r.lat : null,
        lng: typeof r.lng === 'number' && Number.isFinite(r.lng) ? r.lng : null,
        checkin: typeof r.checkin === 'string' && iso.test(r.checkin) ? r.checkin : '',
        checkout: typeof r.checkout === 'string' && iso.test(r.checkout) ? r.checkout : '',
      };
    })
    .filter((s) => s.city && s.lat !== null && s.lng !== null && s.checkin && s.checkout && s.checkout > s.checkin)
    .slice(0, 4);

  const byCity: Record<string, unknown> = {};
  let checkedAt: string | null = null;
  for (const stop of stops) {
    const result = await searchLiteApiStays({
      city: stop.city,
      lat: stop.lat as number,
      lng: stop.lng as number,
      checkin: stop.checkin,
      checkout: stop.checkout,
      adults,
      childrenAges,
    });
    checkedAt = result.checkedAt ?? checkedAt;
    byCity[stop.city] = {
      available: result.available,
      // Best-value order for display; the tier picks name which one
      // each tier (affordable / best value / premium) chooses.
      stays: rankForTier(result.stays, 'best_value').slice(0, 6),
      picks: result.picks,
      ...(result.reason ? { reason: result.reason } : {}),
    };
  }

  return NextResponse.json({
    configured: liteApiConfigured(),
    env: liteApiEnv(),
    checkedAt,
    byCity,
  });
}
