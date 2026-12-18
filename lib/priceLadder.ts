// Price ladder for the planner (Dec 16, 2026 clean-interface round).
// The three plan tiers are always shown in the same ranked order —
// 1 Cheapest, 2 Best value, 3 Premium — with what each step costs over
// the cheapest. Alongside them, a "live so far" line adds up only REAL
// live results (never sandbox/test rates, never non-USD amounts mixed
// into a USD sum), so the traveler can see which part of a total is a
// checked price and which part is still the AI's estimate.
import type { TripPlan, TripTier } from './tripPlan';
import type { FlightsResult, StaysResult } from './plannerAgent';

export const TIER_ORDER: TripTier['name'][] = ['Cheapest', 'Best value', 'Premium'];

export type LadderStep = {
  rank: 1 | 2 | 3;
  name: TripTier['name'];
  totalUsd: number | null;
  perPersonUsd: number | null;
  overCheapestUsd: number | null; // null for Cheapest itself or when unknown
  note: string;
  pick: boolean; // Best value is FujinTrip's recommendation
  // The tier costs less than the live flight + stay prices found today —
  // it can't be right, so the page says so instead of showing it as fine.
  belowLive: boolean;
};

export function priceLadder(trip: Pick<TripPlan, 'tiers' | 'adults' | 'children'>, liveFloorUsd = 0): LadderStep[] {
  const people = Math.max(1, (trip.adults || 0) + (trip.children || 0));
  const byName = new Map(trip.tiers.map((t) => [t.name, t]));
  const steps = TIER_ORDER.filter((n) => byName.has(n)).map((name) => byName.get(name)!);
  const cheapest = byName.get('Cheapest')?.totalUsd ?? null;
  return steps.map((t, i) => ({
    rank: (i + 1) as 1 | 2 | 3,
    name: t.name,
    totalUsd: t.totalUsd,
    perPersonUsd: t.totalUsd !== null && people > 1 ? Math.round(t.totalUsd / people) : null,
    overCheapestUsd: t.name !== 'Cheapest' && t.totalUsd !== null && cheapest !== null ? Math.round(t.totalUsd - cheapest) : null,
    note: t.note,
    pick: t.name === 'Best value',
    belowLive: t.totalUsd !== null && liveFloorUsd > 0 && t.totalUsd < liveFloorUsd,
  }));
}

export type LivePart = { label: string; usd: number; source: string; checkedAt?: string };

// Cheapest LIVE flight plus the cheapest LIVE stay in each city. Test or
// sandbox results (live: false) and non-USD prices are left out — they
// would make the sum look checked when it is not.
export function liveSoFar(flights: FlightsResult | null, stays: Record<string, StaysResult>): LivePart[] {
  const parts: LivePart[] = [];
  if (flights?.live) {
    const usd = flights.offers.filter((o) => o.currency === 'USD' && Number.isFinite(o.price) && o.price > 0);
    if (usd.length) {
      const min = usd.reduce((a, b) => (b.price < a.price ? b : a));
      parts.push({ label: `Flights ${flights.from} → ${flights.to}`, usd: Math.round(min.price), source: flights.source, checkedAt: flights.checkedAt });
    }
  }
  for (const r of Object.values(stays)) {
    if (!r.live) continue;
    const usd = r.stays.filter((h) => h.currency === 'USD' && Number.isFinite(h.total) && h.total > 0);
    if (!usd.length) continue;
    const min = usd.reduce((a, b) => (b.total < a.total ? b : a));
    parts.push({ label: `Stay in ${r.city}`, usd: Math.round(min.total), source: r.source, checkedAt: r.checkedAt });
  }
  return parts;
}
