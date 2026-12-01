'use client';
// "Checked at" + source chip — Fujin AI 2.0 (Dec 1, 2026).
// EVERY price in the new chat carries this chip. No exceptions.
// A price with no source renders no price — the chip is not optional.
import { formatCheckedAt } from '../../lib/priceAnchor';
import { kindLabel, type PriceKind } from '../../lib/priceLabels';

export type { PriceKind } from '../../lib/priceLabels';

export type PricedLine = {
  amount: number; // party total in USD unless labelled otherwise
  currency: 'USD';
  priceKind: PriceKind;
  source: 'Ignav' | 'LetsFG' | 'Duffel' | 'Hotelbeds' | 'FujinTrip planner' | 'Skyscanner';
  sourceLabel: string; // e.g. 'Ignav · live fare', 'Planning estimate'
  observedAt: string | null; // ISO, or null when never observed
  checkedLabel: string; // rendered text — see checkedText()
};

export default function PriceChip({ source, kind, checkedAt }: { source: string; kind: PriceKind; checkedAt?: string | null }) {
  const label = kindLabel(kind);
  const time = kind === 'estimate' ? null : formatCheckedAt(checkedAt ?? null);
  return (
    <span className={`f2-price-chip f2-price-chip-${kind}`}>
      {source} · {label}
      {time ? ` · Checked ${time}` : ''}
    </span>
  );
}
