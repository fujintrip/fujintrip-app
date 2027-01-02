// The final plan, put together from what the traveler chose (Dec 19,
// 2026). Every line is a pick with its price, label and booking link; the
// draft's other ideas stay apart, marked as not in the plan. The trip card,
// the shared page and the PDF all read this, so they never disagree.
import type { AffiliateConfig } from './bookLinks';
import { openStays, samePlace } from './offerGuard';
import { chosenBookLink, type BookItem } from './planBookings';
import { tripSteps } from './plannerUi';
import { hasGround, railFacts, railFor, railTitle, TRAIN } from './railRoutes';
import { bookable, dayBoard, draftOption, freeDays, isFiller, minutes, openDays, pickMatches, placePicks, SLOT_LABEL, slotFor } from './dayPlan';
import { googleMapsUrl, isDayFree, kmBetween, nightsText, slotOf, stayFactsFor, stayNights, WAY_LABEL, type ChosenItem, type TripActivity, type TripDay, type TripPlan } from './tripPlan';
import { effectiveChosen, endsAtStart, legId, legOfPick, legPick, planStatusLine, railTime, tripLegs, type TripLeg } from './tripLogic';
import { formatUsd } from './tripPlan';
import { isFreeSight } from './planBookings';
import { isKnownPaidSight } from './paidSights';

/**
 * Review P2 #10 (Dec 27 2026): "~$40 Estimate" beside "Free to visit" read
 * as a contradiction. A free sight with an estimated spend now says the
 * entry is free and the price is spending money; a priced ticket says nothing.
 */
export function freeNote(c: Pick<ChosenItem, 'step' | 'label' | 'place' | 'usd' | 'priceKind'>): { note?: string } {
  if (c.step !== 'activities') return {};
  if (isKnownPaidSight(`${c.label} ${c.place ?? ''}`)) return {}; // Park Güell, Tram 28: never "free" (P0, Jan 2 2027)
  if (c.usd === 0) return { note: 'Free to visit' };
  if (!isFreeSight(`${c.label} ${c.place ?? ''}`, c.usd)) return {};
  if (c.usd === null) return { note: 'Free to visit' };
  return c.priceKind === 'estimate' ? { note: 'Free to enter. The price is an estimate of spending there' } : {};
}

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
  mapUrl?: string; // a free sight or a restaurant: the place on the map, never a made-up booking link
  choose?: string; // a required part not priced yet: the step that prices it
};
export type Idea = { title: string; activity: TripActivity; day: number; city: string };
export type PlanDay = { day: number; date: string | null; city: string; title: string; summary: string; lines: PlanLine[]; ideas: Idea[]; free: boolean; open: boolean };
export type AssembledPlan = { days: PlanDay[]; extras: PlanLine[]; own: ChosenItem[]; open: string[]; fromPicks: boolean };

const KIND: Record<string, string> = { arrival: 'transfer', flights: 'flight', stay: 'stay', activities: 'activity', cruise: 'cruise', food: 'restaurant', ground: 'ground', extras: 'idea' };
const isFood = (a: TripActivity) => a.kind === 'food';

/** Sort order inside a day: fly, get in, travel on, check in, then by the clock. */
const ORDER: Record<string, number> = { flights: 0, ground: 1, arrival: 2, cruise: 3, stay: 4 };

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

/** A leg between cities, named by how the rule says to travel it. */
export function legLabel(leg: TripLeg): string {
  if (leg.mode === 'train') return `${leg.from} to ${leg.to} by train`;
  if (leg.mode === 'compare') return `${leg.from} to ${leg.to}: train or flight`;
  if (leg.mode === 'drive') return `${leg.from} to ${leg.to} by bus or car`;
  return `Fly ${leg.from} to ${leg.to}`;
}

