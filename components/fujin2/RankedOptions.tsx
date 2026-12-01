'use client';
// Ranked options — Cheapest / Best value / Premium — Fujin AI 2.0
// (Dec 1, 2026). Labels are normative (from priceAnchorPromptBlock):
// Cheapest (cheap), Best value (good value, default), Premium (luxury).
// Selecting a tier re-renders the plan header total, the fare cards,
// the comparison table's selected column and the approval gate from the
// same `choice` state — a tier switch never requires re-asking the AI.
// Family parties split per person by age (never total ÷ travelers).
import { passengerTotals, type PlanOption } from '../../lib/planner';
import PriceChip, { type PriceKind } from './PriceChip';

export const TIER_TAGS = ['cheap', 'good value', 'luxury'] as const;

export default function RankedOptions({
  options,
  choice,
  onSelect,
  travelers,
  kids,
  flightKind,
  flightSource,
  flightCheckedAt,
}: {
  options: PlanOption[];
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
      {options.map((o, i) => {
        const perPerson =
          kids && kids.length
            ? passengerTotals(o, travelers, { kids }).people.map((p) => `${p.label} $${p.total.toLocaleString()}`).join(' · ')
            : `≈ $${Math.round(o.total / travelers).toLocaleString()} per person`;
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
