// Layla Phase 1 (Dec 1, 2026): Discover / remix cards, video in the
// plan, book-on-provider links, "what's covered", fare sort.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/layla-phase1.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPlan } from '../lib/planner.ts';
import { featuredPackages, PACKAGE_ESTIMATE_LABEL } from '../lib/packages.ts';
import { REELS_SEED } from '../lib/reelsSeed.ts';
import { firstVideoPost } from '../lib/reels.ts';
import { fareOptionsFromAnchor, ignavBookingRequest, sortFareOptions } from '../lib/fareOptions.ts';
import { whatsCoveredLines } from '../lib/whatsCovered.ts';

const CHECKED = '2026-12-01T12:00:00.000Z';

const seg = (from, to, departIso, carrierCode, flightNumber) => ({ from, to, departIso, carrierCode, flightNumber });
const leg = (airline, price, durationMinutes, segments) => ({ airline, price, currency: 'USD', stops: 0, durationMinutes, segments });

function ignavSource({ status = 'live', price = 1615, observedAt = CHECKED, outDur = 425, backDur = 445 } = {}) {
  const out = leg('Virgin Atlantic', price, outDur, [seg('JFK', 'LHR', '2026-12-10T18:30:00.000Z', 'VS', '3')]);
  const back = leg('Virgin Atlantic', price, backDur, [seg('LHR', 'JFK', '2026-12-17T10:00:00.000Z', 'VS', '4')]);
  return {
    source: 'ignav', status, observedAt, out: [out], back: [back],
    itinerary: { ignavId: 'it1', price, currency: 'USD', priceStatus: 'live', legs: [out, back] },
  };
}

function letsfgSource({ status = 'live', price = 1743, observedAt = CHECKED, outDur = 390, backDur = 390 } = {}) {
  const out = leg('ITA Airways', price, outDur, [seg('JFK', 'LHR', '2026-12-10T19:00:00.000Z', 'AZ', '602')]);
  const back = leg('ITA Airways', price, backDur, [seg('LHR', 'JFK', '2026-12-17T11:00:00.000Z', 'AZ', '603')]);
  return {
    source: 'letsfg', status, observedAt, out: [out], back: [back],
    bookingUrl: 'https://letsfg.co/book/abc',
    itinerary: { letsfgId: 'lf1', price, currency: 'USD', bookingUrl: 'https://letsfg.co/book/abc', legs: [out, back] },
  };
}

function duffelSource({ price = 1400 } = {}) {
  const out = leg('British Airways', price, 420, [seg('JFK', 'LHR', '2026-12-10T20:00:00.000Z', 'BA', '175')]);
  const back = leg('British Airways', price, 430, [seg('LHR', 'JFK', '2026-12-17T09:00:00.000Z', 'BA', '176')]);
  return { source: 'duffel', status: 'live', observedAt: CHECKED, out: [out], back: [back], itinerary: undefined };
}

function anchorFor(sources) {
  return {
    checkedAt: CHECKED, origin: 'New York', destCity: 'London',
    departDate: '2026-12-10', returnDate: '2026-12-17', travelers: 2,
    attempted: true, recheckFailed: sources.some((s) => s.status === 'stale' || s.status === 'failed'),
    sources,
  };
}

// --- Item 3 + 5: fare options from the anchor, and their sort. ---

test('fareOptions: one option per live source, Duffel test fares and failed sources never listed', () => {
  const options = fareOptionsFromAnchor(anchorFor([ignavSource(), letsfgSource(), duffelSource(), ignavSource({ status: 'failed' })]));
  assert.deepEqual(options.map((o) => o.source), ['ignav', 'letsfg']);
  assert.equal(options[0].price, 1615);
  assert.equal(options[0].airline, 'Virgin Atlantic');
  assert.equal(options[0].ignavId, 'it1');
  assert.equal(options[0].bookingUrl, undefined);
  assert.equal(options[1].price, 1743);
  assert.equal(options[1].airline, 'ITA Airways');
  assert.equal(options[1].bookingUrl, 'https://letsfg.co/book/abc');
  assert.equal(options[1].checkedAt, CHECKED);
  assert.equal(options[1].status, 'live');
  // A stale live fare still lists — it is a real fare with a checked time.
  const stale = fareOptionsFromAnchor(anchorFor([ignavSource({ status: 'stale' })]));
  assert.equal(stale.length, 1);
  assert.equal(stale[0].status, 'stale');
  assert.deepEqual(fareOptionsFromAnchor(null), []);
});

test('fareOptions: duration is the sum of leg durations, unknown when any leg has none', () => {
  const options = fareOptionsFromAnchor(anchorFor([ignavSource(), letsfgSource()]));
  assert.equal(options[0].durationMinutes, 870);
  assert.equal(options[1].durationMinutes, 780);
  const noDur = ignavSource();
  delete noDur.itinerary.legs[1].durationMinutes;
  assert.equal(fareOptionsFromAnchor(anchorFor([noDur]))[0].durationMinutes, undefined);
});

