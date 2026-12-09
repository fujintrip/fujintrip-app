'use client';
// Approval gate — Fujin AI 2.0 (Dec 1, 2026). Vayo's pattern: the
// agent proposes, the human says yes. One card inside the booking
// sheet, directly above the book actions, never below them. All
// blocks must be present before booking; when cancellation terms are
// unknown, the block says so rather than being omitted.
//
// Dec 9, 2026: arithmetic reads lib/displayTotals — the one all-in
// total every surface shows. The reality check adds forgotten costs
// to that same total and itemizes them, so it computes from the
// numbers shown. Disclosure is per source (Ignav earns nothing;
// LetsFG unverified, no claim) — the blanket commission line is gone.
import { allInLine } from '../../lib/forgotten';
import { whatsCoveredLines } from '../../lib/whatsCovered';
import { commissionDisclosure } from '../../lib/bookLinks';
import type { DisplayTotals } from '../../lib/displayTotals';
import type { Plan } from '../../lib/planner';
import type { TripCard } from '../../lib/tripCard';

export default function ApprovalGate({
  plan,
  tripCard,
  choice,
  totals,
  flightSource,
}: {
  plan: Plan;
  tripCard: TripCard;
  choice: number;
  totals: DisplayTotals;
  flightSource?: 'ignav' | 'letsfg' | null;
}) {
  const chosen = plan.options[choice];
  const tier = totals.chosen;
  const total = totals.chosenTotal;
  // What's covered — Layla Phase 1 (Dec 1, 2026): per-leg included /
  // not-included, from data on hand only. A leg not in the chosen
  // tier gets no line.
  const covered = whatsCoveredLines({
    flightLive: tripCard.flight.live,
    bags: tripCard.flight.out.bags ?? null,
    hasStays: chosen.hotel > 0,
    hasCar: chosen.car > 0,
    hasActivities: chosen.activities > 0,
  });
  return (
    <div className="f2-approval">
      <h3>Before you book — {chosen.name}</h3>
      <p>
        All-in: flights ${tier.flight.toLocaleString()}
        {tier.serviceFee > 0 ? ` + $${tier.serviceFee.toLocaleString()} service fee` : ' + $0 service fee'} + stays $
        {tier.hotel.toLocaleString()} + car ${tier.car.toLocaleString()} + activities ${tier.activities.toLocaleString()} = $
        {total.toLocaleString()} total. Stays, car and activities are planning estimates; flights are{' '}
        {tripCard.flight.live ? 'the re-checked fares above.' : 'planning estimates.'}
      </p>
      <h4>What’s covered</h4>
      <ul className="f2-covered">
        {covered.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>{allInLine(total, tripCard.forgotten)}</p>
      {tripCard.forgotten.lines.length > 0 && (
        <ul className="f2-covered">
          {tripCard.forgotten.lines.map((l) => (
            <li key={l.id}>
              {l.label}: about ${l.amount.toLocaleString()} — {l.note}
            </li>
          ))}
        </ul>
      )}
      <p>{tripCard.flight.out.cancellation ?? 'Cancellation: terms not provided by this source — check the cancellation and change terms on the provider’s site before booking.'}</p>
      <p>Stays, car and activities — cancellation terms are confirmed at booking; nothing is booked until you confirm it.</p>
      <p>
        {flightSource
          ? commissionDisclosure(flightSource)
          : 'You book and pay each provider on their own site — FujinTrip never takes your payment for these links.'}
      </p>
    </div>
  );
}
