import { NextRequest, NextResponse } from 'next/server';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { fetchPlaceDetails, googlePlacesConfigured } from '../../../lib/googlePlaces';

/**
 * POST /api/place-details { name, city? } — Google hours, price level,
 * one photo (with author) and up to 5 reviews (with authors), fetched
 * fresh on the traveller's tap. Never cached or stored server-side
 * (Google terms); capped per day (GOOGLE_PLACES_DETAILS_DAILY_CAP).
 */
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!rateLimitOk(`placedetails:${clientIp(req)}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json({ configured: googlePlacesConfigured(), details: null, reason: 'rate_limited' });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : undefined;
  if (!name) return NextResponse.json({ configured: googlePlacesConfigured(), details: null, reason: 'no_name' }, { status: 400 });
  const r = await fetchPlaceDetails({ name, city });
  return NextResponse.json(r, { headers: { 'Cache-Control': 'no-store' } });
}