/** The international ticket, named for what it is: open-jaw on a multi-city trip. */
export function ticketLabel(trip: TripPlan): string {
  const beds = trip.stops.filter((s) => s.nights > 0);
  const first = (beds[0] ?? trip.stops[0])?.city ?? '';
  const last = (beds[beds.length - 1] ?? trip.stops[trip.stops.length - 1])?.city ?? first;
  const home = trip.origin?.replace(/\s*\(.*?\)\s*$/, '');
  if (first && last && first !== last) return home ? `Flights ${home} to ${first}, home from ${last}` : `Flights into ${first}, home from ${last}`;
  return home ? `Round trip ${home} to ${first}` : `Round trip to ${first}`;
}

export function assemblePlan(trip: TripPlan, picked: ChosenItem[], config: AffiliateConfig): AssembledPlan {
  // One pick per leg, one ticket, no aggregate price (the same picks the totals add up).
  const chosen = effectiveChosen(trip, picked).chosen;
  const legs = tripLegs(trip);
  const days: PlanDay[] = (trip.days.length ? trip.days : trip.stops.map((s, i) => ({ day: i + 1, date: null, city: s.city, title: '', summary: '', activities: [] }) as TripDay)).map((d) => ({
    day: d.day,
    date: d.date,
    city: d.city,
    title: d.title || d.city,
    summary: d.summary,
    lines: [],
    ideas: [],
    free: false,
    open: false,
  }));
  const at = (n: number) => days.find((d) => d.day === n) ?? days[0];
  const picks = chosen.filter((c) => !c.own);
  const fromPicks = chosen.length > 0;
  const linkFor = (c: Pick<ChosenItem, 'step' | 'label' | 'place' | 'city'> & { bookUrl?: string | null; usd?: number | null; checkedAt?: string | null }) => chosenBookLink({ step: c.step, label: c.label, place: c.place, city: c.city, liveUrl: c.bookUrl, usd: c.usd, ...('checkedAt' in c ? { checkedAt: c.checkedAt } : {}) }, trip, config);

  if (!fromPicks) {
    // A ready-made plan nobody has picked from yet: its own days are the
    // plan, and travel and beds get a line each, so no link is homeless.
    const first = trip.stops[0]?.city ?? days[0]?.city ?? '';
    const bare = (step: string, title: string, city: string, time: string, description: string): PlanLine => {
      const l = linkFor({ step, label: title, place: null, city });
      return { key: `${step}|${city}|${title}`, step, kind: KIND[step], time, title, place: '', city, description, facts: [], lat: null, lng: null, item: null, estPerPerson: null, link: l, ...(l ? {} : { note: 'Not chosen yet' }) };
    };
    if (days[0] && first) {
      days[0].lines.push(bare('flights', `Flights${trip.origin ? ` from ${trip.origin}` : ''} to ${first}`, first, 'Fly', 'Not chosen yet. Compare fares for your dates.'));
      days[0].lines.push(bare('arrival', `Airport transfer in ${first}`, first, 'Land', 'Not chosen yet.'));
    }
    let legDay = 1;
    trip.stops.forEach((s, i) => {
      if (i > 0) legDay += Math.max(0, trip.stops[i - 1].nights);
      const d = at(i > 0 ? legDay : dayOf(trip, s.city));
      if (!d) return;
      if (i > 0) d.lines.push(bare('ground', legTitle(trip.stops[i - 1], s), trip.stops[i - 1].city, 'Travel', 'Not chosen yet.'));
      if (s.nights > 0) d.lines.push(bare('stay', `Stay in ${s.city}, ${s.nights} night${s.nights === 1 ? '' : 's'}`, s.city, 'Check in', s.stayArea));
    });
    for (const d of trip.days) {
      const into = at(d.day);
      d.activities.forEach((a, i) => {
        if (!bookable(a)) return;
        const step = isFood(a) ? 'food' : 'activities';
        const l = linkFor({ step, label: a.title, place: a.place || a.title, city: d.city, usd: a.estCostUsd });
        into.lines.push({ key: `${d.day}:${i}`, step, kind: KIND[step], time: a.time, title: a.title, place: a.place, city: d.city, description: a.description, facts: [], lat: a.lat, lng: a.lng, item: null, estPerPerson: a.estCostUsd, link: l, ...(l ? {} : { mapUrl: googleMapsUrl(a.place || a.title, d.city) }) });
      });
    }
    return { days, extras: [], own: [], open: tripSteps(trip, []).filter(Boolean), fromPicks };
  }

  const placed = placePicks(trip, chosen);
  const used = new Set([...placed.values()].map((p) => p.draft));
  const toLine = (c: ChosenItem, a: TripActivity | null): PlanLine => {
    const l = linkFor(c);
    const fallbackTime = c.step === 'flights' ? 'Fly' : c.step === 'arrival' ? 'Land' : c.step === 'stay' ? 'Check in' : c.step === 'ground' ? 'Travel' : c.step === 'food' ? 'Evening' : 'Any time';
    return {
      key: slotOf(c),
      step: c.step,
      kind: c.kind && c.kind !== 'idea' ? c.kind : KIND[c.step] ?? 'idea',
      time: a?.time || (c.slot ? SLOT_LABEL[c.slot] : fallbackTime),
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
      ...(l
        ? {}
        : c.step === 'activities' || c.step === 'food'
          // A free sight or a restaurant: where it is, never "no booking partner".
          ? { mapUrl: googleMapsUrl(c.place || c.label, c.city ?? ''), ...freeNote(c) }
          : { note: c.step === 'ground' ? (c.usd === null ? 'Not priced yet' : 'Buy tickets from the local operator') : c.step === 'arrival' ? 'Pay on the spot, nothing to book ahead' : c.usd === null ? 'Not priced yet' : 'No booking link for this yet', ...(c.usd === null && !c.own ? { choose: c.step } : {}) }),
    };
  };
  for (const c of picks) {
    if (c.step === 'extras') continue;
    let day: number;
    let draft: TripActivity | null = null;
    const spot = placed.get(c);
    if (spot) {
      day = spot.day;
      draft = spot.draft;
    } else if (c.step === 'ground' || c.step === 'flights') {
      // A leg's pick goes on that leg's travel day; the international ticket on day 1.
      const leg = legOfPick(trip, c, legs);
      day = leg ? leg.day : c.step === 'flights' ? 1 : trip.stops[1] ? dayOf(trip, trip.stops[1].city) : Math.min(2, days.length);
      if (leg) {
        const line = toLine(c, null);
        at(day)?.lines.push({ ...line, time: 'Travel', city: leg.from });
        continue;
      }
    }
    else if (c.step === 'stay') day = dayOf(trip, c.city);
    else day = c.step === 'cruise' ? c.day ?? 1 : 1;
    const line = toLine(c, draft);
    // The ticket says what it covers: in to the first city, home from the last.
    const ticket = c.step === 'flights' && !c.own ? legs.find((l) => l.kind === 'flight-home') : undefined;
    at(day)?.lines.push(ticket && legs.some((l) => l.kind === 'between') && ticket.from !== trip.stops[0]?.city ? { ...line, facts: [...line.facts, `Open-jaw: home from ${ticket.from}`].slice(0, 4) } : line);
  }
  // Every leg between cities has its travel row on its day: the pick, or "not priced yet" with the way to choose.
  const homeBack = endsAtStart(trip);
  const startCity = trip.stops.find((x) => x.nights > 0)?.city ?? '';
  for (const leg of legs.filter((l) => l.kind === 'between')) {
    // Its own pick is already a line; a round-trip ticket bought the other way is said below.
    const own = legPick(leg, chosen, trip);
    if (own && (() => { const l = legOfPick(trip, own, legs); return l !== null && samePlace(l.from, leg.from) && samePlace(l.to, leg.to); })()) continue;
    // The ground ride back to the airport city is the last day's line (wayBack).
    if (homeBack && leg.day === days[days.length - 1]?.day && samePlace(leg.to, startCity)) continue;
    // The way back on a ticket bought for this pair: no new price, said as such.
    const rev = [...chosen].reverse().find((c) => c.step === 'ground' && !c.own && (() => { const l = legOfPick(trip, c, legs); return l !== null && samePlace(l.from, leg.to) && samePlace(l.to, leg.from); })());
    if (rev) {
      const rail = railFor({ stops: trip.stops.filter((x) => samePlace(x.city, leg.from) || samePlace(x.city, leg.to)) }, `${leg.from} to ${leg.to}`);
      const train = TRAIN.test(rev.label) && rail ? { ...rail, from: leg.from, to: leg.to } : null;
      const title = train ? railTitle(train) : `${leg.from} back to ${leg.to}`;
      const note = rev.way === 'round_trip' && rev.usd !== null ? `Included in your round-trip price (${rev.label})` : rev.way === 'one_way' ? 'Not in your total yet: your ground price is one way' : rev.usd === null ? 'Not priced yet' : `With your choice: ${rev.label}. Check that the price covers the way back`;
      at(leg.day)?.lines.push({ key: `ground|back|${legId(leg.from, leg.to)}`, step: 'ground', kind: 'ground', time: 'Travel', title, place: '', city: leg.from, description: '', facts: [], lat: null, lng: null, item: null, estPerPerson: null, link: linkFor({ step: 'ground', label: train ? title : rev.label, place: null, city: leg.from }), note, derived: true });
      continue;
    }
    const title = legLabel(leg);
    const l = linkFor({ step: 'ground', label: title, place: null, city: leg.from });
    at(leg.day)?.lines.push({ key: `leg|${legId(leg.from, leg.to)}`, step: 'ground', kind: leg.mode === 'fly' ? 'flight' : 'ground', time: 'Travel', title, place: '', city: leg.from, description: leg.choice?.reason ?? '', facts: [], lat: null, lng: null, item: null, estPerPerson: null, link: l, note: 'Not priced yet', choose: 'ground' });
  }
  for (const d of trip.days) {
    const into = at(d.day);
    for (const a of d.activities) if (bookable(a) && (isFood(a) || !isFiller(trip, a.title, d.city)) && !used.has(a) && !picks.some((c) => pickMatches(c, a))) into.ideas.push({ title: a.title, activity: a, day: d.day, city: d.city });
  }
  const [free, undecided] = [new Set(freeDays(trip, chosen)), new Set(openDays(trip, chosen))];
  for (const d of days) {
    d.open = undecided.has(d.day);
    d.free = !d.open && free.has(d.day) && !d.lines.some((l) => l.step === 'activities' || l.step === 'food');
    d.lines.sort((x, y) => (ORDER[x.step] ?? 9) - (ORDER[y.step] ?? 9) || minutes(x.time) - minutes(y.time));
    // The day is named by what is in it, never by an idea nobody picked.
    const names = d.lines.filter((l) => !(l.step in ORDER)).map((l) => l.title);
    d.title = names.length ? names.slice(0, 2).join(' and ') : d.lines.length ? (d.day === 1 ? `Arrive in ${d.city}` : `On to ${d.city}`) : d.open ? `${d.city}, nothing chosen yet` : `Free day in ${d.city}`;
    d.summary = '';
  }
  wayBack(trip, chosen, days, linkFor);
  const open = tripSteps(trip, chosen).filter((s) => (s === 'activities' && trip.days.length ? undecided.size > 0 : !chosen.some((c) => c.step === s) || (s === 'stay' && openStays(trip, chosen).length > 0)));
  return { days, extras: picks.filter((c) => c.step === 'extras').map((c) => toLine(c, null)), own: chosen.filter((c) => c.own && !isDayFree(c)), open, fromPicks };
}

