// Fujin AI 2.0 — live-price anchoring (Nov 30, 2026): every price the
// AI shows in the chat was re-checked live immediately before display,
// with its source + checked time; a failed re-check shows the last
// checked price with its timestamp, never a stale price as live. The
// plan artefact's headline fare is the cheapest REAL live fare
// (Ignav/LetsFG) — a Duffel test fare never outranks one, whatever
// the numbers say — and the fare explainer (cabin, bags, aircraft,
// fare brand, cancellation) comes from the offer itself, never
// invented. No live network: the anchors are canned payloads in the
// shape /api/fujin returns. Run: node --no-warnings --import
// ./tests/register-loader.mjs --test tests/priceAnchor.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, serviceFee } from '../lib/planner.ts';
import { addDays, buildTripCard, suggestedStart } from '../lib/tripCard.ts';
import {
  anchorDuffelLiveFares,
  anchorStatusLine,
  explainFare,
  fareExplainerLines,
  formatCheckedAt,
  parsePriceAnchor,
  pickAnchoredFlight,
  priceAnchorPromptBlock,
  priceAnchorSummaryLine,
} from '../lib/priceAnchor.ts';

// Local calendar date (the card formats dates locally, not UTC — see
// lib/tripCard.ts fmtIso).
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const CHECKED = '2026-11-30T21:41:00.000Z';

// One offer per direction. For Ignav/LetsFG the parsers stamp the
// whole-trip price on every leg — the pick must never sum them.
const offer = (airline, price, extra = {}) => ({
  airline,
  price,
  currency: 'USD',
  stops: 0,
  duration: '7h 5m',
  bags: '1 checked bag included',
  segments: [{ aircraft: 'Boeing 787-9' }],
  ...extra,
});

function anchorFor({ destCity = 'Prague', days = 14, month = 1, travelers = 2, origin = 'New York', sources }) {
  const start = suggestedStart(month);
  const end = addDays(start, days - 1);
  return {
    checkedAt: CHECKED,
    origin,
    destCity,
    departDate: iso(start),
    returnDate: iso(end),
    travelers,
    attempted: true,
    recheckFailed: sources.some((s) => s.status === 'stale' || s.status === 'failed'),
    sources,
  };
}

function ignavSource({ status = 'live', price = 1615, observedAt = CHECKED } = {}) {
  const out = offer('Virgin Atlantic', price);
  const back = offer('Virgin Atlantic', price);
  return {
    source: 'ignav',
    status,
    observedAt,
    out: [out],
    back: [back],
    itinerary: { ignavId: 'it1', price, currency: 'USD', priceStatus: 'live', cabin: 'economy', bags: '1 checked bag included', legs: [out, back] },
    cabin: 'economy',
    bags: '1 checked bag included',
  };
}

function letsfgSource({ status = 'live', price = 1743, observedAt = CHECKED } = {}) {
  const out = offer('ITA Airways', price);
  const back = offer('ITA Airways', price);
  return {
    source: 'letsfg',
    status,
    observedAt,
    out: [out],
    back: [back],
    itinerary: { letsfgId: 'lf1', price, currency: 'USD', bookingUrl: 'https://letsfg.co/book/lf1', legs: [out, back] },
    bookingUrl: 'https://letsfg.co/book/lf1',
  };
}

function duffelSource({ status = 'live', outPrice = 700, backPrice = 750, mode = 'test', observedAt = CHECKED } = {}) {
  return {
    source: 'duffel',
    status,
    observedAt,
    mode,
    out: [offer('Iberia', outPrice)],
    back: [offer('American', backPrice)],
  };
}

test('formatCheckedAt: a real time formats, a missing one is never faked', () => {
  assert.match(formatCheckedAt(CHECKED), /9:41 PM/);
  assert.equal(formatCheckedAt(null), 'time not recorded');
  assert.equal(formatCheckedAt('not-a-date'), 'time not recorded');
});

