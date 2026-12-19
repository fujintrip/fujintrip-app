// Step-flow guards for the planner (Dec 18, 2026). The model is told
// these rules in the system prompt; the server enforces the ones a
// traveler noticed breaking:
//  - a step that was already decided is never offered again (the
//    Florida run asked about flights three times), unless the traveler
//    asked to change it;
//  - one set of cards per step per reply;
//  - a priced step shows three priced options (Cheapest / Best value /
//    Premium), never a price-less preference question first;
//  - a new destination is a new trip: the old trip's choices don't
//    carry over.
// Pure functions: the route calls them, the tests pin them.
import type { OfferedOptions } from './plannerAgent';
import { normPlace } from './normPlace';
import { hasGround, railProblem } from './railRoutes';
import { MULTI_STEPS, type ChosenItem, type TripPlan } from './tripPlan';

export const PRICED_STEPS = new Set(['arrival', 'flights', 'stay', 'activities', 'cruise', 'food', 'ground']);

/** The traveler asked to change or see more of a step they already decided. */
export function asksToChange(text: string): boolean {
  return /^change my\b/i.test(text.trim()) || /\b(change|add|another|other|different|instead|swap|switch|cheaper|pricier|upgrade|redo|more options|show me more)\b/i.test(text);
}

export type OfferCheck = {
  chosen: ChosenItem[];
  lastUser: string;
  shownSteps: Set<string>; // steps already offered in this reply
  pricedRetries: number; // how often this reply was sent back for prices
  // offer_refs that carry a live USD price in this reply. A ref to a test
  // rate (or to nothing) has no price, so its card would show none.
  liveRefs?: Set<string>;
  // The plan these cards are for: cards for another place wait for its plan.
  trip?: TripPlan | null;
  misplaced?: number; // how often this reply was sent back for that
  railRetries?: number; // how often it was sent back for a missing train
  told?: string; // everything the traveler wrote
  homeRetries?: number; // how often it was sent back for flying home from the wrong city
};

/**
 * The plan and the flight link go home from the city the trip landed in, so
 * flight cards that fly home from a later stop contradict them, unless the
 * traveler asked for that.
 */
export function homeProblem(offered: OfferedOptions, trip: TripPlan | null | undefined, told = ''): string | null {
  const beds = (trip?.stops ?? []).filter((s) => s.nights > 0);
  const first = beds[0];
  if (offered.step !== 'flights' || !first || /open.?jaw|multi.?city|\b(home|back|out|return(ing)?)\s+(from|of)\b/i.test(told)) return null;
  const text = normPlace([offered.question, ...offered.options.flatMap((o) => [o.label, o.detail, ...(o.facts ?? [])])].join(' ; '));
  const other = beds.find((s) => !samePlace(s.city, first.city) && new RegExp(`\\b(home|back|return|returning|returns)( home| flight)? (from|out of) ${normPlace(s.city).replace(/[^\p{L}\p{N} ]/gu, '.')}\\b`, 'u').test(text));
  return other ? `Wrong way home: this plan lands in ${first.city} and flies home from ${first.city}, not ${other.city}. Call offer_options for flights again as round trips to ${first.city}, and tell the traveler the flight home is from ${first.city}.` : null;
}

