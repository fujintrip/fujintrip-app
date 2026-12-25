// All live trips, sortable, paged (owner directive Dec 20 2026,
// report Dec 25 2026: "Why the limitation? … never only 3").
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/flight-all-options.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mergeFlightOptions, dedupeTrips, tripIdentity, flightPage, FLIGHT_PAGE_SIZE, liveTripsHeader, flightOptionStops } from '../lib/flightOptions.ts';
import { sortIgnavItineraries, ignavItineraryMatches } from '../lib/ignav.ts';
import { sortLetsfgItineraries, LETSFG_RESULT_LIMIT } from '../lib/letsfg.ts';

const leg = (o) => ({ airline: 'British Airways', price: 0, currency: 'USD', stops: 0, duration: '7h', departTime: '8:00 AM', arriveTime: '8:00 PM', departMinutes: 480, durationMinutes: 420, ...o });
const ignavTrip = (i, o = {}) => ({ ignavId: `ig${i}`, price: 600 + i * 7, currency: 'USD', priceStatus: 'verified', legs: [leg({ departMinutes: 300 + ((i * 37) % 900), durationMinutes: 400 + ((i * 53) % 400), stops: i % 3, airline: ['British Airways', 'Virgin Atlantic', 'Delta'][i % 3], departTime: `t${i}` })], ...o });
const letsTrip = (i) => ({ letsfgId: `lf${i}`, price: 650 + i * 5, currency: 'USD', bookingUrl: `https://letsfg.co/book/${i}`, legs: [leg({ departTime: `l${i}`, stops: i % 2 })] });

test('cap removed: 116 Ignav + 25 LetsFG trips all reach the merged list', () => {
  const ig = Array.from({ length: 116 }, (_, i) => ignavTrip(i));
  const lf = Array.from({ length: 25 }, (_, i) => letsTrip(i));
  const merged = mergeFlightOptions({ tripType: 'roundtrip', out: [], back: [], ignavItineraries: ig, letsfgItineraries: lf, sort: 'cheapest' });
  assert.equal(merged.length, 141);
  assert.equal(merged.filter((o) => o.kind === 'ignav').length, 116);
  assert.equal(merged.filter((o) => o.kind === 'letsfg').length, 25);
  for (let i = 1; i < merged.length; i++) assert.ok(merged[i - 1].total <= merged[i].total, 'price low→high default');
  const src = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /MAX_ITINERARIES|cheapest live trips from/);
  assert.equal(LETSFG_RESULT_LIMIT, 50, 'LetsFG is asked for up to 50 offers (was 10)');
  assert.match(readFileSync(new URL('../lib/letsfg.ts', import.meta.url), 'utf8'), /limit: LETSFG_RESULT_LIMIT/);
});

test('pagination: 20 first, Show more adds 20, until all; counts are real', () => {
  const list = Array.from({ length: 116 }, (_, i) => i);
  let p = flightPage(list, FLIGHT_PAGE_SIZE);
  assert.deepEqual([p.shown, p.total, p.more], [20, 116, 20]);
  p = flightPage(list, 40);
  assert.deepEqual([p.shown, p.more], [40, 20]);
  p = flightPage(list, 100);
  assert.deepEqual([p.shown, p.more], [100, 16]);
  p = flightPage(list, 120);
  assert.deepEqual([p.shown, p.more], [116, 0]);
  p = flightPage([1, 2, 3, 4, 5], 20);
  assert.deepEqual([p.shown, p.total, p.more], [5, 5, 0], 'few fares: all shown, no pager');
  assert.equal(liveTripsHeader('Ignav', 116), '116 live trips from Ignav');
  assert.equal(liveTripsHeader('LetsFG', 1), '1 live trip from LetsFG');
});

test('sorts: duration shortest, departure earliest, fewest stops; price breaks ties', () => {
  const ig = Array.from({ length: 30 }, (_, i) => ignavTrip(i));
  const dur = sortIgnavItineraries(ig, 'duration');
  for (let i = 1; i < dur.length; i++) assert.ok(dur[i - 1].legs[0].durationMinutes <= dur[i].legs[0].durationMinutes);
  const dep = sortIgnavItineraries(ig, 'departure');
  for (let i = 1; i < dep.length; i++) assert.ok(dep[i - 1].legs[0].departMinutes <= dep[i].legs[0].departMinutes);
  const st = sortIgnavItineraries(ig, 'stops');
  for (let i = 1; i < st.length; i++) {
    assert.ok(st[i - 1].legs[0].stops <= st[i].legs[0].stops);
    if (st[i - 1].legs[0].stops === st[i].legs[0].stops) assert.ok(st[i - 1].price <= st[i].price);
  }
  const lf = sortLetsfgItineraries(Array.from({ length: 10 }, (_, i) => letsTrip(i)), 'stops');
  assert.equal(lf[0].legs[0].stops, 0);
  const merged = mergeFlightOptions({ tripType: 'roundtrip', out: [], back: [], ignavItineraries: ig, letsfgItineraries: lf, sort: 'stops' });
  for (let i = 1; i < merged.length; i++) assert.ok(flightOptionStops(merged[i - 1]) <= flightOptionStops(merged[i]));
});

test('filters: nonstop / airline narrow the full list, not a top-3', () => {
  const ig = Array.from({ length: 60 }, (_, i) => ignavTrip(i));
  const nonstop = ig.filter((it) => ignavItineraryMatches(it, [0], [], []));
  assert.equal(nonstop.length, 20);
  const delta = ig.filter((it) => ignavItineraryMatches(it, [], ['Delta'], []));
  assert.equal(delta.length, 20);
});

test('dedupe: identical trips inside one provider are shown once; different price or flight stays', () => {
  const seg = (fn, dep) => ({ carrierCode: 'BA', carrierName: 'British Airways', flightNumber: fn, from: 'JFK', to: 'LHR', departIso: dep });
  const a = { price: 612, currency: 'USD', legs: [leg({ segments: [seg('178', '2027-01-18T08:00')] })] };
  const same = { ...a, ignavId: 'other-id', legs: [leg({ segments: [seg('178', '2027-01-18T08:00')] })] };
  const otherPrice = { ...a, price: 640 };
  const otherFlight = { ...a, legs: [leg({ segments: [seg('112', '2027-01-18T08:00')] })] };
  assert.equal(tripIdentity(a), tripIdentity(same));
  assert.deepEqual(dedupeTrips([a, same, otherPrice, otherFlight]).length, 3);
  // No segments: airline + times + stops + duration
  const n1 = { price: 500, legs: [leg({})] };
  const n2 = { price: 500, legs: [leg({})] };
  const n3 = { price: 500, legs: [leg({ departTime: '9:00 AM' })] };
  assert.equal(dedupeTrips([n1, n2, n3]).length, 2);
  const src = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');
  assert.match(src, /dedupeTrips\(ignav\.data\.itineraries\)/);
  assert.match(src, /dedupeTrips\(letsfg\.data\.itineraries\)/);
});

test('earns-nothing and booking labels stay on the cards', () => {
  const src = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');
  assert.match(src, /See booking options on LetsFG/, 'LetsFG card links to its own booking page when given');
  assert.match(src + readFileSync(new URL('../lib/ignav.ts', import.meta.url), 'utf8') + readFileSync(new URL('../lib/letsfg.ts', import.meta.url), 'utf8'), /earns nothing/i);
  assert.match(src, /flight-pager/);
  assert.match(src, /<option value="stops">Fewest stops<\/option>/);
});