/**
 * The last day's way home. It follows from the flights and the ground pick,
 * so it costs nothing extra here and says so; a way back that no pick
 * covers is said to be missing from the total.
 */
function wayBack(trip: TripPlan, chosen: ChosenItem[], days: PlanDay[], linkFor: (c: Pick<ChosenItem, 'step' | 'label' | 'place' | 'city'> & { bookUrl?: string | null; checkedAt?: string | null }) => BookItem | null): void {
  const end = days[days.length - 1];
  const beds = trip.stops.filter((s) => s.nights > 0);
  const first = beds[0] ?? trip.stops[0];
  const last = beds[beds.length - 1] ?? first;
  if (!end || !first || days.length < 2) return;
  const bare = (key: string, step: string, time: string, title: string, note: string, link: BookItem | null = null): PlanLine => ({ key, step, kind: KIND[step], time, title, place: '', city: last.city, description: '', facts: [], lat: null, lng: null, item: null, estPerPerson: null, link, note, derived: true });
  // Coming back to a city already slept in: the same stay, not a new one.
  // (The ride there is that leg's own travel row.)
  let n = 0;
  beds.forEach((s, i) => {
    const day = days[n];
    n += s.nights;
    if (i === 0 || !day || !beds.slice(0, i).some((b) => samePlace(b.city, s.city))) return;
    const empty = !day.lines.length;
    day.lines.push(bare(`stay|back|${i}`, 'stay', 'Check in', `Back in ${s.city}`, `${nightsText(s.nights)} more, part of your ${nightsText(stayNights(trip, s.city))} in ${s.city}. Book ${s.nights === 1 ? 'it' : 'them'} too.`));
    if (empty) day.title = `Back to ${s.city}`;
  });
  const fly = chosen.find((c) => c.step === 'flights' && !c.leg);
  const home = trip.origin?.replace(/\s*\(.*?\)\s*$/, '');
  // One ticket, one link (review #11, Dec 27 2026): a round-trip or
  // open-jaw fare books both ways on the same page as day 1. Only a
  // one-way fare leaves the way home to a separate search.
  const oneWay = Boolean(fly) && /\bone[- ]way\b/i.test(`${fly!.label} ${(fly!.facts ?? []).join(' ')}`);
  const homeLink = (city: string | null): BookItem | null => (!fly || fly.own ? null : linkFor({ step: 'flights', label: fly.label, place: null, city, bookUrl: oneWay ? null : fly.bookUrl, checkedAt: fly.checkedAt }));
  if (endsAtStart(trip)) {
    // The last city has no airport (Makkah): back by ground to the first city, home from there.
    const g = chosen.find((c) => c.step === 'ground' && !c.own) ?? chosen.find((c) => c.step === 'ground');
    if (g) {
      const rail = railFor({ stops: [last, first] });
      const train = !g.own && TRAIN.test(g.label) && rail ? rail : null;
      const title = train ? railTitle(train) : `${last.city} back to ${first.city}`;
      const paid = g.way === 'round_trip' && g.usd !== null;
      end.lines.push(g.own ? bare('ground|back', 'ground', 'Travel', title, 'You arrange this yourself. Not in your total') : bare('ground|back', 'ground', 'Travel', title, paid ? `Included in your round-trip price (${g.label})` : g.way === 'one_way' ? 'Not in your total yet: your ground price is one way' : g.usd === null ? 'Not priced yet' : `With your choice: ${g.label}. Check that the price covers the way back`, linkFor({ step: 'ground', label: train ? title : g.label, place: null, city: train ? last.city : g.city })));
    }
    if (fly) end.lines.push(bare('flights|back', 'flights', 'Fly', home ? `Fly home to ${home}` : `Fly home from ${first.city}`, fly.own ? 'You arrange this yourself' : oneWay ? 'Not in your total yet: your fare is one way. Book the flight home separately' : `From ${first.city}. Part of your flights choice. Check the return time when you book`, homeLink(fly.city)));
    if (end.lines.length && end.lines.every((l) => l.derived || l.step in ORDER)) end.title = fly ? 'Head home' : end.title;
    return;
  }
  // Open-jaw (Dec 25 2026): home from the last city, never a ride back to
  // the first. The flight home is part of the ticket priced on day 1, so
  // this line carries no price of its own.
  if (fly) end.lines.push(bare('flights|back', 'flights', 'Fly', home ? `Fly home to ${home} from ${last.city}` : `Fly home from ${last.city}`, fly.own ? 'You arrange this yourself' : oneWay ? 'Not in your total yet: your fare is one way. Book the flight home separately' : fly.usd !== null ? 'Priced once, in your day 1 flights' : 'Part of your flights, not priced yet', homeLink(last.city)));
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
  return { step, label: a.title, kind: step === 'food' ? 'restaurant' : 'activity', city, place: a.place || null, day, slot: slotFor(a), usd, priceKind: usd === null ? 'none' : 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, own: false, ...(a.lat !== null && a.lng !== null ? { lat: a.lat, lng: a.lng } : {}), ...(why ? { why } : {}) };
}

