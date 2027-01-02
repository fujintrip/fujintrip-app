// P0 (Jan 2 2027): the flights page said "Live fare" and "checked just now"
// for fares hours old, while the planner called the same fares "Cached".
// One rule now, everywhere a fare is labelled: live while it was checked in
// the last 30 minutes (LIVE_FOR_MS, the planner's rule), cached after that,
// and every label and footer takes its word from the same timestamp.
// Client-safe.
import { LIVE_FOR_MS } from './priceLabel';

export type FareWord = 'live' | 'cached';

/** 'live' or 'cached' by the fare's check time; null with no usable timestamp. */
export function fareWord(observedAt: string | null | undefined, now = Date.now()): FareWord | null {
  if (!observedAt) return null;
  const at = Date.parse(observedAt);
  if (!Number.isFinite(at)) return null;
  return now - at <= LIVE_FOR_MS ? 'live' : 'cached';
}

/** "Nov 15 9:17 PM EST": the zone is named, since a bare time reads as UTC in one browser and local in another.
 *  P2 (Jan 2 2027): a check from an earlier year carries its year ("Dec 28, 2026 …"), so an old cache never reads as this year's. */
export function checkedStamp(observedAt: string, now = Date.now()): string {
  const d = new Date(observedAt);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  const day = d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
  return `${day} ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`;
}

/** The big label over a seller's fares: "Live · checked …", "Cached · checked …", or no claim at all. */
export function fareFreshnessLabel(seller: string, observedAt: string | null | undefined, now = Date.now()): string {
  const word = fareWord(observedAt, now);
  if (!word) return `Fares from ${seller}`;
  return `${word === 'live' ? 'Live' : 'Cached'} · checked ${checkedStamp(observedAt as string, now)}`;
}

/** The short tag on each fare: "LetsFG · live, checked …" / "LetsFG · cached, checked …" / "LetsFG fare". */
export function fareSourceTag(seller: string, observedAt: string | null | undefined, now = Date.now()): string {
  const word = fareWord(observedAt, now);
  if (!word) return `${seller} fare`;
  return `${seller} · ${word}, checked ${checkedStamp(observedAt as string, now)}`;
}

/** The footer under a seller's fares, in the same word as its tags. `tail` is the seller's own note. */
export function fareFooter(seller: string, observedAt: string | null | undefined, tail: string, now = Date.now()): string {
  const word = fareWord(observedAt, now);
  const lead = word === 'live' ? `Live fares from ${seller}, checked ${checkedStamp(observedAt as string, now)}. Prices can change` : word === 'cached' ? `Cached fares from ${seller}, checked ${checkedStamp(observedAt as string, now)}. They may have changed` : `Fares from ${seller}. Prices can change`;
  return `${lead}; ${tail}`;
}
