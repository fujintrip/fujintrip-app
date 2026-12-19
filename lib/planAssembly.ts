// The final plan, put together from what the traveler chose (Dec 19,
// 2026). Every line is a pick with its price, label and booking link; the
// draft's other ideas stay apart, marked as not in the plan. The trip card,
// the shared page and the PDF all read this, so they never disagree.
import type { AffiliateConfig } from './bookLinks';
import { openStays, samePlace } from './offerGuard';
import { chosenBookLink, type BookItem } from './planBookings';
import { tripSteps } from './plannerUi';
import { hasGround, railFacts, railFor, railTitle, TRAIN } from './railRoutes';
import { stopOf } from './placeFit';
import { kmBetween, nightsText, slotOf, stayFactsFor, stayNights, WAY_LABEL, type ChosenItem, type TripActivity, type TripDay, type TripPlan } from './tripPlan';

export type PlanLine = {
  key: string; // the pick's slot, or "day:index" for a draft line
  step: string;
  kind: string;
  time: string;
  title: string;
  place: string;
  city: string;
  description: string;
  facts: string[];
  lat: number | null;
  lng: number | null;
  item: ChosenItem | null; // null: a line of a ready-made plan nobody has picked from yet
  estPerPerson: number | null; // ready-made lines only
  link: BookItem | null;
  note?: string; // why there is nothing to book
  derived?: boolean; // follows from a pick (the way home), so it adds no price
};
export type Idea = { title: string; activity: TripActivity; day: number; city: string };
export type PlanDay = { day: number; date: string | null; city: string; title: string; summary: string; lines: PlanLine[]; ideas: Idea[] };
export type AssembledPlan = { days: PlanDay[]; extras: PlanLine[]; own: ChosenItem[]; open: string[]; fromPicks: boolean };

const KIND: Record<string, string> = { arrival: 'transfer', flights: 'flight', stay: 'stay', activities: 'activity', cruise: 'cruise', food: 'restaurant', ground: 'ground', extras: 'idea' };
const isFood = (a: TripActivity) => a.kind === 'food';
const bookable = (a: TripActivity) => a.kind !== 'transport' && a.kind !== 'stay';
const matches = (c: ChosenItem, a: TripActivity) => [c.place, c.label].some((x) => x && [a.place, a.title].some((y) => y && samePlace(x, y)));

/** Sort order inside a day: fly, get in, travel on, check in, then by the clock. */
const ORDER: Record<string, number> = { flights: 0, ground: 1, arrival: 2, cruise: 3, stay: 4 };
const WORDS: Record<string, number> = { morning: 9 * 60, lunch: 13 * 60, noon: 12 * 60, afternoon: 15 * 60, evening: 19 * 60, dinner: 19 * 60, night: 21 * 60 };
function minutes(time: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(time.trim());
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return WORDS[time.trim().toLowerCase()] ?? 16 * 60;
}

/** Each stop's first day, from its nights (or the draft's own day list). */
function dayOf(trip: TripPlan, city: string | null): number {
  const i = city ? trip.days.findIndex((d) => samePlace(d.city, city)) : -1;
  if (i >= 0) return trip.days[i].day;
  let n = 1;
  for (const s of trip.stops) {
    if (city && samePlace(s.city, city)) return n;
    n += s.nights;
  }
  return 1;
}

/** Distance to the centre, from coordinates only; null when it isn't known or makes no sense. */
export function centreDistance(trip: TripPlan | null, city: string | null, lat?: number | null, lng?: number | null): string | null {
  if (!trip || typeof lat !== 'number' || typeof lng !== 'number') return null;
  const stop = trip.stops.find((s) => city && samePlace(s.city, city)) ?? (trip.stops.length === 1 ? trip.stops[0] : undefined);
  if (!stop) return null;
  const km = kmBetween({ lat, lng }, stop);
  if (km > 150) return null;
  if (km < 0.5) return `In central ${stop.city}`;
  return `About ${km < 10 ? Math.round(km * 10) / 10 : Math.round(km)} km from central ${stop.city}`;
}

