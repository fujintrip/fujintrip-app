// Month-grid helpers for the flight price calendar (client-safe: no
// server imports).

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// Monday-first grid cells for a month: null for the leading blanks.
export function monthCells(month: string): (string | null)[] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay(); // 0 = Sun
  const lead = (first + 6) % 7;
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= len; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  return cells;
}

// ── Booking-bar fare calendar (owner request, Dec 25 2026) ──────────
// The calendar opens from the flight date fields. These pure helpers
// keep its honesty rules testable.

type DayLike = { date: string; price: number; band?: 'low' | 'typical' | 'high' };

// The colour band for a day, as a class: green 'low', yellow
// 'typical', red 'high'. A day with no cached fare gets no colour at
// all ('no-price'); a priced day the server did not band (fewer than
// three cached days) is 'band-none' — price shown, no colour claim.
export function dayBandClass(d: DayLike | undefined): 'band-low' | 'band-typical' | 'band-high' | 'band-none' | 'no-price' {
  if (!d) return 'no-price';
  return d.band ? `band-${d.band}` : 'band-none';
}

// The cheapest pickable day in view (ties: the earliest). Only real
// cached prices count; a disabled day (past, before the departure)
// is never "Cheapest".
export function cheapestDay<T extends DayLike>(days: T[], isDisabled: (date: string) => boolean = () => false): T | null {
  let best: T | null = null;
  for (const d of days) {
    if (isDisabled(d.date) || !(d.price > 0)) continue;
    if (!best || d.price < best.price || (d.price === best.price && d.date < best.date)) best = d;
  }
  return best;
}

// The key one calendar fetch answers. Prices are shown only when the
// data's key equals the key being viewed, so a new route or month
// never shows the previous route's prices, even for a moment.
export function fareCalendarKey(p: { from: string; to: string; fromIata?: string; toIata?: string; month: string }): string {
  return [p.from.trim().toLowerCase(), p.to.trim().toLowerCase(), p.fromIata || '', p.toIata || '', p.month].join('|');
}

export function daysForView<T>(loaded: { key: string; days: T[] } | null, viewKey: string): T[] {
  return loaded && loaded.key === viewKey ? loaded.days : [];
}

// The honest note under the calendar when cached fares exist.
export function cachedFaresNote(checkedAt: string): string {
  return `Cached minimum fares, checked ${checkedAt} — confirm live price on booking site.`;
}

export const FARE_LEGEND = 'Green = cheaper · Red = pricier';