/** Why these cards must not be shown (sent back to the model), or null. */
export function offerProblem(offered: OfferedOptions, check: OfferCheck): string | null {
  const step = offered.step;
  if (!step || step === 'destination' || step === 'plan') {
    // Cards with no step skip every check below: after a pick, only real steps follow.
    if (!check.trip || !check.chosen.some((c) => c.label === check.lastUser.trim())) return null;
    const open = nextStep(check.chosen, check.trip);
    return open ? `These cards name no planning step. The next step is ${open}: call offer_options with step "${open}".` : 'Every step is decided. Show no more cards; close with one short line.';
  }
  if (check.shownSteps.has(step)) {
    return `The ${step} cards are already on screen in this reply. Don't offer that step again; wait for the traveler's pick.`;
  }
  if (check.trip?.stops.length && !check.misplaced) {
    const named = offered.options.map((o) => normPlace(o.city ?? '')).filter(Boolean);
    const here = [...cities(check.trip), normPlace(check.trip.origin ?? '')].filter(Boolean);
    if (named.length && named.every((n) => !here.some((h) => h.includes(n) || n.includes(h)))) {
      return `Wrong trip: these cards are for ${offered.options.find((o) => o.city)?.city}, but the plan on screen is ${check.trip.stops.map((s) => s.city).join(', ')}. If the traveler asked for the new place, call update_trip for it first; a day trip keeps the overnight city in the city field.`;
    }
  }
  // A stay is decided per stop: cards for a stop without one are welcome.
  const offeredCity = offered.options.find((o) => o.city)?.city;
  const openStay = step === 'stay' && check.trip ? openStays(check.trip, check.chosen) : [];
  if (openStay.length && (!offeredCity || openStay.some((c) => samePlace(c, offeredCity)))) return priceProblem(offered, check);
  const decided = check.chosen.find((c) => c.step === step && (step !== 'stay' || !c.city || !offeredCity || samePlace(c.city, offeredCity))) ?? (step === 'stay' ? check.chosen.find((c) => c.step === step) : undefined);
  // Tapping a card is a pick, even when its label says "another" or "upgrade".
  const tapped = check.chosen.some((c) => c.label === check.lastUser.trim());
  if (decided && (tapped || !asksToChange(check.lastUser))) {
    const what = decided.own ? (decided.label === 'Skipped' ? 'skipped it' : 'is arranging it themselves') : `picked "${decided.label}"`;
    return `The traveler already decided the ${step} step (${what}). Don't offer it again: build that choice into the plan and move on to the next step not yet decided.`;
  }
  return (check.homeRetries ? null : homeProblem(offered, check.trip, check.told)) ?? priceProblem(offered, check);
}

function priceProblem(offered: OfferedOptions, check: OfferCheck): string | null {
  // A real train is always among the ways to get around.
  if (offered.step === 'ground' && check.trip && !check.railRetries) {
    const missing = railProblem(offered.options, check.trip);
    if (missing) return missing;
  }
  if (offered.step && PRICED_STEPS.has(offered.step) && check.pricedRetries < 1) {
    const priced = offered.options.filter((o) => (o.ref ? !check.liveRefs || check.liveRefs.has(o.ref) : typeof o.estUsd === 'number')).length;
    if (priced < 3) {
      return 'Not shown: a priced step needs at least three options with a price — one cheapest, one best, one premium — each with offer_ref (only an id a live search returned in this reply) or est_usd (your planning estimate, whole party). Call offer_options again with three priced options.';
    }
  }
  return null;
}

export { normPlace };

export const samePlace = (a: string, b: string) => {
  const x = normPlace(a);
  const y = normPlace(b);
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
};

/**
 * The places a trip is about: its overnight stops (its days' cities when it
 * has none), never the city it starts from. A travel day listed under "New
 * York" in two plans made Riyadh → Florida look like the same trip, and
 * Florida inherited Saudi Arabia's choices and total (Dec 19, 2026).
 */
function cities(t: TripPlan): Set<string> {
  const home = normPlace(t.origin ?? '');
  const stops = t.stops.map((s) => normPlace(s.city)).filter((c) => c && c !== home);
  return new Set(stops.length ? stops : t.days.map((d) => normPlace(d.city)).filter((c) => c && c !== home));
}

/**
 * Is the new plan a different trip (no city in common with the current
 * one)? Then the current trip's choices, prices and links don't apply.
 */
export function isNewDestination(current: TripPlan | null, next: TripPlan): boolean {
  if (!current) return false;
  const a = cities(current);
  const b = cities(next);
  if (!a.size || !b.size) return false;
  for (const c of b) {
    for (const d of a) if (c === d || c.includes(d) || d.includes(c)) return false;
  }
  return true;
}

const FLOW = ['arrival', 'flights', 'stay', 'activities', 'food'];

