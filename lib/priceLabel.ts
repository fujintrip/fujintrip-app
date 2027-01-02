// The words next to a price (Dec 19, 2026): Live, Cached or Estimate, where
// it came from, what it includes and what the source says about
// cancelling. Silence from the source is said as silence.
import { checkedAtLabel, checkedLabel } from './checkedLabel';
import type { ChosenItem } from './tripPlan';

/** A live price older than this is shown as Cached until it is checked again. */
export const LIVE_FOR_MS = 30 * 60 * 1000;

type Priced = { usd: number | null; priceKind: ChosenItem['priceKind']; source: string | null; checkedAt: string | null };
export type PriceTag = 'Live' | 'Cached' | 'Estimate';

export function priceTag(p: Priced, now = Date.now()): PriceTag | null {
  if (p.usd === null || p.priceKind === 'none') return null;
  if (p.priceKind === 'estimate') return 'Estimate';
  const at = p.checkedAt ? Date.parse(p.checkedAt) : NaN;
  return Number.isFinite(at) && now - at <= LIVE_FOR_MS ? 'Live' : 'Cached';
}

/**
 * The tag to show beside a price (review P2 #10, Dec 27 2026): an estimated
 * $0 reads "Free" on its own, never "Free · Estimate".
 */
export function tagShown(tag: PriceTag | null, usd: number | null): PriceTag | null {
  return tag === 'Estimate' && usd === 0 ? null : tag;
}

/** "Live · LetsFG live fares, checked today 10:02" / "Estimate · Fujin AI" */
export function sourceLine(p: Priced, now = Date.now()): string {
  const tag = priceTag(p, now);
  if (!tag) return 'No price yet';
  if (tag === 'Estimate' && p.usd === 0) return 'No entry cost expected, per Fujin AI';
  if (tag === 'Estimate') return p.source && !/estimate/i.test(p.source) ? `Estimate. ${p.source}` : 'Estimate by Fujin AI, not a quote';
  // A cached price says the date and the time it was true, and that it may have changed (P0, Jan 2 2027).
  const when = p.checkedAt ? (tag === 'Cached' ? checkedAtLabel(p.checkedAt, new Date(now)) : checkedLabel(p.checkedAt, new Date(now))) : '';
  return `${tag} price from ${(p.source ?? 'the partner').replace(/ live (fares|rates)$/i, '')}${when ? `, ${when}` : ''}${tag === 'Cached' ? '. It may have changed' : ''}`;
}

export function feesLine(p: Priced): string {
  if (p.usd === null) return '';
  return p.priceKind === 'estimate' ? 'Taxes and fees may be extra' : 'Taxes and fees: not stated by source';
}

/** What the picks cover and what they leave out: shown before the plan. */
/** `legs`: legs between cities with a priced pick, out of all of them (Dec 25: never "travel between places" covered while legs are open). */
export function coverage(chosen: ChosenItem[], nights: number, legs?: { priced: number; of: number }): { covered: string; not: string } {
  const real = chosen.filter((c) => !c.own && c.step !== 'extras');
  const n = (step: string) => real.filter((c) => c.step === step).length;
  const many = (count: number, one: string, more = `${one}s`) => (count ? `${count} ${count === 1 ? one : more}` : '');
  const covered = [
    n('arrival') && 'airport transfer',
    n('flights') && 'flights',
    n('stay') && (nights ? many(nights, 'night') : 'your stay'),
    many(n('activities'), 'activity', 'activities'),
    n('cruise') && 'cruise',
    many(n('food'), 'meal'),
    legs && legs.of ? legs.priced > 0 && (legs.priced === legs.of ? `all ${legs.of} legs between cities` : `${legs.priced} of ${legs.of} legs between cities`) : n('ground') && 'travel between places',
  ].filter(Boolean) as string[];
  const not = [
    legs && legs.of > legs.priced && `${legs.of - legs.priced} leg${legs.of - legs.priced === 1 ? '' : 's'} between cities (not priced yet)`,
    !n('arrival') && 'airport transfer',
    !n('flights') && 'flights',
    !n('stay') && 'stays',
    n('food') ? 'other meals' : 'meals',
    'city transport and tips',
    'checked bags unless the airline says so',
    'travel insurance and visas',
  ].filter(Boolean) as string[];
  const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  return { covered: covered.length ? list(covered) : 'nothing yet', not: list(not) };
}
