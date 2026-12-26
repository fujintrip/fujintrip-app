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
import type { ChosenItem, TripPlan, TripStop } from './tripPlan';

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
];
const RAIL_ALIASES: Record<string, string> = { lisboa: 'lisbon', roma: 'rome', firenze: 'florence', venezia: 'venice', milano: 'milan', napoli: 'naples', sevilla: 'seville', wien: 'vienna', praha: 'prague', munchen: 'munich', athina: 'athens' };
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

/**
 * Every leg of the trip on its travel day. Open-jaw by default: in to the
 * first city, home from the last. `returnToStart` only when the traveller
 * asked for it (or a priced comparison proved it cheaper).
 */
export function tripLegs(trip: Pick<TripPlan, 'origin' | 'stops' | 'startDate'>, opts: { returnToStart?: boolean } = {}): TripLeg[] {
  const stops = trip.stops;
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

/** Does a chosen item cover this leg (a ground or flight pick naming both ends, in order)? */
export function legPick(leg: TripLeg, chosen: ChosenItem[]): ChosenItem | null {
  const steps = leg.kind === 'between' ? ['ground', 'flights'] : ['flights'];
  const picks = chosen.filter((c) => steps.includes(c.step));
  if (leg.kind === 'between') return picks.find((c) => legText(`${c.label} ${c.place ?? ''}`, leg.from, leg.to)) ?? null;
  // One flights pick covers the outbound and the home flight (round trip or open-jaw ticket).
  return picks.find((c) => !c.own) ?? picks[0] ?? null;
}

/**
 * The sanity check before a plan is shown. Any `block` issue keeps the
 * plan a Draft with the reason; `warn` issues are shown on the plan.
 */
export function validatePlan(trip: TripPlan, chosen: ChosenItem[], opts: { returnToStart?: boolean } = {}): PlanCheck {
  const issues: PlanIssue[] = [];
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
  if (trip.stops.length > 1 && first && last && normPlace(first) !== normPlace(last) && !opts.returnToStart) {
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
    const pick = legPick(leg, chosen);
    const label = leg.kind === 'flight-out' ? `Flight ${leg.from} → ${leg.to}` : leg.kind === 'flight-home' ? `Flight home ${leg.from} → ${leg.to}` : `${leg.from} → ${leg.to}`;
    if (!pick) block('unpriced-leg', `${label} (day ${leg.day}) has no priced option yet.`);
    else if (pick.usd === null && !pick.own) block('unpriced-leg', `${label} (day ${leg.day}) is chosen but has no price.`);
  }
  const dupes = chosen.filter((c) => c.step === 'ground').map((c) => normPlace(c.label));
  if (new Set(dupes).size < dupes.length) warn('duplicate-leg', 'The same ground leg is chosen twice.');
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

/** Bookable now (live, with a link) vs estimated vs excluded (required but unpriced). */
export function totalSplit(trip: TripPlan, chosen: ChosenItem[], opts: { returnToStart?: boolean } = {}): { bookableUsd: number; estimateUsd: number; excluded: string[]; totalUsd: number } {
  let bookableUsd = 0;
  let estimateUsd = 0;
  for (const c of chosen) {
    if (c.own || c.usd === null) continue;
    if (c.priceKind === 'live' && c.bookUrl) bookableUsd += c.usd;
    else estimateUsd += c.usd;
  }
  const excluded = validatePlan(trip, chosen, opts).issues.filter((i) => i.code === 'unpriced-leg').map((i) => i.message);
  return { bookableUsd, estimateUsd, excluded, totalUsd: bookableUsd + estimateUsd };
}
