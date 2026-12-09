// Price ranges for estimates — Rome2rio lesson #2 (Dec 9, 2026).
//
// Rome2rio shows estimate prices as ranges (£150–250), never a
// fake-exact single number. FujinTrip adopts that for planning
// estimates only: a stated, consistent ±15% band around the point
// estimate, rounded to the nearest $5 ($1 under $100). The point
// estimate itself is unchanged and stays inside the band — it is
// the number inside the one all-in total (lib/displayTotals.ts),
// so summary, sticky bar, Book and booking sheet stay identical.
//
// Live, cached, stale and test fares are real fetched prices and
// always render exact — a range never applies to them.
import type { PriceKind } from './priceLabels';

export const ESTIMATE_BAND = 0.15;

export function estimateRange(price: number): { low: number; high: number } {
  if (!Number.isFinite(price) || price <= 0) return { low: 0, high: 0 };
  const step = price >= 100 ? 5 : 1;
  const round = (n: number) => Math.round(n / step) * step;
  let low = round(price * (1 - ESTIMATE_BAND));
  let high = round(price * (1 + ESTIMATE_BAND));
  // The point estimate always sits strictly inside its band.
  if (low >= price) low = Math.max(0, price - step);
  if (high <= price) high = price + step;
  return { low, high };
}

export function formatEstimateRange(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0';
  const { low, high } = estimateRange(price);
  return `$${low.toLocaleString()}–${high.toLocaleString()}`;
}

// The one display rule every surface uses: estimates as ranges,
// fetched fares exact.
export function formatPriceForKind(price: number, kind: PriceKind): string {
  return kind === 'estimate' ? formatEstimateRange(price) : `$${price.toLocaleString()}`;
}

export const ESTIMATE_RANGE_NOTE =
  'Estimate prices show as ranges (±15% around the planning estimate); the all-in total uses the point estimate inside each range.';