/** Overnight stops that have no stay yet, in trip order. */
export function openStays(trip: TripPlan, chosen: ChosenItem[]): string[] {
  const stays = chosen.filter((c) => c.step === 'stay');
  // Skipped without naming a stop: the traveler arranges all of them.
  if (stays.some((c) => c.own && !c.city)) return [];
  // A city the route comes back to is one stay: its nights are booked together.
  const open = trip.stops.filter((s) => s.nights > 0).map((s) => s.city).filter((c, i, all) => all.findIndex((x) => samePlace(x, c)) === i);
  if (open.length <= 1) return stays.length ? [] : open;
  const loose: ChosenItem[] = [];
  for (const c of stays) {
    const i = c.city ? open.findIndex((o) => samePlace(o, c.city as string)) : -1;
    if (i >= 0) open.splice(i, 1);
    else if (!c.city || !trip.stops.some((s) => samePlace(s.city, c.city as string))) loose.push(c);
  }
  return open.slice(loose.length);
}

/** The stop a stay pick is for: the one it names, else the next without one. */
export function stayCity(trip: TripPlan | null, chosen: ChosenItem[], named: string | null): string | null {
  if (!trip?.stops.length) return named;
  return trip.stops.find((s) => named && samePlace(s.city, named))?.city ?? openStays(trip, chosen)[0] ?? named ?? trip.stops[0].city;
}

/**
 * Picks for a stop that is no longer on the trip go with it; the rest stay.
 * Places near a kept stop (a day trip) are kept.
 */
export function pruneChoices(trip: TripPlan, prev: TripPlan | null, chosen: ChosenItem[]): { kept: ChosenItem[]; dropped: ChosenItem[] } {
  const gone = (prev?.stops ?? []).map((s) => s.city).filter((c) => !trip.stops.some((s) => samePlace(s.city, c)));
  if (!gone.length || !trip.stops.length) return { kept: chosen, dropped: [] };
  const lost = (c: ChosenItem) => Boolean(c.city) && (c.step === 'stay' || MULTI_STEPS.has(c.step)) && gone.some((g) => samePlace(g, c.city as string));
  return { kept: chosen.filter((c) => !lost(c)), dropped: chosen.filter(lost) };
}

/** The first step still open, in flow order; null when every step is decided. */
export function nextStep(chosen: ChosenItem[], trip: TripPlan | null): string | null {
  const done = new Set(chosen.map((c) => c.step));
  if (trip && done.has('stay') && openStays(trip, chosen).length) done.delete('stay');
  const flow = trip && hasGround(trip) ? [...FLOW, 'ground'] : FLOW;
  return flow.find((x) => !done.has(x)) ?? null;
}

/** Taps a visitor can make in one conversation without spending a free message. */
export const FREE_TAPS = 20;

/** "Just build it": the traveler wants the whole plan now, without choosing. */
export function wantsBuild(text: string): boolean {
  return /\b(just (build|plan|make|do) (it|the (trip|plan)|my (trip|plan)|everything)|skip (the |all )?(choices|choosing|steps)|do everything|build (me )?(my|the|a) (whole|full|complete) (plan|trip)|pick everything|choose everything)\b/i.test(text) || /^you pick the best value for every step/i.test(text.trim());
}

/**
 * How many of a conversation's messages count toward the free limit (Dec
 * 19, 2026: no sign-up wall before the first plan). Answering a step by
 * tapping a card, Skip or Next is free, up to FREE_TAPS; typed messages
 * count. The route adds an hourly and a daily limit per address on top.
 */
export function countedTurns(userTexts: string[], chosen: ChosenItem[]): number {
  const taps = userTexts.filter((t) => isFlowTap(t, chosen)).length;
  return userTexts.length - Math.min(taps, FREE_TAPS);
}

/** The message is a tap on the flow (a card, Skip, own arrangement, Next) — the next cards must follow. */
export function isFlowTap(text: string, chosen: ChosenItem[]): boolean {
  const t = text.trim();
  return chosen.some((c) => c.label === t) || /^(Just build it\.( .{1,60})?|Skip the .+ step\.|I'll arrange my own .+\.|Change my .+ choice to: .+|Next: show me .+ options\.|Show me other .{1,40} options: .{1,40}\.|(My dates|Travelers|Kids' ages|Flying from): .{1,80})$/.test(t);
}
