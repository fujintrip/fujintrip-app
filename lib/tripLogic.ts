// The planner's own reasoning, checked in code (owner, Dec 25 2026: "plan
// is not good as brain, prices not right, logic not wise"). Pure functions
// the planner page, the plan view, the PDF and the tests share:
//
//  - optimizeOrder: cities in geographic order, least backtracking.
//  - legMode: how each leg is travelled. Owner rule: a train under 4 h
//    wins; 4–6 h compare door to door; over 6 h fly unless the traveller
//    chose a scenic or overnight train; no rail link → fly (or drive when
//    short).
//  - tripLegs: one leg per travel day. Multi-city trips are open-jaw by
//    default — fly into the first city, home from the last — never a
//    return to the start unless the traveller asks for it.
//  - paceCheck: 6 cities in 15 nights is fast; offer dropping a city or
//    adding nights, with the time it saves.
//  - validatePlan: the sanity check before a plan is shown. A missing
//    departure city or dates makes the plan a Draft, never "everything
//    chosen"; unpriced required legs, a return contradiction, nights that
//    don't add up, stays priced below the sourced floor are all caught.
import { stayFloor, roomsFor, STAY_FLOOR_SOURCE } from './stayFloors';
import { normPlace } from './normPlace';
import { chosenTotal, type ChosenItem, type TripPlan, type TripStop } from './tripPlan';
import { priceTag } from './priceLabel';

export type LatLng = { lat: number; lng: number };

/** Great-circle distance in km. */
export function km(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const pathKm = (stops: LatLng[]) => stops.slice(1).reduce((sum, s, i) => sum + km(stops[i], s), 0);
const located = (s: Partial<LatLng>) => Number.isFinite(s.lat) && Number.isFinite(s.lng) && !(s.lat === 0 && s.lng === 0);

/**
 * Geographic order with the first city fixed (where the traveller lands):
 * nearest neighbour, then 2-opt on the open path. Returns the original
 * order untouched when it is already as short (within 2%), or when a stop
 * has no coordinates.
 */
export function optimizeOrder<T extends LatLng>(stops: T[]): { order: T[]; km: number; originalKm: number; changed: boolean } {
  const originalKm = pathKm(stops);
  if (stops.length < 3 || !stops.every(located)) return { order: stops, km: originalKm, originalKm, changed: false };
  const rest = stops.slice(1);
  const order: T[] = [stops[0]];
  while (rest.length) {
    const last = order[order.length - 1];
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (km(last, rest[i]) < km(last, rest[best])) best = i;
    order.push(rest.splice(best, 1)[0]);
  }
  let improved = true;
  while (improved) {
    improved = false;
    for (let i = 1; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const next = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (pathKm(next) + 1e-6 < pathKm(order)) {
          order.splice(0, order.length, ...next);
          improved = true;
        }
      }
    }
  }
  const newKm = pathKm(order);
  if (newKm >= originalKm * 0.98) return { order: stops, km: originalKm, originalKm, changed: false };
  return { order, km: newKm, originalKm, changed: true };
}

