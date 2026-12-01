// Price labelling — Fujin AI 2.0 (Dec 1, 2026).
// Every price in the new chat carries a source + kind + checked time.
// These pure helpers are what <PriceChip> renders, kept in lib so the
// test suite can assert the exact strings without importing .tsx.
//
// Rules: a price with no sourceLabel and no checkedLabel must not
// render. A missing/invalid time renders 'time not recorded' — never
// a faked time. Planner estimates never show a time (observedAt is
// null for them).

import { formatCheckedAt } from './priceAnchor';

export type PriceKind = 'live' | 'cached' | 'estimate' | 'test' | 'stale';

export function kindLabel(kind: PriceKind): string {
  switch (kind) {
    case 'live':
      return 'live fare';
    case 'cached':
      return 'cached fare';
    case 'estimate':
      return 'planning estimate';
    case 'test':
      return 'test fare';
    case 'stale':
      return 'last checked — the live re-check failed';
    default:
      return 'planning estimate';
  }
}

export function checkedText(kind: PriceKind, checkedAt: string | null | undefined): string {
  if (kind === 'estimate') return 'Planning estimate — not a live quote.';
  const time = formatCheckedAt(checkedAt ?? null);
  if (kind === 'stale') return `Last checked ${time} — the live re-check failed.`;
  if (kind === 'test') return `Checked ${time} — test data, not a live quote and not bookable.`;
  return `Checked ${time}`;
}

export function priceChipText(source: string, kind: PriceKind, checkedAt: string | null | undefined): string {
  const label = kindLabel(kind);
  if (kind === 'estimate') return `${source} · ${label}`;
  return `${source} · ${label} · Checked ${formatCheckedAt(checkedAt ?? null)}`;
}
