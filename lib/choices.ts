// What a choice card resolves to (Dec 18, 2026): the live offer behind it
// (a LetsFG fare or a live hotel rate, by the id Fujin AI passed), or the
// AI's planning estimate, or no price. Sandbox / test rates never price a
// choice, and non-USD amounts are never shown as dollars.
import type { ActivitiesResult, ActivityCard, FlightCard, FlightsResult, OfferedOption, StayCard, StaysResult } from './plannerAgent';

/** What a card resolves to: the live offer behind it, or the AI's estimate. */
export type ResolvedOption = {
  option: OfferedOption;
  flight: FlightCard | null;
  flightsSource: FlightsResult | null;
  stay: StayCard | null;
  staysSource: StaysResult | null;
  activity: ActivityCard | null;
  activitiesSource: ActivitiesResult | null;
  usd: number | null;
  priceKind: 'live' | 'estimate' | 'none';
  source: string | null;
  checkedAt: string | null;
};

export function resolveOption(
  o: OfferedOption,
  flights: FlightsResult | null,
  stays: Record<string, StaysResult>,
  activities: Record<string, ActivitiesResult> = {}
): ResolvedOption {
  const base: ResolvedOption = { option: o, flight: null, flightsSource: null, stay: null, staysSource: null, activity: null, activitiesSource: null, usd: null, priceKind: 'none', source: null, checkedAt: null };
  if (o.ref?.startsWith('f') && flights?.live) {
    const f = flights.offers.find((x) => x.id === o.ref);
    if (f && f.currency === 'USD') return { ...base, flight: f, flightsSource: flights, usd: f.price, priceKind: 'live', source: flights.source, checkedAt: flights.checkedAt ?? null };
  }
  if (o.ref?.startsWith('h')) {
    const results = o.city && stays[o.city] ? [stays[o.city]] : Object.values(stays);
    for (const r of results) {
      const h = r.stays.find((x) => x.id === o.ref);
      // Sandbox / test rates never price a choice.
      if (h && r.live && h.currency === 'USD') return { ...base, stay: h, staysSource: r, usd: h.total, priceKind: 'live', source: r.source, checkedAt: r.checkedAt ?? null };
    }
  }
  if (o.ref?.startsWith('a')) {
    const results = o.city && activities[o.city] ? [activities[o.city]] : Object.values(activities);
    for (const r of results) {
      const a = r.live ? r.activities.find((x) => x.id === o.ref) : undefined;
      if (!a) continue;
      // Viator's from-price is per person: × the party, labelled as such.
      const usd = a.fromPriceUsd !== null ? Math.round(a.fromPriceUsd * r.travelers) : null;
      return {
        ...base,
        activity: a,
        activitiesSource: r,
        usd,
        priceKind: usd !== null ? 'live' : 'none',
        source: usd !== null ? `Viator from-price × ${r.travelers}` : 'Viator',
        checkedAt: r.checkedAt ?? null,
      };
    }
  }
  if (typeof o.estUsd === 'number') return { ...base, usd: o.estUsd, priceKind: 'estimate', source: 'Fujin AI estimate' };
  return base;
}

