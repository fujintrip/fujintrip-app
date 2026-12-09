'use client';
// Ranked options — Cheapest / Best value / Premium — Fujin AI 2.0
// (Dec 1, 2026). Labels are normative (from priceAnchorPromptBlock):
// Cheapest (cheap), Best value (good value, default), Premium (luxury).
// Selecting a tier re-renders the plan header total, the fare cards,
// the comparison table's selected column and the approval gate from the
// same `choice` state — a tier switch never requires re-asking the AI.
// Family parties split per person by age (never total ÷ travelers).
//
// Totals come from lib/displayTotals (Dec 9, 2026): the same one
// all-in total the summary, comparison, sticky bar, Book button and
// booking sheet show — a live fare inside every tier, never the
// planner estimate beside a live headline.
import { perPersonLine, type DisplayTier } from '../../lib/displayTotals';
import PriceChip, { type PriceKind } from './PriceChip';

export const TIER_TAGS = ['cheap', 'good value', 'luxury'] as const;

export default function RankedOptions({
  tiers,
  choice,
  onSelect,
  travelers,
  kids,
  flightKind,
  flightSource,
  flightCheckedAt,
}: {
  tiers: DisplayTier[];
  choice: number;
  onSelect: (tier: number) => void;
  travelers: number;
  kids?: number[];
  flightKind: PriceKind;
  flightSource: string;
  flightCheckedAt?: string | null;
}) {
  return (
    <div className="f2-ranked" role="radiogroup" aria-label="Choose your plan tier">
      {tiers.map((o, i) => {
        const perPerson = perPersonLine(o, travelers, kids);
        return (
          <button
            key={o.name}
            type="button"
            role="radio"
            aria-checked={i === choice}
            className={`f2-ranked-box${i === choice ? ' chosen' : ''}`}
            onClick={() => onSelect(i)}
          >
            <strong>{o.name}</strong>
            {i === 1 && <span className="f2-ranked-tag">Best value</span>}
            <span className="f2-ranked-total">${o.total.toLocaleString()}</span>
            <span className="f2-ranked-per">{perPerson}</span>
            <span className="f2-ranked-note">{o.note}</span>
            <span className="f2-ranked-kind">{TIER_TAGS[i]}</span>
            <PriceChip source={flightSource} kind={flightKind} checkedAt={flightCheckedAt ?? null} />
          </button>
        );
      })}
    </div>
  );
}
