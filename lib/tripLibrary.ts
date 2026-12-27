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
//    display name the traveler chose, or "A Fujin traveler".
import { openDays } from './dayPlan';
import { nextStep } from './offerGuard';
import { prescrubPlan, scrubPlan } from './privacy';
import { decideVisibility, planForViewer } from './planPrivacy';
import { chosenTotal, sanitizeTrip, type TripPlan } from './tripPlan';
import { namedNights } from './sayGuard';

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
  // 'owner' once the owner pressed the switch; 'auto' for the system default (Dec 27, 2026).
  visibilitySetBy?: 'auto' | 'owner';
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
  /** The public page: /trips/rome-5-days-<id>. */
  path: string;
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

// Public pages never name anyone (owner, Dec 20, 2026): a display name is
// kept with the trip for its owner, never shown to others.
export function shownAuthor(_name: string): string {
  return 'A Fujin traveller';
}

// The copy of a plan anyone but its owner sees (lib/privacy.ts → scrubPlan,
// which runs maskPlanForPublic): no home city, exact dates, names,
// contacts, booking references or notes.
export function publicPlan(plan: TripPlan): TripPlan {
  return scrubPlan(plan);
}

/**
 * Every read of a stored trip (private by default, Dec 27, 2026): the
 * owner gets the whole plan; anyone else gets the masked public copy, or
 * null when the trip is private or hidden (callers answer 404). Built on
 * planForViewer (lib/planPrivacy.ts); the plan handed to it for others is
 * the Fujin first pass, so the result is exactly scrubPlan's.
 */
export function viewTrip(
  trip: StoredTrip,
  viewerOwnerId: string | null | undefined
): { plan: TripPlan; authorName: string; isOwner: boolean } | null {
  const isOwner = Boolean(viewerOwnerId) && viewerOwnerId === trip.ownerId;
  const v = planForViewer(
    {
      plan: isOwner ? trip.plan : prescrubPlan(trip.plan),
      owner_id: trip.ownerId,
      visibility: !isOwner && trip.hidden ? 'private' : trip.visibility,
      author_name: trip.authorName || null,
    },
    viewerOwnerId
  );
  if (!v) return null;
  return v.isOwner ? { plan: trip.plan, authorName: shownAuthor(trip.authorName), isOwner: true } : { plan: v.plan, authorName: v.authorName, isOwner: false };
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
  // Cards are public: the masked copy only. Lists come from public-only
  // queries (visibility = 'public' AND NOT hidden), so viewTrip is never
  // null here; the fallback is the same masked copy, never the stored plan.
  const view = viewTrip(trip, null);
  const p = view?.plan ?? publicPlan(trip.plan);
  const stats = reviewStats(reviews);
  const cities = Array.from(new Set([...p.stops.map((s) => s.city), ...p.days.map((d) => d.city)].filter(Boolean)));
  const countries = Array.from(new Set(p.stops.map((s) => s.country).filter(Boolean)));
  return {
    id: trip.id,
    path: tripPath(trip.id, p),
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
    authorName: view?.authorName ?? shownAuthor(trip.authorName),
    reuseCount: trip.reuseCount,
    reviewCount: stats.count,
    avgOverall: stats.avgOverall,
    avgAsPlanned: stats.avgAsPlanned,
    createdAt: trip.createdAt,
  };
}

