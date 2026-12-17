// Ratings for the plan's named restaurants (Dec 16, 2026): Tripadvisor
// first (rating bubbles, review count, one quotable review, link), then
// Google Places (rating + count, Maps link) as the fallback, then an
// honest "not rated" — a rating is never invented.
import { fetchPlaceRating } from './googlePlaces';
import { tripadvisorRestaurant, type TaReview } from './tripadvisor';

export type FoodRating =
  | {
      source: 'Tripadvisor' | 'Google';
      rating: number;
      reviewCount: number | null;
      url: string | null;
      ratingImageUrl: string | null;
      review: TaReview | null;
      ranking: string | null;
      rankingAsOf: string | null;
      checkedAt: string;
    }
  | { source: null; reason: string };

export async function rateRestaurant(input: { name: string; city: string; lat?: number | null; lng?: number | null }, fetchImpl: typeof fetch = fetch): Promise<FoodRating> {
  const ta = await tripadvisorRestaurant({ ...input, withReview: true }, fetchImpl);
  if (ta.state === 'ok' && ta.place.rating !== null) {
    const p = ta.place;
    return {
      source: 'Tripadvisor',
      rating: p.rating as number,
      reviewCount: p.reviewCount,
      url: p.url,
      ratingImageUrl: p.ratingImageUrl,
      review: p.review,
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
      review: null,
      ranking: null,
      rankingAsOf: null,
      checkedAt: new Date().toISOString(),
    };
  }
  return { source: null, reason: ta.state !== 'ok' && ta.state !== 'not_configured' ? ta.reason : 'Not rated by a connected source yet.' };
}
