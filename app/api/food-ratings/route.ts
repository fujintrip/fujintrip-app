import { NextRequest, NextResponse } from 'next/server';
import { rateRestaurant } from '../../../lib/foodRatings';
import { TRIPADVISOR_ATTRIBUTION } from '../../../lib/tripadvisor';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';

/**
 * POST /api/food-ratings — ratings for the plan's named restaurants.
 * Body: { city, places: [{ name, lat?, lng? }] } (at most 6).
 * Returns { ratings: { [name]: FoodRating }, attribution }.
 * Tripadvisor (budget-capped, lib/tripadvisor.ts) → Google → none.
 * Keys stay on the server.
 */
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : '';
  const places = (Array.isArray(body.places) ? body.places : [])
    .map((p) => (p && typeof p === 'object' ? (p as Record<string, unknown>) : {}))
    .map((p) => ({
      name: typeof p.name === 'string' ? p.name.trim().slice(0, 100) : '',
      lat: typeof p.lat === 'number' ? p.lat : null,
      lng: typeof p.lng === 'number' ? p.lng : null,
    }))
    .filter((p) => p.name)
    .slice(0, 6);
  if (!city || !places.length) return NextResponse.json({ ratings: {}, attribution: TRIPADVISOR_ATTRIBUTION });
  if (!rateLimitOk(`food-ratings:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ ratings: {}, attribution: TRIPADVISOR_ATTRIBUTION, reason: 'rate_limited' });
  }
  const results = await Promise.all(places.map((p) => rateRestaurant({ ...p, city }).catch(() => ({ source: null, reason: 'Rating lookup failed.' }))));
  return NextResponse.json({
    ratings: Object.fromEntries(places.map((p, i) => [p.name, results[i]])),
    attribution: TRIPADVISOR_ATTRIBUTION,
  });
}
