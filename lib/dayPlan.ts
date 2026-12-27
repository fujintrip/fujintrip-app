// The days of a trip, filled one by one (Dec 19, 2026; owner's Rome test:
// "options only one day, not the whole trip"). A day is decided when it
// holds something the traveler picked, or when they said it stays free.
// Nothing here is invented: a day's options are Fujin's cards for it, the
// draft's own lines and the restaurants of that city.
import type { OfferedOption } from './plannerAgent';
import { normPlace } from './normPlace';
import { samePlace } from './offerGuard';
import { foodTitle, notAMeal, stopOf } from './placeFit';
import { isDayFree, type ChosenItem, type DaySlot, type TripActivity, type TripDay, type TripPlan } from './tripPlan';

export const DAY_SLOTS: DaySlot[] = ['morning', 'lunch', 'afternoon', 'dinner', 'evening'];
export const SLOT_LABEL: Record<DaySlot, string> = { morning: 'Morning', lunch: 'Lunch', afternoon: 'Afternoon', dinner: 'Dinner', evening: 'Evening' };
export const isMeal = (slot: DaySlot) => slot === 'lunch' || slot === 'dinner';
export type DayOption = OfferedOption & { slot: DaySlot };
/** Fujin's cards, per plan day. */
export type DayOptions = Record<number, DayOption[]>;
// Cards per part of the day from one reply (Dec 21, 2026: more than three, they scroll).
const PER_SLOT = 8;

const WORDS: Record<string, number> = { morning: 9 * 60, breakfast: 9 * 60, lunch: 13 * 60, noon: 12 * 60, afternoon: 15 * 60, evening: 19 * 60, dinner: 19 * 60, night: 21 * 60 };
export function minutes(time: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return WORDS[time.trim().toLowerCase()] ?? 16 * 60;
}
export const bookable = (a: TripActivity) => a.kind !== 'transport' && a.kind !== 'stay';
export function slotFor(a: Pick<TripActivity, 'time' | 'kind'>): DaySlot {
  const at = minutes(a.time);
  if (a.kind === 'food') return at < 16 * 60 ? 'lunch' : 'dinner';
  return at < 12 * 60 ? 'morning' : at < 17.5 * 60 ? 'afternoon' : 'evening';
}

// Resting at the hotel, dropping bags or the ride to the next city is not
// something to choose for a day; the ride has its own step and its own price
// (Dec 20, 2026: the train to Miami was offered, and counted, twice).
const LOGISTICS = /\b(bag(gage)? drop|drop (off )?(the |your )?bags|check[- ]?(in|out)\b|pack(ing)? (up|bags)|airport transfer|transfer to (the )?airport|head(ing)? home|fly home|flight home|morning arrival)/i;
const AT_HOTEL = /\b(hotel|resort)\b.*\b(rest|relax\w*|breakfast|downtime|pool)\b|\b(rest|relax\w*|downtime)\b.*\b(hotel|resort|pool)\b|\bpool (and|&) rest\b/i;
const IDLE = /^(a |an )?(quiet|free|easy|slow|relaxed|leisurely) (morning|afternoon|evening|night|day|time)$/i;
const RIDE = /\b(train|rail(way)?|bus|coach|brightline|haramain|ferry|drive|transfer)\b/i;
export function isFiller(trip: TripPlan, label: string, city: string): boolean {
  const t = label.trim();
  if (LOGISTICS.test(t) || AT_HOTEL.test(t) || IDLE.test(t)) return true;
  const words = ` ${normPlace(t)} `;
  return RIDE.test(t) && trip.stops.some((x) => !samePlace(x.city, city) && words.includes(` ${normPlace(x.city)} `));
}

const isDayStep = (c: ChosenItem) => c.step === 'activities' || c.step === 'food';
const matches = (c: ChosenItem, a: TripActivity) => [c.place, c.label].some((x) => x && [a.place, a.title].some((y) => y && samePlace(x, y)));
export const pickMatches = matches;

