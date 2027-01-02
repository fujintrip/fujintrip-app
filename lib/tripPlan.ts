// Trip plan model for the AI planner (Dec 11, 2026 rebuild).
//
// The AI writes the whole plan through one tool, update_trip. Its input
// is untrusted model output, so sanitizeTrip() checks every field and
// drops or clamps anything malformed before the plan reaches the page.
// Pure functions only: shared by the API route, the client and tests.

import { normPlace } from './normPlace';
import { isKnownPaidSight } from './paidSights';
import { foodTitle, restaurantName, stopNear, stopOf } from './placeFit';
export { stopNear };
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
  city?: string; // the city the place is in, as the planner said it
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
  slot?: DaySlot; // activities and meals: the part of the day it was picked for
  lat?: number;
  lng?: number;
  facts?: string[];
  way?: Way; // ground: what the price covers
  leg?: string; // ground or a flight between cities: the leg it is for ("lisbon>madrid", normalised)
  // Only photos we may keep: Wikimedia Commons or the Viator product's own.
  photo?: KeptPhoto;
};
/** Part of a day an activity or a meal is picked for. */
export type DaySlot = 'morning' | 'lunch' | 'afternoon' | 'dinner' | 'evening';
export const isDaySlot = (x: unknown): x is DaySlot => ['morning', 'lunch', 'afternoon', 'dinner', 'evening'].includes(x as string);
/** A ground price covers one direction, or there and back. */
export type Way = 'one_way' | 'round_trip';
export const WAY_LABEL: Record<Way, string> = { one_way: 'One way', round_trip: 'Round trip' };
export type KeptPhoto = { url: string; source: 'Wikimedia Commons' | 'Viator'; credit: string | null; creditUrl: string | null; license: string | null };

/** Steps where the traveler can choose more than one thing. */
export const MULTI_STEPS = new Set(['activities', 'food', 'extras']);
const low = (v: string | null | undefined) => (v ?? '').trim().toLowerCase();
/** "Keep day 3 free": said for one day, not for the whole trip. */
export const isDayFree = (c: Pick<ChosenItem, 'step' | 'own' | 'day'>): boolean => c.own && c.step === 'activities' && typeof c.day === 'number';
/**
 * What one choice answers: one transfer, one set of flights, one stay per
 * stop, any number of activities, meals and extras.
 */
export function slotOf(c: Pick<ChosenItem, 'step' | 'label' | 'city' | 'own' | 'day'> & { leg?: string }): string {
  if (isDayFree(c)) return `activities|free|${c.day}`;
  // One ground pick per leg (Dec 25 2026): picking Madrid → Barcelona keeps Lisbon → Madrid.
  if ((c.step === 'ground' || c.step === 'flights') && c.leg) return `${c.step}|leg|${c.leg}`;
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
    const daily = c.step === 'activities' || c.step === 'food';
    // A free day clears that day only; a pick ends the free day it lands on.
    if (isDayFree(item)) return daily && c.day === item.day;
    if (isDayFree(c)) return item.own ? item.step === 'activities' : daily && MULTI_STEPS.has(item.step) && c.day === item.day;
    if (c.step !== item.step || !MULTI_STEPS.has(item.step)) return false;
    return item.own || c.own;
  };
  const at = chosen.findIndex((c) => slotOf(c) === (replacing ?? slot));
  const kept = chosen.filter((c) => !drop(c));
  if (at < 0) return [...kept, item];
  const before = chosen.slice(0, at).filter((c) => !drop(c)).length;
  return [...kept.slice(0, before), item, ...kept.slice(before)];
}

