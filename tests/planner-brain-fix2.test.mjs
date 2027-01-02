// Planner brain fix 2 (real-AI audit, Dec 25 2026). Europe, New York,
// May 10–25 2027, 2 adults, Lisbon → Madrid → Barcelona → Paris → Rome →
// Athens. Each test is one failure the audit found on the deployed preview:
//  1. "from NY" in the first message was ignored and asked again;
//  2. chat "Everything is chosen $6,482" vs card Draft / Bookable $0;
//  3. Day 16 "Athens back to Lisbon" + "Fly home from Lisbon" on an open-jaw trip;
//  4. one ground price ($600) on 3 legs, an aggregate Omio title, and
//     "Enter Madrid to Barcelona" on Lisbon → Madrid;
//  5. the international $1,200 on day 1 and again on day 16, total unchanged
//     after the departure city was given;
//  6. no travel rows on days 6/9/12/14;
//  7. free sights said "No booking partner yet".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { originOf, namedOrigin } from '../lib/sayGuard.ts';
import { effectiveChosen, planStatusLine, planTotal, totalSplit, validateAssembled, validatePlan, withLeg, legOfPick } from '../lib/tripLogic.ts';
import { assemblePlan, repriceForDeparture, settleFromDraft } from '../lib/planAssembly.ts';
import { wrongHome, homeProblem } from '../lib/offerGuard.ts';
import { slotOf, withChoice } from '../lib/tripPlan.ts';
import { groundWay } from '../lib/railRoutes.ts';