/** The day each activity and meal is on, with the draft line it came from. */
export function placePicks(trip: TripPlan, chosen: ChosenItem[]): Map<ChosenItem, { day: number; draft: TripActivity | null }> {
  const out = new Map<ChosenItem, { day: number; draft: TripActivity | null }>();
  const used = new Set<TripActivity>();
  const load = new Map<number, number>();
  const days: Pick<TripDay, 'day' | 'city'>[] = trip.days.length ? trip.days : trip.stops.map((s, i) => ({ day: i + 1, city: s.city }));
  const lastDay = days[days.length - 1]?.day ?? 1;
  for (const c of chosen) {
    if (c.own || !isDayStep(c)) continue;
    const hit = trip.days.flatMap((d) => d.activities.map((a) => ({ d, a }))).find(({ d, a }) => !used.has(a) && matches(c, a) && (!c.day || c.day === d.day));
    const draft = hit?.a ?? null;
    if (draft) used.add(draft);
    // Where it really is wins over the city it was filed under.
    const at = stopOf(trip.stops, { title: c.label, place: c.place, city: c.city, lat: c.lat ?? draft?.lat, lng: c.lng ?? draft?.lng }, trip.food) ?? c.city;
    const inCity = days.filter((d) => !at || samePlace(d.city, at));
    const pool = inCity.length ? inCity : days;
    // No day named: the emptiest day in that city, not the day of landing when there is another.
    const weight = (d: number) => load.get(d) ?? ((d === 1 || d === lastDay) && pool.length > 1 ? 0.5 : 0);
    const free = [...pool].sort((x, y) => weight(x.day) - weight(y.day) || x.day - y.day)[0];
    // Picked for a day, and that day is still in the same city: it stays there.
    const named = c.slot && c.day && c.city ? days.find((d) => d.day === c.day && samePlace(d.city, c.city as string))?.day : undefined;
    const day = named ?? (hit && pool.some((d) => d.day === hit.d.day) ? hit.d.day : undefined) ?? (c.day && pool.some((d) => d.day === c.day) ? c.day : undefined) ?? free?.day ?? 1;
    load.set(day, (load.get(day) ?? 0) + 1);
    out.set(c, { day, draft });
  }
  return out;
}

/** "Keep this day free": the traveler's own choice, kept like any other pick. */
export const freeDay = (day: number): ChosenItem => ({ step: 'activities', label: 'Free day', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: true, day });
/** Days the traveler said stay free (all of them, when they skipped the days altogether). */
export function freeDays(trip: TripPlan, chosen: ChosenItem[]): number[] {
  const all = chosen.some((c) => c.own && c.step === 'activities' && !isDayFree(c));
  return trip.days.map((d) => d.day).filter((d) => all || chosen.some((c) => isDayFree(c) && c.day === d));
}

/** Days with neither a pick nor the traveler's word that they stay free. */
export function openDays(trip: TripPlan | null, chosen: ChosenItem[]): number[] {
  if (!trip?.days.length) return [];
  const done = new Set([...freeDays(trip, chosen), ...[...placePicks(trip, chosen).values()].map((p) => p.day)]);
  return trip.days.map((d) => d.day).filter((d) => !done.has(d));
}

/** This day's picks, in the order they were made. */
export function picksOn(trip: TripPlan, chosen: ChosenItem[], day: number): ChosenItem[] {
  return [...placePicks(trip, chosen)].filter(([, p]) => p.day === day).map(([c]) => c);
}

