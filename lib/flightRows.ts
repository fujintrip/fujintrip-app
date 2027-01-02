// Compact flight rows and the two-step flight flow (P2, Jan 2 2027,
// owner Prompt 2 + click-to-expand spec). Pure logic only: the row
// summary a 64–72px row shows, one group per itinerary across
// providers, and the outbound → return → deals steps. Nothing here
// invents a price or a time:
// - a leg with no time shows no time, never a guessed one;
// - "+1" shows only when the leg's own segment dates say the arrival
//   is on a later day;
// - an outbound row carries the cheapest ROUND-TRIP total that uses
//   it ("Round trip from $X"), never a one-way split of a round trip;
// - a group shows its cheapest bookable deal; the others stay inside
//   the expand, each with its own exact link.
import type { DuffelFareOffer } from './duffel';
import { CITY_IATA } from './duffel';
import type { FlightOption } from './flightOptions';

export type FlightSource = 'Duffel' | 'Ignav' | 'LetsFG' | 'Ignav, two tickets';

export type LegSummary = {
  airline: string;
  carrierCode?: string;
  departTime?: string;
  arriveTime?: string;
  from: string;
  to: string;
  durationMinutes?: number;
  stops: number;
  // The stop airports, as cities where the code is a known city, else
  // the IATA code. Empty when the source gives no segments.
  via: string[];
  // Days after departure the leg lands (1 = "+1"). Undefined when the
  // segment dates are missing: never guessed from clock times, which
  // cross time zones.
  plusDays?: number;
};

const CODE_CITY: Record<string, string> = Object.fromEntries(Object.entries(CITY_IATA).map(([city, code]) => [code, city]));

export function viaLabel(code: string): string {
  return CODE_CITY[code] ?? code;
}

