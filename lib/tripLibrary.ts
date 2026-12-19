// Trip library (Dec 12, 2026): saved trips, the public library other
// travelers reuse for free, and post-trip reviews.
//
// Pure functions only (shared by API routes, pages, the client and
// tests). Storage lives in lib/tripStore.ts.
//
// What makes the library trustworthy:
//  - A review can only be written by the traveler who saved the trip,
//    and only once the trip has ended. No anonymous drive-by ratings.
//  - Reviews say how the plan went in practice: "went as planned" (1–5),
//    budget (under / on / over) and what they would change.
//  - Reviews are checked before publishing: no links, emails or phone
//    numbers, and a sensible length. An admin can hide any review.
//  - Published trips never carry names or contact details: only the
//    display name the traveler chose, or "A FujinTrip traveler".
import { chosenTotal, sanitizeTrip, type TripPlan } from './tripPlan';

export const VISIBILITY = ['private', 'public'] as const;
export type Visibility = (typeof VISIBILITY)[number];

export const BUDGET_OUTCOMES = ['under', 'on', 'over'] as const;
export type BudgetOutcome = (typeof BUDGET_OUTCOMES)[number];

export type StoredTrip = {
  id: string;
  ownerId: string;
  plan: TripPlan;
  visibility: Visibility;
  authorName: string; // display name on the public page, may be ''
  forkedFrom: string | null;
  reuseCount: number;
  hidden: boolean; // admin moderation
  createdAt: string;
  updatedAt: string;
  // Stored rating (Postgres): average "overall" of published reviews of
  // this trip and its reuses, and how many. Kept in step on every review.
  ratingAvg?: number | null;
  ratingCount?: number;
};

export type TripReview = {
  id: string;
  tripId: string;
  authorId: string;
  authorName: string;
  overall: number; // 1–5
  asPlanned: number; // 1–5: how closely the trip followed the plan
  budget: BudgetOutcome;
  actualSpendUsd: number | null; // whole party, optional
  highlight: string;
  change: string; // what they would change
  publish: boolean; // traveler's choice
  hidden: boolean; // admin moderation
  createdAt: string;
};

// Public card for the library list: no owner id, no raw plan.
export type LibraryCard = {
  id: string;
  title: string;
  summary: string;
  cities: string[];
  countries: string[];
  days: number;
  budget: TripPlan['budget'];
  pace: TripPlan['pace'];
  travelers: string;
  bestValueUsd: number | null;
  authorName: string;
  reuseCount: number;
  reviewCount: number;
  avgOverall: number | null;
  avgAsPlanned: number | null;
  createdAt: string;
};

export type ReviewStats = {
  count: number;
  avgOverall: number | null;
  avgAsPlanned: number | null;
  budget: Record<BudgetOutcome, number>;
};

const ID_RE = /^[A-Za-z0-9_-]{6,40}$/;
export function isTripId(v: unknown): v is string {
  return typeof v === 'string' && ID_RE.test(v);
}

function str(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

// ---- privacy ----------------------------------------------------------

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|io|co|me|ly|app|info|biz)\b/i;
// 8+ digits, allowing spaces, dots, dashes and brackets between them.
const PHONE = /(?:\+?\d[\s().-]*){8,}/;

export function containsContactOrLink(text: string): boolean {
  return EMAIL.test(text) || URL_RE.test(text) || PHONE.test(text);
}

// Display names are optional, short and never contact details.
export function cleanDisplayName(v: unknown): string {
  const name = str(v, 40).replace(/[<>]/g, '');
  if (!name || containsContactOrLink(name)) return '';
  return name;
}

export function shownAuthor(name: string): string {
  return name || 'A FujinTrip traveler';
}

// The copy of a plan that goes public: the departure city is the only
// personal detail in a plan, so it is dropped. Everything else is the
// itinerary itself.
export function publicPlan(plan: TripPlan): TripPlan {
  // Diet and budget are the traveler's own business, like their start city.
  const { dietary: _diet, budgetUsd: _budget, airports, ...rest } = plan;
  return { ...rest, origin: null, ...(airports?.to ? { airports: { from: null, to: airports.to } } : {}) };
}

// ---- reviews ----------------------------------------------------------

export const REVIEW_TEXT_MIN = 20;
export const REVIEW_TEXT_MAX = 1500;

// A review is due once the trip has ended. A plan without dates can be
// reviewed any time (the traveler knows when they went).
export function isReviewDue(plan: Pick<TripPlan, 'startDate' | 'endDate'>, today = new Date()): boolean {
  const end = plan.endDate ?? plan.startDate;
  if (!end) return true;
  return end <= today.toISOString().slice(0, 10);
}

