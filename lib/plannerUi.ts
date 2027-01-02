// What the planner screen says and shows (Dec 19, 2026): the route line,
// the step dots, "priced for 2 adults + kids 7 & 10", what a change did to
// the plan, and which one action the trip bar offers. Pure functions, so
// the page, the trip card and the tests agree.
import { CATEGORY_NAMES } from './categoryNames';
import { BOOK_SOURCE_NAMES, type BookSource } from './bookLinks';
import type { ResolvedOption } from './choices';
import { nextStep, openStays } from './offerGuard';
import { openDays } from './dayPlan';
import { hasGround } from './railRoutes';
import { CABIN_LABEL, chosenTotal, tripNights, type ChosenItem, type TripPlan } from './tripPlan';
import { legPick, planTotal, tripLegs, validatePlan } from './tripLogic';

export type StepKey = 'arrival' | 'flights' | 'stay' | 'activities' | 'cruise' | 'food' | 'ground' | 'extras';
// The step dots follow the flow: Flights, Stay, Transfer, Days
// (review #7, Dec 27 2026).
export const STEP_SHORT: Record<StepKey, string> = {
  flights: 'Flights',
  stay: 'Stay',
  arrival: CATEGORY_NAMES.taxis.short,
  activities: 'Days',
  cruise: 'Cruise',
  food: 'Eat',
  ground: 'Ground',
  extras: 'Extras',
};
const STEP_ORDER = Object.keys(STEP_SHORT) as StepKey[];

/** The steps this trip really has: ground only with two or more stops or a train onwards, cruise only once offered. */
export function tripSteps(trip: TripPlan | null, chosen: ChosenItem[], offered: string | null = null): StepKey[] {
  const seen = new Set([...chosen.map((c) => c.step), offered]);
  return STEP_ORDER.filter((k) => {
    if (k === 'cruise' || k === 'extras') return seen.has(k);
    // Doing and eating are one step, filled day by day.
    if (k === 'food') return !trip?.days.length;
    if (k === 'ground') return seen.has('ground') || hasGround(trip);
    return true;
  });
}

