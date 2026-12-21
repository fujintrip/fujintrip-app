// The tabs above the cards (Dec 20, 2026): they only narrow what is already
// on screen. They never send a message, and never change the step. A tab
// that would show nothing, or everything, isn't drawn.
import type { ResolvedOption } from './choices';

export type CardFilter = { label: string; ok: (r: ResolvedOption, all: ResolvedOption[]) => boolean };
const words = (r: ResolvedOption) => [r.option.label, r.option.detail, r.option.place, ...(r.option.facts ?? [])].filter(Boolean).join(' · ');
const says = (re: RegExp) => (r: ResolvedOption) => re.test(words(r));
const minutesOf = (r: ResolvedOption): number | null => {
  const m = /(\d+)\s*h(?:\s*(\d+))?/i.exec(r.flight?.duration ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2] ?? 0) : null;
};
const meal = (r: ResolvedOption) => r.option.slot === 'lunch' || r.option.slot === 'dinner';

export const STEP_FILTERS: Record<string, CardFilter[]> = {
  flights: [
    { label: 'Cheapest', ok: (r) => r.option.tier === 'cheapest' },
    { label: 'Fastest', ok: (r, all) => { const t = all.map(minutesOf).filter((x): x is number => x !== null); return t.length > 1 && minutesOf(r) === Math.min(...t); } },
    { label: 'Nonstop', ok: (r) => (r.flight ? r.flight.stops === 0 : /\bnon.?stop\b|\bdirect\b/i.test(words(r))) },
  ],
  stay: [
    { label: 'Central', ok: says(/\bcent(er|re|ral)|historic|old town|downtown|heart of|steps from\b/i) },
    { label: 'Quiet', ok: says(/\bquiet|calm|peaceful|leafy|residential|relaxed\b/i) },
    { label: 'Family', ok: says(/\bfamil|\bkids?\b|\bpool|apartment/i) },
  ],
};
export const DAY_FILTERS: CardFilter[] = [
  { label: 'Things to do', ok: (r) => !meal(r) },
  { label: 'Food', ok: meal },
  { label: 'Outdoors', ok: (r) => !meal(r) && /\b(park|garden|beach|walk|hike|view|viewpoint|lake|island|boat|bike|cycling|outdoor|villa|hill|piazza|square)s?\b/i.test(words(r)) },
  { label: 'Free', ok: (r) => r.usd === 0 },
];
export const applyFilter = (f: CardFilter, list: ResolvedOption[]) => list.filter((r) => f.ok(r, list));
export const usefulFilters = (filters: CardFilter[], list: ResolvedOption[]) => filters.filter((f) => { const n = applyFilter(f, list).length; return n > 0 && n < list.length; });

// ---- every option, sortable (Dec 21, 2026) --------------------------------
export type CardSort = 'recommended' | 'price' | 'price-desc' | 'rating';
type RatingOf = (r: ResolvedOption) => number | null;

const TIER_RANK: Record<string, number> = { cheapest: 0, best: 1, premium: 2 };

/**
 * Recommended: the three tier cards (Cheapest, Best value, Premium), then
 * Fujin's other cards, then every other live result by price. Price and
 * rating sorts put cards without one last.
 */
export function sortCards(list: ResolvedOption[], sort: CardSort, ratingOf: RatingOf, offered: (r: ResolvedOption) => boolean = () => true): ResolvedOption[] {
  const price = (r: ResolvedOption) => r.usd ?? Number.POSITIVE_INFINITY;
  const idx = new Map(list.map((r, i) => [r, i]));
  const by = (f: (a: ResolvedOption, b: ResolvedOption) => number) => [...list].sort((a, b) => f(a, b) || (idx.get(a) as number) - (idx.get(b) as number));
  if (sort === 'price') return by((a, b) => price(a) - price(b));
  if (sort === 'price-desc') return by((a, b) => (b.usd ?? -1) - (a.usd ?? -1));
  if (sort === 'rating') return by((a, b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1));
  const rank = (r: ResolvedOption) => (r.option.tier ? TIER_RANK[r.option.tier] : offered(r) ? 3 : 4);
  return by((a, b) => rank(a) - rank(b) || (rank(a) === 4 ? price(a) - price(b) : 0));
}

/** Filters any step can use: live prices, well rated, free cancellation. */
export function sharedFilters(ratingOf: RatingOf): CardFilter[] {
  return [
    { label: 'Live prices', ok: (r) => r.priceKind === 'live' },
    { label: 'Rated 4.5+', ok: (r) => (ratingOf(r) ?? 0) >= 4.5 },
    { label: 'Free cancellation', ok: (r) => r.stay?.refundable === true || r.activity?.freeCancellation === true || /free cancell?ation/i.test(words(r)) },
  ];
}
