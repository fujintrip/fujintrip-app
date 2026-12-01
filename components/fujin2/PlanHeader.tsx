'use client';
// Plan header with destination reels — Fujin AI 2.0 (Dec 1, 2026).
// Destination h2, route line, chosen-tier total + per-person, fare
// label (live fares + checked time, or planning estimates), suggested
// start. The reels strip shows FujinTrip's own traveler reels only
// (verified, moderated, destination-matched via the existing
// ReelsStrip) — never destination photos mixed in, never stock.
// Route average shows only when >= 5 verified posts (inside
// ReelsStrip); below that the strip's honest empty state shows.
import { formatCheckedAt } from '../../lib/priceAnchor';
import type { Plan } from '../../lib/planner';
import type { TripCard } from '../../lib/tripCard';
import ReelsStrip from '../ReelsStrip';

export default function PlanHeader({
  plan,
  tripCard,
  choice,
  suggestedStartLabel,
  onShareReel,
}: {
  plan: Plan;
  tripCard: TripCard;
  choice: number;
  suggestedStartLabel?: string | null;
  onShareReel?: (destination: string) => void;
}) {
  const chosen = plan.options[choice];
  return (
    <div className="f2-plan-head">
      <h2>{plan.destination}</h2>
      <p className="f2-plan-route">{tripCard.routeLine}</p>
      <p className="f2-plan-total">
        <strong>
          {chosen.name} ${tripCard.total.toLocaleString()}
        </strong>{' '}
        total for {plan.travelers} traveler{plan.travelers > 1 ? 's' : ''}
      </p>
      <p className="f2-fare-label">
        {tripCard.flight.anchor
          ? `Live fares for your ${chosen.name} option — ${tripCard.flight.anchor.sourceLabel}, checked ${formatCheckedAt(tripCard.flight.anchor.checkedAt)}${tripCard.flight.anchor.status === 'stale' ? ' (last checked — the live re-check failed)' : ''}.${tripCard.flight.anchor.recheckFailed ? ' One source could not be re-checked just now — its last checked price is shown with its time.' : ''}`
          : tripCard.flight.live
            ? 'Live fares — cheapest out and back for this trip.'
            : 'Planning estimates — flight prices are estimates until live fares are fetched.'}
      </p>
      {suggestedStartLabel && <p className="f2-plan-dates">Suggested start: {suggestedStartLabel} — change it any time.</p>}
      <h3 className="f2-reels-head">Travelers’ reels from {plan.destination}</h3>
      <ReelsStrip destination={plan.destination} onPost={onShareReel ? () => onShareReel(plan.destination) : undefined} />
    </div>
  );
}