// Fastest scheduled train between city pairs, in hours, as the operators
// publish them (Renfe, SNCF, Trenitalia/Italo, CP, Eurostar, DB, ÖBB,
// ČD, Brightline). Approximate: the leg card says "about" and links the operator for
// the traveller's date. `direct: false` marks pairs with no through train
// worth taking (Lisbon–Madrid: the Lusitania night train stopped in 2020).
type RailTime = { a: string; b: string; hours: number; direct: boolean };
export const RAIL_TIMES: readonly RailTime[] = [
  { a: 'Madrid', b: 'Barcelona', hours: 2.5, direct: true },
  { a: 'Barcelona', b: 'Paris', hours: 6.6, direct: true },
  { a: 'Lisbon', b: 'Madrid', hours: 10, direct: false },
  { a: 'Lisbon', b: 'Porto', hours: 2.8, direct: true },
  { a: 'Madrid', b: 'Seville', hours: 2.5, direct: true },
  { a: 'Madrid', b: 'Valencia', hours: 1.7, direct: true },
  { a: 'Madrid', b: 'Malaga', hours: 2.6, direct: true },
  { a: 'Madrid', b: 'Granada', hours: 3.3, direct: true },
  { a: 'Barcelona', b: 'Valencia', hours: 3.0, direct: true },
  { a: 'Paris', b: 'London', hours: 2.3, direct: true },
  { a: 'Paris', b: 'Brussels', hours: 1.4, direct: true },
  { a: 'Paris', b: 'Amsterdam', hours: 3.3, direct: true },
  { a: 'Paris', b: 'Lyon', hours: 2.0, direct: true },
  { a: 'Paris', b: 'Marseille', hours: 3.2, direct: true },
  { a: 'Paris', b: 'Nice', hours: 5.8, direct: true },
  { a: 'Paris', b: 'Bordeaux', hours: 2.1, direct: true },
  { a: 'Paris', b: 'Strasbourg', hours: 1.8, direct: true },
  { a: 'Paris', b: 'Milan', hours: 7.2, direct: true },
  { a: 'Paris', b: 'Rome', hours: 11, direct: false },
  { a: 'Brussels', b: 'Amsterdam', hours: 1.9, direct: true },
  { a: 'London', b: 'Brussels', hours: 2.0, direct: true },
  { a: 'London', b: 'Amsterdam', hours: 3.9, direct: true },
  { a: 'London', b: 'Edinburgh', hours: 4.4, direct: true },
  { a: 'Rome', b: 'Florence', hours: 1.5, direct: true },
  { a: 'Rome', b: 'Naples', hours: 1.2, direct: true },
  { a: 'Rome', b: 'Venice', hours: 3.8, direct: true },
  { a: 'Rome', b: 'Milan', hours: 3.0, direct: true },
  { a: 'Florence', b: 'Venice', hours: 2.1, direct: true },
  { a: 'Florence', b: 'Milan', hours: 1.9, direct: true },
  { a: 'Florence', b: 'Pisa', hours: 1.0, direct: true },
  { a: 'Milan', b: 'Venice', hours: 2.2, direct: true },
  { a: 'Milan', b: 'Zurich', hours: 3.3, direct: true },
  { a: 'Amsterdam', b: 'Berlin', hours: 6.2, direct: true },
  { a: 'Berlin', b: 'Prague', hours: 4.3, direct: true },
  { a: 'Berlin', b: 'Munich', hours: 4.0, direct: true },
  { a: 'Prague', b: 'Vienna', hours: 4.0, direct: true },
  { a: 'Vienna', b: 'Budapest', hours: 2.6, direct: true },
  { a: 'Vienna', b: 'Salzburg', hours: 2.4, direct: true },
  { a: 'Munich', b: 'Vienna', hours: 4.0, direct: true },
  { a: 'Munich', b: 'Salzburg', hours: 1.5, direct: true },
  { a: 'Zurich', b: 'Geneva', hours: 2.7, direct: true },
  // Brightline, Orlando (MCO) – Miami: about 3.5 h.
  { a: 'Orlando', b: 'Miami', hours: 3.5, direct: true },
  // Haramain High Speed Railway (sar.hhr.sa): Jeddah – Makkah about 35 min,
  // Jeddah – Madinah about 1 h 55, Makkah – Madinah about 2 h 20.
  { a: 'Jeddah', b: 'Makkah', hours: 0.6, direct: true },
  { a: 'Jeddah', b: 'Madinah', hours: 1.9, direct: true },
  { a: 'Makkah', b: 'Madinah', hours: 2.3, direct: true },
];
const RAIL_ALIASES: Record<string, string> = { lisboa: 'lisbon', roma: 'rome', firenze: 'florence', venezia: 'venice', milano: 'milan', napoli: 'naples', sevilla: 'seville', wien: 'vienna', praha: 'prague', munchen: 'munich', athina: 'athens', mecca: 'makkah', medina: 'madinah' };
const railKey = (c: string) => {
  const n = normPlace(c);
  return RAIL_ALIASES[n] ?? n;
};
export function railTime(from: string, to: string): RailTime | null {
  const a = railKey(from);
  const b = railKey(to);
  return RAIL_TIMES.find((r) => (railKey(r.a) === a && railKey(r.b) === b) || (railKey(r.a) === b && railKey(r.b) === a)) ?? null;
}

export type LegMode = 'fly' | 'train' | 'compare' | 'drive';
export type LegChoice = {
  mode: LegMode;
  /** Scheduled train time, when a train runs. */
  trainHours: number | null;
  /** Door to door, city centre to city centre (train + ~45 min at the ends). */
  trainDoorHours: number | null;
  /** Door to door by air: flight time + ~3 h (transfers, security, boarding). */
  flyDoorHours: number | null;
  km: number | null;
  reason: string;
};

const fmtH = (h: number) => {
  const whole = Math.floor(h);
  const min = Math.round((h - whole) * 60);
  return min ? `${whole}h${String(min).padStart(2, '0')}` : `${whole}h`;
};

/** How to travel a leg (owner rule: train <4 h wins, 4–6 h compare, >6 h fly). */
export function legMode(from: TripStop | (LatLng & { city: string }), to: TripStop | (LatLng & { city: string }), opts: { scenicTrain?: boolean } = {}): LegChoice {
  const d = located(from) && located(to) ? km(from, to) : null;
  const flyDoor = d !== null ? Math.round((d / 800 + 3) * 10) / 10 : null;
  const rail = railTime(from.city, to.city);
  if (rail && rail.direct) {
    const door = Math.round((rail.hours + 0.75) * 10) / 10;
    if (rail.hours < 4) return { mode: 'train', trainHours: rail.hours, trainDoorHours: door, flyDoorHours: flyDoor, km: d, reason: `Train about ${fmtH(rail.hours)}, centre to centre — quicker door to door than flying.` };
    if (rail.hours <= 6 || opts.scenicTrain) return { mode: 'compare', trainHours: rail.hours, trainDoorHours: door, flyDoorHours: flyDoor, km: d, reason: `Train about ${fmtH(rail.hours)} vs about ${flyDoor !== null ? fmtH(flyDoor) : '?'} door to door by air: compare price, time and bags.` };
    if (rail.hours <= 7 && !opts.scenicTrain) return { mode: 'compare', trainHours: rail.hours, trainDoorHours: door, flyDoorHours: flyDoor, km: d, reason: `Train about ${fmtH(rail.hours)} direct vs about ${flyDoor !== null ? fmtH(flyDoor) : '?'} door to door by air: compare price, time and bags.` };
    return { mode: 'fly', trainHours: rail.hours, trainDoorHours: door, flyDoorHours: flyDoor, km: d, reason: `The train takes about ${fmtH(rail.hours)}: flying is quicker.` };
  }
  if (rail && !rail.direct) return { mode: 'fly', trainHours: rail.hours, trainDoorHours: null, flyDoorHours: flyDoor, km: d, reason: 'No direct train worth taking: fly.' };
  if (d !== null && d <= 300) return { mode: 'drive', trainHours: null, trainDoorHours: null, flyDoorHours: flyDoor, km: d, reason: `About ${Math.round(d)} km: bus, car or a local train.` };
  return { mode: 'fly', trainHours: null, trainDoorHours: null, flyDoorHours: flyDoor, km: d, reason: 'No rail link: fly.' };
}