const list = (xs: (string | number)[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} & ${xs[xs.length - 1]}`);

/** Steps decided out of the steps this trip has: the same count everywhere. Extras are not a step to finish. */
export function stepCount(trip: TripPlan | null, chosen: ChosenItem[], current: string | null = null): { done: number; of: number } {
  const steps = tripSteps(trip, chosen, current).filter((k) => k !== 'extras');
  const done = doneSteps(trip, chosen);
  return { done: steps.filter((k) => k !== current && done.has(k)).length, of: steps.length };
}
/** Steps with nothing left to decide: every stop has its stay, every day its picks. */
export function doneSteps(trip: TripPlan | null, chosen: ChosenItem[]): Set<string> {
  const done = new Set(chosen.map((c) => c.step));
  if (trip && openStays(trip, chosen).length) done.delete('stay');
  if (trip?.days.length) done[openDays(trip, chosen).length ? 'delete' : 'add']('activities');
  // Ground is done only when every leg between cities has its own pick (Dec 25: no bundled "ground" price).
  if (trip && trip.stops.length > 1 && tripLegs(trip).some((l) => l.kind === 'between' && !legPick(l, chosen, trip))) done.delete('ground');
  // Flights can't be chosen for real without a departure city.
  if (trip && !trip.origin) done.delete('flights');
  return done;
}

/** "Draft — needs departure and dates" until the plan has both and every required leg is priced; null when ready. */
export function planStatus(trip: TripPlan | null, chosen: ChosenItem[]): string | null {
  if (!trip) return null;
  return validatePlan(trip, chosen).draftReason;
}

/** "2 adults + kids 7 & 10" — ages shown once they are known. */
export function partyLine(t: Pick<TripPlan, 'adults' | 'children' | 'childAges'>): string {
  const adults = `${t.adults} adult${t.adults === 1 ? '' : 's'}`;
  if (!t.children) return adults;
  const ages = t.childAges ?? [];
  if (ages.length === t.children) return `${adults} + ${ages.length === 1 ? 'kid' : 'kids'} ${list(ages)}`;
  return `${adults} + ${t.children} ${t.children === 1 ? 'kid' : 'kids'}`;
}
/** What the traveler told the planner, in one line: "Likes food & history · Must-see Sagrada Família · Skip crowds · Business class". */
export function toldLine(t: Pick<TripPlan, 'interests' | 'mustSee' | 'avoid' | 'accessibility' | 'occasion' | 'rooms' | 'cabin'>): string {
  return [
    t.occasion ? `For ${t.occasion}` : '',
    t.interests?.length ? `Likes ${list(t.interests)}` : '',
    t.mustSee?.length ? `Must-see ${list(t.mustSee)}` : '',
    t.avoid?.length ? `Skip ${list(t.avoid)}` : '',
    t.accessibility ? `Access: ${t.accessibility}` : '',
    t.rooms ?? '',
    t.cabin ? `${CABIN_LABEL[t.cabin]} class` : '',
  ].filter(Boolean).join(' · ');
}
export const partySize = (t: Pick<TripPlan, 'adults' | 'children'>) => Math.max(1, t.adults + t.children);

/** "New York → Lisbon → Porto" */
export function routeLine(t: TripPlan): string {
  const cities = t.stops.length ? t.stops.map((s) => s.city) : [...new Set(t.days.map((d) => d.city).filter(Boolean))];
  return [t.origin, ...cities].filter(Boolean).join(' → ');
}

/** "May 10–14, 2027" / "May 30 – Jun 3, 2027" / "Dates flexible": always with the year (Dec 25). */
export function dateLine(t: Pick<TripPlan, 'startDate' | 'endDate'>): string {
  if (!t.startDate) return 'Dates flexible';
  const d = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const md = (x: Date) => x.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const a = d(t.startDate);
  const y = (x: Date) => x.getUTCFullYear();
  if (!t.endDate || t.endDate === t.startDate) return `${md(a)}, ${y(a)}`;
  const b = d(t.endDate);
  if (y(a) !== y(b)) return `${md(a)}, ${y(a)} – ${md(b)}, ${y(b)}`;
  return a.getUTCMonth() === b.getUTCMonth() ? `${md(a)}–${b.getUTCDate()}, ${y(a)}` : `${md(a)} – ${md(b)}, ${y(a)}`;
}

export type Glance = { label: string; value: string }[];
/** Four facts, never more. */
export function atAGlance(t: TripPlan, chosen: ChosenItem[]): Glance {
  const { done, of } = stepCount(t, chosen);
  const nights = tripNights(t);
  const total = planTotal(t, chosen).totalUsd;
  const days = t.days.length || nights + 1;
  return [
    { label: 'Length', value: `${days} day${days === 1 ? '' : 's'} · ${nights} night${nights === 1 ? '' : 's'}` },
    { label: t.stops.length === 1 ? 'Stop' : 'Stops', value: String(t.stops.length || 1) },
    // Never "everything chosen" on a plan with no departure or dates (Dec 25).
    planStatus(t, chosen)?.startsWith('Draft — needs') ? { label: 'Status', value: (planStatus(t, chosen) as string).replace('Draft — ', 'Draft: ') } : { label: 'Chosen', value: `${done}/${of}` },
    { label: 'Total so far', value: total > 0 ? `$${total.toLocaleString('en-US')}` : '—' },
  ];
}

/** The one action the trip bar offers right now. */
export function tripAction(trip: TripPlan | null, chosen: ChosenItem[], openedBooking: boolean, canDownload: boolean): 'plan' | 'book' | 'pdf' {
  if (!trip || !chosen.length || nextStep(chosen, trip) !== null) return 'plan';
  return openedBooking && canDownload ? 'pdf' : 'book';
}

/** "You pick": the Best value card, with the reason in one line. */
export function bestPick(resolved: ResolvedOption[]): { pick: ResolvedOption; why: string } | null {
  if (!resolved.length) return null;
  const best = resolved.find((r) => r.option.tier === 'best');
  const cheapest = resolved.find((r) => r.usd !== null) ?? null;
  if (best && cheapest && best !== cheapest && best.usd !== null && cheapest.usd !== null) {
    return { pick: best, why: `the middle option, $${(best.usd - cheapest.usd).toLocaleString('en-US')} more than the cheapest` };
  }
  if (cheapest) return { pick: cheapest, why: 'the lowest price here' };
  return { pick: resolved[0], why: 'the first of these; none has a price yet' };
}

/** What the source itself says about the fare or rate. Silence is said as silence. */
export function termsOf(r: ResolvedOption): string {
  if (r.stay) return r.stay.refundable === true ? 'Free cancellation' : r.stay.refundable === false ? 'Non-refundable' : 'Cancellation: not provided by source';
  if (r.activity) return r.activity.freeCancellation ? 'Free cancellation' : 'Cancellation: not provided by source';
  if (r.flight) return 'Bags and changes: not provided by source';
  return '';
}

const STEP_WORD: Record<string, string> = { arrival: 'transfer', flights: 'flights', stay: 'stay', activities: 'activities', cruise: 'cruise', food: 'food', ground: 'ground transport', extras: 'extras' };

/**
 * One line on what a change did: "New dates. Flights and stay need a fresh
 * price; food kept." Null when nothing the traveler picked is affected.
 */
export function changeNote(prev: TripPlan | null, next: TripPlan, chosen: ChosenItem[]): { text: string; reprice: string[] } | null {
  if (!prev) return null;
  const picked = chosen.filter((c) => !c.own);
  if (!picked.length) return null;
  const dates = prev.startDate !== next.startDate || prev.endDate !== next.endDate;
  const party = prev.adults !== next.adults || prev.children !== next.children;
  const origin = Boolean(prev.origin) && prev.origin !== next.origin;
  if (!dates && !party && !origin) return null;
  const hit = (c: ChosenItem) => (party ? true : dates ? ['flights', 'stay', 'cruise'].includes(c.step) : c.step === 'flights');
  const reprice = picked.filter(hit).map((c) => c.step);
  const kept = picked.filter((c) => !hit(c)).map((c) => c.step);
  const what = [dates && 'dates', party && 'travelers', origin && 'start city'].filter(Boolean) as string[];
  const words = (xs: string[]) => list([...new Set(xs)].map((x) => STEP_WORD[x] ?? x));
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const parts = [`New ${list(what)}`];
  if (reprice.length) parts.push(`${cap(words(reprice))} may cost more or less now`);
  if (kept.length) parts.push(`${cap(words(kept))} kept`);
  return { text: `${parts.join('. ')}.`, reprice: [...new Set(reprice)] };
}

/** What swapping or adding one pick did, in the traveler's words. */
export function pickNote(before: ChosenItem[], after: ChosenItem[], item: ChosenItem, adding: boolean): string {
  const diff = chosenTotal(after).totalUsd - chosenTotal(before).totalUsd;
  const what = STEP_WORD[item.step] ?? item.step;
  const lead = item.own ? `You'll sort out the ${what} yourself.` : adding ? `Added ${item.label}.` : `Changed your ${what} to ${item.label}.`;
  const money = diff === 0 ? 'Same total.' : `$${Math.abs(diff).toLocaleString('en-US')} ${diff > 0 ? 'more' : 'less'}.`;
  const rest = after.filter((c) => !c.own && c.step !== item.step).map((c) => c.step);
  return `${lead} ${money}${rest.length ? ' Everything else is kept.' : ''}`;
}

