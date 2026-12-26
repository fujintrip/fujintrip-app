// Planner brain checks (owner, Dec 25 2026): open-jaw route, leg modes,
// pace, the sanity validator and the total split, on the owner's failing
// Europe example: Lisbon → Madrid → Barcelona → Paris → Rome → Athens,
// New York, May 10–25 2027, 15 nights, 2 adults.
import test from 'node:test';
import assert from 'node:assert/strict';
import { optimizeOrder, legMode, tripLegs, paceCheck, validatePlan, totalSplit, accurateTitle, railTime } from '../lib/tripLogic.ts';
import { stayFloor, roomsFor } from '../lib/stayFloors.ts';

const C = {
  Lisbon: { city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14 },
  Madrid: { city: 'Madrid', country: 'Spain', lat: 40.42, lng: -3.7 },
  Barcelona: { city: 'Barcelona', country: 'Spain', lat: 41.39, lng: 2.17 },
  Paris: { city: 'Paris', country: 'France', lat: 48.86, lng: 2.35 },
  Rome: { city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5 },
  Athens: { city: 'Athens', country: 'Greece', lat: 37.98, lng: 23.73 },
  Florence: { city: 'Florence', country: 'Italy', lat: 43.77, lng: 11.26 },
};
const stop = (c, nights) => ({ ...C[c], nights, stayArea: '' });

function europe(over = {}) {
  return {
    title: 'Six capitals in 15 nights',
    summary: '',
    origin: 'New York',
    startDate: '2027-05-10',
    endDate: '2027-05-25',
    adults: 2,
    children: 0,
    budget: 'mid',
    pace: 'moderate',
    stops: [stop('Lisbon', 3), stop('Madrid', 2), stop('Barcelona', 3), stop('Paris', 3), stop('Rome', 2), stop('Athens', 2)],
    days: [],
    tiers: [],
    tips: [],
    food: [],
    ...over,
  };
}
const item = (o) => ({ step: 'ground', label: '', usd: null, priceKind: 'estimate', source: 'test', checkedAt: null, bookUrl: null, ...o });

test('Europe example: open-jaw legs on their travel days, each with the right mode', () => {
  const legs = tripLegs(europe());
  const view = legs.map((l) => `${l.day} ${l.from}>${l.to} ${l.mode}`);
  assert.deepEqual(view, [
    '1 New York>Lisbon fly',
    '4 Lisbon>Madrid fly',
    '6 Madrid>Barcelona train',
    '9 Barcelona>Paris compare',
    '12 Paris>Rome fly',
    '14 Rome>Athens fly',
    '16 Athens>New York fly',
  ]);
  assert.equal(legs[legs.length - 1].kind, 'flight-home');
  assert.equal(legs[legs.length - 1].date, '2027-05-25');
  assert.ok(!legs.some((l) => l.from === 'Athens' && l.to === 'Lisbon'), 'never Athens → Lisbon');
  assert.match(legs[2].choice.reason, /2h30/);
  assert.match(legs[3].choice.reason, /6h36/);
});

test('return to start only when asked', () => {
  const legs = tripLegs(europe(), { returnToStart: true });
  assert.ok(legs.some((l) => l.from === 'Athens' && l.to === 'Lisbon'));
  assert.equal(legs[legs.length - 1].from, 'Lisbon');
});

test('leg mode rules: <4h train, 4–6h compare, >6h or no rail fly, short no-rail drive', () => {
  assert.equal(legMode(C.Madrid, C.Barcelona).mode, 'train');
  assert.equal(legMode(C.Rome, C.Florence).mode, 'train');
  assert.equal(legMode(C.Lisbon, C.Madrid).mode, 'fly');
  assert.equal(legMode(C.Paris, C.Rome).mode, 'fly');
  assert.equal(legMode(C.Rome, C.Athens).mode, 'fly');
  assert.equal(legMode(C.Barcelona, C.Paris).mode, 'compare');
  assert.equal(legMode({ city: 'Paris', lat: 48.86, lng: 2.35 }, { city: 'Milan', lat: 45.46, lng: 9.19 }).mode, 'fly');
  assert.equal(legMode({ city: 'Paris', lat: 48.86, lng: 2.35 }, { city: 'Milan', lat: 45.46, lng: 9.19 }, { scenicTrain: true }).mode, 'compare');
  assert.equal(legMode({ city: 'Naxos', lat: 37.1, lng: 25.38 }, { city: 'Paros', lat: 37.08, lng: 25.15 }).mode, 'drive');
  assert.equal(railTime('Lisboa', 'Madrid').direct, false);
});