export type DayCount = { day: number; activities: number; meals: number; free: boolean };
export function dayCounts(trip: TripPlan, chosen: ChosenItem[]): DayCount[] {
  const placed = [...placePicks(trip, chosen)];
  const free = new Set(freeDays(trip, chosen));
  return trip.days.map(({ day }) => {
    const here = placed.filter(([, p]) => p.day === day).map(([c]) => c.step);
    return { day, activities: here.filter((x) => x === 'activities').length, meals: here.filter((x) => x === 'food').length, free: free.has(day) && !here.length };
  });
}
const some = (n: number, one: string, more: string) => (n ? [`${n} ${n === 1 ? one : more}`] : []);
export const countLine = (c: Pick<DayCount, 'activities' | 'meals'>) => [...some(c.activities, 'activity', 'activities'), ...some(c.meals, 'meal', 'meals')].join(', ');
/** "Day 1: 1 activity, 2 meals · Day 2: free day" */
export function perDayLine(trip: TripPlan, chosen: ChosenItem[]): string {
  if (!chosen.length) return '';
  return dayCounts(trip, chosen).map((c) => `Day ${c.day}: ${countLine(c) || (c.free ? 'free day, your choice' : 'not chosen yet')}`).join(' · ');
}

// ---- the options of a day ----------------------------------------------

const key = (x: string) => normPlace(x);
const sameOption = (a: Pick<OfferedOption, 'label' | 'place'>, b: Pick<OfferedOption, 'label' | 'place'>) => key(a.label) === key(b.label) || Boolean(a.place && b.place && key(a.place) === key(b.place));

/** Fujin's cards checked against the plan: right day, right city, every meal a named restaurant, nothing twice. */
export function fitDayOptions(trip: TripPlan, raw: DayOptions, before: DayOptions = {}): DayOptions {
  const out: DayOptions = {};
  const seen: DayOption[] = Object.values(before).flat();
  for (const d of trip.days) {
    const list: DayOption[] = [];
    for (const o of raw[d.day] ?? []) {
      const meal = isMeal(o.slot);
      const label = meal ? foodTitle(o.label, o.place, d.city) : o.label;
      const at = stopOf(trip.stops, { title: o.label, place: o.place, city: o.city, lat: o.lat, lng: o.lng }, trip.food);
      // The draft has this very place in another stop, and not here: it isn't in this city.
      const inDraft = trip.days.filter((x) => x.activities.some((a) => a.place && o.place && key(a.place) === key(o.place)));
      const away = inDraft.length > 0 && o.lat == null && inDraft.every((x) => !samePlace(x.city, d.city));
      if (!label || away || (!meal && isFiller(trip, o.label, d.city)) || (meal && notAMeal(o.label, o.place, o.detail)) || (at && !samePlace(at, d.city)) || list.filter((x) => x.slot === o.slot).length >= PER_SLOT) continue;
      const fit: DayOption = { ...o, label: label.slice(0, 80), city: d.city, day: d.day, kind: meal ? 'restaurant' : o.kind && o.kind !== 'restaurant' ? o.kind : 'activity' };
      if (seen.some((x) => sameOption(x, fit))) continue;
      seen.push(fit);
      list.push(fit);
    }
    if (list.length) out[d.day] = list;
  }
  return out;
}

export const mergeDayOptions = (a: DayOptions, b: DayOptions): DayOptions => {
  const out = { ...a };
  for (const [d, list] of Object.entries(b)) out[Number(d)] = [...(out[Number(d)] ?? []), ...list.filter((x) => !(out[Number(d)] ?? []).some((y) => sameOption(x, y)))];
  return out;
};

/** Days (of those asked for) whose cards leave no real choice of what to do or where to eat. */
export function thinDays(trip: TripPlan, got: DayOptions, days: number[]): number[] {
  return days.filter((d) => {
    const list = got[d] ?? [];
    const need = trip.days.length > 1 && (d === 1 || d === trip.days.length) ? 1 : 2;
    return list.filter((o) => !isMeal(o.slot)).length < need || list.filter((o) => isMeal(o.slot)).length < need;
  });
}

