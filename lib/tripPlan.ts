// Trip plan model for the AI planner (Dec 11, 2026 rebuild).
//
// The AI writes the whole plan through one tool, update_trip. Its input
// is untrusted model output, so sanitizeTrip() checks every field and
// drops or clamps anything malformed before the plan reaches the page.
// Pure functions only: shared by the API route, the client and tests.

import { normPlace } from './normPlace';
export const ACTIVITY_KINDS = [
  'sight',
  'food',
  'activity',
  'nature',
  'shopping',
  'nightlife',
  'transport',
  'stay',
] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const BUDGET_LEVELS = ['budget', 'mid', 'luxury'] as const;
export type BudgetLevel = (typeof BUDGET_LEVELS)[number];

export const PACE_LEVELS = ['relaxed', 'moderate', 'packed'] as const;
export type PaceLevel = (typeof PACE_LEVELS)[number];

export type TripActivity = {
  time: string; // "09:00" or "Morning"
  title: string;
  kind: ActivityKind;
  place: string;
  description: string;
  lat: number | null;
  lng: number | null;
  durationMin: number | null;
  estCostUsd: number | null; // per person, estimate
};

export type TripDay = {
  day: number;
  date: string | null; // YYYY-MM-DD
  city: string;
  title: string;
  summary: string;
  activities: TripActivity[];
};

export type TripStop = {
  city: string;
  country: string;
  nights: number;
  lat: number;
  lng: number;
  stayArea: string; // neighborhood recommendation
};

// Food for one city (Dec 16, 2026): the traditional dishes to try and
// named restaurants where they're served. Written by the AI from its own
// knowledge; ratings and reviews are NEVER invented here — they come
// from a source (Tripadvisor / Google) at display time, with attribution.
export type FoodDish = { name: string; note: string };
export type FoodPlace = { name: string; area: string; dish: string; priceLevel: string };
export type CityFood = { city: string; dishes: FoodDish[]; restaurants: FoodPlace[] };

export type TripTier = {
  name: 'Cheapest' | 'Best value' | 'Premium';
  totalUsd: number | null; // whole party, whole trip, estimate
  note: string;
  flightsUsd?: number | null; // the flights part of the total
  staysUsd?: number | null; // the stays part of the total
};

/** A choice the traveler made in the step-by-step flow. */
export type ChosenItem = {
  step: string; // arrival | flights | stay | activities | food | ground
  label: string;
  usd: number | null; // whole party
  priceKind: 'live' | 'estimate' | 'none';
  source: string | null; // "LetsFG live fares", "Fujin AI estimate"
  checkedAt: string | null;
  bookUrl: string | null; // a tracked partner link, never a plain one
  city: string | null;
  place: string | null;
  own: boolean; // "I'll arrange my own" / skipped
  tier?: 'cheapest' | 'best' | 'premium';
  terms?: string; // what the source says on bags / cancellation
  why?: string; // "You pick": the reason in one line
  kind?: string; // card kind (stay, activity, restaurant…): its icon and photo lookup
  day?: number; // the plan day it belongs to, when known
  lat?: number;
  lng?: number;
  facts?: string[];
  way?: Way; // ground: what the price covers
  // Only photos we may keep: Wikimedia Commons or the Viator product's own.
  photo?: KeptPhoto;
};
/** A ground price covers one direction, or there and back. */
export type Way = 'one_way' | 'round_trip';
export const WAY_LABEL: Record<Way, string> = { one_way: 'One way', round_trip: 'Round trip' };
export type KeptPhoto = { url: string; source: 'Wikimedia Commons' | 'Viator'; credit: string | null; creditUrl: string | null; license: string | null };

/** Steps where the traveler can choose more than one thing. */
export const MULTI_STEPS = new Set(['activities', 'food', 'extras']);
const low = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
/**
 * What one choice answers: one transfer, one set of flights, one stay per
 * stop, any number of activities, meals and extras.
 */
export function slotOf(c: Pick<ChosenItem, 'step' | 'label' | 'city' | 'own'>): string {
  if (c.step === 'stay') return `stay|${low(c.city)}`;
  if (MULTI_STEPS.has(c.step) && !c.own) return `${c.step}|${low(c.label)}`;
  return c.step;
}

/**
 * Record a choice. It replaces what answered the same slot (or the given
 * one, when the traveler is changing it); skipping a step clears its picks,
 * and a pick clears an earlier skip.
 */
