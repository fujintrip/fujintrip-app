// What a choice card resolves to (Dec 18, 2026): the live offer behind it
// (a LetsFG fare or a live hotel rate, by the id Fujin AI passed), or the
// AI's planning estimate, or no price. Sandbox / test rates never price a
// choice, and non-USD amounts are never shown as dollars.
import { isKnownPaidSight } from './paidSights';
import type { ActivitiesResult, ActivityCard, FlightCard, FlightsResult, OfferedOption, StayCard, StaysResult } from './plannerAgent';
import type { ChosenItem, KeptPhoto } from './tripPlan';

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
  if (typeof o.estUsd === 'number') {
    if (o.estUsd === 0 && isKnownPaidSight(`${o.label} ${o.place ?? ''}`)) return base; // never "Free" for a ticketed sight (P0, Jan 2 2027)
    return { ...base, usd: o.estUsd, priceKind: 'estimate', source: 'Fujin AI estimate' };
  }
  return base;
}


/**
 * Cards in price order with tier badges that match the prices (Dec 18,
 * 2026): the cheapest priced card is Cheapest, the dearest Premium, one in
 * between Best value. A model's tier that contradicts the prices is
 * replaced; unpriced cards keep no tier and follow the priced ones.
 */
export function orderByTier(list: ResolvedOption[]): ResolvedOption[] {
  const priced = list.filter((r) => r.usd !== null).sort((a, b) => (a.usd as number) - (b.usd as number));
  const unpriced = list.filter((r) => r.usd === null).map((r) => ({ ...r, option: { ...r.option, tier: undefined } }));
  const withTier = (r: ResolvedOption, tier: OfferedOption['tier']) => ({ ...r, option: { ...r.option, tier } });
  if (priced.length < 2 || priced[0].usd === priced[priced.length - 1].usd) {
    return [...priced.map((r) => withTier(r, undefined)), ...unpriced];
  }
  const last = priced.length - 1;
  const middle = priced.slice(1, last);
  // Best value: the middle card the model called best, else the cheapest middle one.
  const best = middle.find((r) => r.option.tier === 'best') ?? middle[0] ?? null;
  const out = priced.map((r, i) => {
    if (i === 0) return withTier(r, 'cheapest');
    if (i === last) return withTier(r, priced.length === 2 && r.option.tier !== 'premium' ? 'best' : 'premium');
    return withTier(r, r === best ? 'best' : undefined);
  });
  return [...out, ...unpriced];
}

/** Tiers this step has no priced option for — said plainly under the cards. */
export function missingTiers(ordered: ResolvedOption[]): string[] {
  const have = new Set(ordered.map((r) => r.option.tier).filter(Boolean));
  return (
    [
      ['cheapest', 'Cheapest'],
      ['best', 'Best value'],
      ['premium', 'Premium'],
    ] as const
  )
    .filter(([k]) => !have.has(k))
    .map(([, name]) => name);
}

/**
 * Every live result of this step's search that no card points at yet
 * (Dec 21, 2026: all options, not three). Each becomes a card with the
 * offer's own id, so it resolves to the live price like any other. Test
 * and sandbox results never become cards.
 */
export function liveOptions(
  step: string,
  offered: OfferedOption[],
  flights: FlightsResult | null,
  stays: Record<string, StaysResult>,
  activities: Record<string, ActivitiesResult> = {}
): OfferedOption[] {
  const used = new Set(offered.map((o) => o.ref).filter(Boolean));
  const labels = new Set(offered.map((o) => o.label.toLowerCase()));
  const out: OfferedOption[] = [];
  const add = (o: OfferedOption) => {
    let label = o.label;
    for (let n = 2; labels.has(label.toLowerCase()); n++) label = `${o.label} (${n})`;
    labels.add(label.toLowerCase());
    out.push({ ...o, label });
  };
  const city = offered.find((o) => o.city)?.city ?? null;
  if (step === 'flights' && flights?.live) {
    for (const f of flights.offers) {
      if (!f.id || used.has(f.id) || f.currency !== 'USD') continue;
      const when = f.departTime && f.arriveTime ? ` ${f.departTime}–${f.arriveTime}` : '';
      add({ label: `${f.airline} ${f.stops === 0 ? 'nonstop' : `${f.stops} stop${f.stops === 1 ? '' : 's'}`}${when}`, detail: `${flights.from} to ${flights.to}${f.duration ? `, ${f.duration}` : ''}`, kind: 'flight', ref: f.id });
    }
  }
  if (step === 'stay') {
    const results = city && stays[city] ? [stays[city]] : Object.values(stays);
    for (const r of results) {
      if (!r.live) continue;
      for (const h of r.stays) {
        if (!h.id || used.has(h.id) || h.currency !== 'USD') continue;
        add({ label: h.name, place: h.name, city: r.city, detail: `${h.stars ? `${h.stars}-star hotel` : 'Hotel'} in ${r.city}`, kind: 'stay', ref: h.id });
      }
    }
  }
  if (step === 'activities') {
    const results = city && activities[city] ? [activities[city]] : Object.values(activities);
    for (const r of results) {
      if (!r.live) continue;
      for (const a of r.activities) {
        if (used.has(a.id)) continue;
        add({ label: a.title, place: a.title, city: r.city, detail: a.durationText ?? '', kind: 'activity', ref: a.id });
      }
    }
  }
  return out;
}

/** Three cards: when a fourth came, the cheapest, the Best value one and the dearest stay. */
export function topThree(ordered: ResolvedOption[]): ResolvedOption[] {
  if (ordered.length <= 3) return ordered;
  const pick = (t: OfferedOption['tier']) => ordered.find((r) => r.option.tier === t);
  const named = [pick('cheapest'), pick('best'), pick('premium')].filter((r): r is ResolvedOption => Boolean(r));
  const rest = ordered.filter((r) => !named.includes(r));
  const keep = new Set([...named, ...rest].slice(0, 3));
  return ordered.filter((r) => keep.has(r));
}

/** The pick a card becomes: label, price, source and the live offer's own link. */
export function chosenFrom(step: string, r: ResolvedOption, extra: { why?: string; city?: string | null; photo?: KeptPhoto; terms?: string } = {}): ChosenItem {
  const o = r.option;
  return {
    step,
    label: o.label,
    usd: r.usd,
    priceKind: r.priceKind,
    source: r.source,
    checkedAt: r.checkedAt,
    bookUrl: r.flight?.bookUrl ?? r.activity?.bookUrl ?? null,
    city: extra.city ?? o.city ?? null,
    place: o.place ?? null,
    own: false,
    ...(o.kind ? { kind: o.kind } : {}),
    ...(o.tier ? { tier: o.tier } : {}),
    ...(o.day ? { day: o.day } : {}),
    ...(o.slot ? { slot: o.slot } : {}),
    ...(typeof o.lat === 'number' && typeof o.lng === 'number' ? { lat: o.lat, lng: o.lng } : {}),
    ...(o.way ? { way: o.way } : {}),
    ...(o.facts?.length ? { facts: o.facts } : {}),
    ...(extra.terms ? { terms: extra.terms } : {}),
    ...(extra.why ? { why: extra.why } : {}),
    ...(extra.photo ? { photo: extra.photo } : {}),
  };
}
