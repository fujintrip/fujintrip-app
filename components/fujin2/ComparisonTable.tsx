'use client';
// Comparison table — Fujin AI 2.0 (Dec 1, 2026).
// The Hotels.com AI Compare pattern: side-by-side, plain-language
// trade-offs — not a feature matrix with invented checkmarks. The
// table compares only numbers the plan actually computed; a cell with
// no data reads "—", never a guessed figure. On mobile the table
// becomes three stacked cards (CSS) — never a horizontally scrolling
// table. Header cells are buttons: tapping a column selects that tier.
//
// Dec 9, 2026: rows read lib/displayTotals — the one all-in total
// every surface shows. The old "booking separately" savings line
// (13%)" line is REMOVED: it divided the planner total by 0.87, a
// savings claim with no source that matched neither total on the
// plan. No invented savings, ever.
import { displayPerPerson, type DisplayTier } from '../../lib/displayTotals';

export default function ComparisonTable({
  tiers,
  choice,
  onSelect,
  travelers,
  kids,
}: {
  tiers: DisplayTier[];
  choice: number;
  onSelect: (tier: number) => void;
  travelers: number;
  kids?: number[];
}) {
  const perPerson = (o: DisplayTier) =>
    kids && kids.length
      ? displayPerPerson(o, travelers, kids).people.map((p) => `${p.label} $${p.total.toLocaleString()}`).join(' · ')
      : `$${Math.round(o.total / Math.max(1, travelers)).toLocaleString()}`;
  const feeInAnyTier = tiers.some((o) => o.serviceFee > 0);
  const rows: Array<{ label: string; values: string[] }> = [
    { label: 'Total (all-in)', values: tiers.map((o) => `$${o.total.toLocaleString()}`) },
    { label: 'Per person', values: tiers.map(perPerson) },
    {
      label: feeInAnyTier ? 'Flights + fee' : 'Flights',
      values: tiers.map((o) => `$${(o.flight + o.serviceFee).toLocaleString()}`),
    },
    { label: 'Stays', values: tiers.map((o) => `$${o.hotel.toLocaleString()}`) },
    { label: 'Car', values: tiers.map((o) => `$${o.car.toLocaleString()}`) },
    { label: 'Activities', values: tiers.map((o) => `$${o.activities.toLocaleString()}`) },
    { label: 'What changes', values: tiers.map((o) => o.note || '—') },
  ];
  return (
    <div>
      <div className="f2-compare-table" role="table" aria-label="Compare the three plan tiers">
        <div className="f2-compare-head" role="row">
          <span className="f2-compare-label" role="columnheader">
            {' '}
          </span>
          {tiers.map((o, i) => (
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
      <p className="f2-comparison-line">
        Same live fare in every tier when one exists — the tiers differ by stay, car and activities. Stays, car and
        activities are planning estimates until a supplier is live.
      </p>
    </div>
  );
}
