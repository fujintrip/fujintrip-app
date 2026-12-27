// Top-rated restaurants in a city for /food (Dec 26, 2026): Google Places,
// fetched fresh per request and never stored or cached anywhere — not
// here, not by the CDN (no-store), not in the browser.
import { NextResponse } from 'next/server';
import { cleanCityQuery, fetchTopRestaurants } from '../../../lib/googlePlaces';

export const dynamic = 'force-dynamic';

const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

export async function GET(req: Request) {
  const city = cleanCityQuery(new URL(req.url).searchParams.get('city'));
  if (!city) return NextResponse.json({ configured: true, places: [], checkedAt: null, reason: 'bad_city' }, { status: 400, headers: NO_STORE });
  const out = await fetchTopRestaurants(city);
  return NextResponse.json({ city, ...out }, { headers: NO_STORE });
}
