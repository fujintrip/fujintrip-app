// Tap answers for budget, pace and interests (Dec 29, 2026). Each tap sends
// a plain sentence in the traveler's voice, so the planner reads it as said.
export const BUDGETS = [
  ['Budget', 'Budget: keep it cheap'],
  ['Mid-range', 'Budget: mid-range'],
  ['Luxury', 'Budget: luxury'],
] as const;
export const PACES = [
  ['Relaxed', 'Pace: relaxed, one or two things a day'],
  ['Moderate', 'Pace: moderate'],
  ['Packed', 'Pace: packed, see as much as we can'],
] as const;
export const INTERESTS = ['Food', 'History', 'Beaches', 'Nature', 'Museums', 'Art', 'Nightlife', 'Shopping', 'Adventure', 'Kids fun'] as const;

/** What a tap sends: the traveler's own words, so the model reads them as said. */
export function interestsAnswer(picked: string[]): string {
  return `I'm into: ${picked.map((x) => x.toLowerCase()).join(', ')}`;
}
export function budgetAmountAnswer(raw: string): string | null {
  const n = Math.round(Number(raw.replace(/[^0-9.]/g, '')));
  return Number.isFinite(n) && n >= 100 && n <= 1_000_000 ? `Budget: about $${n.toLocaleString('en-US')} for the whole trip` : null;
}

