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
import type { ChosenItem, TripPlan } from './tripPlan';

export const PRICED_STEPS = new Set(['arrival', 'flights', 'stay', 'activities', 'cruise', 'food', 'ground']);

/** The traveler asked to change or see more of a step they already decided. */
export function asksToChange(text: string): boolean {
  return /^change my\b/i.test(text.trim()) || /\b(change|another|other|different|instead|swap|switch|cheaper|pricier|upgrade|redo|more options|show me more)\b/i.test(text);
}

export type OfferCheck = {
  chosen: ChosenItem[];
  lastUser: string;
  shownSteps: Set<string>; // steps already offered in this reply
  pricedRetries: number; // how often this reply was sent back for prices
  // offer_refs that carry a live USD price in this reply. A ref to a test
  // rate (or to nothing) has no price, so its card would show none.
  liveRefs?: Set<string>;
};

/** Why these cards must not be shown (sent back to the model), or null. */
export function offerProblem(offered: OfferedOptions, check: OfferCheck): string | null {
  const step = offered.step;
  if (!step || step === 'destination' || step === 'plan') return null;
  if (check.shownSteps.has(step)) {
    return `The ${step} cards are already on screen in this reply. Don't offer that step again; wait for the traveler's pick.`;
  }
  const decided = check.chosen.find((c) => c.step === step);
  // Tapping a card is a pick, even when its label says "another" or "upgrade".
  const tapped = check.chosen.some((c) => c.label === check.lastUser.trim());
  if (decided && (tapped || !asksToChange(check.lastUser))) {
    const what = decided.own ? (decided.label === 'Skipped' ? 'skipped it' : 'is arranging it themselves') : `picked "${decided.label}"`;
    return `The traveler already decided the ${step} step (${what}). Don't offer it again: build that choice into the plan and move on to the next step not yet decided.`;
  }
  if (PRICED_STEPS.has(step) && check.pricedRetries < 1) {
    const priced = offered.options.filter((o) => (o.ref ? !check.liveRefs || check.liveRefs.has(o.ref) : typeof o.estUsd === 'number')).length;
    if (priced < 3) {
      return 'Not shown: a priced step needs at least three options with a price — one cheapest, one best, one premium — each with offer_ref (only an id a live search returned in this reply) or est_usd (your planning estimate, whole party). Call offer_options again with three priced options.';
    }
  }
  return null;
}

export const normPlace = (c: string) =>
  c
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function cities(t: TripPlan): Set<string> {
  const list = [...t.stops.map((s) => s.city), ...t.days.map((d) => d.city)].map(normPlace).filter(Boolean);
  return new Set(list);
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

/** The first step still open, in flow order; null when every step is decided. */
export function nextStep(chosen: ChosenItem[], trip: TripPlan | null): string | null {
  const done = new Set(chosen.map((c) => c.step));
  const flow = trip && trip.stops.length > 1 ? [...FLOW, 'ground'] : FLOW;
  return flow.find((x) => !done.has(x)) ?? null;
}

/** Taps a visitor can make in one conversation without spending a free message. */
export const FREE_TAPS = 14;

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
  return chosen.some((c) => c.label === t) || /^(Skip the .+ step\.|I'll arrange my own .+\.|Change my .+ choice to: .+|Next: show me .+ options\.|Show me other .{1,40} options: .{1,40}\.|(My dates|Travelers|Kids' ages|Flying from): .{1,80})$/.test(t);
}
