'use client';
// Comparison table — Fujin AI 2.0 (Dec 1, 2026).
// The Hotels.com AI Compare pattern: side-by-side, plain-language
// trade-offs — not a feature matrix with invented checkmarks. The
// table compares only numbers the plan actually computed; a cell with
// no data reads "—", never a guessed figure. On mobile the table
// becomes three stacked cards (CSS) — never a horizontally scrolling
// table. Header cells are buttons: tapping a column selects that tier.
import { passengerTotals, type Plan } from '../../lib/planner';

export type ComparisonValue = { separate: { total: number }; save: number; savePercent: number } | null;

export default function ComparisonTable({
  plan,
  choice,
  onSelect,
  comparison,
  kids,
}: {
  plan: Plan;
  choice: number;
  onSelect: (tier: number) => void;
  comparison: ComparisonValue;
  kids?: number[];
}) {
  const perPerson = (o: Plan['options'][number]) =>
    kids && kids.length
      ? passengerTotals(o, plan.travelers, { kids }).people.map((p) => `${p.label} $${p.total.toLocaleString()}`).join(' · ')
      : `$${Math.round(o.total / plan.travelers).toLocaleString()}`;
  const rows: Array<{ label: string; values: string[] }> = [
    { label: 'Total', values: plan.options.map((o) => `$${o.total.toLocaleString()}`) },
    { label: 'Per person', values: plan.options.map(perPerson) },
    { label: 'Flights', values: plan.options.map((o) => `$${o.flight.toLocaleString()}`) },
    { label: 'Stays', values: plan.options.map((o) => `$${o.hotel.toLocaleString()}`) },
    { label: 'Car', values: plan.options.map((o) => `$${o.car.toLocaleString()}`) },
    { label: 'Activities', values: plan.options.map((o) => `$${o.activities.toLocaleString()}`) },
    { label: 'What changes', values: plan.options.map((o) => o.note || '—') },
  ];
  return (
    <div>
      <div className="f2-compare-table" role="table" aria-label="Compare the three plan tiers">
        <div className="f2-compare-head" role="row">
          <span className="f2-compare-label" role="columnheader">
            {' '}
          </span>
          {plan.options.map((o, i) => (
            <button
              key={o.name}
              type="button"
              role="columnheader"
              className={`f2-compare-colhead${i === choice ? ' chosen' : ''}`}
              aria-pressed={i === choice}
              onClick={() => onSelect(i)}
            >
              {o.name}
              {i === 1 && <span className="f2-ranked-tag">Best value</span>}
            </button>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.label} className="f2-compare-row" role="row">
            <span className="f2-compare-label" role="rowheader">
              {r.label}
            </span>
            {r.values.map((v, i) => (
              <span key={i} className={`f2-compare-cell${i === choice ? ' chosen' : ''}`} role="cell">
                {v}
              </span>
            ))}
          </div>
        ))}
      </div>
      {comparison && (
        <p className="f2-comparison-line">
          Booking each part separately would cost ${comparison.separate.total.toLocaleString()} — this plan saves you $
          {comparison.save.toLocaleString()} ({comparison.savePercent}%).
        </p>
      )}
    </div>
  );
}