const legTitle = (a: TripPlan['stops'][number], b: TripPlan['stops'][number]) => {
  const rail = railFor({ stops: [a, b] });
  return rail ? railTitle(rail) : `${a.city} to ${b.city}`;
};

export function assemblePlan(trip: TripPlan, chosen: ChosenItem[], config: AffiliateConfig): AssembledPlan {
  const days: PlanDay[] = (trip.days.length ? trip.days : trip.stops.map((s, i) => ({ day: i + 1, date: null, city: s.city, title: '', summary: '', activities: [] }) as TripDay)).map((d) => ({
    day: d.day,
    date: d.date,
    city: d.city,
    title: d.title || d.city,
    summary: d.summary,
    lines: [],
    ideas: [],
  }));
  const at = (n: number) => days.find((d) => d.day === n) ?? days[0];
  const picks = chosen.filter((c) => !c.own);
  const fromPicks = chosen.length > 0;
  const linkFor = (c: Pick<ChosenItem, 'step' | 'label' | 'place' | 'city'> & { bookUrl?: string | null }) => chosenBookLink({ step: c.step, label: c.label, place: c.place, city: c.city, liveUrl: c.bookUrl }, trip, config);

  if (!fromPicks) {
    // A ready-made plan nobody has picked from yet: its own days are the
    // plan, and travel and beds get a line each, so no link is homeless.
    const first = trip.stops[0]?.city ?? days[0]?.city ?? '';
    const bare = (step: string, title: string, city: string, time: string, description: string): PlanLine => {
      const l = linkFor({ step, label: title, place: null, city });
      return { key: `${step}|${city}`, step, kind: KIND[step], time, title, place: '', city, description, facts: [], lat: null, lng: null, item: null, estPerPerson: null, link: l, ...(l ? {} : { note: 'No booking partner for this yet' }) };
    };
    if (days[0] && first) {
      days[0].lines.push(bare('flights', `Flights${trip.origin ? ` from ${trip.origin}` : ''} to ${first}`, first, 'Fly', 'Not chosen yet. Compare fares for your dates.'));
      days[0].lines.push(bare('arrival', `Airport transfer in ${first}`, first, 'Land', 'Not chosen yet.'));
    }
    trip.stops.forEach((s, i) => {
      const d = at(dayOf(trip, s.city));
      if (!d) return;
      if (i > 0) d.lines.push(bare('ground', legTitle(trip.stops[i - 1], s), s.city, 'Travel', 'Not chosen yet.'));
      if (s.nights > 0) d.lines.push(bare('stay', `Stay in ${s.city}, ${s.nights} night${s.nights === 1 ? '' : 's'}`, s.city, 'Check in', s.stayArea));
    });
    for (const d of trip.days) {
      const into = at(d.day);
      d.activities.forEach((a, i) => {
        if (!bookable(a)) return;
        const step = isFood(a) ? 'food' : 'activities';
        into.lines.push({ key: `${d.day}:${i}`, step, kind: KIND[step], time: a.time, title: a.title, place: a.place, city: d.city, description: a.description, facts: [], lat: a.lat, lng: a.lng, item: null, estPerPerson: a.estCostUsd, link: linkFor({ step, label: a.title, place: a.place || a.title, city: d.city }) });
      });
    }
    return { days, extras: [], own: [], open: tripSteps(trip, []).filter(Boolean), fromPicks };
  }

  const used = new Set<TripActivity>();
  const load = new Map<number, number>();
  const toLine = (c: ChosenItem, a: TripActivity | null): PlanLine => {
    const l = linkFor(c);
    const fallbackTime = c.step === 'flights' ? 'Fly' : c.step === 'arrival' ? 'Land' : c.step === 'stay' ? 'Check in' : c.step === 'ground' ? 'Travel' : c.step === 'food' ? 'Evening' : 'Any time';
    return {
      key: slotOf(c),
      step: c.step,
      kind: c.kind && c.kind !== 'idea' ? c.kind : KIND[c.step] ?? 'idea',
      time: a?.time || fallbackTime,
      title: c.label,
      place: c.place ?? a?.place ?? '',
      city: c.city ?? '',
      description: a?.description ?? '',
      facts: [...(c.way ? [WAY_LABEL[c.way]] : []), ...(c.step === 'stay' && c.priceKind !== 'live' ? stayFactsFor(trip, c.city, c.facts) : c.facts ?? [])],
      lat: c.lat ?? a?.lat ?? null,
      lng: c.lng ?? a?.lng ?? null,
      item: c,
      estPerPerson: null,
      link: l,
      ...(l ? {} : { note: c.step === 'ground' ? 'Buy tickets from the local operator' : c.step === 'arrival' ? 'Pay on the spot, nothing to book ahead' : 'No booking partner for this yet' }),
    };
  };
  const lastDay = days[days.length - 1]?.day ?? 1;
  for (const c of picks) {
    if (c.step === 'extras') continue;
    let day: number;
    let draft: TripActivity | null = null;
    if (c.step === 'activities' || c.step === 'food') {
      const hit = trip.days.flatMap((d) => d.activities.map((a) => ({ d, a }))).find(({ d, a }) => !used.has(a) && matches(c, a) && (!c.day || c.day === d.day));
      draft = hit?.a ?? null;
      if (draft) used.add(draft);
      // Where it really is wins over the city it was filed under.
      const at = stopOf(trip.stops, { title: c.label, place: c.place, city: c.city, lat: c.lat ?? draft?.lat, lng: c.lng ?? draft?.lng }, trip.food) ?? c.city;
      const inCity = days.filter((d) => !at || samePlace(d.city, at));
      const pool = inCity.length ? inCity : days;
      // No day named: the emptiest day in that city, not the day of landing when there is another.
      const free = [...pool].sort((x, y) => (load.get(x.day) ?? ((x.day === 1 || x.day === lastDay) && pool.length > 1 ? 0.5 : 0)) - (load.get(y.day) ?? ((y.day === 1 || y.day === lastDay) && pool.length > 1 ? 0.5 : 0)) || x.day - y.day)[0];
      day = (hit && pool.some((d) => d.day === hit.d.day) ? hit.d.day : undefined) ?? (c.day && pool.some((d) => d.day === c.day) ? c.day : undefined) ?? free?.day ?? 1;
      load.set(day, (load.get(day) ?? 0) + 1);
    } else if (c.step === 'ground') day = trip.stops[1] ? dayOf(trip, trip.stops[1].city) : Math.min(2, days.length);
    else if (c.step === 'stay') day = dayOf(trip, c.city);
    else day = c.step === 'cruise' ? c.day ?? 1 : 1;
    at(day)?.lines.push(toLine(c, draft));
  }
  for (const d of trip.days) {
    const into = at(d.day);
    for (const a of d.activities) if (bookable(a) && !used.has(a) && !picks.some((c) => matches(c, a))) into.ideas.push({ title: a.title, activity: a, day: d.day, city: d.city });
  }
  for (const d of days) {
    d.lines.sort((x, y) => (ORDER[x.step] ?? 9) - (ORDER[y.step] ?? 9) || minutes(x.time) - minutes(y.time));
    // The day is named by what is in it, never by an idea nobody picked.
    const names = d.lines.filter((l) => !(l.step in ORDER)).map((l) => l.title);
    d.title = names.length ? names.slice(0, 2).join(' and ') : d.lines.length ? (d.day === 1 ? `Arrive in ${d.city}` : `On to ${d.city}`) : `Free day in ${d.city}`;
    d.summary = '';
  }
  wayBack(trip, chosen, days, linkFor);
  const open = tripSteps(trip, chosen).filter((s) => !chosen.some((c) => c.step === s) || (s === 'stay' && openStays(trip, chosen).length > 0));
  return { days, extras: picks.filter((c) => c.step === 'extras').map((c) => toLine(c, null)), own: chosen.filter((c) => c.own), open, fromPicks };
}