const C = {
  Lisbon: { city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14 },
  Madrid: { city: 'Madrid', country: 'Spain', lat: 40.42, lng: -3.7 },
  Barcelona: { city: 'Barcelona', country: 'Spain', lat: 41.39, lng: 2.17 },
  Paris: { city: 'Paris', country: 'France', lat: 48.86, lng: 2.35 },
  Rome: { city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5 },
  Athens: { city: 'Athens', country: 'Greece', lat: 37.98, lng: 23.73 },
};
const NIGHTS = [['Lisbon', 3], ['Madrid', 2], ['Barcelona', 3], ['Paris', 3], ['Rome', 2], ['Athens', 2]];
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function europe(over = {}) {
  const days = [];
  let d = 1;
  for (const [city, n] of NIGHTS) for (let i = 0; i < n; i++) days.push({ day: d, date: addDays('2027-05-10', d - 1), city, title: '', summary: '', activities: [] }), d++;
  days.push({ day: 16, date: '2027-05-25', city: 'Athens', title: '', summary: '', activities: [] });
  // Two of the audit's lines: a free sight and a restaurant.
  days[1].activities.push({ time: '10:00', title: 'Walk the Alfama', kind: 'sight', place: 'Alfama', description: '', lat: 38.711, lng: -9.13, durationMin: 120, estCostUsd: 0 });
  days[1].activities.push({ time: '20:00', title: 'Dinner at Taberna da Rua das Flores', kind: 'food', place: 'Taberna da Rua das Flores', description: '', lat: 38.71, lng: -9.14, durationMin: 90, estCostUsd: 45 });
  return {
    title: 'Six capitals in 15 nights',
    summary: '',
    origin: 'New York',
    startDate: '2027-05-10',
    endDate: '2027-05-25',
    adults: 2,
    children: 0,
    childAges: [],
    budget: 'mid',
    pace: 'moderate',
    stops: NIGHTS.map(([c, n]) => ({ ...C[c], nights: n, stayArea: '' })),
    days,
    tiers: [{ name: 'Best value', flightsUsd: 1200, staysUsd: 3000, totalUsd: 6482 }],
    tips: [],
    food: [],
    ...over,
  };
}
const pick = (o) => ({ usd: null, priceKind: 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, city: null, place: null, own: false, ...o });
/** What the audit's model left: one round trip, one aggregate ground price, the stays. */
const auditPicks = () => [
  pick({ step: 'flights', label: 'Round trip to Lisbon', usd: 1200, city: 'Lisbon' }),
  pick({ step: 'ground', label: 'Lisbon to Madrid to Barcelona to Paris to Rome to Athens overland', usd: 600, city: 'Madrid' }),
  ...NIGHTS.map(([city, n]) => pick({ step: 'stay', label: `Central hotel in ${city}`, usd: 250 * n, city })),
  pick({ step: 'activities', label: 'Walk the Alfama', usd: 0, city: 'Lisbon', place: 'Alfama', day: 2, slot: 'morning' }),
  pick({ step: 'food', label: 'Taberna da Rua das Flores', usd: 90, city: 'Lisbon', place: 'Taberna da Rua das Flores', day: 2, slot: 'dinner', kind: 'restaurant' }),
];
const config = { slots: { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/abc' } };
const LEG_DAYS = { 'Lisbon>Madrid': 4, 'Madrid>Barcelona': 6, 'Barcelona>Paris': 9, 'Paris>Rome': 12, 'Rome>Athens': 14 };

test('1. the departure city is read from the first message, "from NY" included', () => {
  const first = 'Plan a Europe trip from NY May 10-25 2027 for 2 adults: Lisbon, Madrid, Barcelona, Paris, Rome, Athens';
  assert.equal(originOf(first), 'New York');
  assert.equal(namedOrigin(first), true, 'the origin card is never offered when it was said');
  assert.equal(originOf('2 weeks in Japan, leaving Boston in April'), 'Boston');
  assert.equal(originOf('Trip from New York City (JFK) to Paris'), 'New York City (JFK)');
  assert.equal(originOf('From May 10 to 25 in Italy'), null, 'a date is not a city');
  assert.equal(originOf('Rome trip from Dec 3'), null);
  // The route passes it to the model and fills it into a draft that forgot it.
  const route = readFileSync(new URL('../app/api/planner/route.ts', import.meta.url), 'utf8');
  assert.match(route, /originOf\)/);
  assert.match(route, /Never ask for the departure city/);
  assert.match(route, /origin: toldOrigin/);
});

test('2. one status source: the chat line is the validator\u2019s, never "Everything is chosen"', () => {
  const draft = europe({ origin: null });
  const picks = auditPicks();
  const line = planStatusLine(draft, picks);
  assert.equal(line.status, 'draft');
  assert.match(line.text, /^Draft — needs departure\./);
  assert.doesNotMatch(line.text, /Everything is chosen/);
  // Same numbers as the card's split.
  const split = totalSplit(draft, picks);
  assert.equal(line.split.totalUsd, split.totalUsd);
  assert.equal(split.bookableUsd, 0);
  assert.match(line.text, new RegExp(`\\$${split.estimateUsd.toLocaleString('en-US')} estimated`));
  // P1 (Jan 2 2027): the line names what is missing, not only how many.
  assert.match(line.text, /Not priced yet and not in the total: Lisbon → Madrid/);
  assert.ok(split.missing.length >= split.excluded.length);
  // The route sends the validator's line and drops the model's own claims.
  const route = readFileSync(new URL('../app/api/planner/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /Everything is chosen\. Your picks/);
  assert.match(route, /planStatusLine\(final, chosenNow\)/);
  assert.match(route, /\(everything\|all\)\(/);
  // The chat check fails a chat that contradicts the plan.
  const plan = assemblePlan(draft, picks, config);
  const chat = validateAssembled(draft, plan.days, 'Everything is chosen. Your picks come to $6,482.');
  assert.ok(chat.issues.some((i) => i.code === 'chat-contradiction'));
});

test('3. open-jaw: no ride back to Lisbon and no flight home from Lisbon, on day 16 or anywhere', () => {
  for (const origin of ['New York', null]) {
    const trip = europe({ origin });
    const plan = assemblePlan(trip, auditPicks(), config);
    const all = plan.days.flatMap((d) => d.lines.map((l) => ({ day: d.day, ...l })));
    const words = all.map((l) => `${l.title} ${l.note ?? ''} ${l.description}`).join(' | ');
    assert.doesNotMatch(words, /back to Lisbon|Athens to Lisbon|home from Lisbon/i, words);
    const day16 = plan.days.find((d) => d.day === 16).lines.map((l) => l.title);
    assert.deepEqual(day16, [origin ? 'Fly home to New York from Athens' : 'Fly home from Athens']);
    assert.deepEqual(validateAssembled(trip, plan.days).issues.filter((i) => i.code === 'return-contradiction'), []);
  }
  // The validator fails a render that still has the legacy lines.
  const trip = europe();
  const legacy = [{ day: 16, lines: [{ key: 'ground|back', step: 'ground', title: 'Athens back to Lisbon', description: '', note: '', item: null, link: null }, { key: 'flights|back', step: 'flights', title: 'Fly home from Lisbon', description: '', item: null, link: null }] }];
  const found = validateAssembled(trip, legacy).issues.filter((i) => i.code === 'return-contradiction').map((i) => i.key);
  assert.deepEqual(found, ['ground|back', 'flights|back']);
  // …and a chat that flies home from the first city.
  assert.ok(validateAssembled(trip, [], 'You fly home from Lisbon on May 25.').issues.some((i) => i.code === 'chat-contradiction'));
});

test('3b. the old "home from the city you landed in" guard now enforces open-jaw', () => {
  const trip = europe();
  assert.ok(wrongHome('You fly home from Lisbon.', trip), 'home from the first city is wrong');
  assert.equal(wrongHome('You fly home from Athens.', trip), null, 'home from the last city is right');
  assert.equal(wrongHome('You fly home from Lisbon.', trip, 'I want a round trip to Lisbon'), null, 'unless the traveler asked');
  const cards = { step: 'flights', question: 'Which flight?', options: [{ label: 'Round trip to Lisbon', detail: 'JFK–LIS and back' }, { label: 'TAP', detail: 'Return from Lisbon' }] };
  assert.match(homeProblem(cards, trip), /open-jaw.*home from Athens/);
  assert.equal(groundWay(trip), 'one_way', 'legs between cities are one way');
});

test('4. one priced item per leg: the aggregate $600 is never copied onto legs', () => {
  const trip = europe();
  const picks = auditPicks();
  const eff = effectiveChosen(trip, picks);
  assert.equal(eff.chosen.some((c) => /overland/.test(c.label)), false);
  assert.match(eff.dropped[0].reason, /several legs at once \(\$600\)/);
  assert.ok(validatePlan(trip, picks).issues.some((i) => i.code === 'aggregate-price'));
  const plan = assemblePlan(trip, picks, config);
  const rows = plan.days.flatMap((d) => d.lines.filter((l) => l.step === 'ground').map((l) => ({ day: d.day, ...l })));
  assert.equal(rows.length, 5);
  for (const r of rows) {
    assert.equal(r.item, null, `${r.title}: no price copied`);
    assert.equal(r.note, 'Not priced yet');
    assert.equal(r.choose, 'ground');
    assert.doesNotMatch(r.title, /overland/);
  }
  // Each Omio search names its own leg (never "Madrid to Barcelona" on Lisbon → Madrid).
  for (const r of rows.filter((x) => x.link?.hint)) {
    const m = /Enter (.+?) to (.+?) and your date/.exec(r.link.hint);
    assert.ok(m && r.title.includes(m[1]) && r.title.includes(m[2]), `${r.title} → ${r.link.hint}`);
  }
  assert.deepEqual(validateAssembled(trip, plan.days).issues.filter((i) => i.code === 'wrong-leg-hint'), []);
  // A real pick for one leg prices that leg only; picking the next leg keeps it.
  let chosen = withChoice(picks, withLeg(trip, pick({ step: 'ground', label: 'Madrid to Barcelona by train', usd: 140, city: 'Madrid' })));
  chosen = withChoice(chosen, withLeg(trip, pick({ step: 'ground', label: 'Fly Lisbon to Madrid', usd: 180, city: 'Lisbon' })));
  assert.equal(chosen.filter((c) => c.leg).length, 2, 'two legs, two slots');
  assert.notEqual(slotOf(chosen.find((c) => c.leg === 'madrid>barcelona')), slotOf(chosen.find((c) => c.leg === 'lisbon>madrid')));
  const priced = assemblePlan(trip, chosen, config).days.flatMap((d) => d.lines.filter((l) => l.step === 'ground').map((l) => [d.day, l.title, l.item?.usd ?? null]));
  assert.deepEqual(priced, [[4, 'Fly Lisbon to Madrid', 180], [6, 'Madrid to Barcelona by train', 140], [9, 'Barcelona to Paris: train or flight', null], [12, 'Fly Paris to Rome', null], [14, 'Fly Rome to Athens', null]]);
  assert.equal(legOfPick(trip, chosen.find((c) => c.leg === 'lisbon>madrid')).day, 4);
});

test('5. the international ticket is priced once, and a new departure reprices it with the difference', () => {
  const trip = europe();
  const plan = assemblePlan(trip, auditPicks(), config);
  const priced = plan.days.flatMap((d) => d.lines.filter((l) => l.step === 'flights' && l.item?.usd != null).map((l) => d.day));
  assert.deepEqual(priced, [1], 'the $1,200 is on day 1 only');
  const home = plan.days.find((d) => d.day === 16).lines[0];
  assert.equal(home.item, null);
  assert.equal(home.note, 'Priced once, in your day 1 flights');
  assert.deepEqual(validateAssembled(trip, plan.days).issues.filter((i) => i.code === 'price-repeated'), []);
  // The departure arrives: the flight estimate comes from the new draft, with before → after.
  const before = europe({ origin: null });
  const after = europe({ tiers: [{ name: 'Best value', flightsUsd: 1450, staysUsd: 3000, totalUsd: 6900 }] });
  const moved = repriceForDeparture(before, after, auditPicks());
  const fly = moved.chosen.find((c) => c.step === 'flights');
  assert.equal(fly.usd, 1450);
  assert.equal(fly.label, 'Flights New York to Lisbon, home from Athens');
  const t0 = planTotal(before, auditPicks()).totalUsd;
  const t1 = planTotal(after, moved.chosen).totalUsd;
  assert.equal(t1 - t0, 250);
  assert.equal(moved.note, `Departure set to New York. Flights $1,200 → $1,450 (Fujin AI estimate, not a live fare). Total $${t0.toLocaleString('en-US')} → $${t1.toLocaleString('en-US')}.`);
  // Same estimate: said so, honestly.
  assert.match(repriceForDeparture(before, europe(), auditPicks()).note, /stays \$1,200: it is an estimate, not a live fare from New York/);
});

test('6. every leg day has its travel row (days 4, 6, 9, 12, 14)', () => {
  const trip = europe();
  for (const picks of [auditPicks(), settleFromDraft(trip, [])]) {
    const plan = assemblePlan(trip, picks, config);
    for (const [leg, day] of Object.entries(LEG_DAYS)) {
      const [a, b] = leg.split('>');
      const row = plan.days.find((d) => d.day === day).lines.find((l) => (l.step === 'ground' || l.step === 'flights') && l.title.includes(a) && l.title.includes(b));
      assert.ok(row, `day ${day}: ${leg}`);
    }
    assert.deepEqual(validateAssembled(trip, plan.days).issues.filter((i) => i.code === 'missing-travel-row'), []);
  }
  // "Let Fujin pick the rest" makes one unpriced pick per leg, never one bundled price.
  const settled = settleFromDraft(trip, []).filter((c) => c.step === 'ground');
  assert.deepEqual(settled.map((c) => [c.leg, c.usd]), [['lisbon>madrid', null], ['madrid>barcelona', null], ['barcelona>paris', null], ['paris>rome', null], ['rome>athens', null]]);
  assert.equal(settleFromDraft(trip, []).find((c) => c.step === 'flights').label, 'Flights New York to Lisbon, home from Athens');
});

test('7. free sights and restaurants: a map link, never "No booking partner yet"', () => {
  const trip = europe();
  for (const picks of [auditPicks(), []]) {
    const plan = assemblePlan(trip, picks, config);
    const lines = plan.days.flatMap((d) => d.lines);
    assert.equal(lines.some((l) => /No booking partner/i.test(l.note ?? '')), false);
    const alfama = lines.find((l) => l.title === 'Walk the Alfama');
    assert.equal(alfama.link, null);
    assert.match(alfama.mapUrl, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Alfama%2C%20Lisbon$/);
    const dinner = lines.find((l) => /Taberna/.test(l.title));
    assert.equal(dinner.link, null, 'no made-up reservation link');
    assert.match(dinner.mapUrl, /google\.com\/maps\/search/);
  }
  const src = readFileSync(new URL('../components/planner/PlanDays.tsx', import.meta.url), 'utf8');
  assert.match(src, /data-testid="line-map"/);
});

test('8. the total, line by line: priced lines = Bookable + Estimated = the one total', () => {
  const trip = europe();
  const picks = [...auditPicks(), pick({ step: 'ground', label: 'Madrid to Barcelona by train', usd: 140, city: 'Madrid', leg: 'madrid>barcelona', priceKind: 'live', bookUrl: 'https://omio.sjv.io/abc' })];
  const plan = assemblePlan(trip, picks, config);
  const lineSum = plan.days.flatMap((d) => d.lines).reduce((n, l) => n + (l.item && !l.derived && l.item.usd !== null ? l.item.usd : 0), 0);
  const split = totalSplit(trip, picks);
  const total = planTotal(trip, picks);
  // 1200 flights + 3750 stays (250 × 15) + 0 sight + 90 dinner + 140 train; the $600 aggregate is out.
  assert.equal(lineSum, 1200 + 3750 + 0 + 90 + 140);
  assert.equal(split.bookableUsd, 140);
  assert.equal(split.estimateUsd, 1200 + 3750 + 90);
  assert.equal(split.bookableUsd + split.estimateUsd, lineSum);
  assert.equal(total.totalUsd, lineSum);
  assert.equal(planStatusLine(trip, picks).split.totalUsd, lineSum);
  assert.equal(split.excluded.length, 4, '4 legs not priced');
});
