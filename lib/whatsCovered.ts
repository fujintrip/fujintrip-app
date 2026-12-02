// "What's covered" — Layla Phase 1 (Dec 1, 2026). The per-leg
// included / not-included lines in the approval gate, built from data
// on hand only. Nothing here is a term: bags are "not included" only
// when no source quoted one, stays/car/activities are planning
// estimates whose terms are confirmed at booking, and a leg that is
// not in the chosen tier gets no line at all.
export function whatsCoveredLines(input: {
  flightLive: boolean;
  bags?: string | null;
  hasStays: boolean;
  hasCar: boolean;
  hasActivities: boolean;
}): string[] {
  const lines: string[] = [
    `Flights — fare included as shown${input.flightLive ? '' : ' (planning estimate)'}; ${input.bags ? `bags: ${input.bags}` : 'checked bags not included — no source quoted one'}.`,
  ];
  if (input.hasStays) lines.push('Stays — planning estimate; cancellation terms confirmed at booking.');
  if (input.hasCar) lines.push('Car — planning estimate; terms confirmed at booking.');
  if (input.hasActivities) lines.push('Activities — planning estimate; terms confirmed at booking.');
  return lines;
}
