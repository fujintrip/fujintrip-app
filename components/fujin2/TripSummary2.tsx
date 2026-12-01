'use client';
// Trip Summary card + confirm card — Fujin AI 2.0 (Dec 1, 2026).
// Same four tappable rows as the old chat (rows fill the input and
// send — they do not open a form). Dates rule (load-bearing): the
// summary shows month + length, never an invented exact date. The
// confirm card appears as soon as a destination is known, not only
// when every slot is filled. Building from here uses the same
// defaults the summary shows, so the built plan can never disagree
// with its own summary.
import { SafeImg } from '../FujinChat';

export default function TripSummary2({
  destination,
  photo,
  route,
  dates,
  travelers,
  from,
  missingSlots,
  confirmVisible,
  onRow,
  onBuild,
  onChangeSomething,
}: {
  destination: string;
  photo: string | null;
  route: string;
  dates: string;
  travelers: string;
  from: string;
  missingSlots: string[];
  confirmVisible: boolean;
  onRow: (message: string) => void;
  onBuild: () => void;
  onChangeSomething: () => void;
}) {
  return (
    <div>
      <div className="f2-summary-card">
        {photo ? (
          <div className="f2-summary-photo">
            <SafeImg src={photo} alt={destination} label={destination} className="f2-summary-photo-img" />
          </div>
        ) : null}
        <h2>{destination}</h2>
        <div className="f2-summary-rows">
          <button type="button" className="f2-summary-line" onClick={() => onRow('I want to change the route')} title="Tap to change the route">
            <span className="f2-summary-key">Route</span>
            <span className="f2-summary-val">{route || 'Not set yet'}</span>
          </button>
          <button type="button" className="f2-summary-line" onClick={() => onRow('I want to change the dates')} title="Tap to change the dates">
            <span className="f2-summary-key">Dates</span>
            <span className="f2-summary-val">{dates}</span>
          </button>
          <button type="button" className="f2-summary-line" onClick={() => onRow('I want to change the party size')} title="Tap to change the party size">
            <span className="f2-summary-key">Travelers</span>
            <span className="f2-summary-val">{travelers}</span>
          </button>
          <button type="button" className="f2-summary-line" onClick={() => onRow('I want to change where I fly from')} title="Tap to change the departure city">
            <span className="f2-summary-key">From</span>
            <span className="f2-summary-val">{from}</span>
          </button>
        </div>
        {missingSlots.length > 0 && <p className="f2-summary-missing">Still need: {missingSlots.join(', ')}.</p>}
      </div>
      {confirmVisible && (
        <div className="f2-confirm-card">
          <h3>Does this look right?</h3>
          <p>
            {route} · {dates} · {travelers} · from {from}
          </p>
          <div className="f2-confirm-actions">
            <button type="button" className="primary" onClick={onBuild}>
              Looks right — build my plan
            </button>
            <button type="button" className="ghost" onClick={onChangeSomething}>
              Change something
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