test('anchorStatusLine: live, stale, failed and unavailable each say what happened', () => {
  assert.match(anchorStatusLine(ignavSource()), /Ignav · live fare — checked 4:41 PM/);
  assert.match(anchorStatusLine(ignavSource({ status: 'stale' })), /live re-check failed; last checked 4:41 PM/);
  assert.match(anchorStatusLine({ source: 'ignav', status: 'failed', observedAt: null, out: [], back: [] }), /live re-check failed, no price to show/);
  assert.match(
    anchorStatusLine({ source: 'letsfg', status: 'unavailable', observedAt: null, out: [], back: [], reason: 'not_checked' }),
    /LetsFG · live fare — not re-checked this turn/,
  );
  assert.match(anchorStatusLine(duffelSource()), /Duffel · test fare — checked 4:41 PM/);
});

test('pickAnchoredFlight: a live real fare beats a cheaper Duffel test fare', () => {
  // Duffel test is $1,450 all-in — cheaper than Ignav's $1,615 — and
  // still loses: a test fare is not a market price and is never
  // compared with a live one.
  const pick = pickAnchoredFlight(anchorFor({ sources: [ignavSource(), duffelSource()] }));
  assert.equal(pick?.source, 'ignav');
  assert.equal(pick?.status, 'live');
  assert.equal(pick?.tripPrice, 1615);
  assert.equal(pick?.itineraryPriced, true);
});

test('pickAnchoredFlight: a stale real fare still beats a live test fare', () => {
  const pick = pickAnchoredFlight(anchorFor({ sources: [ignavSource({ status: 'stale' }), duffelSource()] }));
  assert.equal(pick?.source, 'ignav');
  assert.equal(pick?.status, 'stale');
  assert.equal(pick?.tripPrice, 1615);
});

test('pickAnchoredFlight: cheapest live real fare wins; the itinerary price is never summed', () => {
  const pick = pickAnchoredFlight(anchorFor({ sources: [ignavSource({ price: 1615 }), letsfgSource({ price: 1743 })] }));
  assert.equal(pick?.source, 'ignav');
  assert.equal(pick?.tripPrice, 1615);
  // The legs each carry the whole-trip price — out + back would be
  // $3,230. The trip price is the itinerary price, once.
  assert.equal(pick.out.price, 1615);
  assert.equal(pick.back?.price, 1615);
  assert.notEqual(pick.tripPrice, pick.out.price + (pick.back?.price ?? 0));
});

test('pickAnchoredFlight: Duffel is the headline only when no real fare exists', () => {
  const pick = pickAnchoredFlight(anchorFor({ sources: [duffelSource(), { source: 'ignav', status: 'failed', observedAt: null, out: [], back: [], reason: 'error' }] }));
  assert.equal(pick?.source, 'duffel');
  assert.equal(pick?.tripPrice, 1450);
  assert.equal(pick?.itineraryPriced, false);
});

test('pickAnchoredFlight: nothing usable means no pick, never a guessed fare', () => {
  assert.equal(pickAnchoredFlight(anchorFor({ sources: [{ source: 'ignav', status: 'failed', observedAt: null, out: [], back: [] }] })), null);
  assert.equal(pickAnchoredFlight(anchorFor({ sources: [{ source: 'duffel', status: 'unavailable', observedAt: null, out: [], back: [], reason: 'no_key' }] })), null);
});

test('pickAnchoredFlight: a one-leg itinerary is not a round trip', () => {
  const oneLeg = ignavSource();
  oneLeg.back = [];
  oneLeg.itinerary.legs = [oneLeg.itinerary.legs[0]];
  assert.equal(pickAnchoredFlight(anchorFor({ sources: [oneLeg, duffelSource()] }))?.source, 'duffel');
});

