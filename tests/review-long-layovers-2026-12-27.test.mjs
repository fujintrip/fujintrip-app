// Review #12 (Dec 27, 2026): "Best value first" ranked live fares by
// price alone, so a slightly cheaper trip with a 14-hour overnight
// layover beat a short nonstop. Best value now weighs flying time and
// long or overnight layovers; cheapest is still price alone. Cards
// with such a layover carry a "Long layover" or "Overnight layover"
// badge.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/review-long-layovers-2026-12-27.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestValueScore, layoverBadge, layoverFlags } from '../lib/duffel.ts';
import { mergeFlightOptions } from '../lib/flightOptions.ts';
import { sortFareOffers } from '../lib/searchPlaces.ts';
import { sortIgnavItineraries } from '../lib/ignav.ts';
import { sortLetsfgItineraries } from '../lib/letsfg.ts';

const seg = (from, to, departIso, arriveIso) => ({ carrierName: 'Test Air', from, to, departIso, arriveIso });

// JFK → LHR → FCO, landing 21:00 and leaving 11:00 the next day.
const overnight = {
  airline: 'Test Air',
  stops: 1,
  departMinutes: 600,
  durationMinutes: 26 * 60,
  price: 500,
  segments: [
    seg('JFK', 'LHR', '2027-03-01T10:00:00-05:00', '2027-03-01T21:00:00+00:00'),
    seg('LHR', 'FCO', '2027-03-02T11:00:00+00:00', '2027-03-02T14:30:00+01:00'),
  ],
};
// Same day, 7 hours on the ground.
const longSameDay = {
  airline: 'Test Air',
  stops: 1,
  departMinutes: 480,
  durationMinutes: 18 * 60,
  price: 520,
  segments: [
    seg('JFK', 'LHR', '2027-03-01T08:00:00-05:00', '2027-03-01T05:00:00+00:00'),
    seg('LHR', 'FCO', '2027-03-01T12:00:00+00:00', '2027-03-01T15:30:00+01:00'),
  ],
};
const shortConnection = {
  airline: 'Other Air',
  stops: 1,
  departMinutes: 540,
  durationMinutes: 11 * 60,
  price: 540,
  segments: [
    seg('JFK', 'LHR', '2027-03-01T09:00:00-05:00', '2027-03-01T21:00:00+00:00'),
    seg('LHR', 'FCO', '2027-03-01T22:30:00+00:00', '2027-03-02T01:30:00+01:00'),
  ],
};
const nonstop = { airline: 'Direct Air', stops: 0, departMinutes: 600, durationMinutes: 9 * 60, price: 560 };

test('layover flags: overnight and long are read from the segment times', () => {
  assert.deepEqual(layoverFlags(overnight), { long: true, overnight: true });
  assert.deepEqual(layoverFlags(longSameDay), { long: true, overnight: false });
  assert.deepEqual(layoverFlags(shortConnection), { long: false, overnight: false });
  assert.deepEqual(layoverFlags(nonstop), { long: false, overnight: false });
});

test('a short connection past midnight still reads as overnight', () => {
  // 23:30 → 00:40 is a 70-minute stop across midnight: it IS on a
  // later calendar day, so it reads as overnight — the traveler is in
  // the airport past midnight.
  const pastMidnight = {
    ...shortConnection,
    segments: [
      seg('JFK', 'LHR', '2027-03-01T11:00:00-05:00', '2027-03-01T23:30:00+00:00'),
      seg('LHR', 'FCO', '2027-03-02T00:40:00+00:00', '2027-03-02T03:40:00+01:00'),
    ],
  };
  assert.equal(layoverBadge(pastMidnight), 'Overnight layover');
});

test('a layover with no times gets no badge and no penalty', () => {
  const noTimes = { ...overnight, segments: [seg('JFK', 'LHR'), seg('LHR', 'FCO')] };
  assert.equal(layoverBadge(noTimes), null);
  assert.deepEqual(layoverFlags(noTimes), { long: false, overnight: false });
});

test('badges: overnight wins over long; short connections and nonstops get none', () => {
  assert.equal(layoverBadge(overnight), 'Overnight layover');
  assert.equal(layoverBadge(longSameDay), 'Long layover');
  assert.equal(layoverBadge(shortConnection), null);
  assert.equal(layoverBadge(nonstop), null);
});

test('best value score: price raised by hours flown and long/overnight layovers', () => {
  assert.equal(bestValueScore(560, [nonstop]), 560 * (1 + 0.09));
  assert.equal(bestValueScore(500, [overnight]), 500 * (1 + 0.26 + 0.1 + 0.15));
  assert.ok(bestValueScore(500, [overnight]) > bestValueScore(560, [nonstop]));
});

test('best value puts the long-layover trips last; cheapest keeps price order', () => {
  const offers = [overnight, longSameDay, shortConnection, nonstop];
  assert.deepEqual(sortFareOffers(offers, 'cheapest').map((o) => o.price), [500, 520, 540, 560]);
  // Scores: 540 x 1.11 = 599, 560 x 1.09 = 610, 520 x 1.28 = 666,
  // 500 x 1.51 = 755. The short trips lead; both long-layover trips
  // drop to the bottom though they are the cheapest.
  assert.deepEqual(sortFareOffers(offers, 'best').map((o) => o.price), [540, 560, 520, 500]);
});

test('the merged grid and the Ignav / LetsFG lists use the same best-value order', () => {
  const trip = (price, legs) => ({ ignavId: `i${price}`, letsfgId: `l${price}`, price, currency: 'USD', priceStatus: 'verified', legs });
  const overnightTrip = trip(500, [overnight]);
  const nonstopTrip = trip(560, [nonstop]);
  assert.equal(sortIgnavItineraries([overnightTrip, nonstopTrip], 'best')[0].price, 560);
  assert.equal(sortLetsfgItineraries([overnightTrip, nonstopTrip], 'best')[0].price, 560);
  assert.equal(sortIgnavItineraries([nonstopTrip, overnightTrip], 'cheapest')[0].price, 500);
  const merged = mergeFlightOptions({
    tripType: 'oneway',
    out: [overnight],
    back: [],
    ignavItineraries: [nonstopTrip],
    sort: 'best',
  });
  assert.equal(merged[0].kind, 'ignav', 'the nonstop Ignav trip ranks above the cheaper overnight Duffel fare');
  const cheapest = mergeFlightOptions({ tripType: 'oneway', out: [overnight], back: [], ignavItineraries: [nonstopTrip], sort: 'cheapest' });
  assert.equal(cheapest[0].kind, 'duffel-oneway');
});

test('every fare card shows the layover badge', () => {
  const src = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');
  assert.match(src, /const stopBadge = layoverBadge\(offer\)/);
  assert.match(src, /className="fare-card-layover-badge">\{stopBadge\}/);
});