/** Why Fujin picked it, said honestly: "at Best value" only when the pick has a price. */
export function settledWhy(usd: number | null | undefined, from = ''): string {
  return typeof usd === 'number' ? `it${from}${from ? ',' : ''} at Best value` : `it${from}; it has no price yet`;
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
  const base = { source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, own: false, why: settledWhy(0, ' from the draft') };
  const priced = (usd: number | null | undefined) => (typeof usd === 'number' ? { usd: Math.round(usd), priceKind: 'estimate' as const } : { usd: null, priceKind: 'none' as const, why: settledWhy(null, ' from the draft') });
  const first = trip.stops[0]?.city ?? trip.days[0]?.city ?? '';
  if (!has('arrival') && first) out.push({ step: 'arrival', label: `Private transfer in ${first}`, kind: 'transfer', city: first, place: null, ...base, ...priced(null) });
  if (!has('flights') && first) out.push({ step: 'flights', label: ticketLabel(trip), kind: 'flight', city: first, place: null, ...base, ...priced(best?.flightsUsd) });
  const nights = trip.stops.reduce((n, s) => n + s.nights, 0);
  for (const city of openStays(trip, out)) {
    const s = trip.stops.find((x) => x.city === city);
    if (!s) continue;
    const share = typeof best?.staysUsd === 'number' && nights ? (best.staysUsd * s.nights) / nights : null;
    out.push({ step: 'stay', label: `Central hotel in ${city}`, kind: 'stay', city, place: null, lat: s.lat, lng: s.lng, ...(s.stayArea ? { facts: [s.stayArea.slice(0, 60)] } : {}), ...base, ...priced(share) });
  }
  // Every day that has nothing yet gets the draft's lines for it, and where
  // the draft forgot a meal or a whole day, a restaurant of that city.
  const seen = new Set(out.map((c) => c.label.toLowerCase()));
  for (const n of openDays(trip, out)) {
    const d = trip.days.find((x) => x.day === n);
    if (!d) continue;
    const add = (c: ChosenItem) => !seen.has(c.label.toLowerCase()) && (seen.add(c.label.toLowerCase()), out.push(c), true);
    let ate = false;
    for (const a of d.activities) if (bookable(a) && draftOption(trip, a, n, d.city)) ate = (add(draftPick(trip, a, n, d.city, settledWhy(a.estCostUsd, ' from the draft'))) && isFood(a)) || ate;
    if (ate) continue;
    const board = dayBoard(trip, n, {}, out);
    const r = [...board.dinner, ...board.lunch].find((o) => !o.estUsd);
    if (r) add({ step: 'food', label: r.label, kind: 'restaurant', city: d.city, place: r.place ?? null, day: n, slot: r.slot, ...(r.facts?.length ? { facts: r.facts } : {}), ...base, ...priced(null), why: 'it from the plan\u2019s food list' });
  }
  if (!trip.days.length) for (const step of ['activities', 'food']) if (!has(step)) out.push({ step, label: 'Skipped', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: true });
  // One line per leg between cities, each unpriced until a real price is
  // chosen (never one aggregate price spread over several legs).
  const between = tripLegs(trip).filter((l) => l.kind === 'between');
  for (const leg of between) {
    if (legPick(leg, effectiveChosen(trip, out).chosen, trip)) continue;
    // A real train line for this pair (railRoutes) names the leg, whatever the mode.
    const rail = leg.mode !== 'fly' || railTime(leg.from, leg.to) ? railFor({ stops: trip.stops.filter((s) => s.city === leg.from || s.city === leg.to) }, `${leg.from} ${leg.to}`) : null;
    const exact = rail && samePlace(rail.from, leg.from) && samePlace(rail.to, leg.to) ? rail : null;
    out.push({ step: 'ground', label: exact ? railTitle(exact) : legLabel(leg), kind: leg.mode === 'fly' ? 'flight' : 'ground', city: leg.from, place: exact?.line.look ?? null, leg: legId(leg.from, leg.to), ...(exact && railFacts(exact).length ? { facts: railFacts(exact) } : {}), ...base, ...priced(null) });
  }
  const rail = railFor(trip);
  // A single stop where a train leads on (a day out): its train, as before.
  if (!between.length && hasGround(trip) && !has('ground')) out.push({ step: 'ground', label: rail ? railTitle(rail) : `Getting around ${first}`, kind: 'ground', city: first, place: rail?.line.look ?? null, ...(rail && railFacts(rail).length ? { facts: railFacts(rail) } : {}), ...base, ...priced(null) });
  return out;
}

