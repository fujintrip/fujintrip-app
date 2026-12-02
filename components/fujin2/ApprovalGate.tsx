'use client';
// Approval gate — Fujin AI 2.0 (Dec 1, 2026). Vayo's pattern: the
// agent proposes, the human says yes. One card, directly above the
// Book action, never below it, never on a separate screen. All four
// blocks must be present before Book is tappable; when cancellation
// terms are unknown, block 2 says so rather than being omitted.
// The arithmetic must add up exactly. The forgotten-costs total
// (food, local transport, bags, resort tax, tips, SIM, insurance)
// sits alongside the plan total — never presented as the whole trip
// cost when the traveller asks what the trip costs.
import { allInLine } from '../../lib/forgotten';
import { whatsCoveredLines } from '../../lib/whatsCovered';
import type { Plan } from '../../lib/planner';
import type { TripCard } from '../../lib/tripCard';

export default function ApprovalGate({ plan, tripCard, choice }: { plan: Plan; tripCard: TripCard; choice: number }) {
  const chosen = plan.options[choice];
  const total = tripCard.total + tripCard.flight.serviceFee;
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
        All-in: flights ${tripCard.flight.total.toLocaleString()}
        {tripCard.flight.serviceFee > 0 ? ` + $${tripCard.flight.serviceFee.toLocaleString()} service fee` : ' + $0 service fee'} + stays $
        {chosen.hotel.toLocaleString()} + car ${chosen.car.toLocaleString()} + activities ${chosen.activities.toLocaleString()} = $
        {total.toLocaleString()} total. Stays, car and activities are planning estimates; flights are{' '}
        {tripCard.flight.live ? 'the re-checked fares above.' : 'planning estimates.'}
      </p>
      <h4>What’s covered</h4>
      <ul className="f2-covered">
        {covered.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p>{allInLine(tripCard.total, tripCard.forgotten)}</p>
      <p>{tripCard.flight.out.cancellation ?? 'Cancellation: terms not provided by this source — check the cancellation and change terms on the provider’s site before booking.'}</p>
      <p>Stays, car and activities — cancellation terms are confirmed at booking; nothing is booked until you confirm it.</p>
      <p>
        {tripCard.flight.out.bookingUrl
          ? 'You book and pay on the provider’s site (link above) — FujinTrip never takes your payment.'
          : 'Booking here saves a booking request — the FujinTrip team follows up. Once it’s marked booked, your plan PDF is free.'}
      </p>
      <p>FujinTrip earns a commission if you book through that link; it costs you nothing extra.</p>
    </div>
  );
}
