'use client';
// Plan summary header with destination reels — Fujin AI 2.0
// (Dec 1, 2026; summary card Dec 9, 2026). Destination photo (verified
// pool only), destination h2, route line, dates, travelers, the ONE
// all-in total from lib/displayTotals, fare label (live fares +
// checked time, or planning estimates), suggested start. The reels
// strip shows FujinTrip's own traveler reels only (verified,
// moderated, destination-matched via the existing ReelsStrip) —
// never destination photos mixed in, never stock. Route average
// shows only when >= 5 verified posts (inside ReelsStrip); below
// that the strip's honest empty state shows.
import { formatCheckedAt } from '../../lib/priceAnchor';
import type { Plan } from '../../lib/planner';
import type { TripCard } from '../../lib/tripCard';
import { SafeImg } from '../FujinChat';
import ReelsStrip from '../ReelsStrip';

export default function PlanHeader({
  plan,
  tripCard,
  choice,
  total,
  photo,
  datesLabel,
  suggestedStartLabel,
  onShareReel,
}: {
  plan: Plan;
  tripCard: TripCard;
  choice: number;
  // The one all-in total (lib/displayTotals) — same number as the
  // tier selector, comparison, sticky bar, Book and booking sheet.
  total: number;
  photo?: string | null;
  datesLabel?: string | null;
  suggestedStartLabel?: string | null;
  onShareReel?: (destination: string) => void;
}) {
  const chosen = plan.options[choice];
  return (
    <div className="f2-plan-head">
      {photo ? (
        <div className="f2-summary-photo">
          <SafeImg src={photo} alt={plan.destination} label={plan.destination} className="f2-summary-photo-img" />
        </div>
      ) : null}
      <h2>{plan.destination}</h2>
      <p className="f2-plan-route">{tripCard.routeLine}</p>
      <p className="f2-plan-meta">
        {datesLabel ? `${datesLabel} · ` : ''}
        {plan.travelers} traveler{plan.travelers > 1 ? 's' : ''}
      </p>
      <p className="f2-plan-total">
        <strong>
          {chosen.name} ${total.toLocaleString()}
        </strong>{' '}
        all-in total for {plan.travelers} traveler{plan.travelers > 1 ? 's' : ''}
      </p>
      <p className="f2-fare-label">
        {tripCard.flight.anchor
          ? `Live fares for your ${chosen.name} option — ${tripCard.flight.anchor.sourceLabel}, checked ${formatCheckedAt(tripCard.flight.anchor.checkedAt)}${tripCard.flight.anchor.status === 'stale' ? ' (last checked — the live re-check failed)' : ''}.${tripCard.flight.anchor.recheckFailed ? ' One source could not be re-checked just now — its last checked price is shown with its time.' : ''}`
          : tripCard.flight.live
            ? 'Live fares — cheapest out and back for this trip.'
            : 'Planning estimates — flight prices are estimates until live fares are fetched. Estimate prices below show as ranges; the total uses the point estimate inside each range.'}
      </p>
      {suggestedStartLabel && <p className="f2-plan-dates">Suggested start: {suggestedStartLabel} — change it any time in the chat.</p>}
      <h3 className="f2-reels-head">Travelers’ reels from {plan.destination}</h3>
      <ReelsStrip destination={plan.destination} onPost={onShareReel ? () => onShareReel(plan.destination) : undefined} />
    </div>
  );
}
