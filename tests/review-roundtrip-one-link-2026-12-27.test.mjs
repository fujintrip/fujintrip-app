// Review #11 (Dec 27 2026): "One ticket, two providers." A round-trip fare
// linked the day-1 outbound to LetsFG and the flight home to an Aviasales
// search. A round-trip (or open-jaw) ticket keeps one booking link for both
// ways; only a one-way fare sends the way home to a separate, labelled search.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblePlan } from '../lib/planAssembly.ts';

const LETSFG = 'https://letsfg.co/book/abc123';
const config = { travelpayoutsMarker: '12345' };

function trip() {
  const days = [1, 2, 3, 4].map((d) => ({ day: d, date: `2027-05-1${d}`, city: d <= 2 ? 'Lisbon' : 'Madrid', title: '', summary: '', activities: [] }));
  return {
    title: 'Lisbon and Madrid', summary: '', origin: 'New York', startDate: '2027-05-11', endDate: '2027-05-14',
    adults: 2, children: 0, childAges: [], budget: 'mid', pace: 'moderate',
    stops: [
      { city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14, nights: 2, stayArea: '' },
      { city: 'Madrid', country: 'Spain', lat: 40.42, lng: -3.7, nights: 1, stayArea: '' },
    ],
    days, tiers: [], tips: [], food: [],
  };
}
const fly = (over = {}) => ({ step: 'flights', label: 'TAP · round trip', usd: 1200, priceKind: 'live', source: 'LetsFG', checkedAt: new Date().toISOString(), bookUrl: LETSFG, city: 'Lisbon', place: null, own: false, ...over });
const lines = (plan) => plan.days.flatMap((d) => d.lines);

test('a round-trip fare: the flight home opens the same LetsFG ticket as day 1', () => {
  const plan = assemblePlan(trip(), [fly()], config);
  const out = lines(plan).find((l) => l.step === 'flights' && l.key !== 'flights|back');
  const back = lines(plan).find((l) => l.key === 'flights|back');
  assert.ok(out && back, 'both flight lines are on the plan');
  assert.equal(out.link?.url, LETSFG);
  assert.equal(back.link?.url, LETSFG, 'one ticket, one link');
  assert.equal(back.link?.source, 'letsfg');
});

test('a one-way fare: the flight home is a separate search, and the line says so', () => {
  const plan = assemblePlan(trip(), [fly({ label: 'TAP · one way' })], config);
  const back = lines(plan).find((l) => l.key === 'flights|back');
  assert.ok(back);
  assert.notEqual(back.link?.url, LETSFG, 'the outbound ticket does not cover the way home');
  assert.match(back.note ?? '', /one way\. Book the flight home separately/);
});