export function withChoice(chosen: ChosenItem[], item: ChosenItem, replacing?: string): ChosenItem[] {
  const slot = slotOf(item);
  const drop = (c: ChosenItem) => {
    const s = slotOf(c);
    if (s === slot || s === replacing) return true;
    if (c.step !== item.step || !MULTI_STEPS.has(item.step)) return false;
    return item.own || c.own;
  };
  const at = chosen.findIndex((c) => slotOf(c) === (replacing ?? slot));
  const kept = chosen.filter((c) => !drop(c));
  if (at < 0) return [...kept, item];
  const before = chosen.slice(0, at).filter((c) => !drop(c)).length;
  return [...kept.slice(0, before), item, ...kept.slice(before)];
}

export type TripPlan = {
  title: string;
  summary: string;
  origin: string | null;
  startDate: string | null;
  endDate: string | null;
  adults: number;
  children: number;
  /** Each child's age (0–17), once the traveler said them; [] until then. */
  childAges?: number[];
  budget: BudgetLevel;
  /** A budget the traveler named, whole party, USD. */
  budgetUsd?: number;
  /** Diets and allergies the traveler named ("vegetarian, no nuts"). */
  dietary?: string;
  /** Airport codes of the start and first city, looked up by the server. */
  airports?: { from: string | null; to: string | null };
  pace: PaceLevel;
  stops: TripStop[];
  days: TripDay[];
  tiers: TripTier[];
  tips: string[];
  food: CityFood[];
  chosen?: ChosenItem[];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIER_NAMES: TripTier['name'][] = ['Cheapest', 'Best value', 'Premium'];

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function str(v: unknown, max = 400): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
function intIn(v: unknown, min: number, max: number, fallback: number): number {
  const n = num(v);
  if (n === null) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}
function date(v: unknown): string | null {
  const s = str(v, 10);
  return ISO_DATE.test(s) && !Number.isNaN(Date.parse(s)) ? s : null;
}
function lat(v: unknown): number | null {
  const n = num(v);
  return n !== null && n >= -90 && n <= 90 ? n : null;
}
function lng(v: unknown): number | null {
  const n = num(v);
  return n !== null && n >= -180 && n <= 180 ? n : null;
}
function money(v: unknown): number | null {
  const n = num(v);
  return n !== null && n >= 0 && n < 10_000_000 ? Math.round(n) : null;
}
function oneOf<T extends string>(v: unknown, list: readonly T[], fallback: T): T {
  return (list as readonly string[]).includes(v as string) ? (v as T) : fallback;
}

export function sanitizeActivity(v: unknown): TripActivity | null {
  const a = obj(v);
  const title = str(a.title, 120);
  if (!title) return null;
  const la = lat(a.lat);
  const ln = lng(a.lng);
  const dur = num(a.durationMin);
  return {
    time: str(a.time, 20),
    title,
    kind: oneOf(a.kind, ACTIVITY_KINDS, 'sight'),
    place: str(a.place, 160),
    description: str(a.description, 600),
    // A point needs both halves; one alone is dropped.
    lat: la !== null && ln !== null ? la : null,
    lng: la !== null && ln !== null ? ln : null,
    durationMin: dur !== null && dur > 0 && dur <= 24 * 60 ? Math.round(dur) : null,
    estCostUsd: money(a.estCostUsd),
  };
}

export function sanitizeTrip(v: unknown): TripPlan | null {
  const t = obj(v);
  const stops = (Array.isArray(t.stops) ? t.stops : [])
    .map((s): TripStop | null => {
      const o = obj(s);
      const city = str(o.city, 80);
      const la = lat(o.lat);
      const ln = lng(o.lng);
      if (!city || la === null || ln === null) return null;
      return {
        city,
        country: str(o.country, 80),
        nights: intIn(o.nights, 0, 60, 1),
        lat: la,
        lng: ln,
        stayArea: str(o.stayArea, 200),
      };
    })
    .filter((s): s is TripStop => s !== null)
    .slice(0, 12);

  const days = (Array.isArray(t.days) ? t.days : [])
    .map((d, i): TripDay | null => {
      const o = obj(d);
      const activities = (Array.isArray(o.activities) ? o.activities : [])
        .map(sanitizeActivity)
        .filter((a): a is TripActivity => a !== null)
        .slice(0, 12);
      const city = str(o.city, 80);
      if (!city && activities.length === 0) return null;
      return {
        day: i + 1, // renumbered: the model's numbering is never trusted
        date: date(o.date),
        city,
        title: str(o.title, 120),
        summary: str(o.summary, 600),
        activities,
      };
    })
    .filter((d): d is TripDay => d !== null)
    .slice(0, 60);

  const title = str(t.title, 120);
  if (!title || (stops.length === 0 && days.length === 0)) return null;

  const rawTiers = Array.isArray(t.tiers) ? t.tiers.map(obj) : [];
  const tiers: TripTier[] = TIER_NAMES.map((name) => {
    const found = rawTiers.find((r) => r.name === name);
    if (!found) return { name, totalUsd: null, note: '' };
    const tier: TripTier = { name, totalUsd: money(found.totalUsd), note: str(found.note, 240) };
    const f = money(found.flightsUsd);
    const st = money(found.staysUsd);
    if (f !== null) tier.flightsUsd = f;
    if (st !== null) tier.staysUsd = st;
    return tier;
  });

  const startDate = date(t.startDate);
  let endDate = date(t.endDate);
  if (startDate && endDate && endDate < startDate) endDate = null;

  const food: CityFood[] = (Array.isArray(t.food) ? t.food : [])
    .map(obj)
    .map((f) => ({
      city: str(f.city, 80),
      dishes: (Array.isArray(f.dishes) ? f.dishes : [])
        .map(obj)
        .map((d) => ({ name: str(d.name, 80), note: str(d.note, 200) }))
        .filter((d) => d.name)
        .slice(0, 6),
      restaurants: (Array.isArray(f.restaurants) ? f.restaurants : [])
        .map(obj)
        .map((r) => ({ name: str(r.name, 100), area: str(r.area, 80), dish: str(r.dish, 80), priceLevel: str(r.priceLevel, 8) }))
        .filter((r) => r.name)
        .slice(0, 6),
    }))
    .filter((f) => f.city && (f.dishes.length || f.restaurants.length))
    .slice(0, 12);

  return reconcileDates({
    title,
    summary: str(t.summary, 800),
    origin: str(t.origin, 80) || null,
    startDate,
    endDate,
    adults: intIn(t.adults, 1, 9, 2),
    children: intIn(t.children, 0, 8, 0),
    ...childAgesOf(t),
    budget: oneOf(t.budget, BUDGET_LEVELS, 'mid'),
    ...knownDetails(t),
    pace: oneOf(t.pace, PACE_LEVELS, 'moderate'),
    stops,
    days,
    tiers: reconcileTiers(tiers),
    tips: (Array.isArray(t.tips) ? t.tips : []).map((x) => str(x, 300)).filter(Boolean).slice(0, 8),
    food,
    ...(Array.isArray(t.chosen) ? { chosen: sanitizeChosen(t.chosen) } : {}),
  });
}

const IATA = /^[A-Z]{3}$/;
// The budget, diet and airport codes: from update_trip or a stored plan.
function knownDetails(t: Record<string, unknown>): Pick<TripPlan, 'budgetUsd' | 'dietary' | 'airports'> {
  const usd = money(t.budget_usd ?? t.budgetUsd);
  // The model has sent '""' and 'none' for no diet: an empty answer is no diet.
  const said = str(t.dietary, 120).replace(/^[\s"'“”‘’`]+|[\s"'“”‘’`]+$/g, '');
  const diet = /^(none|no|nothing|n\/?a|null|undefined|unknown|no (dietary )?(needs|restrictions|diet)|-+)?\.?$/i.test(said) ? '' : said;
  const a = obj(t.airports);
  const code = (v: unknown) => (IATA.test(str(v, 3)) ? str(v, 3) : null);
  const airports = { from: code(a.from), to: code(a.to) };
  return { ...(usd ? { budgetUsd: usd } : {}), ...(diet ? { dietary: diet } : {}), ...(airports.from || airports.to ? { airports } : {}) };
}

/**
 * What the traveler told us once is never lost because a later plan left it
 * out: kids' ages, diet and budget ride along (a new trip keeps the party).
 */
export function carryDetails(prev: TripPlan | null, next: TripPlan): TripPlan {
  if (!prev) return next;
  const out = { ...next };
  if (!out.childAges?.length && prev.childAges?.length && out.children === prev.children) out.childAges = prev.childAges;
  if (!out.dietary && prev.dietary) out.dietary = prev.dietary;
  if (!out.budgetUsd && prev.budgetUsd) out.budgetUsd = prev.budgetUsd;
  return out;
}

// Children's ages from update_trip (child_ages) or a stored plan
// (childAges): whole numbers 0–17, at most one per child.
function childAgesOf(t: Record<string, unknown>): { childAges?: number[] } {
  const raw = Array.isArray(t.child_ages) ? t.child_ages : Array.isArray(t.childAges) ? t.childAges : null;
  if (!raw) return {};
  const children = intIn(t.children, 0, 8, 0);
  const ages = raw.filter((a): a is number => typeof a === 'number' && Number.isInteger(a) && a >= 0 && a <= 17).slice(0, children);
  return ages.length ? { childAges: ages } : {};
}

/**
 * Tier totals that add up (Dec 18, 2026): a tier is never cheaper than
 * its own flights + stays (raised to that floor, and the note says so),
 * and the ladder always climbs — Cheapest ≤ Best value ≤ Premium. Out of
 * order, the priced tiers are re-ranked by total, each keeping its note
 * and parts (the note describes what the money buys).
 */
export function reconcileTiers(tiers: TripTier[]): TripTier[] {
  const fixed = tiers.map((t) => {
    const parts = (t.flightsUsd ?? 0) + (t.staysUsd ?? 0);
    if (t.totalUsd !== null && parts > t.totalUsd) {
      return { ...t, totalUsd: parts, note: `${t.note}${t.note ? ' ' : ''}(raised to cover its own flights + stays)`.trim() };
    }
    return t;
  });
  const priced = fixed.filter((t) => t.totalUsd !== null);
  const inOrder = priced.every((t, i) => i === 0 || (t.totalUsd as number) >= (priced[i - 1].totalUsd as number));
  if (inOrder) return fixed;
  const sorted = [...priced].sort((a, b) => (a.totalUsd as number) - (b.totalUsd as number));
  let k = 0;
  return fixed.map((t) => (t.totalUsd === null ? t : { ...sorted[k++], name: t.name }));
}

const PRICE_KINDS = ['live', 'estimate', 'none'] as const;
const KEPT_PHOTO_HOST = /^https:\/\/([a-z0-9.-]+[.-])?(wikimedia\.org|viator\.com|tacdn\.com|media-cdn\.tripadvisor\.com)\//i;
/** Google and Tripadvisor photos are never kept, whatever is sent. */
export function keptPhoto(v: unknown): KeptPhoto | undefined {
  const p = obj(v);
  const url = str(p.url, 600);
  if ((p.source !== 'Wikimedia Commons' && p.source !== 'Viator') || !KEPT_PHOTO_HOST.test(url)) return undefined;
  const link = str(p.creditUrl, 600);
  return { url, source: p.source, credit: str(p.credit, 160) || null, creditUrl: /^https:\/\//.test(link) ? link : null, license: str(p.license, 60) || null };
}
const MAX_CHOSEN = 80;
export function sanitizeChosen(raw: unknown): ChosenItem[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .map(obj)
    .map((c): ChosenItem | null => {
      const step = str(c.step, 20);
      const label = str(c.label, 120);
      if (!step || !label) return null;
      const url = str(c.bookUrl, 600);
      const priceKind = oneOf(c.priceKind, PRICE_KINDS, 'none');
      const usd = priceKind === 'none' ? null : money(c.usd);
      return {
        step,
        label,
        usd,
        priceKind: usd === null ? 'none' : priceKind,
        source: str(c.source, 80) || null,
        checkedAt: str(c.checkedAt, 40) || null,
        bookUrl: /^https:\/\//i.test(url) ? url : null,
        city: str(c.city, 80) || null,
        place: str(c.place, 100) || null,
        own: c.own === true,
        ...(c.tier === 'cheapest' || c.tier === 'best' || c.tier === 'premium' ? { tier: c.tier } : {}),
        ...(str(c.terms, 80) ? { terms: str(c.terms, 80) } : {}),
        ...(str(c.why, 120) ? { why: str(c.why, 120) } : {}),
        ...(str(c.kind, 20) ? { kind: str(c.kind, 20) } : {}),
        ...(typeof c.day === 'number' && c.day >= 1 && c.day <= 60 ? { day: Math.round(c.day) } : {}),
        ...(lat(c.lat) !== null && lng(c.lng) !== null ? { lat: lat(c.lat) as number, lng: lng(c.lng) as number } : {}),
        ...(Array.isArray(c.facts) && c.facts.some((f) => str(f, 60)) ? { facts: c.facts.map((f) => str(f, 60)).filter(Boolean).slice(0, 3) } : {}),
        ...(c.way === 'one_way' || c.way === 'round_trip' ? { way: c.way } : {}),
        ...(keptPhoto(c.photo) ? { photo: keptPhoto(c.photo) } : {}),
      };
    })
    .filter((c): c is ChosenItem => c !== null && !seen.has(slotOf(c)) && Boolean(seen.add(slotOf(c))))
    .slice(0, MAX_CHOSEN);
}

/**
 * The plan's dates or party changed after a live fare or rate was picked:
 * that price (and its link) was for another search, so it stops counting as
 * live and its link is dropped. Everything else is untouched.
 */
export function staleLiveChoices(prev: TripPlan | null, next: TripPlan, chosen: ChosenItem[]): ChosenItem[] {
  if (!prev?.startDate || !next.startDate) return chosen;
  const same =
    prev.startDate === next.startDate && prev.endDate === next.endDate && prev.adults === next.adults && prev.children === next.children;
  if (same) return chosen;
  return chosen.map((c) =>
    c.priceKind === 'live' ? { ...c, priceKind: 'estimate' as const, source: 'Priced for your earlier dates or party', checkedAt: null, bookUrl: c.step === 'flights' ? null : c.bookUrl } : c
  );
}

/** The traveler's choices added up: live and estimated parts kept apart. */
export function chosenTotal(chosen: ChosenItem[] | undefined): { totalUsd: number; liveUsd: number; estimateUsd: number; unpriced: number } {
  let liveUsd = 0;
  let estimateUsd = 0;
  let unpriced = 0;
  for (const c of chosen ?? []) {
    if (c.own) continue;
    if (c.usd === null) unpriced++;
    else if (c.priceKind === 'live') liveUsd += c.usd;
    else estimateUsd += c.usd;
  }
  return { totalUsd: liveUsd + estimateUsd, liveUsd, estimateUsd, unpriced };
}

const DAY_MS = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * One truth for dates, nights and days (Dec 16, 2026): the model could
 * say "5 days" with stops adding up to 3 nights and an end date a week
 * later. The day-by-day plan is what the traveler reads, so it wins:
 *  - nights = days − 1 (or the stops' sum for a 0–1 day draft);
 *  - each day's date = start + (day − 1);
 *  - endDate = start + nights;
 *  - stop nights are trimmed / topped up at the end to add up to nights.
 */
export function reconcileDates(trip: TripPlan): TripPlan {
  const stopsSum = trip.stops.reduce((n, s) => n + s.nights, 0);
  // A one-day draft doesn't define the trip's length; two or more days do.
  const nights = trip.days.length >= 2 ? trip.days.length - 1 : stopsSum;
  let stops = trip.stops;
  if (stops.length && trip.days.length >= 2 && stopsSum !== nights) {
    stops = stops.map((s) => ({ ...s }));
    let diff = nights - stopsSum;
    if (diff > 0) stops[stops.length - 1].nights += diff;
    for (let i = stops.length - 1; diff < 0 && i >= 0; i--) {
      const take = Math.min(stops[i].nights, -diff);
      stops[i].nights -= take;
      diff += take;
    }
  }
  const days = alignDays(trip.days, stops);
  if (!trip.startDate) {
    return { ...trip, stops, endDate: null, days: days.map((d) => ({ ...d, date: null })) };
  }
  return {
    ...trip,
    stops,
    endDate: addDays(trip.startDate, nights),
    days: days.map((d) => ({ ...d, date: addDays(trip.startDate as string, d.day - 1) })),
  };
}

const cityKey = normPlace;
const NEAR_KM = 40;
/** The stop a point lies in, when it lies in one. */
export function stopNear(stops: TripStop[], at: { lat: number | null; lng: number | null }): TripStop | null {
  if (at.lat === null || at.lng === null) return null;
  const p = { lat: at.lat, lng: at.lng };
  const near = stops.map((s) => ({ s, km: kmBetween(p, s) })).sort((a, b) => a.km - b.km)[0];
  return near && near.km <= NEAR_KM ? near.s : null;
}

/**
 * Every day is spent where that night's bed is (Dec 19, 2026: a plan slept
 * in Makkah while its days said Jeddah, with snorkeling in between). The
 * nights say the city; a thing to do in another stop moves to a day there.
 * A travel day may start in the city it leaves; a day trip elsewhere stays.
 */
export function alignDays(days: TripDay[], stops: TripStop[]): TripDay[] {
  const beds = stops.filter((s) => s.nights > 0);
  if (days.length < 2 || beds.length < 2) return days;
  const nights = beds.flatMap((s) => Array.from({ length: s.nights }, () => s));
  const bed = days.map((_, i) => nights[i] ?? beds[beds.length - 1]);
  const same = (a: string, b: string) => cityKey(a) === cityKey(b);
  const out = days.map((d, i) => ({ ...d, city: bed[i].city, activities: [] as TripActivity[], touched: !same(d.city, bed[i].city) && beds.some((s) => same(s.city, d.city)) }));
  const fits = (i: number, city: string) => same(bed[i].city, city) || (i > 0 && same(bed[i - 1].city, city));
  days.forEach((d, i) => {
    // A day named after a day-trip town keeps its name.
    if (!beds.some((s) => same(s.city, d.city)) && d.city) out[i].city = d.city;
    for (const a of d.activities) {
      const home = stopNear(beds, a)?.city ?? beds.find((s) => same(s.city, d.city))?.city ?? null;
      if (!home || fits(i, home)) {
        out[i].activities.push(a);
        continue;
      }
      out[i].touched = true;
      // Getting there belongs to the day it was written for, so it goes.
      if (a.kind === 'transport' || a.kind === 'stay') continue;
      const there = bed.map((s, k) => k).filter((k) => same(bed[k].city, home) && k < days.length - 1);
      const to = there.sort((x, y) => out[x].activities.length + days[x].activities.length - out[y].activities.length - days[y].activities.length || x - y)[0];
      if (to !== undefined) {
        out[to].activities.push(a);
        out[to].activities.sort((x, y) => x.time.localeCompare(y.time));
      }
    }
  });
  return out.map(({ touched, ...d }) => (touched ? { ...d, title: d.city, summary: '' } : d));
}

export function tripNights(trip: TripPlan): number {
  // The day-by-day plan is the truth once it has 2+ days (reconcileDates).
  if (trip.days.length >= 2) return trip.days.length - 1;
  return trip.stops.reduce((n, s) => n + s.nights, 0);
}

export function travelerLabel(trip: Pick<TripPlan, 'adults' | 'children'>): string {
  const a = `${trip.adults} adult${trip.adults === 1 ? '' : 's'}`;
  if (!trip.children) return a;
  return `${a}, ${trip.children} child${trip.children === 1 ? '' : 'ren'}`;
}

export function formatUsd(n: number | null): string {
  return n === null ? '—' : `$${n.toLocaleString('en-US')}`;
}

// Check-in/check-out per stop, walking forward from the trip start.
export function stopDates(trip: TripPlan): { city: string; checkin: string; checkout: string }[] {
  if (!trip.startDate) return [];
  const out: { city: string; checkin: string; checkout: string }[] = [];
  let cursor = Date.parse(`${trip.startDate}T00:00:00Z`);
  for (const s of trip.stops) {
    if (s.nights <= 0) continue;
    const next = cursor + s.nights * 86_400_000;
    out.push({
      city: s.city,
      checkin: new Date(cursor).toISOString().slice(0, 10),
      checkout: new Date(next).toISOString().slice(0, 10),
    });
    cursor = next;
  }
  return out;
}

/** Great-circle distance in km. */
export function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * An activity pin is plausible when it lies within 150 km of one of the
 * trip's stops (day trips included). A model slip (swapped lat/lng, a
 * wrong sign) would otherwise drop a pin on another continent and zoom
 * the whole map out to the world. With no stops, every pin is kept.
 */
export function plausiblePin(trip: Pick<TripPlan, 'stops'>, p: { lat: number; lng: number }): boolean {
  if (!trip.stops.length) return true;
  return trip.stops.some((s) => kmBetween(s, p) <= 150);
}

// Every mappable point of the trip, in order: activities with
// coordinates, else the stop itself.
export function mapPoints(trip: TripPlan): { label: string; lat: number; lng: number; day: number | null }[] {
  const pts: { label: string; lat: number; lng: number; day: number | null }[] = [];
  for (const d of trip.days) {
    for (const a of d.activities) {
      if (a.lat !== null && a.lng !== null) pts.push({ label: a.title, lat: a.lat, lng: a.lng, day: d.day });
    }
  }
  if (pts.length === 0) {
    for (const s of trip.stops) pts.push({ label: s.city, lat: s.lat, lng: s.lng, day: null });
  }
  return pts;
}

export function googleFlightsUrl(from: string, to: string, depart: string, ret?: string | null): string {
  const q = `Flights from ${from} to ${to} on ${depart}${ret ? ` through ${ret}` : ''}`;
  return `https://www.google.com/travel/flights?q=${encodeURIComponent(q)}`;
}

export function googleMapsUrl(place: string, city: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place}, ${city}`)}`;
}
