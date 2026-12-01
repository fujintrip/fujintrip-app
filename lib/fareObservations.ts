// Device-local fare observations — Fujin AI 2.0 (Dec 1, 2026).
//
// FujinTrip starts recording every fare it observes so the deal check
// can become a true 30-day low over time. There is NO server record:
// no endpoint, no database, no cron. The log lives in localStorage
// under `fujintrip-fare-observations` on this device only.
//
// Hard rules:
// - Test fares are NEVER recorded (Duffel test mode, planner
//   estimates) — they would poison the history.
// - A "30-day low" may be shown ONLY when the log holds >= 3
//   observations for the exact trip, spanning >= 2 distinct calendar
//   dates, all within the last 30 days. Until then the badge shows the
//   same-day comparison and says the history is not there yet.

import type { PriceAnchor } from './priceAnchor';

export const FARE_OBSERVATIONS_KEY = 'fujintrip-fare-observations';
export const MAX_FARE_OBSERVATIONS = 500;
export const FARE_OBSERVATION_RETENTION_DAYS = 35;
export const MIN_OBSERVATIONS_FOR_30_DAY_LOW = 3;
export const MIN_DATES_FOR_30_DAY_LOW = 2;

export type FareObservation = {
  routeKey: string; // e.g. 'jfk|lhr' — origin + '|' + dest, lowercased
  origin: string; // as in the anchor (city or IATA)
  destCity: string; // anchor.destCity
  departDate: string; // 'YYYY-MM-DD'
  returnDate: string; // 'YYYY-MM-DD'
  travelers: number;
  source: 'ignav' | 'letsfg' | 'duffel'; // Duffel recorded ONLY when mode === 'live'
  total: number; // party total in USD
  observedAt: string; // ISO — the source's observedAt, NOT the time of writing
  status: 'live' | 'stale';
};

export function isFareObservation(value: unknown): value is FareObservation {
  if (!value || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.routeKey === 'string' &&
    o.routeKey.length > 0 &&
    typeof o.origin === 'string' &&
    typeof o.destCity === 'string' &&
    o.destCity.length > 0 &&
    typeof o.departDate === 'string' &&
    typeof o.returnDate === 'string' &&
    typeof o.travelers === 'number' &&
    Number.isInteger(o.travelers) &&
    o.travelers >= 1 &&
    (o.source === 'ignav' || o.source === 'letsfg' || o.source === 'duffel') &&
    typeof o.total === 'number' &&
    Number.isFinite(o.total) &&
    o.total > 0 &&
    typeof o.observedAt === 'string' &&
    !Number.isNaN(Date.parse(o.observedAt)) &&
    (o.status === 'live' || o.status === 'stale')
  );
}

export function parseFareObservations(value: unknown): FareObservation[] {
  if (!Array.isArray(value)) return [];
  return (value as unknown[]).filter(isFareObservation);
}

function dayKey(iso: string): string {
  return iso.slice(0, 10);
}

// Append one observation per usable anchored source. Dedupe: the same
// total for the same trip + source on the same calendar day (UTC date
// of observedAt) is not a new observation.
export function appendFareObservations(log: FareObservation[], anchor: PriceAnchor): FareObservation[] {
  const routeKey = `${anchor.origin}|${anchor.destCity}`.toLowerCase();
  const next = [...log];
  for (const s of anchor.sources) {
    if (s.status !== 'live' && s.status !== 'stale') continue;
    // Duffel test fares are never recorded.
    if (s.source === 'duffel' && s.mode !== 'live') continue;
    let total: number | null = null;
    if (s.source === 'duffel') {
      const out = s.out[0]?.price;
      const back = s.back[0]?.price;
      if (typeof out === 'number' && typeof back === 'number') {
        // Cheapest out + cheapest back (the anchor's offers are the
        // cheapest per direction).
        const cheapestOut = Math.min(...s.out.map((o) => o.price));
        const cheapestBack = Math.min(...s.back.map((o) => o.price));
        total = cheapestOut + cheapestBack;
      }
    } else if (s.itinerary && typeof s.itinerary.price === 'number' && s.itinerary.price > 0) {
      total = s.itinerary.price;
    }
    if (total === null || total <= 0 || !s.observedAt) continue;
    const obs: FareObservation = {
      routeKey,
      origin: anchor.origin,
      destCity: anchor.destCity,
      departDate: anchor.departDate,
      returnDate: anchor.returnDate,
      travelers: anchor.travelers,
      source: s.source,
      total,
      observedAt: s.observedAt,
      status: s.status,
    };
    const dupe = next.some(
      (o) =>
        o.routeKey === obs.routeKey &&
        o.departDate === obs.departDate &&
        o.returnDate === obs.returnDate &&
        o.travelers === obs.travelers &&
        o.source === obs.source &&
        o.total === obs.total &&
        dayKey(o.observedAt) === dayKey(obs.observedAt),
    );
    if (!dupe) next.push(obs);
  }
  return pruneFareObservations(next);
}

// Cap 500 entries, pruned to the last 35 days on every write.
export function pruneFareObservations(log: FareObservation[], now = new Date()): FareObservation[] {
  const cutoff = now.getTime() - FARE_OBSERVATION_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const kept = log.filter((o) => Date.parse(o.observedAt) >= cutoff);
  return kept.slice(-MAX_FARE_OBSERVATIONS);
}

export type ThirtyDayLow = { low: number; date: string; count: number };

// The 30-day-low gate: >= 3 observations for the exact trip, spanning
// >= 2 distinct calendar dates, all within the last 30 days. Returns
// null until the gate is met — the caller then shows the same-day
// comparison only.
export function thirtyDayLow(
  log: FareObservation[],
  trip: { routeKey: string; departDate: string; returnDate: string; travelers: number },
  now = new Date(),
): ThirtyDayLow | null {
  const cutoff = now.getTime() - 30 * 24 * 60 * 60 * 1000;
  const matches = log.filter(
    (o) =>
      o.routeKey === trip.routeKey.toLowerCase() &&
      o.departDate === trip.departDate &&
      o.returnDate === trip.returnDate &&
      o.travelers === trip.travelers &&
      Date.parse(o.observedAt) >= cutoff,
  );
  if (matches.length < MIN_OBSERVATIONS_FOR_30_DAY_LOW) return null;
  const dates = new Set(matches.map((o) => dayKey(o.observedAt)));
  if (dates.size < MIN_DATES_FOR_30_DAY_LOW) return null;
  const cheapest = matches.reduce((a, b) => (b.total < a.total ? b : a));
  return { low: cheapest.total, date: dayKey(cheapest.observedAt), count: matches.length };
}

export function thirtyDayLowLine(low: ThirtyDayLow): string {
  return `Lowest price we've seen for this trip in the last 30 days: $${low.low.toLocaleString()} on ${low.date} (from ${low.count} checks on this device).`;
}