test('optimizer keeps the first city, fixes a zig-zag, leaves a good order alone', () => {
  const zig = [C.Lisbon, C.Paris, C.Madrid, C.Athens, C.Barcelona, C.Rome];
  const r = optimizeOrder(zig);
  assert.equal(r.changed, true);
  assert.equal(r.order[0].city, 'Lisbon');
  assert.deepEqual(r.order.map((s) => s.city), ['Lisbon', 'Madrid', 'Barcelona', 'Paris', 'Rome', 'Athens']);
  assert.ok(r.km < r.originalKm);
  const good = optimizeOrder([C.Lisbon, C.Madrid, C.Barcelona, C.Paris, C.Rome, C.Athens]);
  assert.equal(good.changed, false);
});

test('pace: 6 cities / 15 nights is fast and offers drop-a-city or add nights', () => {
  const p = paceCheck(europe());
  assert.equal(p.fast, true);
  assert.equal(p.addNights, 3);
  assert.ok(['Madrid', 'Rome'].includes(p.dropCity));
  assert.match(p.message, /6 cities in 15 nights/);
  assert.equal(paceCheck(europe({ stops: [stop('Rome', 5)] })).fast, false);
});

test('validator: no departure → Draft, never everything chosen', () => {
  const r = validatePlan(europe({ origin: null }), []);
  assert.equal(r.status, 'draft');
  assert.equal(r.draftReason, 'Draft — needs departure');
  const r2 = validatePlan(europe({ origin: null, startDate: null, endDate: null }), []);
  assert.equal(r2.draftReason, 'Draft — needs departure and dates');
});

test('validator catches the Athens → Lisbon contradiction', () => {
  const chosen = [item({ step: 'flights', label: 'Athens → Lisbon', usd: 180 })];
  const r = validatePlan(europe(), chosen);
  assert.ok(r.issues.some((i) => i.code === 'return-contradiction' && /Athens/.test(i.message)));
  assert.equal(r.status, 'draft');
});

test('validator catches unpriced legs and a nights mismatch', () => {
  const r = validatePlan(europe({ endDate: '2027-05-26' }), [item({ step: 'flights', label: 'New York ⇄ Lisbon', usd: 1400, priceKind: 'live', bookUrl: 'x' })]);
  assert.ok(r.issues.some((i) => i.code === 'nights-mismatch' && /15 nights but the dates are 16/.test(i.message)));
  const unpriced = r.issues.filter((i) => i.code === 'unpriced-leg').map((i) => i.message);
  assert.equal(unpriced.length, 5, unpriced.join('\n'));
  assert.ok(unpriced.some((m) => /Madrid → Barcelona \(day 6\)/.test(m)));
});

test('validator catches dates without a year, stays below the sourced floor, and a "capitals" title', () => {
  assert.ok(validatePlan(europe({ startDate: '05-10', endDate: '05-25' }), []).issues.some((i) => i.code === 'needs-dates'));
  const chosen = [item({ step: 'stay', city: 'Paris', label: 'Le Marais hotel', usd: 187 * 3 })];
  const r = validatePlan(europe(), chosen);
  const w = r.issues.find((i) => i.code === 'stay-below-floor');
  assert.ok(w, 'Paris at $187/night is below the floor');
  assert.match(w.message, /\$257/);
  assert.ok(r.issues.some((i) => i.code === 'title'));
  assert.equal(accurateTitle('Six capitals in 15 nights', europe().stops), 'Six cities in 15 nights');
  assert.equal(accurateTitle('Two capitals', [C.Paris, C.Rome]), 'Two capitals');
  assert.equal(stayFloor('Paris').usd, 257);
  assert.equal(roomsFor(2), 1);
  assert.equal(roomsFor(3), 2);
});

test('all legs priced → ready; totals split bookable / estimated / excluded', () => {
  const chosen = [
    item({ step: 'flights', label: 'New York → Lisbon, Athens → New York (open-jaw)', usd: 1600, priceKind: 'live', bookUrl: 'https://example.test' }),
    item({ step: 'ground', label: 'Flight Lisbon → Madrid', usd: 140 }),
    item({ step: 'ground', label: 'Train Madrid → Barcelona', usd: 120, priceKind: 'live', bookUrl: 'https://example.test' }),
    item({ step: 'ground', label: 'Barcelona → Paris train', usd: 220 }),
    item({ step: 'ground', label: 'Paris → Rome flight', usd: 180 }),
    item({ step: 'ground', label: 'Rome → Athens flight', usd: 200 }),
  ];
  const r = validatePlan(europe({ title: 'Six cities' }), chosen);
  assert.equal(r.status, 'ready', JSON.stringify(r.issues));
  const t = totalSplit(europe(), chosen);
  assert.equal(t.bookableUsd, 1720);
  assert.equal(t.estimateUsd, 740);
  assert.equal(t.totalUsd, 2460);
  assert.deepEqual(t.excluded, []);
  const t2 = totalSplit(europe(), chosen.slice(0, 2));
  assert.equal(t2.excluded.length, 4);
});
