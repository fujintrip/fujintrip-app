// Flight price calendar (Dec 21, 2026): the cheapest cached fare per
// departure day for one month, coloured low / typical / high the way
// Google Flights and Skyscanner colour their calendars.
//
// Sources, both CACHED, never live quotes:
// - Aviasales via the Travelpayouts Data API (prices_for_dates, the
//   endpoint lib/booking.ts already uses, checked against the docs Nov
//   12, 2026): cheapest one-way tickets Aviasales users found in the
//   last 48h, cache kept up to 7 days. WayAway is Travelpayouts' own
//   booking site and reads the same Aviasales cache, so there is no
//   separate WayAway feed to call.
// - Ignav: only searches already in this server's cache (a traveler
//   searched that exact day in the last few minutes). The calendar
//   never starts an Ignav search — Ignav is billed per request.
//
// Honesty rules: a day with no cached fare stays blank ("no cached
// price"), never filled in from its neighbours. Every price carries its
// source and check date. Colours compare a day only with the other
// cached days of the same month — they say "cheaper than the rest of
// this month", not "a good deal". Fewer than 3 priced days → no
// colours at all, because a 2-price ranking says nothing.
//
// One-way prices per traveler: a round trip is two calendars (out and
// back), like Skyscanner's, so no ticket's return leg is guessed.

import { fetchCachedFares } from './booking';
import { cachedIgnavOneWayDays } from './ignav';

export type FareBand = 'low' | 'typical' | 'high';

export type FareCalendarDay = {
  date: string; // YYYY-MM-DD
  price: number; // one-way, per traveler
  currency: string;
  source: 'aviasales' | 'ignav';
  airline?: string;
  stops?: number;
  checkedAt: string; // YYYY-MM-DD (Aviasales) or ISO time (Ignav)
  band?: FareBand;
};

export type FareCalendar = {
  available: boolean;
  configured: boolean;
  originIata: string;
  destIata: string;
  month: string; // YYYY-MM
  days: FareCalendarDay[];
  checkedAt: string;
  label: string;
  reason?: 'not-configured' | 'bad-input' | 'no-cached-fare' | 'lookup-failed';
};

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const IATA_RE = /^[A-Z]{3}$/;

// Terciles of this month's cached prices. Ties sit in the lower band,
// so a month where most days cost the same reads mostly green, not red.
export function bandDays(days: FareCalendarDay[]): FareCalendarDay[] {
  if (days.length < 3) return days.map(({ band: _b, ...d }) => d);
  const sorted = days.map((d) => d.price).sort((a, b) => a - b);
  const n = sorted.length;
  const lowMax = sorted[Math.ceil(n / 3) - 1];
  const typicalMax = sorted[Math.ceil((2 * n) / 3) - 1];
  // All one price → nothing is cheap or dear.
  if (sorted[0] === sorted[sorted.length - 1]) return days.map((d) => ({ ...d, band: 'typical' as const }));
  return days.map((d) => ({
    ...d,
    band: d.price <= lowMax ? 'low' : d.price <= typicalMax ? 'typical' : 'high',
  }));
}