export type ReviewInput = Omit<TripReview, 'id' | 'tripId' | 'authorId' | 'hidden' | 'createdAt'>;

export function sanitizeReview(v: unknown): { ok: true; review: ReviewInput } | { ok: false; error: string } {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const rating = (x: unknown) => (typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 5 ? x : null);
  const overall = rating(o.overall);
  const asPlanned = rating(o.asPlanned);
  if (overall === null || asPlanned === null) return { ok: false, error: 'Pick a rating from 1 to 5 for both questions.' };
  const budget = (BUDGET_OUTCOMES as readonly string[]).includes(o.budget as string) ? (o.budget as BudgetOutcome) : null;
  if (!budget) return { ok: false, error: 'Say whether you spent under, on or over the plan.' };
  const spend =
    typeof o.actualSpendUsd === 'number' && Number.isFinite(o.actualSpendUsd) && o.actualSpendUsd > 0 && o.actualSpendUsd < 1_000_000
      ? Math.round(o.actualSpendUsd)
      : null;
  const highlight = str(o.highlight, REVIEW_TEXT_MAX);
  const change = str(o.change, REVIEW_TEXT_MAX);
  if (highlight.length + change.length < REVIEW_TEXT_MIN) {
    return { ok: false, error: `Tell other travelers a little more (at least ${REVIEW_TEXT_MIN} characters).` };
  }
  if (containsContactOrLink(highlight) || containsContactOrLink(change)) {
    return { ok: false, error: 'Please leave out links, emails and phone numbers.' };
  }
  return {
    ok: true,
    review: {
      authorName: cleanDisplayName(o.authorName),
      overall,
      asPlanned,
      budget,
      actualSpendUsd: spend,
      highlight,
      change,
      publish: o.publish !== false,
    },
  };
}

export function isPublicReview(r: TripReview): boolean {
  return r.publish && !r.hidden;
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function reviewStats(reviews: TripReview[]): ReviewStats {
  const shown = reviews.filter(isPublicReview);
  const budget: Record<BudgetOutcome, number> = { under: 0, on: 0, over: 0 };
  for (const r of shown) budget[r.budget] += 1;
  return {
    count: shown.length,
    avgOverall: avg(shown.map((r) => r.overall)),
    avgAsPlanned: avg(shown.map((r) => r.asPlanned)),
    budget,
  };
}

// ---- library cards ----------------------------------------------------

export function libraryCard(trip: StoredTrip, reviews: TripReview[]): LibraryCard {
  const p = trip.plan;
  const stats = reviewStats(reviews);
  const cities = Array.from(new Set([...p.stops.map((s) => s.city), ...p.days.map((d) => d.city)].filter(Boolean)));
  const countries = Array.from(new Set(p.stops.map((s) => s.country).filter(Boolean)));
  return {
    id: trip.id,
    title: p.title,
    summary: p.summary,
    cities: cities.slice(0, 8),
    countries,
    days: p.days.length,
    budget: p.budget,
    pace: p.pace,
    travelers: `${p.adults + p.children}`,
    // What was chosen is the plan's price; the draft's estimate only until then.
    bestValueUsd: chosenTotal(p.chosen).totalUsd || (p.tiers.find((t) => t.name === 'Best value')?.totalUsd ?? null),
    authorName: shownAuthor(trip.authorName),
    reuseCount: trip.reuseCount,
    reviewCount: stats.count,
    avgOverall: stats.avgOverall,
    avgAsPlanned: stats.avgAsPlanned,
    createdAt: trip.createdAt,
  };
}

// Lower-case words a trip can be found by: cities, countries, title.
export function searchTerms(plan: TripPlan): string {
  return [plan.title, ...plan.stops.map((s) => `${s.city} ${s.country}`), ...plan.days.map((d) => d.city)]
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 2000);
}

export function matchesQuery(plan: TripPlan, q: string): boolean {
  const words = q.toLowerCase().split(/[\s,]+/).filter((w) => w.length >= 2);
  if (!words.length) return true;
  const hay = searchTerms(plan);
  return words.every((w) => hay.includes(w));
}

// Ranking for the library and for the planner's evidence: reviewed
// trips first (by rating, then how many reviewed), then by reuse.
// Library sort orders (Dec 15, 2026). "top" = rated by travelers who
// took the trip (needs reviews; a single 5★ can't beat five 4★s —
// the weight caps at 5 reviews), then reuse, then newest.
export const LIBRARY_SORTS = ['top', 'popular', 'new'] as const;
export type LibrarySort = (typeof LIBRARY_SORTS)[number];