/** Flight classes a traveler can ask for (trip questions, Dec 29, 2026). */
export const CABINS = ['economy', 'premium_economy', 'business', 'first'] as const;
export type Cabin = (typeof CABINS)[number];
export const CABIN_LABEL: Record<Cabin, string> = { economy: 'Economy', premium_economy: 'Premium economy', business: 'Business', first: 'First' };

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
  /** What the traveler said they enjoy ("food, history, beaches"), in their words. */
  interests?: string[];
  /** Places or things they named as must-sees. */
  mustSee?: string[];
  /** Things they asked to skip ("crowds, long drives"). */
  avoid?: string[];
  /** Access or mobility needs, in their words ("wheelchair, no stairs"). Private. */
  accessibility?: string;
  /** Why they travel ("honeymoon", "50th birthday"). Private. */
  occasion?: string;
  /** How they want to sleep ("2 rooms", "one king bed"). */
  rooms?: string;
  /** The flight class they asked for. */
  cabin?: Cabin;
  /** Airport codes of the start and first city, looked up by the server. */
  airports?: { from: string | null; to: string | null };
  pace: PaceLevel;
  stops: TripStop[];
  days: TripDay[];
  tiers: TripTier[];
  tips: string[];
  food: CityFood[];
  chosen?: ChosenItem[];
  /** The traveler chose to keep this plan private. Plans are private by default (Dec 27, 2026); kept for older saved plans. */
  ownerPrivate?: boolean;
  /** Public copies only (lib/planPrivacy.ts): "May 2027" and the trip length, in place of exact dates. */
  travelMonth?: string;
  lengthDays?: number;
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
    // A ticketed sight at $0 has no price, never "free" (P0, Jan 2 2027).
    estCostUsd: money(a.estCostUsd) === 0 && isKnownPaidSight(`${title} ${str(a.place, 160)}`) ? null : money(a.estCostUsd),
    ...(str(a.city, 80) ? { city: str(a.city, 80) } : {}),
  };
}

/** `nights`: how long the traveler said the trip is, when they did. */
export function sanitizeTrip(v: unknown, nights?: number | null): TripPlan | null {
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

  const days = inDayOrder(Array.isArray(t.days) ? t.days : [])
    .map((d, i): TripDay | null => {
      const o = obj(d);
      const activities = (Array.isArray(o.activities) ? o.activities : [])
        .map(sanitizeActivity)
        .filter((a): a is TripActivity => a !== null)
        // A meal names its restaurant, or it is left out.
        .flatMap((a) => {
          const title = a.kind === 'food' ? foodTitle(a.title, a.place, a.city ?? str(o.city, 80)) : a.title;
          return title ? [{ ...a, title }] : [];
        })
        .slice(0, 12);
      const city = str(o.city, 80);
      activities.splice(0, activities.length, ...inTimeOrder(activities));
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
        .filter((r) => r.name && restaurantName(r.name, r.name, str(f.city, 80)))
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
    ...(t.ownerPrivate === true ? { ownerPrivate: true } : {}),
  }, nights);
}

