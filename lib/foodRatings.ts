// Ratings for the plan's named restaurants (Dec 18, 2026): Tripadvisor
// (Terra) first — rating bubbles, review count, ranking, link back — then
// Google Places (rating + count, Maps link), then an honest "not rated".
// A rating is never invented.
import { fetchPlaceRating } from './googlePlaces';
import { tripadvisorRestaurant, type TaDeps } from './tripadvisor';

export type FoodRating =
  | {
      source: 'Tripadvisor' | 'Google';
      rating: number;
      reviewCount: number | null;
      url: string | null;
      ratingImageUrl: string | null;
      ranking: string | null;
      rankingAsOf: string | null;
      checkedAt: string;
    }
  | { source: null; reason: string };

export async function rateRestaurant(
  input: { name: string; city: string; lat?: number | null; lng?: number | null },
  fetchImpl: typeof fetch = fetch,
  deps: TaDeps = {}
): Promise<FoodRating> {
  const ta = await tripadvisorRestaurant({ name: input.name, city: input.city }, { fetch: fetchImpl, ...deps });
  if (ta.state === 'ok' && ta.place.rating !== null) {
    const p = ta.place;
    return {
      source: 'Tripadvisor',
      rating: p.rating as number,
      reviewCount: p.reviewCount,
      url: p.url,
      ratingImageUrl: p.ratingImageUrl,
      ranking: p.ranking,
      rankingAsOf: p.rankingAsOf,
      checkedAt: p.checkedAt,
    };
  }
  const g = await fetchPlaceRating({ name: input.name, city: input.city }, fetchImpl);
  if (g.rating) {
    return {
      source: 'Google',
      rating: g.rating.rating,
      reviewCount: g.rating.reviewCount,
      url: g.rating.mapsUrl,
      ratingImageUrl: null,
      ranking: null,
      rankingAsOf: null,
      checkedAt: new Date().toISOString(),
    };
  }
  return { source: null, reason: 'Not rated by a connected source yet.' };
}