export type TripLeg = {
  kind: 'flight-out' | 'between' | 'flight-home';
  from: string;
  to: string;
  /** Plan day the leg happens on (1-based). */
  day: number;
  /** ISO date of that day, when the trip has dates. */
  date: string | null;
  mode: LegMode;
  choice: LegChoice | null;
};

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// Places with no airport of their own, often a trip's last stop. Ending
// there, the trip goes back by ground to the first city and flies home from
// it (Jeddah → Makkah: the Haramain train back to Jeddah). Kept short and
// explicit: the full airport table is server-side only.
const NO_AIRPORT = new Set(['makkah', 'mecca', 'sintra', 'cascais', 'cinque terre', 'amalfi', 'positano', 'sorrento', 'hallstatt', 'zermatt', 'interlaken', 'versailles', 'giverny', 'toledo', 'segovia', 'ronda', 'nara', 'hakone', 'nikko', 'kamakura', 'miami beach', 'mont saint michel', 'rothenburg', 'colmar', 'bruges']);

/**
 * Does the trip end where it began? Only when the traveller asked, or when
 * the last city has no airport and the first one is a ground hop away
 * (≤ 300 km). Otherwise open-jaw: home from the last city.
 */
export function endsAtStart(trip: Pick<TripPlan, 'stops'>, opts: { returnToStart?: boolean } = {}): boolean {
  if (typeof opts.returnToStart === 'boolean') return opts.returnToStart;
  const beds = trip.stops.filter((s) => s.nights > 0);
  const first = beds[0];
  const last = beds[beds.length - 1];
  if (!first || !last || beds.length < 2 || normPlace(first.city) === normPlace(last.city)) return false;
  if (!NO_AIRPORT.has(railKey(last.city))) return false;
  return !located(first) || !located(last) || km(first, last) <= 300;
}

/**
 * Every leg of the trip on its travel day. Open-jaw by default: in to the
 * first city, home from the last. `returnToStart` only when the traveller
 * asked for it (or a priced comparison proved it cheaper).
 */
export function tripLegs(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'>, given: { returnToStart?: boolean } = {}): TripLeg[] {
  const stops = trip.stops;
  const opts = { returnToStart: endsAtStart(trip, given) };
  if (!stops.length) return [];
  const date = (day: number) => (trip.startDate && /^\d{4}-\d{2}-\d{2}$/.test(trip.startDate) ? addDays(trip.startDate, day - 1) : null);
  const legs: TripLeg[] = [];
  if (trip.origin) legs.push({ kind: 'flight-out', from: trip.origin, to: stops[0].city, day: 1, date: date(1), mode: 'fly', choice: null });
  let day = 1;
  for (let i = 0; i < stops.length - 1; i++) {
    day += Math.max(0, stops[i].nights);
    const choice = legMode(stops[i], stops[i + 1]);
    legs.push({ kind: 'between', from: stops[i].city, to: stops[i + 1].city, day, date: date(day), mode: choice.mode, choice });
  }
  day += Math.max(0, stops[stops.length - 1].nights);
  const last = stops[stops.length - 1].city;
  if (opts.returnToStart && stops.length > 1) {
    const choice = legMode(stops[stops.length - 1], stops[0]);
    legs.push({ kind: 'between', from: last, to: stops[0].city, day, date: date(day), mode: choice.mode, choice });
  }
  if (trip.origin) legs.push({ kind: 'flight-home', from: opts.returnToStart ? stops[0].city : last, to: trip.origin, day, date: date(day), mode: 'fly', choice: null });
  return legs;
}

export type PaceWarning = { fast: boolean; message: string; dropCity: string | null; hoursSaved: number | null; addNights: number };