/** A draft line as a card: the draft's estimate per person, for the party. */
export function draftOption(trip: TripPlan, a: TripActivity, day: number, city: string): DayOption | null {
  const slot = slotFor(a);
  const label = a.kind === 'food' ? foodTitle(a.title, a.place, city) : a.title;
  if (!label || (a.kind !== 'food' && isFiller(trip, label, city))) return null;
  return {
    label,
    detail: a.description,
    slot,
    day,
    city,
    kind: a.kind === 'food' ? 'restaurant' : 'activity',
    ...(a.place ? { place: a.place } : {}),
    ...(a.estCostUsd !== null ? { estUsd: Math.round(a.estCostUsd * Math.max(1, trip.adults + trip.children)) } : {}),
    ...(a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : {}),
  };
}

/**
 * What a day offers, slot by slot: Fujin's cards for it; where those leave a
 * slot thin, the draft's lines for that day, then the city's restaurants
 * from the plan's food list. Never what is already on another day.
 */
export function dayBoard(trip: TripPlan, day: number, offered: DayOptions, chosen: ChosenItem[]): Record<DaySlot, DayOption[]> {
  const out: Record<DaySlot, DayOption[]> = { morning: [], lunch: [], afternoon: [], dinner: [], evening: [] };
  const d = trip.days.find((x) => x.day === day);
  if (!d) return out;
  const here = (x: number) => samePlace(trip.days.find((y) => y.day === x)?.city ?? '', d.city);
  const elsewhere = [
    ...[...placePicks(trip, chosen)].filter(([, p]) => p.day !== day).map(([c]) => ({ label: c.label, place: c.place ?? undefined })),
  ];
  const all = () => Object.values(out).flat();
  const add = (o: DayOption, room: number) => {
    if (out[o.slot].length >= room || elsewhere.some((x) => sameOption(x, o)) || all().some((x) => sameOption(x, o))) return;
    out[o.slot].push(o);
  };
  // "More options" adds to a slot, so Fujin's own cards have no limit here.
  for (const o of offered[day] ?? []) if (samePlace(o.city ?? d.city, d.city)) add(o, 12);
  // What another day's cards already show is left to that day.
  const shownElsewhere = Object.entries(offered).filter(([x]) => Number(x) !== day && here(Number(x))).flatMap(([, list]) => list);
  for (const a of d.activities) {
    const o = bookable(a) ? draftOption(trip, a, day, d.city) : null;
    if (o && !shownElsewhere.some((x) => sameOption(x, o))) add(o, 2);
  }
  const places = (trip.food.find((f) => samePlace(f.city, d.city))?.restaurants ?? []).filter((r) => !shownElsewhere.some((x) => sameOption(x, { label: r.name, place: r.name })));
  const nth = trip.days.filter((x) => x.day < day && here(x.day)).length;
  const turn = places.length ? places.map((_, i) => places[(i + nth * 2) % places.length]) : [];
  const meals = (['lunch', 'dinner'] as const).filter((m) => trip.days.length < 2 || !((m === 'lunch' && day === 1) || (m === 'dinner' && day === trip.days.length)));
  turn.forEach((r, i) => add({ label: r.name, place: r.name, detail: r.dish ? `Order the ${r.dish}.` : '', kind: 'restaurant', slot: meals[i % meals.length], city: d.city, day, facts: [r.area, r.dish, r.priceLevel].filter(Boolean).slice(0, 3) }, 2));
  return out;
}

/** The slots "You pick" fills: two things to do and the meals, fewer on a relaxed trip, more on a packed one. */
export function slotsToFill(trip: TripPlan, board: Record<DaySlot, DayOption[]>, taken: DaySlot[]): DaySlot[] {
  const want: DaySlot[] = trip.pace === 'relaxed' ? ['morning', 'lunch', 'dinner'] : trip.pace === 'packed' ? DAY_SLOTS : ['morning', 'lunch', 'afternoon', 'dinner'];
  const has = want.filter((x) => board[x].length || taken.includes(x));
  // A day of meals only still gets one thing to do.
  if (!has.some((x) => !isMeal(x))) has.push(...(['afternoon', 'evening'] as DaySlot[]).filter((x) => board[x].length).slice(0, 1));
  return has.filter((x) => !taken.includes(x) && board[x].length);
}