export function parseLibrarySort(v: string | null | undefined): LibrarySort {
  return (LIBRARY_SORTS as readonly string[]).includes(v ?? '') ? (v as LibrarySort) : 'top';
}

export function ratingScore(avg: number | null, count: number): number {
  return (avg ?? 0) * Math.min(count, 5);
}

export function sortCards(cards: LibraryCard[], sort: LibrarySort): LibraryCard[] {
  if (sort === 'top') return rankCards(cards);
  if (sort === 'popular') return [...cards].sort((a, b) => b.reuseCount - a.reuseCount || b.createdAt.localeCompare(a.createdAt));
  return [...cards].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function rankCards(cards: LibraryCard[]): LibraryCard[] {
  return [...cards].sort(
    (a, b) =>
      ratingScore(b.avgOverall, b.reviewCount) - ratingScore(a.avgOverall, a.reviewCount) ||
      b.reuseCount - a.reuseCount ||
      b.createdAt.localeCompare(a.createdAt)
  );
}

// What the AI planner reads about earlier travelers' trips: the shape
// of the plan plus their reviews, short. Names are never included.
export function communityEvidence(trip: StoredTrip, reviews: TripReview[]): Record<string, unknown> {
  const stats = reviewStats(reviews);
  return {
    id: trip.id,
    title: trip.plan.title,
    days: trip.plan.days.length,
    pace: trip.plan.pace,
    budget: trip.plan.budget,
    stops: trip.plan.stops.map((s) => `${s.city} (${s.nights} nights, stay: ${s.stayArea})`),
    dayTitles: trip.plan.days.map((d) => `Day ${d.day} ${d.city}: ${d.title}`),
    reusedBy: trip.reuseCount,
    reviews: stats.count,
    avgOverall: stats.avgOverall,
    avgWentAsPlanned: stats.avgAsPlanned,
    budgetOutcome: stats.budget,
    whatTravelersSaid: reviews
      .filter(isPublicReview)
      .slice(0, 5)
      .map((r) => ({ loved: r.highlight.slice(0, 300), wouldChange: r.change.slice(0, 300), spentUsd: r.actualSpendUsd })),
  };
}

// Plans arriving from the browser are untrusted, same as model output.
export function planFromBody(v: unknown): TripPlan | null {
  return sanitizeTrip(v);
}

// ---- SEO + reuse-first (Dec 12, 2026) ----------------------------------
// Every AI plan is published to the library by default (anonymously,
// the traveler can switch it to private). Only plans with real
// substance are offered to search engines, so the site doesn't fill
// Google with thin pages.

export function destinationSlug(city: string): string {
  return city
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export const INDEX_MIN_DAYS = 2;
export const INDEX_MIN_ACTIVITIES = 6;

export function isIndexable(plan: TripPlan): boolean {
  const acts = plan.days.reduce((n, d) => n + d.activities.length, 0);
  return plan.days.length >= INDEX_MIN_DAYS && acts >= INDEX_MIN_ACTIVITIES && plan.summary.length >= 30;
}

const STOP = new Set(
  'the and for with from trip days day week weeks weekend plan plans travel visit going want would like some about into over near best cheap budget luxury family kids romantic honeymoon spring summer autumn fall winter january february march april may june july august september october november december inspire warm beach city cities country nights night around more less make give show find need help please this that what where when then them they their have has had will just also first time solo couple friends adults children things food history'.split(
    ' '
  )
);

// Words in a visitor's message that could name a destination.
export function destinationWords(text: string): string[] {
  const words = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));
  return Array.from(new Set(words)).slice(0, 8);
}

// How well a plan matches those words: city/country hits count most.
export function suggestScore(plan: TripPlan, words: string[]): number {
  if (!words.length) return 0;
  const places = [...plan.stops.flatMap((s) => [s.city, s.country]), ...plan.days.map((d) => d.city)]
    .map((p) => destinationSlug(p).replace(/-/g, ' '))
    .join(' ');
  const title = destinationSlug(plan.title).replace(/-/g, ' ');
  let score = 0;
  for (const w of words) {
    if (places.includes(w)) score += 3;
    else if (title.includes(w)) score += 1;
  }
  return score;
}

export type DestinationCount = { city: string; country: string; slug: string; count: number };

export function countDestinations(plans: TripPlan[]): DestinationCount[] {
  const map = new Map<string, DestinationCount>();
  for (const p of plans) {
    const seen = new Set<string>();
    for (const st of p.stops) {
      const slug = destinationSlug(st.city);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      const cur = map.get(slug) ?? { city: st.city, country: st.country, slug, count: 0 };
      cur.count += 1;
      map.set(slug, cur);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}