/** Owner rule: 6 cities in 15 nights is fast. Moderate pace wants ~3 nights a city. */
export function paceCheck(trip: Pick<TripPlan, 'stops' | 'pace'>): PaceWarning {
  const n = trip.stops.length;
  const nights = trip.stops.reduce((a, s) => a + s.nights, 0);
  const want = trip.pace === 'relaxed' ? 3.5 : trip.pace === 'packed' ? 2 : 3;
  if (n < 2 || nights / n >= want) return { fast: false, message: '', dropCity: null, hoursSaved: null, addNights: 0 };
  // Dropping the shortest stay that isn't the first or last saves its travel day.
  const middle = trip.stops.slice(1, -1);
  const drop = (middle.length ? middle : trip.stops).reduce((a, b) => (b.nights < a.nights ? b : a));
  const i = trip.stops.indexOf(drop);
  let hoursSaved: number | null = null;
  if (i > 0 && i < n - 1) {
    const before = legMode(trip.stops[i - 1], drop);
    const after = legMode(drop, trip.stops[i + 1]);
    const direct = legMode(trip.stops[i - 1], trip.stops[i + 1]);
    const door = (c: LegChoice) => (c.mode === 'fly' ? c.flyDoorHours : c.trainDoorHours ?? c.flyDoorHours);
    const a = door(before);
    const b = door(after);
    const c = door(direct);
    if (a !== null && b !== null && c !== null) hoursSaved = Math.max(0, Math.round((a + b - c) * 10) / 10);
  }
  const addNights = Math.ceil(want * n - nights);
  return {
    fast: true,
    message: `${n} cities in ${nights} nights is a fast pace (${(nights / n).toFixed(1)} nights a city). Drop ${drop.city}${hoursSaved ? ` to save one travel day (about ${fmtH(hoursSaved)} of travel)` : ''}, or add ${addNights} night${addNights === 1 ? '' : 's'}.`,
    dropCity: drop.city,
    hoursSaved,
    addNights,
  };
}

// National capitals, so a title never calls a non-capital a capital
// ("six capitals" with Barcelona in it).
const CAPITALS = new Set(['lisbon', 'madrid', 'paris', 'rome', 'athens', 'london', 'dublin', 'brussels', 'amsterdam', 'berlin', 'vienna', 'prague', 'budapest', 'warsaw', 'bern', 'copenhagen', 'stockholm', 'oslo', 'helsinki', 'reykjavik', 'bratislava', 'ljubljana', 'zagreb', 'belgrade', 'sofia', 'bucharest', 'valletta', 'luxembourg', 'monaco', 'tallinn', 'riga', 'vilnius', 'ankara', 'tokyo', 'seoul', 'beijing', 'bangkok', 'hanoi', 'cairo', 'rabat', 'ottawa', 'washington', 'mexico city', 'lima', 'buenos aires', 'canberra', 'wellington', 'new delhi', 'riyadh', 'abu dhabi', 'doha', 'amman', 'nicosia', 'edinburgh', 'cardiff']);

/** A title that is true: "six capitals" only when every stop is a capital. */
export function accurateTitle(title: string, stops: Pick<TripStop, 'city'>[]): string {
  if (!/\bcapitals?\b/i.test(title)) return title;
  if (stops.length && stops.every((s) => CAPITALS.has(railKey(s.city)))) return title;
  return title.replace(/\bcapitals\b/gi, (m) => (m[0] === 'C' ? 'Cities' : 'cities')).replace(/\bcapital\b/gi, (m) => (m[0] === 'C' ? 'City' : 'city'));
}

export type PlanIssue = { code: string; severity: 'block' | 'warn'; message: string };
export type PlanCheck = { status: 'draft' | 'ready'; issues: PlanIssue[]; draftReason: string | null };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const nightsBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
const mentions = (text: string, city: string) => ` ${normPlace(text)} `.includes(` ${normPlace(city)} `);
/** "Athens → Lisbon", "Athens to Lisbon": a leg from `a` to `b` in that order. */
const legText = (text: string, a: string, b: string) => {
  const t = normPlace(text);
  const ia = t.indexOf(normPlace(a));
  const ib = t.indexOf(normPlace(b));
  return ia >= 0 && ib > ia;
};

export const legId = (from: string, to: string): string => `${normPlace(from)}>${normPlace(to)}`;
// A ground price for several legs at once ("Lisbon to Madrid to Barcelona
// overland", "trains between cities"): it can't be put on any one leg, so
// it is never copied onto them (real-AI audit, Dec 25 2026: one $600 on 3 legs).
const AGGREGATE = /\b(overland|between (the )?cities|all (the )?(legs|trains|transfers|transport)|every leg|ground transport|getting around)\b/i;
const stopsNamed = (trip: Pick<TripPlan, 'stops'>, text: string) => [...new Set(trip.stops.filter((s) => mentions(text, s.city)).map((s) => normPlace(s.city)))];

/** A ground pick that prices several legs at once. */
export function isAggregate(trip: Pick<TripPlan, 'stops'>, c: ChosenItem): boolean {
  if (c.step !== 'ground' || c.leg) return false;
  const text = `${c.label} ${c.place ?? ''}`;
  return AGGREGATE.test(text) || stopsNamed(trip, text).length >= 3;
}

/**
 * The leg between cities one pick is for: its `leg` when set, else the one
 * consecutive pair of stops its words name in order. A trip with a single
 * leg takes any ground pick that names no other one. Null for an aggregate,
 * a flight from home, or a pick about no leg (a metro pass).
 */
