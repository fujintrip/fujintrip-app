'use client';
// Price-alert opt-in toggle — Fujin AI 2.0 (Dec 1, 2026).
// Opt-in only. No cron, no email, no alert without the traveler
// asking. One alert per trip; the baseline is the price the traveler
// first saw. Re-check happens only when the traveler opens My Trips.
// The toggle is disabled while no live Ignav fare exists (no baseline
// to watch against). Turning it off removes the alert.
export default function PriceAlertToggle({
  watching,
  canWatch,
  baseline,
  routeLabel,
  checkedLabel,
  message,
  onToggle,
}: {
  watching: boolean;
  canWatch: boolean;
  baseline?: number | null;
  routeLabel?: string;
  checkedLabel?: string;
  message?: string;
  onToggle: (on: boolean) => void;
}) {
  return (
    <div className="f2-alert-toggle">
      <div className="f2-alert-row">
        <span>Watch this price</span>
        <button
          type="button"
          role="switch"
          aria-checked={watching}
          aria-label="Watch this price for a drop of 20% or more"
          disabled={!canWatch && !watching}
          onClick={() => onToggle(!watching)}
        >
          {watching ? 'On' : 'Off'}
        </button>
      </div>
      <p className="f2-alert-sub">
        {watching && baseline != null
          ? `Watching ${routeLabel ?? 'this trip'} · baseline $${baseline.toLocaleString()}${checkedLabel ? ` · checked ${checkedLabel}` : ''}`
          : canWatch
            ? 'We’ll tell you here if this fare drops 20% or more. No emails unless you ask.'
            : 'Live fares needed to watch a price — check back once fares load.'}
      </p>
      {!canWatch && !watching && <p className="f2-alert-sub">Price alerts work on live Ignav fares — this fare isn’t one, so no alert can be set on it.</p>}
      {message && (
        <p className="f2-alert-msg" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