const IATA = /^[A-Z]{3}$/;
// An empty answer ("none", "n/a", '""') is no answer.
const NO_ANSWER = /^(none|no|nothing|n\/?a|null|undefined|unknown|no (dietary )?(needs|restrictions|diet)|-+)?\.?$/i;
function said(v: unknown, max: number): string {
  const text = str(v, max).replace(/^[\s"'“”‘’`]+|[\s"'“”‘’`]+$/g, '');
  return NO_ANSWER.test(text) ? '' : text;
}
// A short list in the traveler's words: an array, or one "a, b and c" line.
function saidList(v: unknown, maxItems = 8, maxLen = 60): string[] {
  const parts = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\s*(?:,|;|\band\b)\s*/i) : [];
  const out: string[] = [];
  for (const p of parts) {
    const x = said(p, maxLen);
    if (x && !out.some((y) => y.toLowerCase() === x.toLowerCase())) out.push(x);
  }
  return out.slice(0, maxItems);
}
type Known = Pick<TripPlan, 'budgetUsd' | 'dietary' | 'airports' | 'interests' | 'mustSee' | 'avoid' | 'accessibility' | 'occasion' | 'rooms' | 'cabin'>;
// The budget, diet, airport codes and the trip questions: from update_trip or a stored plan.
function knownDetails(t: Record<string, unknown>): Known {
  const usd = money(t.budget_usd ?? t.budgetUsd);
  const diet = said(t.dietary, 120);
  const a = obj(t.airports);
  const code = (v: unknown) => (IATA.test(str(v, 3)) ? str(v, 3) : null);
  const airports = { from: code(a.from), to: code(a.to) };
  const interests = saidList(t.interests);
  const mustSee = saidList(t.must_see ?? t.mustSee, 8, 80);
  const avoid = saidList(t.avoid, 8, 80);
  const accessibility = said(t.accessibility, 160);
  const occasion = said(t.occasion, 80);
  const rooms = said(t.rooms, 80);
  const cabin = (CABINS as readonly string[]).includes(t.cabin as string) ? (t.cabin as Cabin) : null;
  return {
    ...(usd ? { budgetUsd: usd } : {}),
    ...(diet ? { dietary: diet } : {}),
    ...(airports.from || airports.to ? { airports } : {}),
    ...(interests.length ? { interests } : {}),
    ...(mustSee.length ? { mustSee } : {}),
    ...(avoid.length ? { avoid } : {}),
    ...(accessibility ? { accessibility } : {}),
    ...(occasion ? { occasion } : {}),
    ...(rooms ? { rooms } : {}),
    ...(cabin ? { cabin } : {}),
  };
}

/** The trip questions the traveler answered, as settled notes for the model (Dec 29, 2026). */
export function toldNotes(trip: TripPlan): string[] {
  return [
    ...(trip.interests?.length ? [`Interests are known (${trip.interests.join(', ')}): lean activities, food and stay areas toward them; never ask again.`] : []),
    ...(trip.mustSee?.length ? [`Must-sees the traveler named: ${trip.mustSee.join(', ')}. Each one goes on a day.`] : []),
    ...(trip.avoid?.length ? [`The traveler asked to skip: ${trip.avoid.join(', ')}. Never offer these.`] : []),
    ...(trip.accessibility ? [`Access needs are known (${trip.accessibility}): every stay, activity and transfer must suit them; say when a source can't confirm step-free access; never ask again.`] : []),
    ...(trip.occasion ? [`The trip is for: ${trip.occasion}. Fit the choices to it; never ask again.`] : []),
    ...(trip.rooms ? [`Room setup: ${trip.rooms}. Price and offer stays for this setup.`] : []),
    ...(trip.cabin ? [`Flight class asked for: ${CABIN_LABEL[trip.cabin]}. Offer this class first; when the live fares don't say their class, say so and price this class with est_usd.`] : []),
  ];
}

/** The trip questions a traveler answers once and every step uses. */
export const TOLD_KEYS = ['interests', 'mustSee', 'avoid', 'accessibility', 'occasion', 'rooms', 'cabin'] as const;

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
  for (const k of TOLD_KEYS) if (out[k] === undefined && prev[k] !== undefined) (out as Record<string, unknown>)[k] = prev[k];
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
const MAX_CHOSEN = 160; // four or five a day on a long trip
export function sanitizeChosen(raw: unknown): ChosenItem[] {
  const seen = new Set<string>();
  return (Array.isArray(raw) ? raw : [])
    .map(obj)
    .map((c): ChosenItem | null => {
      const step = str(c.step, 20);
      const said = str(c.label, 120);
      if (!step || !said) return null;
      const label = step === 'food' && c.own !== true ? foodTitle(said, str(c.place, 100), str(c.city, 80)) ?? said : said;
      const url = str(c.bookUrl, 600);
      const priceKind = oneOf(c.priceKind, PRICE_KINDS, 'none');
      const paid0 = money(c.usd) === 0 && priceKind === 'estimate' && isKnownPaidSight(`${said} ${str(c.place, 100)}`);
      const usd = priceKind === 'none' || paid0 ? null : money(c.usd);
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
        ...(isDaySlot(c.slot) ? { slot: c.slot } : {}),
        ...(lat(c.lat) !== null && lng(c.lng) !== null ? { lat: lat(c.lat) as number, lng: lng(c.lng) as number } : {}),
        ...(Array.isArray(c.facts) && c.facts.some((f) => str(f, 60)) ? { facts: c.facts.map((f) => str(f, 60)).filter(Boolean).slice(0, 3) } : {}),
        ...(c.way === 'one_way' || c.way === 'round_trip' ? { way: c.way } : {}),
        ...(/^[\p{L}\p{N} .'-]{2,60}>[\p{L}\p{N} .'-]{2,60}$/u.test(str(c.leg, 125)) ? { leg: str(c.leg, 125) } : {}),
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
export function staleLiveChoices(prev: TripPlan | null, next: TripPlan, picked: ChosenItem[]): ChosenItem[] {
  const chosen = prev ? repriceStays(prev, next, picked) : picked;
  if (!prev?.startDate || !next.startDate) return chosen;
  const same =
    prev.startDate === next.startDate && prev.endDate === next.endDate && prev.adults === next.adults && prev.children === next.children;
  if (same) return chosen;
  return chosen.map((c) =>
    c.priceKind === 'live' ? { ...c, priceKind: 'estimate' as const, source: 'Priced for your earlier dates or party', checkedAt: null, bookUrl: c.step === 'flights' ? null : c.bookUrl } : c
  );
}

/**
 * A stay was priced for its nights: when the plan gives that city more or
 * fewer (Dec 19, 2026: $1,300 for three nights stood under "4 nights"), its
 * price follows per night, as an estimate.
 */
function repriceStays(prev: TripPlan, next: TripPlan, chosen: ChosenItem[]): ChosenItem[] {
  let moved = false;
  const out = chosen.map((c) => {
    if (c.step !== 'stay' || c.own) return c;
    const [was, now] = [stayNights(prev, c.city), stayNights(next, c.city)];
    if (!was || !now || was === now) return c;
    moved = true;
    const live = c.priceKind === 'live' ? { priceKind: 'estimate' as const, source: `Worked out from a price for ${nightsText(was)}`, checkedAt: null } : {};
    return { ...c, ...live, usd: c.usd === null ? null : Math.round((c.usd / was) * now), ...(c.facts ? { facts: stayFactsFor(next, c.city, c.facts) } : {}) };
  });
  return moved ? out : chosen;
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
 * later. The traveler's own number wins; then the day-by-day plan, unless
 * the stops and the dates agree with each other against it (Dec 19: an
 * 8-night trip lost a night to a draft that was one day short).
 *  - days = nights + 1, each day's date = start + (day − 1);
 *  - endDate = start + nights;
 *  - stop nights are trimmed / topped up at the end to add up to nights;
 *  - a count in the title says the same.
 */
export function reconcileDates(trip: TripPlan, said?: number | null): TripPlan {
  const stopsSum = trip.stops.reduce((n, s) => n + s.nights, 0);
  const span = trip.startDate && trip.endDate ? Math.round((Date.parse(trip.endDate) - Date.parse(trip.startDate)) / DAY_MS) : null;
  // A one-day draft doesn't define the trip's length; two or more days do.
  const drafted = trip.days.length >= 2 ? trip.days.length - 1 : stopsSum;
  const asked = said && said > 0 && said <= 59 ? said : null;
  const nights = asked ?? (stopsSum > 0 && stopsSum === span && stopsSum <= 59 ? stopsSum : drafted);
  let stops = trip.stops;
  if (stops.length && (trip.days.length >= 2 || asked) && stopsSum !== nights) {
    stops = stops.map((s) => ({ ...s }));
    let diff = nights - stopsSum;
    if (diff > 0) stops[stops.length - 1].nights += diff;
    for (let i = stops.length - 1; diff < 0 && i >= 0; i--) {
      const take = Math.min(stops[i].nights, -diff);
      stops[i].nights -= take;
      diff += take;
    }
  }
  const days = alignDays(trip.days.length >= 2 ? daysFor(trip.days, nights + 1) : trip.days, stops, trip.food);
  const legs = new Set(stops.map((s) => s.nights));
  const count = (text: string) =>
    text.replace(/\b(\d{1,2})([- ])(nights?|days?)\b/gi, (all, n: string, gap: string, word: string) => {
      const real = /^n/i.test(word) ? nights : nights + 1;
      return Number(n) === real || legs.has(Number(n)) ? all : `${real}${gap}${word}`;
    });
  const base = trip.days.length >= 2 || asked ? { ...trip, title: count(trip.title), summary: count(trip.summary), stops } : { ...trip, stops };
  if (!trip.startDate) {
    return { ...base, endDate: null, days: days.map((d) => ({ ...d, date: null })) };
  }
  return {
    ...base,
    endDate: addDays(trip.startDate, nights),
    days: days.map((d) => ({ ...d, date: addDays(trip.startDate as string, d.day - 1) })),
  };
}

/** As many days as the trip has: free days go in, or days come out, before the last one. */
function daysFor(days: TripDay[], want: number): TripDay[] {
  if (days.length === want || want < 2) return days;
  const body = days.slice(0, -1);
  const free = (): TripDay => ({ day: 0, date: null, city: body[body.length - 1].city, title: '', summary: '', activities: [] });
  while (body.length > want - 1) body.pop();
  while (body.length < want - 1) body.push(free());
  return [...body, days[days.length - 1]].map((d, i) => ({ ...d, day: i + 1 }));
}

const cityKey = normPlace;
/**
 * Every day is spent where that night's bed is (Dec 19, 2026: a plan slept
 * in Makkah while its days said Jeddah, with snorkeling in between). The
 * nights say the city; a thing to do or eat in another stop moves to a day
 * there, also off a travel day. A day trip to somewhere else stays.
 */
/**
 * Days in the order they happen (P1, Jan 2 2027). Days are renumbered from
 * their place in the list, so a list the model sent as day 1, 3, 2 showed
 * day 3's sights as day 2. When every day carries its own number, or every
 * day its own date, the list is put in that order first. Anything mixed or
 * repeated keeps the order it came in.
 */
export function inDayOrder<T>(raw: T[]): T[] {
  const rec = (d: unknown) => (d && typeof d === 'object' ? (d as Record<string, unknown>) : {});
  const nums = raw.map((d) => rec(d).day);
  if (nums.every((n) => typeof n === 'number' && Number.isFinite(n)) && new Set(nums).size === nums.length) {
    return raw.map((d, i) => ({ d, k: nums[i] as number })).sort((a, b) => a.k - b.k).map((x) => x.d);
  }
  const dates = raw.map((d) => rec(d).date);
  if (dates.every((x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)) && new Set(dates).size === dates.length) {
    return raw.map((d, i) => ({ d, k: dates[i] as string })).sort((a, b) => a.k.localeCompare(b.k)).map((x) => x.d);
  }
  return raw;
}

const clockMinutes = (time: string): number | null => {
  const m = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i.exec(time.trim());
  if (m) {
    let h = Number(m[1]) % 24;
    if (m[3]) h = (h % 12) + (/pm/i.test(m[3]) ? 12 : 0);
    return h * 60 + Number(m[2]);
  }
  const part = /^(early morning|morning|midday|noon|lunch|afternoon|evening|dinner|night)$/i.exec(time.trim());
  if (!part) return null;
  return { 'early morning': 360, morning: 540, midday: 720, noon: 720, lunch: 750, afternoon: 900, evening: 1080, dinner: 1170, night: 1260 }[part[1].toLowerCase()] ?? null;
};

/**
 * A day's items by their time (P1, Jan 2 2027): "14:00" never shows above
 * "09:00". Items with a time the code can't read keep their own slot, and
 * only the timed ones move among themselves, so nothing jumps to the top.
 */
export function inTimeOrder<T extends { time: string }>(items: T[]): T[] {
  const timed = items.map((a, i) => ({ a, i, m: clockMinutes(a.time) })).filter((x) => x.m !== null);
  const sorted = [...timed].sort((x, y) => (x.m as number) - (y.m as number) || x.i - y.i);
  const out = [...items];
  timed.forEach((slot, n) => {
    out[slot.i] = sorted[n].a;
  });
  return out;
}

export function alignDays(days: TripDay[], stops: TripStop[], food: CityFood[] = []): TripDay[] {
  const beds = stops.filter((s) => s.nights > 0);
  if (days.length < 2 || beds.length < 2) return days;
  const nights = beds.flatMap((s) => Array.from({ length: s.nights }, () => s));
  const bed = days.map((_, i) => nights[i] ?? beds[beds.length - 1]);
  const same = (a: string, b: string) => cityKey(a) === cityKey(b);
  // "Jeddah to Makkah" and "Jeddah Corniche" are days at a stop, not day trips.
  const named = (city: string) => beds.some((s) => ` ${cityKey(city)} `.includes(` ${cityKey(s.city)} `));
  const out = days.map((d, i) => ({ ...d, city: d.city && !named(d.city) ? d.city : bed[i].city, activities: [] as TripActivity[], touched: named(d.city) && !same(d.city, bed[i].city) }));
  days.forEach((d, i) => {
    for (const a of d.activities) {
      const travels = a.kind === 'transport' || a.kind === 'stay';
      const home = travels ? beds.find((s) => same(s.city, d.city))?.city ?? null : stopOf(beds, a, food) ?? beds.find((s) => same(s.city, d.city))?.city ?? null;
      if (!home || same(bed[i].city, home)) {
        out[i].activities.push(a);
        continue;
      }
      // Getting there belongs to the day the bed changes, so it goes from any other.
      if (travels) {
        if (i > 0 && same(bed[i - 1].city, home)) out[i].activities.push(a);
        else out[i].touched = true;
        continue;
      }
      out[i].touched = true;
      const there = bed.map((s, k) => k).filter((k) => same(bed[k].city, home) && k < days.length - 1);
      const to = there.sort((x, y) => out[x].activities.length + days[x].activities.length - out[y].activities.length - days[y].activities.length || x - y)[0];
      if (to !== undefined && out[to].activities.length < 12) {
        out[to].activities.push(a);
        out[to].activities.sort((x, y) => x.time.localeCompare(y.time));
      }
    }
  });
  return out.map(({ touched, ...d }) => (touched ? { ...d, title: d.city, summary: '' } : d));
}

const inCity = (a: string, b: string) => {
  const [x, y] = [cityKey(a), cityKey(b)];
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
};
/** Nights slept in this city, every visit counted; the whole trip when it has one stop. */
export function stayNights(trip: Pick<TripPlan, 'stops'>, city: string | null | undefined): number {
  const beds = trip.stops.filter((s) => s.nights > 0);
  const exact = beds.filter((s) => city && cityKey(s.city) === cityKey(city));
  const at = exact.length ? exact : beds.filter((s) => city && inCity(s.city, city));
  return (at.length ? at : new Set(beds.map((s) => cityKey(s.city))).size === 1 ? beds : []).reduce((n, s) => n + s.nights, 0);
}
export const nightsText = (n: number) => `${n} night${n === 1 ? '' : 's'}`;
/** A stay's facts with the nights this trip really has there; any other count goes. */
export function stayFactsFor(trip: Pick<TripPlan, 'stops'>, city: string | null | undefined, facts: string[] = []): string[] {
  const n = stayNights(trip, city);
  return n ? [nightsText(n), ...facts.filter((f) => !/\bnights?\b/i.test(f))].slice(0, 3) : facts;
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