export function legOfPick(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'>, c: ChosenItem, legs: TripLeg[] = tripLegs(trip)): TripLeg | null {
  if (c.step !== 'ground' && c.step !== 'flights') return null;
  const between = legs.filter((l) => l.kind === 'between');
  if (c.leg) return between.find((l) => legId(l.from, l.to) === c.leg) ?? null;
  if (isAggregate(trip, c)) return null;
  const text = `${c.label} ${c.place ?? ''}`;
  // A flight that names home (or says round trip / home from) is the international ticket, not a leg between cities.
  if (c.step === 'flights' && ((trip.origin && mentions(text, trip.origin.replace(/\s*\(.*?\)\s*$/, ''))) || /\b(home|round.?trip|return|open.?jaw)\b/i.test(text))) return null;
  const hit = between.find((l) => legText(text, l.from, l.to));
  if (hit) return hit;
  if (c.step === 'ground' && between.length === 1 && stopsNamed(trip, text).length <= 2) return between[0];
  return null;
}

export type Dropped = { item: ChosenItem; reason: string };
/**
 * The picks as they count: one per leg (the latest), one international
 * ticket, aggregates out. The plan card, the chat, the totals, the PDF and
 * the shared page all read this, so they can never disagree.
 */
export function effectiveChosen(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'>, chosen: ChosenItem[]): { chosen: ChosenItem[]; dropped: Dropped[] } {
  const legs = tripLegs(trip);
  const dropped: Dropped[] = [];
  const lastFor = new Map<string, ChosenItem>();
  let ticket: ChosenItem | null = null;
  for (const c of chosen) {
    if (c.step !== 'ground' && c.step !== 'flights') continue;
    if (isAggregate(trip, c)) {
      dropped.push({ item: c, reason: `“${c.label}” priced several legs at once${c.usd !== null ? ` (${fmtUsd(c.usd)})` : ''}. Each leg is priced on its own, so that price is not in the total.` });
      continue;
    }
    const leg = legOfPick(trip, c, legs);
    if (leg) lastFor.set(legId(leg.from, leg.to), c);
    else if (c.step === 'flights') ticket = c;
  }
  const out = chosen.filter((c) => {
    if (c.step !== 'ground' && c.step !== 'flights') return true;
    if (dropped.some((d) => d.item === c)) return false;
    const leg = legOfPick(trip, c, legs);
    if (leg) {
      const keep = lastFor.get(legId(leg.from, leg.to)) === c;
      if (!keep) dropped.push({ item: c, reason: `“${c.label}” was replaced by a later pick for ${leg.from} → ${leg.to}.` });
      return keep;
    }
    if (c.step === 'flights') {
      if (ticket !== c) dropped.push({ item: c, reason: `“${c.label}” was replaced by a later flight pick.` });
      return ticket === c;
    }
    return true; // a ground pick about no leg (a pass, a local car)
  });
  return { chosen: out, dropped };
}

/** The pick that covers this leg, or null. The international ticket covers the flight out and home (priced once). */
export function legPick(leg: TripLeg, chosen: ChosenItem[], trip?: Pick<TripPlan, 'origin' | 'stops' | 'startDate'>): ChosenItem | null {
  if (leg.kind !== 'between') {
    const flights = chosen.filter((c) => c.step === 'flights');
    const ticket = trip ? flights.filter((c) => !legOfPick(trip, c)) : flights;
    return ticket.find((c) => !c.own) ?? ticket[0] ?? null;
  }
  if (trip) {
    const legs = tripLegs(trip);
    const on = (c: ChosenItem, a: string, b: string) => { const l = legOfPick(trip, c, legs); return l !== null && legId(l.from, l.to) === legId(a, b); };
    const direct = [...chosen].reverse().find((c) => on(c, leg.from, leg.to));
    if (direct) return direct;
    // The way back on a round-trip ticket for the same pair (the Haramain there and back).
    return [...chosen].reverse().find((c) => c.step === 'ground' && c.way === 'round_trip' && on(c, leg.to, leg.from)) ?? null;
  }
  return chosen.filter((c) => ['ground', 'flights'].includes(c.step)).find((c) => legText(`${c.label} ${c.place ?? ''}`, leg.from, leg.to)) ?? null;
}

/**
 * The sanity check before a plan is shown. Any `block` issue keeps the
 * plan a Draft with the reason; `warn` issues are shown on the plan.
 */
