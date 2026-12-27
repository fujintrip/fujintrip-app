'use client';
// "Ways to get there" — Rome2rio lesson #1 (Dec 9, 2026). Per
// between-cities leg: the plan's chosen way (priced as an estimate
// range, inside the all-in total) beside the bus counterpart and
// driving, each with its real book/check link and per-source
// commission disclosure. Progressive reveal: one expander inside
// the Flights resource, collapsed by default. Comparison only —
// the plan total does not move (lib/waysToGetThere.ts).
import ModeIcon from '../ModeIcon';
import type { LegWays } from '../../lib/waysToGetThere';
import { WAYS_COMPARISON_NOTE } from '../../lib/waysToGetThere';
import { BOOK_SOURCE_NAMES } from '../../lib/bookLinks';
import Expander from './Expander';

export default function WaysToGetThere({
  legs,
  onOpened,
}: {
  legs: LegWays[];
  onOpened?: (providerName: string) => void;
}) {
  if (!legs.length) return null;
  return (
    <Expander title="Ways to get there" subtitle="Compare train, bus and drive for each leg between cities">
      <p className="f2-ways-note">{WAYS_COMPARISON_NOTE}</p>
      {legs.map((leg) => (
        <div key={leg.id} className="f2-ways-leg">
          <h5>
            {leg.from} → {leg.to}
            {leg.distanceKm ? (
              <span className="f2-ways-distance"> · approx. {leg.distanceKm.toLocaleString()} km straight-line</span>
            ) : null}
          </h5>
          <ul className="f2-ways-list">
            {leg.ways.map((way) => (
              <li key={way.mode} className={`f2-way${way.inPlan ? ' f2-way-inplan' : ''}`}>
                <div className="f2-way-head">
                  <span className="f2-way-label">
                    <ModeIcon mode={way.mode} /> {way.label}
                    {way.badges.includes('best') && <span className="f2-way-badge">Best</span>}
                    {way.badges.includes('cheapest') && <span className="f2-way-badge">Cheapest</span>}
                    {way.inPlan && <span className="f2-way-inplan-tag">In your plan</span>}
                  </span>
                  <span className="f2-way-price">{way.priceText}</span>
                </div>
                <p className="f2-way-meta">
                  {way.operator ? `${way.operator} · ` : ''}
                  {way.durationLabel ?? 'Duration not quoted — check the operator for times'}
                </p>
                <p className="f2-way-note">{way.note}</p>
                {way.action && (
                  <p className="f2-resource-book">
                    <a
                      className="f2-book-link"
                      href={way.action.url}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => onOpened?.(BOOK_SOURCE_NAMES[way.action!.source])}
                    >
                      {way.action.label}
                    </a>
                    <span className="f2-fare-commission"> {way.action.disclosure}</span>
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Expander>
  );
}