/** Over a budget the traveler named: said with the amount. Null when it fits. */
export function overBudget(trip: TripPlan | null, chosen: ChosenItem[]): string | null {
  if (!trip?.budgetUsd) return null;
  const over = planTotal(trip, chosen).totalUsd - trip.budgetUsd;
  return over > 0 ? `$${over.toLocaleString('en-US')} over your $${trip.budgetUsd.toLocaleString('en-US')} budget` : null;
}

const HOSTS: [RegExp, BookSource][] = [
  [/letsfg/, 'letsfg'],
  [/viator\./, 'viator'],
  [/tiqets\./, 'tiqets'],
  [/getyourguide\./, 'getyourguide'],
  [/klook\./, 'klook'],
  [/expedia\./, 'expedia'],
  [/booking\.com/, 'booking'],
  [/cruisebound\./, 'cruisebound'],
  [/omio\./, 'omio'],
  [/discovercars\./, 'discovercars'],
  [/aviasales/, 'aviasales'],
  [/welcomepickups/, 'welcomepickups'],
];
/** The partner a saved book link opens ("Book on Expedia"), or null when unclear. */
export function providerOf(url: string | null | undefined): string | null {
  if (!url) return null;
  let text = url.toLowerCase();
  try {
    text = decodeURIComponent(text);
  } catch {
    /* keep as is */
  }
  const hit = HOSTS.find(([re]) => re.test(text));
  return hit ? BOOK_SOURCE_NAMES[hit[1]] : null;
}

/** Searches have a real wait; each says so in plain words. */
export function waitLine(status: string | undefined): string | null {
  if (!status) return null;
  if (/flight/i.test(status)) return 'Checking live flights… usually about 30 seconds';
  if (/hotel|activit|tours/i.test(status)) return `${status} usually a few seconds`;
  return status;
}