export function validatePlan(trip: TripPlan, picked: ChosenItem[], opts: { returnToStart?: boolean } = {}): PlanCheck {
  const issues: PlanIssue[] = [];
  const { chosen, dropped } = effectiveChosen(trip, picked);
  const block = (code: string, message: string) => issues.push({ code, severity: 'block', message });
  const warn = (code: string, message: string) => issues.push({ code, severity: 'warn', message });
  if (!trip.origin) block('needs-departure', 'Needs your departure city or airport.');
  const datesOk = !!trip.startDate && !!trip.endDate && ISO.test(trip.startDate) && ISO.test(trip.endDate);
  if (!datesOk) block('needs-dates', 'Needs travel dates with the year.');
  const stayNights = trip.stops.reduce((a, s) => a + s.nights, 0);
  if (datesOk) {
    const n = nightsBetween(trip.startDate as string, trip.endDate as string);
    if (n <= 0) block('dates-order', 'The return date is not after the start date.');
    else if (n !== stayNights) block('nights-mismatch', `The stays add up to ${stayNights} nights but the dates are ${n} nights.`);
    if (trip.days.length && trip.days.length !== n + 1) warn('days-mismatch', `${trip.days.length} plan days for ${n} nights (expected ${n + 1}).`);
  }
  // Open-jaw default: a leg back from the last city to the first is a contradiction unless asked for.
  const first = trip.stops[0]?.city;
  const last = trip.stops[trip.stops.length - 1]?.city;
  if (trip.stops.length > 1 && first && last && normPlace(first) !== normPlace(last) && !endsAtStart(trip, opts)) {
    const back = chosen.find((c) => ['ground', 'flights'].includes(c.step) && legText(`${c.label} ${c.place ?? ''}`, last, first));
    if (back) block('return-contradiction', `“${back.label}” goes back from ${last} to ${first}, but the trip flies home from ${last}.`);
  }
  // Every required leg priced (or marked own) — nothing hidden.
  const legs = tripLegs(trip, opts);
  const seen = new Set<string>();
  for (const leg of legs) {
    const key = `${leg.kind}|${normPlace(leg.from)}|${normPlace(leg.to)}`;
    if (seen.has(key)) warn('duplicate-leg', `${leg.from} → ${leg.to} appears twice.`);
    seen.add(key);
    const pick = legPick(leg, chosen, trip);
    const label = leg.kind === 'flight-out' ? `Flight ${leg.from} → ${leg.to}` : leg.kind === 'flight-home' ? `Flight home ${leg.from} → ${leg.to}` : `${leg.from} → ${leg.to}`;
    if (!pick) block('unpriced-leg', `${label} (day ${leg.day}) has no priced option yet.`);
    else if (pick.usd === null && !pick.own) block('unpriced-leg', `${label} (day ${leg.day}) is chosen but has no price.`);
  }
  for (const d of dropped) if (isAggregate(trip, d.item)) warn('aggregate-price', d.reason);
  // Stays: an estimate below the sourced floor is flagged (live rates are what they are).
  const rooms = roomsFor(trip.adults);
  for (const c of chosen.filter((x) => x.step === 'stay' && x.priceKind === 'estimate' && x.usd)) {
    const stop = trip.stops.find((s) => c.city && normPlace(s.city) === normPlace(c.city));
    const floor = stayFloor(stop?.city ?? c.city);
    if (!stop || !floor || stop.nights <= 0) continue;
    const perNight = (c.usd as number) / stop.nights / rooms;
    if (perNight < floor.usd) warn('stay-below-floor', `${c.label}: ${fmtUsd(perNight)}/night is below ${fmtUsd(floor.usd)}, the cheapest central 3-star double in ${floor.city} (${STAY_FLOOR_SOURCE.name}, ${STAY_FLOOR_SOURCE.period}). Treat it as optimistic until a live rate confirms it.`);
  }
  // Tier arithmetic.
  const tiers = trip.tiers.filter((t) => t.totalUsd !== null);
  for (let i = 1; i < tiers.length; i++) if ((tiers[i].totalUsd as number) < (tiers[i - 1].totalUsd as number)) warn('tier-order', `${tiers[i].name} costs less than ${tiers[i - 1].name}.`);
  for (const t of tiers) if ((t.totalUsd as number) < (t.flightsUsd ?? 0) + (t.staysUsd ?? 0)) warn('tier-sum', `${t.name} is less than its own flights + stays.`);
  if (accurateTitle(trip.title, trip.stops) !== trip.title) warn('title', `The title calls cities capitals that aren't: “${trip.title}”.`);
  const pace = paceCheck(trip);
  if (pace.fast) warn('pace', pace.message);
  const blocking = issues.filter((i) => i.severity === 'block');
  const draftReason = issues.some((i) => i.code === 'needs-departure') || issues.some((i) => i.code === 'needs-dates')
    ? `Draft — needs ${[!trip.origin && 'departure', !datesOk && 'dates'].filter(Boolean).join(' and ')}`
    : blocking.length
      ? 'Draft — not everything is priced yet'
      : null;
  return { status: blocking.length ? 'draft' : 'ready', issues, draftReason };
}

