import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { disclosureText, chosenBookLink } from '../lib/planBookings.ts';
import { commissionDisclosure } from '../lib/bookLinks.ts';
import { planLiveSplit, planTotal, totalKindLabel } from '../lib/tripLogic.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';

// Supplier audit, Jan 2 2027. Two labelling gaps found on the preview planner:
// 1) the plan footer claimed commission "on these links" with LetsFG in the list;
// 2) a LetsFG price checked Dec 27 was summed as "live" beside its "Cached" badge.

const link = (source, provider) => ({ source, provider, disclosure: commissionDisclosure(source) });

test('LetsFG and Ignav links are never covered by a commission claim', () => {
  const text = disclosureText([link('letsfg', 'LetsFG'), link('klook', 'Klook'), link('getyourguide', 'GetYourGuide'), link('viator', 'Viator')]);
  assert.match(text, /^You book and pay on LetsFG, Klook, GetYourGuide, Viator\./);
  assert.match(text, /commission on the Klook, GetYourGuide and Viator links\./);
  assert.doesNotMatch(text, /commission on these links/);
  assert.match(text, /Fujin earns nothing on the LetsFG link\./);
  assert.doesNotMatch(text.split('Fujin earns nothing')[0], /LetsFG link/);
  const ig = disclosureText([link('ignav', 'Ignav'), link('viator', 'Viator')]);
  assert.match(ig, /commission on the Viator link\./);
  assert.match(ig, /Fujin earns nothing on the Ignav link\./);
});

test('all-earning links keep the short wording; LetsFG alone makes no claim', () => {
  assert.equal(disclosureText([link('viator', 'Viator'), link('klook', 'Klook')]), 'You book and pay on Viator, Klook. Fujin may earn a commission on these links. It costs you nothing extra.');
  assert.equal(disclosureText([link('letsfg', 'LetsFG')]), 'You book and pay on LetsFG. Fujin earns nothing on the LetsFG link.');
  assert.equal(disclosureText([]), '');
});

test('TourRadar (credit unconfirmed) is named but not claimed', () => {
  const text = disclosureText([link('tourradar', 'TourRadar'), link('viator', 'Viator')]);
  assert.match(text, /commission on the Viator link\./);
  assert.doesNotMatch(text, /TourRadar link/);
});

test('Disclosure component uses the shared wording', () => {
  const src = readFileSync(new URL('../components/planner/ChoiceFlow.tsx', import.meta.url), 'utf8');
  assert.match(src, /disclosureText\(links\)/);
  assert.doesNotMatch(src, /l\.source !== 'letsfg' && l\.source !== 'rail'/);
});

const trip = sanitizeTrip({
  title: 'Lisbon', summary: 's', origin: 'New York', startDate: '2027-04-16', endDate: '2027-04-19', adults: 2,
  stops: [{ city: 'Lisbon', lat: 38.7, lng: -9.1, days: 3 }],
  days: [{ day: 1, title: 'a', city: 'Lisbon', activities: [] }],
});
const pick = (over) => ({ step: 'flights', label: 'Azores Airlines', usd: 1476, priceKind: 'live', source: 'LetsFG live fares', checkedAt: '2026-12-27T15:00:00Z', bookUrl: 'https://letsfg.co/en', city: null, place: null, own: false, ...over });

test('a live price older than 30 minutes is summed as cached, not live', () => {
  const now = Date.parse('2027-01-02T06:00:00Z');
  const chosen = [pick({}), pick({ step: 'stay', label: 'Chiado', usd: 700, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null })];
  assert.deepEqual(planLiveSplit(trip, chosen, now), { liveUsd: 0, cachedUsd: 1476 });
  assert.equal(planTotal(trip, chosen).totalUsd, 2176);
  assert.equal(totalKindLabel(planLiveSplit(trip, chosen, now), 700), 'cached + estimates');
  const fresh = [pick({ checkedAt: '2027-01-02T05:50:00Z' })];
  assert.deepEqual(planLiveSplit(trip, fresh, now), { liveUsd: 1476, cachedUsd: 0 });
  assert.equal(totalKindLabel(planLiveSplit(trip, fresh, now), 0), 'live prices');
  assert.equal(totalKindLabel({ liveUsd: 10, cachedUsd: 0 }, 5), 'live + estimates');
  assert.equal(totalKindLabel({ liveUsd: 0, cachedUsd: 0 }, 5), 'estimated');
  assert.equal(totalKindLabel({ liveUsd: 0, cachedUsd: 0 }, 0), 'total so far');
});

test('plan card, trip bar and PDF use the age split', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  assert.match(read('../components/planner/TripCard.tsx'), /cached`/);
  assert.match(read('../components/planner/TripBar.tsx'), /totalKindLabel\(planLiveSplit\(trip, chosen\)/);
  assert.match(read('../lib/planDownload.ts'), /cached and may have changed/);
  assert.match(read('../lib/planDownload.ts'), /cached partner prices/);
});

test('tracked hrefs unchanged by the audit (exact)', () => {
  const src = readFileSync(new URL('../lib/partnerCatalog.ts', import.meta.url), 'utf8');
  for (const href of [
    'https://www.trip.com/flights/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    'https://www.trip.com/hotels/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    'https://www.trip.com/trains/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    'https://www.kqzyfj.com/click-101959577-17293139',
  ]) assert.ok(src.includes(`'${href}'`), href);
  assert.equal(typeof chosenBookLink, 'function');
});

test('an untracked partner link is named as earning nothing, never claimed', () => {
  // Welcome Pickups earns only when the Travelpayouts marker is set (linkCarriesTracking).
  const text = disclosureText([link('welcomepickups', 'Welcome Pickups'), link('viator', 'Viator')]);
  assert.match(text, /commission on the Viator link\./);
  assert.doesNotMatch(text, /commission on the [^.]*Welcome Pickups/);
});
