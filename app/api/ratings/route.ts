import { NextRequest, NextResponse } from 'next/server';
import { fetchPlaceRating, googlePlacesConfigured } from '../../../lib/googlePlaces';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';

/**
 * POST /api/ratings — Google Places rating chips
 * (connect-sources build, Dec 9, 2026).
 *
 * Body: { places: [{ key, name, city? }] } — at most 12 places.
 * Returns { configured, ratings: { [key]: { rating, reviewCount,
 * mapsUrl, name } | null } }. Rating + count only; review text is
 * never requested, ratings are never cached server-side (Google
 * terms), and the in-code quota guard (1,000/month free cap) plus
 * this route's rate limit keep cost at $0. No key / quota hit / no
 * match → null for that place and the card keeps its honest
 * placeholder. GOOGLE_PLACES_API_KEY never leaves the server.
 */
export async function POST(req: NextRequest) {
  if (!rateLimitOk(`ratings:${clientIp(req)}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ configured: googlePlacesConfigured(), ratings: {}, reason: 'rate_limited' });
  }
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const places = (Array.isArray(body.places) ? body.places : [])
    .map((p) => {
      const r = (p ?? {}) as Record<string, unknown>;
      return {
        key: typeof r.key === 'string' ? r.key.trim() : '',
        name: typeof r.name === 'string' ? r.name.trim() : '',
        city: typeof r.city === 'string' ? r.city.trim() : undefined,
      };
    })
    .filter((p) => p.key && p.name)
    .slice(0, 12);

  const ratings: Record<string, unknown> = {};
  for (const place of places) {
    const result = await fetchPlaceRating({ name: place.name, city: place.city });
    ratings[place.key] = result.rating
      ? {
          name: result.rating.name,
          rating: result.rating.rating,
          reviewCount: result.rating.reviewCount,
          mapsUrl: result.rating.mapsUrl,
          // Fetched just now — shown as "checked …", never stored.
          checkedAt: new Date().toISOString(),
        }
      : null;
  }
  return NextResponse.json({ configured: googlePlacesConfigured(), ratings });
}