function fmtUsd(n: number) {
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

/** Steps every plan needs: a pick here with no price is left out of the total and named. */
const REQUIRED_STEPS = new Set(['arrival', 'flights', 'stay', 'ground']);
const STEP_NOUN: Record<string, string> = { arrival: 'airport transfer', flights: 'flights', stay: 'stay', ground: 'getting between cities' };

/**
 * Bookable now (live, with a link) vs estimated vs excluded (required but
 * unpriced). Built from the picks themselves (review, Dec 27 2026: the card
 * said "Every required part is priced" next to "1 not priced" and
 * "Excluded: nothing" when the airport transfer had no price): a required
 * pick with no price is excluded and named, the same as an unpriced leg.
 * Activities and meals with no price are counted apart (paid on the spot).
 */
export function totalSplit(trip: TripPlan, picked: ChosenItem[], opts: { returnToStart?: boolean } = {}): { bookableUsd: number; estimateUsd: number; excluded: string[]; missing: string[]; unpricedOptional: number; totalUsd: number } {
  const chosen = effectiveChosen(trip, picked).chosen;
  let bookableUsd = 0;
  let estimateUsd = 0;
  for (const c of chosen) {
    if (c.own || c.usd === null) continue;
    if (c.priceKind === 'live' && c.bookUrl) bookableUsd += c.usd;
    else estimateUsd += c.usd;
  }
  const excluded = validatePlan(trip, picked, opts).issues.filter((i) => i.code === 'unpriced-leg').map((i) => i.message);
  // The short names of what is missing (P1, Jan 2 2027), for the total's own
  // line: "partial: airport transfer not priced".
  const missing = excluded.map((m) => m.replace(/ \(day \d+\).*$/, ''));
  // Picks already named as an unpriced leg above are not named twice.
  const onLegs = new Set(tripLegs(trip, opts).map((l) => legPick(l, chosen, trip)).filter((c): c is ChosenItem => c !== null));
  let unpricedOptional = 0;
  for (const c of chosen) {
    if (c.own || c.usd !== null || onLegs.has(c)) continue;
    if (REQUIRED_STEPS.has(c.step)) {
      excluded.push(`“${c.label}” (${STEP_NOUN[c.step] ?? c.step}) has no price yet.`);
      missing.push(STEP_NOUN[c.step] ?? c.step);
    }
    else unpricedOptional++;
  }
  return { bookableUsd, estimateUsd, excluded, missing, unpricedOptional, totalUsd: bookableUsd + estimateUsd };
}

/**
 * The one status line, for the chat, the plan card, the trip bar and the
 * spoken summary (real-AI audit, Dec 25 2026: the chat said "Everything is
 * chosen, $6,482" while the card said Draft, Bookable $0, 2 excluded).
 */
export function planStatusLine(trip: TripPlan, chosen: ChosenItem[]): { status: 'draft' | 'ready'; text: string; split: ReturnType<typeof totalSplit> } {
  const check = validatePlan(trip, chosen);
  const split = totalSplit(trip, chosen);
  const money = [split.bookableUsd > 0 && `${fmtUsd(split.bookableUsd)} bookable now`, split.estimateUsd > 0 && `${fmtUsd(split.estimateUsd)} estimated`].filter(Boolean).join(' and ');
  const left = split.excluded.length ? ` Not priced yet and not in the total: ${missingLine(split.missing)}.` : '';
  if (check.status === 'draft') {
    return { status: 'draft', split, text: `${check.draftReason ?? 'Draft'}.${split.totalUsd > 0 ? ` So far ${fmtUsd(split.totalUsd)}${money ? ` (${money})` : ''}.` : ''}${left}` };
  }
  if (split.excluded.length) {
    return { status: 'ready', split, text: `Partial total: ${missingLine(split.missing)} not priced yet, so ${split.missing.length === 1 ? 'it is' : 'they are'} not in the total.${split.totalUsd > 0 ? ` So far ${fmtUsd(split.totalUsd)}${money ? ` (${money})` : ''}.` : ''}` };
  }
  return { status: 'ready', split, text: `Every required part is priced: ${fmtUsd(split.totalUsd)}${money ? ` (${money})` : ''}.` };
}

/** What the plan's lines may never say, checked on the assembled day-by-day plan itself. */
type LineLike = { key: string; step: string; title: string; description: string; note?: string; derived?: boolean; item: ChosenItem | null; link: { hint?: string } | null };
type DayLike = { day: number; lines: LineLike[] };

/**
 * The plan as rendered, checked line by line: the day-by-day, the summary
 * and the chat must tell one story. Block issues name the offending line
 * key, and the card leaves that line out and shows the issue instead.
 */
export function validateAssembled(trip: TripPlan, days: DayLike[], chat = '', opts: { returnToStart?: boolean } = {}): { issues: (PlanIssue & { key?: string })[] } {
  const issues: (PlanIssue & { key?: string })[] = [];
  const beds = trip.stops.filter((s) => s.nights > 0);
  const first = beds[0]?.city;
  const last = beds[beds.length - 1]?.city;
  const openJaw = !endsAtStart(trip, opts) && !!first && !!last && normPlace(first) !== normPlace(last);
  const legs = tripLegs(trip, opts);
  const all = days.flatMap((d) => d.lines.map((l) => ({ d, l })));
  for (const { d, l } of all) {
    const words = `${l.title} ${l.description} ${l.note ?? ''}`;
    // Open-jaw: nothing goes back to the first city at the end, nor flies home from it.
    if (openJaw && first && last) {
      const back = legText(words, last, first) && /\b(back|return|home)\b/i.test(words);
      const homeFromFirst = l.step === 'flights' && new RegExp(`\\bhome from ${normPlace(first)}\\b`).test(normPlace(words));
      if (back || homeFromFirst) issues.push({ code: 'return-contradiction', severity: 'block', key: l.key, message: `Day ${d.day}: “${l.title}” goes back to ${first}, but the trip flies home from ${last}.` });
    }
    // A booking hint that names another leg than the line.
    const hint = l.link?.hint ?? '';
    const named = /Enter (.+?) to (.+?) and your date/.exec(hint);
    if (named && l.step === 'ground' && !(mentions(words, named[1]) && mentions(words, named[2]))) issues.push({ code: 'wrong-leg-hint', severity: 'block', key: l.key, message: `Day ${d.day}: “${l.title}” links a search for ${named[1]} to ${named[2]}.` });
  }
  // One priced line per pick: a price shown twice is counted twice by the eye.
  const seen = new Map<ChosenItem, number>();
  for (const { l } of all) if (l.item && l.item.usd !== null && !l.derived) seen.set(l.item, (seen.get(l.item) ?? 0) + 1);
  for (const [item, n] of seen) if (n > 1) issues.push({ code: 'price-repeated', severity: 'block', message: `“${item.label}” (${fmtUsd(item.usd as number)}) is priced on ${n} lines.` });
  // Every leg day has its travel row.
  for (const leg of legs.filter((x) => x.kind === 'between')) {
    const day = days.find((d) => d.day === leg.day);
    const row = day?.lines.some((l) => (l.step === 'ground' || l.step === 'flights') && legText(`${l.title} ${l.description}`, leg.from, leg.to));
    if (day && !row) issues.push({ code: 'missing-travel-row', severity: 'block', message: `Day ${leg.day} has no travel row for ${leg.from} → ${leg.to}.` });
  }
  // The chat says what the validator says.
  if (chat) {
    const status = validatePlan(trip, effectiveChosen(trip, days.flatMap((d) => d.lines.flatMap((l) => (l.item ? [l.item] : [])))).chosen).status;
    if (/\b(everything|all) (is )?(chosen|booked|set|priced|done)\b/i.test(chat) && status === 'draft') issues.push({ code: 'chat-contradiction', severity: 'block', message: 'The chat says everything is chosen, but the plan is still a draft.' });
    if (openJaw && first && new RegExp(`\\b(fly|flying|flight) (home|back) from ${normPlace(first)}\\b`).test(normPlace(chat))) issues.push({ code: 'chat-contradiction', severity: 'block', message: `The chat says the flight home leaves from ${first}; the plan flies home from ${last}.` });
  }
  return { issues };
}

/** A ground pick tagged with the leg it is for, so picking another leg never replaces it. */
export function withLeg(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'> | null, c: ChosenItem): ChosenItem {
  if (!trip || c.step !== 'ground' || c.leg || isAggregate(trip, c)) return c;
  const leg = legOfPick(trip, c);
  return leg ? { ...c, leg: legId(leg.from, leg.to) } : c;
}

/** The total every surface shows: the picks as they count (one per leg, no aggregate). */
export function planTotal(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'> | null, chosen: ChosenItem[] | undefined): ReturnType<typeof chosenTotal> {
  return chosenTotal(trip ? effectiveChosen(trip, chosen ?? []).chosen : chosen);
}

/**
 * The live part of planTotal, split by age (supplier audit, Jan 2 2027): a
 * live price checked more than 30 minutes ago shows as Cached on its own line
 * (priceTag), so the totals never call it live either. A saved plan reopened
 * days later read "$1,476 live" beside a badge that said "Cached, checked Dec 27".
 */
export function planLiveSplit(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'> | null, chosen: ChosenItem[] | undefined, now = Date.now()): { liveUsd: number; cachedUsd: number } {
  let liveUsd = 0;
  let cachedUsd = 0;
  for (const c of trip ? effectiveChosen(trip, chosen ?? []).chosen : chosen ?? []) {
    if (c.own || c.usd === null || c.priceKind !== 'live') continue;
    if (priceTag(c, now) === 'Live') liveUsd += c.usd;
    else cachedUsd += c.usd;
  }
  return { liveUsd, cachedUsd };
}

/** "airport transfer", "flights and airport transfer", "a, b and c". */
export function missingLine(missing: string[]): string {
  const names = [...new Set(missing)];
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * The words under the trip bar's total when a required part has no price
 * (P1, Jan 2 2027): the total said "live + estimates" with the airport
 * transfer missing from it. Null when nothing required is missing.
 */
export function partialTotalNote(trip: TripPlan, chosen: ChosenItem[]): string | null {
  const { missing } = totalSplit(trip, chosen);
  return missing.length ? `partial: ${missingLine(missing)} not priced` : null;
}

/** The words under a total: "live + estimates", "cached + estimates", "live prices"… */
export function totalKindLabel(split: { liveUsd: number; cachedUsd: number }, estimateUsd: number): string {
  const kinds = [split.liveUsd > 0 && 'live', split.cachedUsd > 0 && 'cached', estimateUsd > 0 && 'estimates'].filter(Boolean) as string[];
  if (!kinds.length) return 'total so far';
  if (kinds.length === 1) return kinds[0] === 'estimates' ? 'estimated' : `${kinds[0]} prices`;
  return kinds.join(' + ');
}
