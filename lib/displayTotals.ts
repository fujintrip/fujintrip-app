// One plan, ONE all-in total — chat column rebuild (Dec 9, 2026).
//
// The live traveler test found five different totals on one plan:
// the headline swapped in the live fare, the tier cards / comparison
// / Book button kept the planner estimate, the savings line divided
// by 0.87, and the reality check added forgotten costs to a fourth
// number. This module is the single source every surface reads:
// summary card, tier selector, comparison, sticky bar, Book button
// and booking sheet all render displayTotals() numbers, so they can
// never disagree again.
//
// Rules:
//  - The flight number is the trip card's flight total — the live
//    re-checked fare when one exists, the planner estimate when not.
//    A live fare does not change with the tier, so every tier carries
//    the SAME flight number; tiers differ by stay / car / activities.
//  - With no live fare, each tier keeps its own planner flight
//    estimate (the card's flight total IS the chosen tier's estimate
//    in that case, so the chosen tier still matches the card).
//  - The service fee rides inside the total exactly once: $0 on
//    referral fares (Ignav/LetsFG), the tiered fee otherwise — the
//    same fee the trip card computed.
//  - Chosen tier total === flights + fee + stays + car + activities
//    === tripCard.total + serviceFee (the approval-gate arithmetic).
import { passengerTotals, serviceFee, type Plan, type PlanOption } from './planner';
import type { TripCard } from './tripCard';

export type DisplayTier = {
  name: string;
  note: string;
  flight: number; // the one flight number for this tier
  serviceFee: number;
  hotel: number;
  car: number;
  activities: number;
  total: number; // flight + serviceFee + hotel + car + activities
};

export type DisplayTotals = {
  tiers: DisplayTier[];
  flightTotal: number; // tripCard.flight.total — THE flight number
  serviceFee: number; // tripCard.flight.serviceFee
  flightLive: boolean;
  chosen: DisplayTier;
  chosenTotal: number;
};

export function displayTotals(plan: Plan, tripCard: TripCard, choice: number): DisplayTotals {
  const flightTotal = tripCard.flight.total;
  const fee = tripCard.flight.serviceFee;
  const flightLive = tripCard.flight.live;
  const tiers = plan.options.map((o) => {
    // Live fare: one fare for the route, same in every tier, fee as
    // the card computed it ($0 referral / tiered Duffel). Estimate:
    // each tier's own planner flight + its own tiered fee.
    const flight = flightLive ? flightTotal : o.flight;
    const tierFee = flightLive ? fee : serviceFee(o.flight);
    return {
      name: o.name,
      note: o.note,
      flight,
      serviceFee: tierFee,
      hotel: o.hotel,
      car: o.car,
      activities: o.activities,
      total: flight + tierFee + o.hotel + o.car + o.activities,
    };
  });
  const idx = Math.min(2, Math.max(0, choice));
  return {
    tiers,
    flightTotal,
    serviceFee: fee,
    flightLive,
    chosen: tiers[idx],
    chosenTotal: tiers[idx].total,
  };
}

// Per-person split of a display tier. Family parties split by age
// (child fares on the flight leg, other legs per traveler) via the
// planner's passengerTotals on a synthetic option carrying the
// display numbers — the parts always sum to the tier total shown.
export function displayPerPerson(
  tier: DisplayTier,
  travelers: number,
  kids?: number[]
): { people: Array<{ label: string; total: number }>; total: number } {
  const synthetic: PlanOption = {
    name: tier.name,
    total: tier.total,
    flight: tier.flight + tier.serviceFee,
    hotel: tier.hotel,
    car: tier.car,
    activities: tier.activities,
    note: tier.note,
  };
  return passengerTotals(synthetic, travelers, { kids: kids ?? [] });
}

export function perPersonLine(tier: DisplayTier, travelers: number, kids?: number[]): string {
  if (kids && kids.length) {
    return displayPerPerson(tier, travelers, kids)
      .people.map((p) => `${p.label} $${p.total.toLocaleString()}`)
      .join(' · ');
  }
  return `≈ $${Math.round(tier.total / Math.max(1, travelers)).toLocaleString()} per person`;
}
