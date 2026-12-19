// AI planner trip model (Dec 11, 2026 rebuild): the AI's update_trip
// input is untrusted, so sanitizeTrip must clamp, drop and renumber.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/tripPlan.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeTrip, stopDates, mapPoints, tripNights, travelerLabel, googleFlightsUrl } from '../lib/tripPlan.ts';

const good = {
  title: 'Lisbon & Porto',
  summary: 'Two cities.',
  origin: 'New York',
  startDate: '2027-03-01',
  endDate: '2027-03-06',
  adults: 2,
  children: 0,
  budget: 'mid',
  pace: 'moderate',
  stops: [
    { city: 'Lisbon', country: 'Portugal', nights: 3, lat: 38.72, lng: -9.14, stayArea: 'Alfama' },
    { city: 'Porto', country: 'Portugal', nights: 2, lat: 41.15, lng: -8.61, stayArea: 'Ribeira' },
  ],
  days: [
    { date: '2027-03-01', city: 'Lisbon', title: 'Arrive', summary: '', activities: [
      { time: '15:00', title: 'Miradouro', kind: 'sight', place: 'Miradouro da Graça', description: '', lat: 38.716, lng: -9.131, durationMin: 60, estCostUsd: 0 },
    ] },
  ],
  tiers: [
    { name: 'Cheapest', totalUsd: 2100, note: 'hostels' },
    { name: 'Best value', totalUsd: 3200, note: '' },
    { name: 'Premium', totalUsd: 6100, note: '' },
  ],
  tips: ['Get a Viva Viagem card'],
};

test('sanitizeTrip: a valid plan passes through intact', () => {
  const t = sanitizeTrip(good);
  assert.ok(t);
  assert.equal(t.stops.length, 2);
  assert.equal(t.days[0].activities[0].lat, 38.716);
  assert.deepEqual(t.tiers.map((x) => x.totalUsd), [2100, 3200, 6100]);
  assert.equal(tripNights(t), 5);
  assert.equal(travelerLabel(t), '2 adults');
});

test('sanitizeTrip: no title or no content means no plan', () => {
  assert.equal(sanitizeTrip({ ...good, title: '' }), null);
  assert.equal(sanitizeTrip({ ...good, stops: [], days: [] }), null);
  assert.equal(sanitizeTrip('nope'), null);
  assert.equal(sanitizeTrip(null), null);
});

test('sanitizeTrip: bad values are clamped or dropped, never trusted', () => {
  const t = sanitizeTrip({
    ...good,
    adults: 40,
    children: -2,
    budget: 'yacht',
    startDate: '2027-13-45',
    stops: [...good.stops, { city: 'Nowhere', lat: 200, lng: 0 }],
    days: [{ ...good.days[0], activities: [{ title: 'Half point', lat: 10, lng: 'x', kind: 'rocket', estCostUsd: -5 }] }],
    tiers: [{ name: 'Premium', totalUsd: 'lots' }],
  });
  assert.equal(t.adults, 9);
  assert.equal(t.children, 0);
  assert.equal(t.budget, 'mid');
  assert.equal(t.startDate, null);
  assert.equal(t.stops.length, 2, 'a stop with an impossible latitude is dropped');
  const a = t.days[0].activities[0];
  assert.equal(a.lat, null, 'a point needs both coordinates');
  assert.equal(a.lng, null);
  assert.equal(a.kind, 'sight');
  assert.equal(a.estCostUsd, null);
  assert.deepEqual(t.tiers.map((x) => x.name), ['Cheapest', 'Best value', 'Premium'], 'always the three tiers, in order');
  assert.ok(t.tiers.every((x) => x.totalUsd === null));
});

test('sanitizeTrip: days are renumbered from 1, whatever the model sent', () => {
  const t = sanitizeTrip({ ...good, days: [{ ...good.days[0], day: 7 }, { ...good.days[0], day: 7 }] });
  // Its stops and dates agree on 5 nights, so the missing days are there too.
  assert.deepEqual(t.days.map((d) => d.day), [1, 2, 3, 4, 5, 6]);
});

test('stopDates: check-in/out walk forward from the start date', () => {
  const t = sanitizeTrip(good);
  assert.deepEqual(stopDates(t), [
    { city: 'Lisbon', checkin: '2027-03-01', checkout: '2027-03-04' },
    { city: 'Porto', checkin: '2027-03-04', checkout: '2027-03-06' },
  ]);
  assert.deepEqual(stopDates({ ...t, startDate: null }), []);
});

test('mapPoints: activities first, stops when no activity has coordinates', () => {
  const t = sanitizeTrip(good);
  assert.equal(mapPoints(t).length, 1);
  const noPins = sanitizeTrip({ ...good, days: [] });
  assert.deepEqual(mapPoints(noPins).map((p) => p.label), ['Lisbon', 'Porto']);
});

test('googleFlightsUrl: one-way and round trip', () => {
  assert.ok(googleFlightsUrl('New York', 'Lisbon', '2027-03-01', '2027-03-06').includes('through%202027-03-06'));
  assert.ok(!googleFlightsUrl('New York', 'Lisbon', '2027-03-01').includes('through'));
});