// Lower-case words a trip can be found by: cities, countries, title.
export function searchTerms(plan: TripPlan): string {
  return [scrubPlan(plan).title, ...plan.stops.map((s) => `${s.city} ${s.country}`), ...plan.days.map((d) => d.city)]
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
export function communityEvidence(stored: StoredTrip, reviews: TripReview[]): Record<string, unknown> {
  const stats = reviewStats(reviews);
  // What the model reads about another traveler's trip is the public copy.
  const trip = { ...stored, plan: publicPlan(stored.plan) };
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
// Plans reach the library only when their traveler shares them (Dec 20,
// 2026), anonymously. Only plans with real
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

// ---- hybrid publishing (owner, Dec 20, 2026) ---------------------------
// A plan stays private while it is being built in chat. Once every step
// and every day is decided it goes to the public library, anonymously
// (see lib/privacy.ts), unless its traveler said keep it private. They
// can make it private or delete it at any time.

/** What the traveler asked for: 'auto' (share when finished), 'private' (never), 'public' (share, when finished). */
export type ShareRequest = 'auto' | 'private' | 'public';

export function shareRequestOf(v: unknown): ShareRequest {
  return v === 'private' || v === 'public' ? v : 'auto';
}

/** Every step and every day decided: the plan is finished. */
export function planComplete(plan: TripPlan): boolean {
  const chosen = plan.chosen ?? [];
  return chosen.length > 0 && plan.days.length > 0 && nextStep(chosen, plan) === null && openDays(plan, chosen).length === 0;
}

/**
 * The stored plan and its visibility (private by default, owner Dec 27,
 * 2026; replaces the Dec 20 hybrid rule). The visibility comes from
 * decideVisibility (lib/planPrivacy.ts):
 *  - 'auto' (every auto-save) passes no request: a new trip is private and
 *    an existing trip keeps its stored visibility;
 *  - only the owner's explicit 'public' makes a plan public, and only when
 *    it is finished and not a copy of someone else's plan;
 *  - 'private' always wins.
 * setBy is 'owner' after an explicit request, else what was stored.
 * ownerPrivate is kept on the plan for older pages that still read it.
 */
export function decideSharing(
  req: ShareRequest,
  plan: TripPlan,
  before: { plan: TripPlan; visibility: Visibility; visibilitySetBy?: 'auto' | 'owner' } | null,
  forked = false
): { plan: TripPlan; visibility: Visibility; setBy: 'auto' | 'owner' } {
  const requested = req === 'auto' ? undefined : req;
  const { visibility } = decideVisibility({ requested, current: before?.visibility, isFork: forked, finished: planComplete(plan) });
  const ownerPrivate = req === 'private' ? true : req === 'public' ? false : Boolean(before?.plan.ownerPrivate);
  const { ownerPrivate: _was, ...rest } = plan;
  const next: TripPlan = ownerPrivate ? { ...rest, ownerPrivate: true } : rest;
  return { plan: next, visibility, setBy: requested ? 'owner' : before?.visibilitySetBy ?? 'auto' };
}

// ---- stable public addresses -----------------------------------------
// /trips/rome-5-days-<id>: readable words for search engines and people,
// the 11-character id at the end is what is looked up. The words come
// from the public plan only (cities and length), never from the title the
// traveler or model wrote.

export function tripSlug(plan: Pick<TripPlan, 'stops' | 'days'>): string {
  const cities = [...new Set(plan.stops.map((s) => s.city))].slice(0, 3);
  const words = `${cities.join(' ')} ${plan.days.length} day${plan.days.length === 1 ? '' : 's'}`;
  return words
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70);
}

/** The public path of a trip. */
export function tripPath(id: string, plan?: Pick<TripPlan, 'stops' | 'days'> | null): string {
  const slug = plan ? tripSlug(plan) : '';
  return `/trips/${slug ? `${slug}-` : ''}${id}`;
}

/** The trip id inside a /trips/ address: the whole segment, or its last 11 characters after a dash. */
export function idFromSlug(segment: string): string | null {
  const m = segment.length > 12 ? /-([A-Za-z0-9_-]{11})$/.exec(segment) : null;
  if (m) return m[1];
  return isTripId(segment) ? segment : null;
}

/**
 * Someone else's public plan, ready to make your own in the planner: the
 * scrubbed plan with its picks. Their flights (from their home, on their
 * dates) are left out; a live price becomes an estimate from the day it
 * was seen, until the planner checks it again for the new traveler.
 */
export function reusePlan(plan: TripPlan): TripPlan {
  const pub = publicPlan(plan);
  const chosen = (pub.chosen ?? [])
    .filter((c) => c.step !== 'flights')
    // A saved price is never a quote: live becomes a dated estimate. A saved
    // supplier link may be dead by now: it is dropped, and the plan line is
    // rebuilt from today's tracked link for that very thing (lib/planBookings)
    // when the plan opens (Dec 25, 2026).
    .map((c) => ({ ...c, bookUrl: null, ...(c.priceKind === 'live' ? { priceKind: 'estimate' as const } : {}) }));
  return { ...pub, chosen };
}

// ---- library filters (Dec 20, 2026) -------------------------------------
export const DAY_RANGES = { short: [1, 3], week: [4, 7], two: [8, 14], long: [15, 99] } as const;
export type DayRange = keyof typeof DAY_RANGES;
export type CardFilter = { days?: DayRange | null; budget?: string | null };

export function parseCardFilter(params: URLSearchParams): CardFilter {
  const d = params.get('days');
  const b = params.get('budget');
  return {
    days: d && d in DAY_RANGES ? (d as DayRange) : null,
    budget: b && ['budget', 'mid', 'luxury'].includes(b) ? b : null,
  };
}

/** Library cards that fit the length and budget asked for. */
export function filterCards(cards: LibraryCard[], f: CardFilter): LibraryCard[] {
  return cards.filter((c) => {
    if (f.days) {
      const [lo, hi] = DAY_RANGES[f.days];
      if (c.days < lo || c.days > hi) return false;
    }
    return !f.budget || c.budget === f.budget;
  });
}

// ---- saved plan first (owner, Dec 25 2026: "saves Anthropic credit") -----
/**
 * The request a message makes, as a key: the places it names and the trip
 * length. "Rome, 5 nights, budget" and "5 nights in Rome on a budget" give
 * the same key.
 */
export function requestKey(text: string, cities: string[]): { places: string[]; nights: number | null; budget: TripPlan['budget'] | null } {
  const t = ` ${destinationSlug(text).replace(/-/g, ' ')} `;
  const places = cities.filter((c) => t.includes(` ${destinationSlug(c).replace(/-/g, ' ')} `)).map((c) => destinationSlug(c)).sort();
  const budget = /\b(luxury|premium|splurge)\b/i.test(text) ? 'luxury' : /\b(budget|cheap|backpack)/i.test(text) ? 'budget' : null;
  return { places, nights: namedNights(text), budget: budget as TripPlan['budget'] | null };
}

/**
 * A saved public plan answers this message exactly: every city of the plan
 * is named, the length matches (days = nights + 1), and a budget the
 * message names is the plan's. Only then does the planner hold the AI call
 * and offer "Use saved plan" or "Plan fresh with AI".
 */
export function sameRequest(card: Pick<LibraryCard, 'cities' | 'days' | 'budget'> & { countries?: string[] }, text: string): boolean {
  if (!card.cities.length) return false;
  // Any other place-like word ("Rome and Florence") means another trip: only suggestions then.
  const known = [...card.cities, ...(card.countries ?? [])].map((c) => destinationSlug(c).replace(/-/g, ' ')).join(' ');
  if (destinationWords(text).some((w) => !known.includes(w))) return false;
  const key = requestKey(text, card.cities);
  if (key.places.length !== new Set(card.cities.map((c) => destinationSlug(c))).size) return false;
  if (key.nights === null || card.days !== key.nights + 1) return false;
  return key.budget === null || key.budget === card.budget;
}