/**
 * The last day's way home. It follows from the flights and the ground pick,
 * so it costs nothing extra here and says so; a way back that no pick
 * covers is said to be missing from the total.
 */
function wayBack(trip: TripPlan, chosen: ChosenItem[], days: PlanDay[], linkFor: (c: Pick<ChosenItem, 'step' | 'label' | 'place' | 'city'> & { bookUrl?: string | null }) => BookItem | null): void {
  const end = days[days.length - 1];
  const beds = trip.stops.filter((s) => s.nights > 0);
  const first = beds[0] ?? trip.stops[0];
  const last = beds[beds.length - 1] ?? first;
  if (!end || !first || days.length < 2) return;
  const bare = (key: string, step: string, time: string, title: string, note: string, link: BookItem | null = null): PlanLine => ({ key, step, kind: KIND[step], time, title, place: '', city: last.city, description: '', facts: [], lat: null, lng: null, item: null, estPerPerson: null, link, note, derived: true });
  const g = chosen.find((c) => c.step === 'ground');
  /** The ride back to a city the trip already started from, covered (or not) by the ground pick. */
  const ride = (from: TripPlan['stops'][number], to: TripPlan['stops'][number]): PlanLine | null => {
    if (!g) return null;
    const key = 'ground|back';
    const rail = railFor({ stops: [from, to] });
    const train = !g.own && TRAIN.test(g.label) && rail ? rail : null;
    const title = train ? railTitle(train) : `${from.city} back to ${to.city}`;
    if (g.own) return bare(key, 'ground', 'Travel', title, 'You arrange this yourself. Not in your total');
    const paid = g.way === 'round_trip' && g.usd !== null;
    return bare(key, 'ground', 'Travel', title, paid ? `Included in your round-trip price (${g.label})` : g.way === 'one_way' ? 'Not in your total yet: your ground price is one way' : g.usd === null ? 'Not priced yet' : `With your choice: ${g.label}. Check that the price covers the way back`, linkFor({ step: 'ground', label: train ? title : g.label, place: null, city: train ? from.city : g.city }));
  };
  // Coming back to a city already slept in: the same stay, not a new one.
  let n = 0;
  beds.forEach((s, i) => {
    const day = days[n];
    n += s.nights;
    if (i === 0 || !day || !beds.slice(0, i).some((b) => samePlace(b.city, s.city))) return;
    const back = ride(beds[i - 1], s);
    const empty = !day.lines.length;
    day.lines.unshift(...(back ? [{ ...back, key: `ground|back|${i}` }] : []), bare(`stay|back|${i}`, 'stay', 'Check in', `Back in ${s.city}`, `${nightsText(s.nights)} more, part of your ${nightsText(stayNights(trip, s.city))} in ${s.city}. Book ${s.nights === 1 ? 'it' : 'them'} too.`));
    if (empty) day.title = `Back to ${s.city}`;
  });
  const fly = chosen.find((c) => c.step === 'flights');
  if (!samePlace(first.city, last.city)) {
    const back = ride(last, first);
    if (back) end.lines.push(back);
  }
  if (fly) end.lines.push(bare('flights|back', 'flights', 'Fly', `Fly home from ${first.city}`, fly.own ? 'You arrange this yourself' : /\bone[- ]way\b/i.test(`${fly.label} ${(fly.facts ?? []).join(' ')}`) ? 'Not in your total yet: your fare is one way' : 'Part of your flights choice. Check the return time when you book', fly.own ? null : linkFor(fly)));
  if (end.lines.length && end.lines.every((l) => l.derived || l.step in ORDER)) end.title = fly ? 'Head home' : end.title;
}