function isoDay(iso?: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return null;
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

/** "9:05 PM" or "21:05" as minutes after midnight; null when unreadable. */
function clockMinutes(clock?: string): number | null {
  const m = (clock ?? '').trim().match(/^(\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (m[3]) {
    const pm = m[3].toUpperCase() === 'PM';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/**
 * The local calendar day of a segment time, as a day number.
 * P2 audit (Jan 2 2027): Duffel gives local times ("2027-02-10T21:05:00"),
 * but Ignav gives UTC ("2027-02-11T02:05:00Z"), so comparing the raw
 * dates put "+1" on the wrong rows. A time with a zone is moved to local
 * time using the local clock time the source also gives; with a zone and
 * no clock time the day is unknown, never guessed.
 */
export function localDay(iso?: string, clock?: string): number | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(iso)) return isoDay(iso);
  if (!/(Z|[+-]\d{2}:?\d{2})$/i.test(iso)) return isoDay(iso);
  const at = Date.parse(iso);
  const local = clockMinutes(clock);
  if (!Number.isFinite(at) || local === null) return null;
  const utc = new Date(at);
  let offset = local - (utc.getUTCHours() * 60 + utc.getUTCMinutes());
  // Real offsets run from UTC-12 to UTC+14.
  if (offset > 14 * 60) offset -= 1440;
  if (offset < -12 * 60) offset += 1440;
  return Math.floor((at + offset * 60000) / 86400000);
}

export function legSummary(leg: DuffelFareOffer): LegSummary {
  const segs = leg.segments ?? [];
  const first = segs[0];
  const last = segs[segs.length - 1];
  const a = localDay(first?.departIso, first?.departTime ?? leg.departTime);
  const b = localDay(last?.arriveIso, last?.arriveTime ?? leg.arriveTime);
  return {
    airline: leg.airline,
    carrierCode: leg.carrierCode ?? first?.carrierCode,
    departTime: leg.departTime ?? first?.departTime,
    arriveTime: leg.arriveTime ?? last?.arriveTime,
    from: first?.from ?? '',
    to: last?.to ?? '',
    durationMinutes: Number.isFinite(leg.durationMinutes ?? NaN) ? leg.durationMinutes : undefined,
    stops: leg.stops,
    via: segs.slice(0, -1).map((s) => viaLabel(s.to)).filter(Boolean),
    plusDays: a !== null && b !== null && b > a ? b - a : undefined,
  };
}

export function durationLabel(min?: number): string {
  if (min === undefined || !Number.isFinite(min)) return '';
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function stopsLabel(l: Pick<LegSummary, 'stops' | 'via'>): string {
  if (l.stops === 0) return 'Nonstop';
  const n = `${l.stops} stop${l.stops > 1 ? 's' : ''}`;
  return l.via.length ? `${n} via ${l.via.join(', ')}` : n;
}

// One line of leg facts: "7h 35m · 1 stop via London".
export function legFactsLine(l: LegSummary): string {
  return [durationLabel(l.durationMinutes), stopsLabel(l)].filter(Boolean).join(' · ');
}

export function optionSource(o: FlightOption): FlightSource {
  switch (o.kind) {
    case 'duffel-pair':
    case 'duffel-oneway':
      return 'Duffel';
    case 'ignav':
      return 'Ignav';
    case 'letsfg':
      return 'LetsFG';
    case 'hacker':
      return 'Ignav, two tickets';
  }
}

// The option's legs split by direction: [outbound, return] for a round
// trip, [one-way] for a one-way. Ignav/LetsFG round trips hold one
// leg per direction.
export function optionDirections(o: FlightOption): DuffelFareOffer[] {
  switch (o.kind) {
    case 'duffel-pair':
      return [o.out, o.back];
    case 'duffel-oneway':
      return [o.offer];
    case 'ignav':
    case 'letsfg':
      return o.itinerary.legs;
    case 'hacker':
      return [o.comparison.out.legs[0], o.comparison.back.legs[0]].filter(Boolean) as DuffelFareOffer[];
  }
}

// How a row's main action works. 'link' opens the exact link the
// option already carries (Duffel checkout, LetsFG booking_url) in a
// new tab. 'deals' means the source gives no direct link (Ignav looks
// its booking links up on request), so the row's action opens the
// row, where the lookup lives.
export type RowAction = { type: 'link'; href: string; label: string } | { type: 'deals'; label: string } | { type: 'none' };

export function isBookable(o: FlightOption, duffelHref?: string): boolean {
  if (o.kind === 'duffel-pair' || o.kind === 'duffel-oneway') return Boolean(duffelHref);
  if (o.kind === 'letsfg') return Boolean(o.itinerary.bookingUrl);
  if (o.kind === 'ignav') return Boolean(o.itinerary.ignavId);
  return Boolean(o.comparison.out.ignavId && o.comparison.back.ignavId);
}

export function rowAction(o: FlightOption, duffelHref?: string): RowAction {
  if (o.kind === 'duffel-pair' || o.kind === 'duffel-oneway') return duffelHref ? { type: 'link', href: duffelHref, label: 'Book it now' } : { type: 'none' };
  if (o.kind === 'letsfg') return o.itinerary.bookingUrl ? { type: 'link', href: o.itinerary.bookingUrl, label: 'Book it now' } : { type: 'none' };
  return isBookable(o) ? { type: 'deals', label: 'See deals' } : { type: 'none' };
}

// A leg's flight identity, without price or provider: the segments'
// carrier + flight number + route + departure when the source gives
// them, else airline + times + stops + duration.
/**
 * One key per flight as the traveller sees it. P2 audit (Jan 2 2027):
 * keying on flight numbers showed the same Air France flight twice
 * (a codeshare number on one copy), and keying on raw segment times
 * never matched Duffel (local) with Ignav (UTC). Now: the route through
 * every stop, the local day and clock time of each departure, the
 * arrival time and the total length. Same route, same times, same
 * day: one row, whatever number the seller printed.
 */
export function legIdentity(l: DuffelFareOffer): string {
  const segs = l.segments ?? [];
  const carrier = (l.carrierCode ?? segs[0]?.carrierCode ?? l.airline).toUpperCase();
  if (segs.length) {
    const path = segs.map((g) => `${g.from}-${g.to}@${localDay(g.departIso, g.departTime) ?? ''}T${clockMinutes(g.departTime) ?? g.departTime ?? ''}`).join('+');
    return `${carrier}|${path}|${clockMinutes(segs[segs.length - 1].arriveTime) ?? ''}|${l.durationMinutes ?? ''}`;
  }
  return `${carrier}|${l.departTime ?? ''}|${l.arriveTime ?? ''}|${l.stops}|${l.durationMinutes ?? ''}`;
}

export function itineraryIdentity(o: FlightOption): string {
  // A two-ticket combo is never the same product as one ticket.
  const prefix = o.kind === 'hacker' ? 'hacker:' : '';
  return prefix + optionDirections(o).map(legIdentity).join('//');
}

export type FlightGroup = {
  key: string;
  lead: FlightOption;
  // Every option for the same flights, cheapest first, lead included.
  deals: FlightOption[];
};

// One group per itinerary across providers (Prompt 2): the same flights
// sold by Duffel, Ignav and LetsFG become one row. The lead is the
// cheapest bookable deal (any deal when none is bookable); the group
// keeps the position of its first option in the sorted list, so the
// active sort still orders the rows.
export function groupFlightOptions(options: FlightOption[], bookable: (o: FlightOption) => boolean = (o) => isBookable(o)): FlightGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, FlightOption[]>();
  for (const o of options) {
    const k = itineraryIdentity(o);
    if (!byKey.has(k)) {
      byKey.set(k, []);
      order.push(k);
    }
    byKey.get(k)!.push(o);
  }
  return order.map((k) => {
    const deals = [...byKey.get(k)!].sort((a, b) => a.total - b.total);
    const lead = deals.find(bookable) ?? deals[0];
    return { key: k, lead, deals };
  });
}

export type LegChoice = {
  key: string;
  leg: DuffelFareOffer;
  // Cheapest round-trip total among the options that use this leg.
  fromTotal: number;
  optionCount: number;
  sources: FlightSource[];
};

function choices(options: FlightOption[], pick: (o: FlightOption) => DuffelFareOffer | undefined): LegChoice[] {
  const order: string[] = [];
  const map = new Map<string, LegChoice>();
  for (const o of options) {
    const leg = pick(o);
    if (!leg) continue;
    const k = legIdentity(leg);
    const c = map.get(k);
    const src = optionSource(o);
    if (!c) {
      order.push(k);
      map.set(k, { key: k, leg, fromTotal: o.total, optionCount: 1, sources: [src] });
    } else {
      c.optionCount += 1;
      if (o.total < c.fromTotal) c.fromTotal = o.total;
      if (!c.sources.includes(src)) c.sources.push(src);
    }
  }
  return order.map((k) => map.get(k)!);
}

// Step 1: one row per distinct outbound flight, each with the cheapest
// round trip that starts with it. Keeps the sorted list's order.
export function outboundChoices(options: FlightOption[]): LegChoice[] {
  return choices(options.filter((o) => optionDirections(o).length >= 2), (o) => optionDirections(o)[0]);
}

// Step 2: the returns that pair with the chosen outbound, each with
// the cheapest round-trip total for that exact pair.
export function returnChoices(options: FlightOption[], outKey: string): LegChoice[] {
  return choices(
    options.filter((o) => {
      const d = optionDirections(o);
      return d.length >= 2 && legIdentity(d[0]) === outKey;
    }),
    (o) => optionDirections(o)[1]
  );
}

// Step 3: every deal for the chosen outbound + return, cheapest first.
export function pairDeals(options: FlightOption[], outKey: string, backKey: string): FlightOption[] {
  return options
    .filter((o) => {
      const d = optionDirections(o);
      return d.length >= 2 && legIdentity(d[0]) === outKey && legIdentity(d[1]) === backKey;
    })
    .sort((a, b) => a.total - b.total);
}
