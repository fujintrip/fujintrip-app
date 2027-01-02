// P2 audit on the preview (Jan 2 2027, after PR 35): three faults seen
// on the live page, each pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { legSummary, legIdentity, localDay } from '../lib/flightRows.ts';
import { resolveAirportCode, airportCodeForCity } from '../lib/airportCodes.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const seg = (fn, from, to, dt, at, dIso, aIso, cc = 'AZ') => ({ carrierCode: cc, carrierName: cc, flightNumber: fn, from, to, departTime: dt, arriveTime: at, departIso: dIso, arriveIso: aIso });
const leg = (segs, extra = {}) => ({ airline: 'ITA Airways', carrierCode: segs[0].carrierCode, price: 783, currency: 'USD', stops: segs.length - 1, duration: '', departTime: segs[0].departTime, arriveTime: segs[segs.length - 1].arriveTime, durationMinutes: 770, segments: segs, ...extra });

test('audit +1: Ignav UTC times give the local arrival day, so an overnight JFK to Cairo shows +1', () => {
  // The exact ITA leg the preview showed without "+1": 9:05 PM Feb 10 New York, 4:55 PM Feb 11 Cairo.
  const ita = leg([
    seg('AZ611', 'JFK', 'FCO', '9:05 PM', '11:30 AM', '2027-02-11T02:05:00Z', '2027-02-11T10:30:00Z'),
    seg('AZ896', 'FCO', 'CAI', '12:40 PM', '4:55 PM', '2027-02-11T11:40:00Z', '2027-02-11T14:55:00Z'),
  ]);
  assert.equal(legSummary(ita).plusDays, 1);
  // Local Duffel times keep working.
  const duffel = leg([seg('AZ611', 'JFK', 'FCO', '21:05', '11:30', '2027-02-10T21:05:00', '2027-02-11T11:30:00')]);
  assert.equal(legSummary(duffel).plusDays, 1);
  // Same local day: no marker, even when the UTC dates differ.
  const sameDay = leg([seg('BA178', 'JFK', 'LHR', '7:30 AM', '7:35 PM', '2027-02-10T12:30:00Z', '2027-02-10T19:35:00Z', 'BA')]);
  assert.equal(legSummary(sameDay).plusDays, undefined);
  const lateUtc = leg([seg('DL1', 'LAX', 'JFK', '6:00 PM', '9:00 PM', '2027-02-11T02:00:00Z', '2027-02-11T05:00:00Z', 'DL')]);
  assert.equal(legSummary(lateUtc).plusDays, undefined, 'UTC rolls over, local day does not');
  // A zoned time with no clock time is unknown, never guessed.
  assert.equal(localDay('2027-02-11T02:05:00Z', undefined), null);
});

test('audit repeats: one row per flight as seen, across codeshare numbers and Duffel vs Ignav times', () => {
  const a = leg([seg('AF23', 'JFK', 'CDG', '10:40 PM', '12:05 PM', '2027-02-11T03:40:00Z', '2027-02-11T11:05:00Z', 'AF')], { airline: 'Air France' });
  const codeshare = leg([seg('KL6023', 'JFK', 'CDG', '10:40 PM', '12:05 PM', '2027-02-11T03:40:00Z', '2027-02-11T11:05:00Z', 'AF')], { airline: 'Air France' });
  assert.equal(legIdentity(a), legIdentity(codeshare));
  const duffelCopy = leg([seg('AF23', 'JFK', 'CDG', '22:40', '12:05', '2027-02-10T22:40:00', '2027-02-11T12:05:00', 'AF')], { airline: 'Air France' });
  assert.equal(legIdentity(a), legIdentity(duffelCopy), 'local and UTC copies of one flight match');
  const otherDay = leg([seg('AF23', 'JFK', 'CDG', '10:40 PM', '12:05 PM', '2027-02-12T03:40:00Z', '2027-02-12T11:05:00Z', 'AF')], { airline: 'Air France' });
  assert.notEqual(legIdentity(a), legIdentity(otherDay));
  const otherRoute = leg([seg('AF23', 'JFK', 'ORY', '10:40 PM', '12:05 PM', '2027-02-11T03:40:00Z', '2027-02-11T11:05:00Z', 'AF')], { airline: 'Air France' });
  assert.notEqual(legIdentity(a), legIdentity(otherRoute));
});

test('audit codes: "New York (JFK)" from a shared link or the picker resolves, typos do not', () => {
  assert.equal(resolveAirportCode('New York (JFK)'), 'JFK');
  assert.equal(resolveAirportCode('Cairo (CAI)'), 'CAI');
  assert.equal(resolveAirportCode('Cairo, Egypt (CAI)'), 'CAI');
  assert.equal(resolveAirportCode('JFK'), 'JFK');
  assert.equal(resolveAirportCode('New York'), 'JFK');
  // An unknown code in brackets falls back to the city, never searched as written.
  assert.equal(airportCodeForCity('Paris (ZZZ)'), airportCodeForCity('Paris'));
  assert.equal(airportCodeForCity('Nowhere (QQQ)'), null);
  assert.equal(airportCodeForCity('xyz'), null);
  // A passed picker code still wins.
  assert.equal(resolveAirportCode('New York (JFK)', 'EWR'), 'EWR');
});

test('audit layout: rows stay within 64 to 72px and the count names trips', () => {
  const css = src('app/globals.css');
  assert.ok(css.includes('.frow-summary{padding-top:8px;padding-bottom:8px}'));
  assert.ok(css.includes('.frow-price-value{line-height:1.1}'));
  assert.ok(src('components/SearchResults.tsx').includes('`Showing ${liveOptions.shownOptions} of ${liveOptions.totalOptions} trips`'));
});
