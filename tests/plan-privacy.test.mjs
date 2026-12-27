// tests/plan-privacy.test.mjs
// Run: node --test --experimental-strip-types tests/plan-privacy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decideVisibility, maskPlanForPublic, maskText, planForViewer } from '../lib/planPrivacy.ts';

test('new trips and auto-saves are private', () => {
  assert.equal(decideVisibility({}).visibility, 'private');
  assert.equal(decideVisibility({ finished: true }).visibility, 'private');
});

test('auto-save keeps what the owner chose', () => {
  assert.equal(decideVisibility({ current: 'public', finished: true }).visibility, 'public');
  assert.equal(decideVisibility({ current: 'private', finished: true }).visibility, 'private');
});

test('only an explicit owner choice makes a finished plan public', () => {
  assert.equal(decideVisibility({ requested: 'public', finished: true }).visibility, 'public');
  assert.equal(decideVisibility({ requested: 'public', finished: false }).visibility, 'private');
  assert.equal(decideVisibility({ requested: 'public', finished: true, isFork: true }).visibility, 'private');
  assert.equal(decideVisibility({ requested: 'private', current: 'public' }).visibility, 'private');
});

test('maskText removes contact details, refs, dates and addresses', () => {
  const s = maskText(
    'Email zach@example.com or call +1 (917) 555-0142. Booking ref ABX93K. Stay at 12 Rua Augusta, Apt 4B on 2027-05-03 for my wife Sara.',
  );
  for (const bad of ['zach@example.com', '555-0142', 'ABX93K', '12 Rua Augusta', '4B', '2027-05-03', 'Sara']) {
    assert.ok(!s.includes(bad), `still contains ${bad}: ${s}`);
  }
});

const plan = {
  title: "Lisbon, 4 days for Sara's birthday",
  summary: 'Leaving New York on May 3, 2027. Call 917 555 0142.',
  origin: 'New York',
  startDate: '2027-05-03',
  endDate: '2027-05-06',
  adults: 2,
  children: 1,
  childAges: [7],
  budget: 'mid-range',
  budgetUsd: 4200,
  dietary: 'gluten free',
  airports: { from: 'JFK', to: 'LIS' },
  ownerPrivate: true,
  notes: 'Door code 4471',
  stops: [{ city: 'Lisbon', nights: 3 }],
  days: [{ date: '2027-05-03', title: 'Alfama', items: [{ time: '10:00', title: 'Castelo de São Jorge', place: 'Castelo', estCostUsd: 17 }] }],
  chosen: [{ name: 'Hotel Avenida', price: '$612', source: 'LiteAPI, live', url: 'https://www.example.com/hotel?aid=fujintrip', bookingRef: 'H7Q2PX', confirmationCode: '991245', email: 'zach@example.com' }],
};

test('public copy keeps the useful plan and drops private fields', () => {
  const { plan: p, authorName, travelMonth, lengthDays } = maskPlanForPublic(plan, { authorName: 'Zach Buzz' });
  assert.equal(authorName, 'A Fujin traveller');
  assert.equal(travelMonth, 'May 2027');
  assert.equal(lengthDays, 4);
  for (const k of ['origin', 'startDate', 'endDate', 'childAges', 'dietary', 'budgetUsd', 'ownerPrivate', 'notes']) {
    assert.ok(!(k in p), `still has ${k}`);
  }
  assert.deepEqual(p.airports, { to: 'LIS' });
  assert.equal(p.adults, 2);
  assert.equal(p.days[0].items[0].title, 'Castelo de São Jorge');
  assert.ok(!('date' in p.days[0]));
  assert.equal(p.days[0].dayNumber, 1);
  assert.equal(p.chosen[0].name, 'Hotel Avenida');
  assert.equal(p.chosen[0].url, 'https://www.example.com/hotel?aid=fujintrip');
  for (const k of ['bookingRef', 'confirmationCode', 'email']) assert.ok(!(k in p.chosen[0]));
  const text = JSON.stringify(p);
  for (const bad of ['Sara', '555', 'May 3', 'zach@', '4471', 'New York']) assert.ok(!text.includes(bad), `leaked ${bad}`);
});

test('input plan is not changed', () => {
  const before = JSON.stringify(plan);
  maskPlanForPublic(plan);
  assert.equal(JSON.stringify(plan), before);
});

test('planForViewer: owner sees all, others see masked or nothing', () => {
  const trip = { plan, owner_id: 'anon:abc', visibility: 'private', author_name: 'Zach' };
  assert.equal(planForViewer(trip, 'anon:abc').plan.origin, 'New York');
  assert.equal(planForViewer(trip, 'anon:xyz'), null);
  const pub = planForViewer({ ...trip, visibility: 'public' }, null);
  assert.ok(!('origin' in pub.plan));
});

test('maskText keeps dotted opening hours and price ranges, still masks phones', () => {
  assert.equal(maskText('Open 09.00 - 17.30 daily'), 'Open 09.00 - 17.30 daily');
  assert.equal(maskText('Price 120.00 - 180.00 EUR'), 'Price 120.00 - 180.00 EUR');
  assert.equal(maskText('Rooms 89,50–120,00 a night'), 'Rooms 89,50–120,00 a night');
  for (const phone of ['555-0199 12', 'call 212.555.0199', '+351 21 123 4567', '(917) 555-0142']) {
    assert.ok(maskText(phone).includes('[phone removed]'), phone);
  }
});