// Cheapest per day, Ignav winning a tie (it is minutes old, the
// Aviasales cache up to 7 days).
export function mergeDays(aviasales: FareCalendarDay[], ignav: FareCalendarDay[]): FareCalendarDay[] {
  const byDay = new Map<string, FareCalendarDay>();
  for (const d of aviasales) {
    const prev = byDay.get(d.date);
    if (!prev || d.price < prev.price) byDay.set(d.date, d);
  }
  for (const d of ignav) {
    const prev = byDay.get(d.date);
    if (!prev || d.price <= prev.price) byDay.set(d.date, d);
  }
  return [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function fareCalendarLabel(checkedAt: string, hasIgnav: boolean): string {
  return `Cached prices, checked ${checkedAt}: cheapest one-way fare per traveler that Aviasales users found in the last 48 hours (cache kept up to 7 days)${
    hasIgnav ? ', plus Ignav fares searched on this site in the last few minutes' : ''
  }. Not live quotes: pick a day to search real fares.`;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; result: Omit<FareCalendar, 'days'> & { aviasales: FareCalendarDay[] } }>();

// Tests only.
export function __clearFareCalendarCache(): void {
  cache.clear();
}

export async function fetchFareCalendar(opts: {
  originIata: string;
  destIata: string;
  month: string;
}): Promise<FareCalendar> {
  const originIata = opts.originIata.toUpperCase();
  const destIata = opts.destIata.toUpperCase();
  const month = opts.month;
  const checkedAt = new Date().toISOString().slice(0, 10);
  const configured = Boolean(process.env.TRAVELPAYOUTS_TOKEN);
  const base = { configured, originIata, destIata, month, checkedAt };

  if (!IATA_RE.test(originIata) || !IATA_RE.test(destIata) || !MONTH_RE.test(month) || originIata === destIata) {
    return { ...base, available: false, days: [], label: 'The price calendar needs two different airports and a month.', reason: 'bad-input' };
  }

  // Ignav's cache is read on every call (it only lives 10 minutes);
  // the Aviasales month is cached here for 6 hours.
  const ignavDays: FareCalendarDay[] = cachedIgnavOneWayDays(originIata, destIata, month).map((d) => ({
    date: d.date,
    price: Math.round(d.partyTotal / d.travelers),
    currency: d.currency || 'USD',
    source: 'ignav',
    checkedAt: d.observedAt || checkedAt,
  }));

  const key = `${originIata}|${destIata}|${month}`;
  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at >= CACHE_TTL_MS) {
    hit = undefined;
    if (configured) {
      const res = await fetchCachedFares({
        origin: originIata,
        destination: destIata,
        month,
        oneWay: true,
        currency: 'USD',
        limit: 1000,
      });
      const checked = res.checkedAt || checkedAt;
      const aviasales: FareCalendarDay[] = res.fares
        .filter((f) => typeof f.departDate === 'string' && f.departDate.slice(0, 7) === month)
        .map((f) => ({
          date: (f.departDate as string).slice(0, 10),
          price: f.price,
          currency: f.currency || 'USD',
          source: 'aviasales' as const,
          ...(f.airline ? { airline: f.airline } : {}),
          ...(typeof f.stops === 'number' ? { stops: f.stops } : {}),
          checkedAt: checked,
        }));
      const entry = {
        ...base,
        checkedAt: checked,
        available: res.ok,
        label: res.ok ? '' : res.label,
        ...(res.ok ? {} : { reason: 'lookup-failed' as const }),
        aviasales,
      };
      // A failed lookup is never cached — the next open tries again.
      if (res.ok) cache.set(key, { at: Date.now(), result: entry });
      hit = { at: Date.now(), result: entry };
    }
  }

  const aviasales = hit?.result.aviasales ?? [];
  const days = bandDays(mergeDays(aviasales, ignavDays));
  const checked = hit?.result.checkedAt ?? checkedAt;
  if (days.length) {
    return { ...base, checkedAt: checked, available: true, days, label: fareCalendarLabel(checked, ignavDays.length > 0) };
  }
  if (!configured) {
    return { ...base, available: false, days: [], label: 'Cached fare calendar is not switched on here yet. Nothing is invented in the meantime.', reason: 'not-configured' };
  }
  if (hit && hit.result.reason === 'lookup-failed') {
    return { ...base, checkedAt: checked, available: false, days: [], label: hit.result.label, reason: 'lookup-failed' };
  }
  return {
    ...base,
    checkedAt: checked,
    available: false,
    days: [],
    label: `No cached fares for ${originIata} → ${destIata} in this month (checked ${checked}). You can still search any day.`,
    reason: 'no-cached-fare',
  };
}