/**
 * A new departure city (Dec 25 audit: the total didn't move after the
 * departure was given): the flight estimate is taken again from the new
 * draft's Best value flights, and the note says before → after for the
 * flights and the total. A live fare is never overwritten silently: it
 * becomes an estimate, since it was for another airport.
 */
export function repriceForDeparture(before: TripPlan, after: TripPlan, chosen: ChosenItem[]): { chosen: ChosenItem[]; note: string } {
  const norm = (x: string | null | undefined) => (x ?? '').replace(/\s*\(.*?\)\s*$/, '').trim().toLowerCase();
  if (!after.origin || norm(before.origin) === norm(after.origin)) return { chosen, note: '' };
  const fly = chosen.find((c) => c.step === 'flights' && !c.own && !c.leg);
  if (!fly) return { chosen, note: '' };
  const best = after.tiers.find((t) => t.name === 'Best value')?.flightsUsd;
  const now = typeof best === 'number' ? Math.round(best) : null;
  const was = fly.usd;
  const totalWas = planStatusLine(before, chosen).split.totalUsd;
  const next = chosen.map((c) => (c === fly ? { ...c, label: ticketLabel(after), usd: now, priceKind: now === null ? ('none' as const) : ('estimate' as const), source: 'Fujin AI estimate', checkedAt: null, bookUrl: null } : c));
  const totalNow = planStatusLine(after, next).split.totalUsd;
  const usd = (n: number | null) => (n === null ? 'not priced' : formatUsd(n));
  const note = was === now
    ? `Departure set to ${after.origin}. The flight estimate stays ${usd(now)}: it is an estimate, not a live fare from ${after.origin}. Total ${formatUsd(totalWas)} → ${formatUsd(totalNow)}.`
    : `Departure set to ${after.origin}. Flights ${usd(was)} → ${usd(now)} (Fujin AI estimate, not a live fare). Total ${formatUsd(totalWas)} → ${formatUsd(totalNow)}.`;
  return { chosen: next, note };
}