/** The plan as map days: pin "2:0" is the first line of day 2. */
export function mapTrip(trip: TripPlan, plan: AssembledPlan): TripPlan {
  return {
    ...trip,
    days: plan.days.map((d) => ({
      day: d.day,
      date: d.date,
      city: d.city,
      title: d.title,
      summary: d.summary,
      activities: d.lines.map((l) => ({ time: l.time, title: l.title, kind: l.step === 'food' ? 'food' : l.step === 'stay' ? 'stay' : 'sight', place: l.place, description: l.description, lat: l.lat, lng: l.lng, durationMin: null, estCostUsd: null })),
    })),
  };
}

/** A draft idea as a pick: the plan's estimate per person times the party, or no price. */
export function draftPick(trip: TripPlan, a: TripActivity, day: number, city: string, why?: string): ChosenItem {
  const step = isFood(a) ? 'food' : 'activities';
  const usd = a.estCostUsd === null ? null : Math.round(a.estCostUsd * Math.max(1, trip.adults + trip.children));
  return { step, label: a.title, kind: step === 'food' ? 'restaurant' : 'activity', city, place: a.place || null, day, usd, priceKind: usd === null ? 'none' : 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, own: false, ...(a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : {}), ...(why ? { why } : {}) };
}

/**
 * "Just build it": picks for every step the traveler left open, from the
 * draft plan itself. Prices are the plan's own Best value estimates split
 * over nights, and each activity's estimate times the party; a part the
 * plan has no estimate for stays unpriced. Nothing is made up here.
 */
