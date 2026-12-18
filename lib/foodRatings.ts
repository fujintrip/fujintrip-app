// Ratings for the plan's named restaurants (Dec 18, 2026): Google Places
// (rating + count, Maps link), fetched fresh for the traveler's view and
// never stored, then an honest "not rated". A rating is never invented.
// Tripadvisor is NOT used here: its Terra content is fetched only when the
// traveler opens a restaurant's "Tripadvisor reviews" fold-out
// (lib/tripadvisor.ts), so a plan view never spends Tripadvisor entities.
import { fetchPlaceRating } from './googlePlaces';

export type FoodRating =
  | {
      source: 'Google';
      rating: number;
      reviewCount: number | null;
      url: string | null;
      ratingImageUrl: null;
      ranking: null;
      rankingAsOf: null;
      checkedAt: string;
    }
  | { source: null; reason: string };

export async function rateRestaurant(
  input: { name: string; city: string; lat?: number | null; lng?: number | null },
  fetchImpl: typeof fetch = fetch
): Promise<FoodRating> {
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