test('fareOptions: Cheapest sorts by price, Fastest by duration with unknown last and price as tiebreak', () => {
  const options = fareOptionsFromAnchor(anchorFor([ignavSource(), letsfgSource()]));
  assert.deepEqual(sortFareOptions(options, 'cheapest').map((o) => o.source), ['ignav', 'letsfg']);
  assert.deepEqual(sortFareOptions(options, 'fastest').map((o) => o.source), ['letsfg', 'ignav']);
  const noDur = ignavSource({ price: 1500 });
  delete noDur.itinerary.legs[0].durationMinutes;
  const mixed = fareOptionsFromAnchor(anchorFor([noDur, letsfgSource()]));
  assert.deepEqual(sortFareOptions(mixed, 'fastest').map((o) => o.source), ['letsfg', 'ignav']);
  const tied = fareOptionsFromAnchor(anchorFor([ignavSource({ price: 1700, outDur: 390, backDur: 390 }), letsfgSource({ price: 1700 })]));
  assert.deepEqual(sortFareOptions(tied, 'fastest').map((o) => o.source), ['ignav', 'letsfg']);
});

// --- Item 3: the Ignav on-demand booking-link request. ---

test('ignavBookingRequest: extracts the booking context from the itinerary, mirroring lib/ignav', () => {
  const request = ignavBookingRequest(ignavSource().itinerary);
  assert.deepEqual(request, {
    ignavId: 'it1',
    origin: 'JFK',
    destination: 'JFK',
    departureDate: '2026-12-10',
    returnDate: '2026-12-17',
    outboundCarrierCode: 'VS',
    outboundFlightNumber: '3',
    inboundCarrierCode: 'VS',
    inboundFlightNumber: '4',
  });
  // One-way: no return date, no inbound carrier.
  const oneWay = ignavSource().itinerary;
  oneWay.legs = [oneWay.legs[0]];
  const oneWayRequest = ignavBookingRequest(oneWay);
  assert.equal(oneWayRequest?.returnDate, undefined);
  assert.equal(oneWayRequest?.inboundCarrierCode, undefined);
  assert.equal(oneWayRequest?.outboundFlightNumber, '3');
  // No Ignav id: no link can be fetched, so null — the UI shows no button.
  assert.equal(ignavBookingRequest({ ...ignavSource().itinerary, ignavId: null }), null);
});

// --- Item 4: "what's covered". ---

test('whatsCovered: per-leg lines from data on hand only — never an invented term', () => {
  const live = whatsCoveredLines({ flightLive: true, bags: '1 checked bag included', hasStays: true, hasCar: true, hasActivities: true });
  assert.equal(live.length, 4);
  assert.match(live[0], /Flights — fare included as shown; bags: 1 checked bag included\./);
  assert.ok(!live[0].includes('planning estimate'));
  assert.match(live[1], /Stays — planning estimate; cancellation terms confirmed at booking\./);
  assert.match(live[2], /Car — planning estimate; terms confirmed at booking\./);
  assert.match(live[3], /Activities — planning estimate; terms confirmed at booking\./);
  const estimate = whatsCoveredLines({ flightLive: false, bags: null, hasStays: false, hasCar: false, hasActivities: false });
  assert.deepEqual(estimate, ['Flights — fare included as shown (planning estimate); checked bags not included — no source quoted one.']);
});

// --- Item 2: video only, never invented. ---

test('firstVideoPost: the seed pool has no video, so the welcome slot stays empty until a traveler posts one', () => {
  assert.equal(firstVideoPost(REELS_SEED), null);
  for (const post of REELS_SEED) {
    for (const m of post.media) assert.equal(m.kind, 'photo', 'seed pool is photos only');
  }
  const photoPost = { id: 'p1', media: [{ id: 'm1', kind: 'photo', url: 'x' }] };
  const videoPost = { id: 'p2', media: [{ id: 'm2', kind: 'video', url: 'y' }] };
  assert.equal(firstVideoPost([photoPost, videoPost]), videoPost);
  assert.equal(firstVideoPost([photoPost]), null);
  assert.equal(firstVideoPost([]), null);
});

// --- Item 1: Discover cards come from FujinTrip's own packages, prices match the planner. ---

test('discover: six featured packages, each card price is the planner Best value total — never invented', () => {
  const featured = featuredPackages();
  assert.equal(featured.length, 6);
  for (const pkg of featured) {
    assert.ok(pkg.destination);
    assert.ok(pkg.stops.length >= 1, `${pkg.destination} has a route`);
    assert.ok(pkg.nights > 0);
    assert.ok(pkg.best.perTraveler > 0);
    assert.equal(pkg.best.perTraveler, buildPlan(pkg.destination, 1, pkg.days).options[1].total);
  }
});

