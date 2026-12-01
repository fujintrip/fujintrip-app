'use client';
// One stay leg — Fujin AI 2.0 (Dec 1, 2026).
// Until a hotel supplier is live, stays are planning estimates — the
// card reads as an estimate, never as a named bookable hotel. No
// rating, review count or hotel name may appear without a supplier
// source. The complaints slot is always rendered, even when empty.
import type { TripLeg } from '../../lib/tripCard';
import PriceChip from './PriceChip';
import ComplaintsSlot from './ComplaintsSlot';

export default function StayCard({ leg }: { leg: TripLeg }) {
  return (
    <div className="f2-stay-card">
      <div className="f2-stay-head">
        <h4>Stay in {leg.city}</h4>
        <span className="f2-stay-price">${leg.price.toLocaleString()}</span>
      </div>
      <PriceChip source="Planning estimate" kind="estimate" checkedAt={null} />
      <p className="f2-stay-detail">{leg.detail}</p>
      <p className="f2-stay-terms">
        {leg.terms ?? 'Cancellation terms are confirmed at booking; nothing is booked until you confirm it.'}
      </p>
      {leg.feeWarning && <p className="f2-stay-fee">{leg.feeWarning}</p>}
      <p className="f2-stay-note">Planning estimate — real named stays with ratings arrive with a hotel supplier. Nothing is booked until you confirm it.</p>
      <ComplaintsSlot kind="stay" city={leg.city} />
    </div>
  );
}