export function settleFromDraft(trip: TripPlan, chosen: ChosenItem[]): ChosenItem[] {
  const out = [...chosen];
  const has = (step: string) => out.some((c) => c.step === step);
  const best = trip.tiers.find((t) => t.name === 'Best value');
  const base = { source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, own: false, why: 'it from the draft, at Best value' };
  const priced = (usd: number | null | undefined) => (typeof usd === 'number' ? { usd: Math.round(usd), priceKind: 'estimate' as const } : { usd: null, priceKind: 'none' as const });
  const first = trip.stops[0]?.city ?? trip.days[0]?.city ?? '';
  if (!has('arrival') && first) out.push({ step: 'arrival', label: `Private transfer in ${first}`, kind: 'transfer', city: first, place: null, ...base, ...priced(null) });
  if (!has('flights') && first) out.push({ step: 'flights', label: `Round trip to ${first}`, kind: 'flight', city: first, place: null, ...base, ...priced(best?.flightsUsd) });
  const nights = trip.stops.reduce((n, s) => n + s.nights, 0);
  for (const city of openStays(trip, out)) {
    const s = trip.stops.find((x) => x.city === city);
    if (!s) continue;
    const share = typeof best?.staysUsd === 'number' && nights ? (best.staysUsd * s.nights) / nights : null;
    out.push({ step: 'stay', label: `Central hotel in ${city}`, kind: 'stay', city, place: null, lat: s.lat, lng: s.lng, ...(s.stayArea ? { facts: [s.stayArea.slice(0, 60)] } : {}), ...base, ...priced(share) });
  }
  for (const step of ['activities', 'food'] as const) {
    if (has(step)) continue;
    const seen = new Set<string>();
    for (const d of trip.days) {
      for (const a of d.activities) {
        const key = a.title.toLowerCase();
        if (!bookable(a) || isFood(a) !== (step === 'food') || seen.has(key)) continue;
        seen.add(key);
        out.push(draftPick(trip, a, d.day, d.city, base.why));
      }
    }
    if (!has(step)) out.push({ step, label: 'Skipped', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: true });
  }
  const rail = railFor(trip);
  if (hasGround(trip) && !has('ground')) out.push({ step: 'ground', label: rail ? railTitle(rail) : `${trip.stops.map((s) => s.city).join(' to ')} overland`, kind: 'ground', city: (trip.stops[1] ?? trip.stops[0]).city, place: rail?.line.look ?? null, ...(rail && railFacts(rail).length ? { facts: railFacts(rail) } : {}), ...base, ...priced(null) });
  return out;
}