test('explainFare: cabin, bags and aircraft come from the offer; brand and cancellation are honestly not provided', () => {
  const lines = fareExplainerLines(offer('Virgin Atlantic', 1615), 'economy', '1 checked bag included');
  assert.ok(lines.some((l) => l === 'Cabin: economy'));
  assert.ok(lines.some((l) => l === 'Bags: 1 checked bag included'));
  assert.ok(lines.some((l) => l === 'Aircraft: Boeing 787-9'));
  assert.ok(lines.some((l) => /Fare brand: not provided by this source/.test(l)));
  assert.ok(lines.some((l) => /Cancellation: terms not provided by this source/.test(l)));
  // No segments, no bags: the explainer says so, never invents one.
  const bare = explainFare({ airline: 'X', price: 100, currency: 'USD', stops: 0, duration: '' });
  assert.match(bare.bags, /not stated by this source/);
  assert.match(bare.aircraft, /not stated by this source/);
});

test('priceAnchorPromptBlock: the tiers are the ranked options, every price carries source + checked time', () => {
  const block = priceAnchorPromptBlock(anchorFor({ sources: [ignavSource(), duffelSource()] }));
  assert.match(block, /Cheapest \(cheap\), Best value \(good value\), Premium \(luxury\)/);
  assert.match(block, /Ignav live fare: Virgin Atlantic \$1,615 round trip/);
  assert.match(block, /checked 4:41 PM/);
  assert.match(block, /TEST MODE — never call these live or bookable/);
  assert.match(block, /never quote a price without its source and checked time/);
  assert.match(block, /Never present a last-checked price as freshly checked/);
});

test('priceAnchorSummaryLine: priced sources listed; nothing priced means an honest gap', () => {
  const line = priceAnchorSummaryLine(anchorFor({ sources: [ignavSource(), duffelSource()] }));
  assert.match(line, /Ignav live fare \$1,615 round trip/);
  assert.match(line, /Duffel test fares \$1,450 round trip/);
  assert.match(line, /checked 4:41 PM/);
  const empty = priceAnchorSummaryLine(anchorFor({ sources: [{ source: 'ignav', status: 'failed', observedAt: null, out: [], back: [] }] }));
  assert.match(empty, /could not re-check live fares for this trip just now/);
  assert.match(empty, /planning estimates, not live prices/);
  const withFailure = priceAnchorSummaryLine(
    anchorFor({ sources: [ignavSource(), { source: 'letsfg', status: 'failed', observedAt: null, out: [], back: [], reason: 'error' }] }),
  );
  assert.match(withFailure, /live re-check failed for LetsFG · live fare/);
});

test('anchorDuffelLiveFares: only a FRESH Duffel check counts as live', () => {
  const live = anchorDuffelLiveFares(anchorFor({ sources: [duffelSource({ status: 'live' })] }));
  assert.equal(live.live, true);
  assert.equal(live.out[0].price, 700);
  const stale = anchorDuffelLiveFares(anchorFor({ sources: [duffelSource({ status: 'stale' })] }));
  assert.equal(stale.live, false);
  // A stale Duffel price is carried by the anchor, never re-labelled
  // live by the old shape.
  assert.equal(stale.out.length, 0);
});

test('parsePriceAnchor: a valid anchor passes, a bad source is dropped, no sources means null', () => {
  const good = anchorFor({ sources: [ignavSource(), duffelSource()] });
  assert.deepEqual(parsePriceAnchor(good), good);
  assert.equal(parsePriceAnchor(null), null);
  assert.equal(parsePriceAnchor({ ...good, sources: [{ source: 'nope', status: 'live', out: [], back: [] }] }), null);
  const dropped = parsePriceAnchor({ ...good, sources: [{ source: 'nope', status: 'live', out: [], back: [] }, ignavSource()] });
  assert.equal(dropped?.sources.length, 1);
  assert.equal(dropped?.sources[0].source, 'ignav');
  // A bad offer inside a good source is dropped, not trusted.
  const badOffer = ignavSource();
  badOffer.out = [{ airline: 'X', price: -5, currency: 'USD', stops: 0, duration: '' }];
  const cleaned = parsePriceAnchor(anchorFor({ sources: [badOffer] }));
  assert.equal(cleaned?.sources[0].out.length, 0);
});