// --- Wiring: the five items are mounted where the spec puts them. ---

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('wiring: S0 canvas shows Discover cards + the welcome reel, and the tap seeds the chat', () => {
  const chat = src('../components/FujinChat2.tsx');
  assert.match(chat, /import DiscoverCards from '\.\/fujin2\/DiscoverCards';/);
  assert.match(chat, /import WelcomeReel from '\.\/fujin2\/WelcomeReel';/);
  assert.match(chat, /<DiscoverCards onSelect=\{\(d, c, theme\) => onDiscoverSelect\?\.\(d, c, theme\)\} \/>/);
  assert.match(chat, /<WelcomeReel \/>/);
  assert.match(chat, /onDiscoverSelect\?: \(destination: string, cities: string\[\], theme\?: 'food'\) => void;/);
  const app = src('../components/FujinApp.tsx');
  assert.match(app, /onDiscoverSelect=\{\(d, c, theme\) => setChatSeed\(\{ destination: d, cities: c, \.\.\.\(theme \? \{ theme \} : \{\}\) \}\)\}/);
  const cards = src('../components/fujin2/DiscoverCards.tsx');
  assert.match(cards, /featuredPackages\(\)/);
  assert.match(cards, /PACKAGE_ESTIMATE_LABEL/);
  // Minimal-first S0: the six card buttons render only once the
  // traveler opens the section — otherwise the first-viewport
  // interactive budget (10, pinned by tests/dev-server.test.mjs)
  // would be blown by six always-rendered buttons.
  assert.match(cards, /aria-expanded=\{open\}/);
  assert.match(cards, /\{open && \(/);
  // Deliberate deviation from the spec: our package prices INCLUDE
  // the flight estimate, so "flights not included" must never appear
  // in the rendered card (the header comment explains why — strip
  // // comments before checking).
  const cardsCode = cards.replace(/^\/\/.*$/gm, '');
  assert.ok(!/flights not included/i.test(cardsCode), 'no "flights not included" label on our packages');
});

test('wiring: FareOptions sits in the flights resource with the Cheapest / Fastest toggle, Out card carries the book-on-provider link', () => {
  // Dec 9, 2026: the flight block lives inside the Flights resource
  // card (ResourcesList) in the single column.
  const chat = src('../components/FujinChat2.tsx');
  assert.match(chat, /import ResourcesList from '\.\/fujin2\/ResourcesList';/);
  assert.match(chat, /ignavBookingRequest\(ignavItinerary\)/);
  const resources = src('../components/fujin2/ResourcesList.tsx');
  assert.match(resources, /<FareOptions anchor=\{priceAnchor\} onOpened=\{onOpened\} \/>/);
  assert.match(resources, /booking=\{outBooking\}/);
  const fareCard = src('../components/fujin2/FareCard.tsx');
  assert.match(fareCard, /<BookOnProvider provider=\{booking\.provider\} url=\{booking\.url\} ignavRequest=\{booking\.ignavRequest\} onOpened=\{onOpened\} \/>/);
  assert.match(fareCard, /leg\.bookingUrl/);
  const options = src('../components/fujin2/FareOptions.tsx');
  assert.match(options, /Cheapest/);
  assert.match(options, /Fastest/);
  assert.match(options, /fareOptionsFromAnchor/);
  assert.match(options, /sortFareOptions/);
  const book = src('../components/fujin2/BookOnProvider.tsx');
  assert.match(book, /Book on LetsFG ↗/);
  assert.match(book, /fetch\('\/api\/ignav-fares'/);
  assert.match(book, /action: 'booking-links'/);
  // Per-source disclosure (Dec 9): Ignav earns nothing, LetsFG makes
  // no claim — the blanket commission line must never come back.
  assert.match(book, /commissionDisclosure\(provider\)/);
  assert.ok(!/earns a commission if you book/.test(book), 'no blanket commission claim on fare links');
  const css = src('../app/globals.css');
  for (const sel of ['.f2-discover', '.f2-fare-options', '.f2-covered', '.f2-book-links', '.f2-welcome-reel']) {
    assert.ok(css.includes(sel), `${sel} styled`);
  }
});

test('wiring: approval gate carries "What\'s covered", welcome reel shows video only, plan header shows the destination reels', () => {
  const gate = src('../components/fujin2/ApprovalGate.tsx');
  assert.match(gate, /What’s covered/);
  assert.match(gate, /whatsCoveredLines\(/);
  const reel = src('../components/fujin2/WelcomeReel.tsx');
  assert.match(reel, /firstVideoPost\(posts\)/);
  assert.match(reel, /\/api\/reels\?view=feed&limit=20/);
  assert.match(reel, /if \(!tried \|\| !post\) return null;/);
  const header = src('../components/fujin2/PlanHeader.tsx');
  assert.match(header, /ReelsStrip/);
});
