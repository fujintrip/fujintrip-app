// Tier-aware ranking — connect-sources build (Dec 9, 2026).
//
// The user's directive: better planning based on the query —
// affordable (Cheapest), best value, premium. One pure helper ranks
// any option list (stays today; activities/fares wherever options
// already list) for the three tiers, so every surface picks the
// same way:
//
//  - cheapest: lowest price; ties break to the higher rating.
//  - best_value: rating-per-dollar. A missing rating is NOT treated
//    as zero (that would bury every unrated option) and NOT as
//    perfect (that would crown unknowns) — it takes the median
//    rating of the rated options, or a neutral 3.5 when nothing is
//    rated. Ties break to the lower price.
//  - premium: highest star class, then highest rating, then the
//    lower price among equals (premium means quality, not paying
//    more for the same quality). A missing class falls back to the
//    rating as its quality signal; missing both ranks last.
//
// Prices must be positive to rank; non-positive prices are dropped
// rather than ranked as free. Input order never decides a tie the
// rules above can settle — the final tie-break is stable input
// order, so results are deterministic.

export type TierKey = 'cheapest' | 'best_value' | 'premium';

export const TIER_KEYS: TierKey[] = ['cheapest', 'best_value', 'premium'];

export const TIER_LABELS: Record<TierKey, string> = {
  cheapest: 'Cheapest',
  best_value: 'Best value',
  premium: 'Premium',
};

// Plan tier index (0 Cheapest / 1 Best value / 2 Premium, the
// planner's option order) → tier key.
export function tierKeyForChoice(choice: number): TierKey {
  return choice <= 0 ? 'cheapest' : choice >= 2 ? 'premium' : 'best_value';
}

export type RankableOption = {
  price: number;
  rating?: number | null;
  ratingCount?: number | null;
  starClass?: number | null;
};

const NEUTRAL_RATING = 3.5;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// The rating an option ranks with in best_value: its own when known,
// the field's median when not, neutral when nothing is rated.
export function effectiveRating(option: RankableOption, fieldMedian: number | null): number {
  if (typeof option.rating === 'number' && Number.isFinite(option.rating) && option.rating > 0) {
    return option.rating;
  }
  return fieldMedian ?? NEUTRAL_RATING;
}

export function rankForTier<T extends RankableOption>(options: T[], tier: TierKey): T[] {
  const usable = options
    .map((option, index) => ({ option, index }))
    .filter(({ option }) => Number.isFinite(option.price) && option.price > 0);
  const fieldMedian = median(
    usable
      .map(({ option }) => option.rating)
      .filter((r): r is number => typeof r === 'number' && Number.isFinite(r) && r > 0)
  );
  const ratingOf = (o: RankableOption) =>
    typeof o.rating === 'number' && Number.isFinite(o.rating) && o.rating > 0 ? o.rating : null;
  const qualityOf = (o: RankableOption) => {
    if (typeof o.starClass === 'number' && Number.isFinite(o.starClass) && o.starClass > 0) return o.starClass;
    return ratingOf(o) ?? 0;
  };

  const sorted = [...usable].sort((a, b) => {
    const x = a.option;
    const y = b.option;
    let diff = 0;
    if (tier === 'cheapest') {
      diff = x.price - y.price;
      if (!diff) diff = (ratingOf(y) ?? 0) - (ratingOf(x) ?? 0);
    } else if (tier === 'premium') {
      diff = qualityOf(y) - qualityOf(x);
      if (!diff) diff = (ratingOf(y) ?? 0) - (ratingOf(x) ?? 0);
      if (!diff) diff = x.price - y.price;
    } else {
      // best_value: rating per dollar, higher first.
      const vx = effectiveRating(x, fieldMedian) / x.price;
      const vy = effectiveRating(y, fieldMedian) / y.price;
      diff = vy - vx;
      if (!diff) diff = x.price - y.price;
    }
    return diff || a.index - b.index;
  });
  return sorted.map(({ option }) => option);
}

export function pickForTier<T extends RankableOption>(options: T[], tier: TierKey): T | null {
  return rankForTier(options, tier)[0] ?? null;
}

// One pick per tier from the same field — the stay card highlights
// the pick matching the traveler's chosen tier and can name the
// other two without refetching.
export function tierPicks<T extends RankableOption>(options: T[]): Record<TierKey, T | null> {
  return {
    cheapest: pickForTier(options, 'cheapest'),
    best_value: pickForTier(options, 'best_value'),
    premium: pickForTier(options, 'premium'),
  };
}