test('buildTripCard with an Ignav anchor: the headline fare is the live round trip, no service fee, legs still sum', () => {
  const anchor = anchorFor({ sources: [ignavSource(), duffelSource()] });
  const card = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', priceAnchor: anchor });
  assert.ok(card);
  const plan = buildPlan('Prague', 2, 14).options[1];
  assert.equal(card.flight.out.airline, 'Virgin Atlantic');
  assert.equal(card.flight.out.price, 1615);
  assert.equal(card.flight.out.live, true);
  assert.equal(card.flight.out.source, 'ignav');
  assert.equal(card.flight.out.checkedAt, CHECKED);
  assert.equal(card.flight.out.cabin, 'economy');
  assert.equal(card.flight.out.bags, '1 checked bag included');
  assert.equal(card.flight.out.aircraft, 'Boeing 787-9');
  assert.match(card.flight.out.cancellation ?? '', /terms not provided by this source/);
  // The back leg carries no separate price — it is included in the
  // round-trip total, and no renderer may show "$0 back".
  assert.equal(card.flight.back.price, 0);
  assert.equal(card.flight.back.priceLabel, 'included in the round-trip total');
  // Referral fare: no FujinTrip service fee. Prague is a single-city
  // trip, so there is no between-cities slice — the flight total is
  // the round-trip fare alone.
  assert.equal(card.flight.serviceFee, 0);
  assert.equal(card.flight.total, 1615);
  assert.equal(card.flight.anchor?.sourceLabel, 'Ignav · live fare');
  assert.equal(card.flight.anchor?.status, 'live');
  assert.equal(card.total, plan.total - plan.flight + card.flight.total);
  assert.equal(card.legs.reduce((s, l) => s + l.price, 0), card.total - plan.activities);
  const backLeg = card.legs.find((l) => l.id === 'flight-back');
  assert.equal(backLeg?.priceLabel, 'incl. in round trip');
  assert.equal(card.returnTransport.priceLabel, 'incl. in round trip');
});

test('buildTripCard with a stale Ignav anchor: the last checked price is shown, labelled stale', () => {
  const anchor = anchorFor({ sources: [ignavSource({ status: 'stale' })] });
  const card = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', priceAnchor: anchor });
  assert.ok(card);
  assert.equal(card.flight.out.price, 1615);
  assert.equal(card.flight.anchor?.status, 'stale');
  assert.equal(card.flight.anchor?.recheckFailed, true);
});

test('buildTripCard with a Duffel-only anchor: out + back as before, fee byte-identical to the liveFares path', () => {
  const anchor = anchorFor({ sources: [duffelSource()] });
  const anchored = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', priceAnchor: anchor });
  const start = suggestedStart(1);
  const end = addDays(start, 13);
  const fares = {
    live: true,
    mode: 'test',
    origin: 'New York',
    destCity: 'Prague',
    departDate: iso(start),
    returnDate: iso(end),
    travelers: 2,
    out: [offer('Iberia', 700)],
    back: [offer('American', 750)],
  };
  const viaFares = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', liveFares: fares });
  assert.ok(anchored && viaFares);
  assert.equal(anchored.flight.total, viaFares.flight.total);
  assert.equal(anchored.flight.serviceFee, viaFares.flight.serviceFee);
  assert.equal(anchored.flight.serviceFee, serviceFee(anchored.flight.total));
  assert.equal(anchored.flight.out.price, 700);
  assert.equal(anchored.flight.back.price, 750);
});

test('buildTripCard ignores an anchor for another trip', () => {
  const anchor = anchorFor({ sources: [ignavSource()], travelers: 3 });
  const card = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', priceAnchor: anchor });
  assert.ok(card);
  assert.equal(card.flight.live, false);
  assert.equal(card.flight.anchor, undefined);
  const wrongDates = anchorFor({ sources: [ignavSource()], days: 7 });
  const card2 = buildTripCard({ destination: 'Prague', travelers: 2, days: 14, month: 1, origin: 'New York', priceAnchor: wrongDates });
  assert.ok(card2);
  assert.equal(card2.flight.live, false);
});
