// Rome2rio lessons #1 + #2 (Dec 9, 2026): "ways to get there" per
// leg and price ranges for estimates.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/rome2rio-ways-ranges.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPlan } from '../lib/planner.ts';
import { buildTripCard } from '../lib/tripCard.ts';
import { displayTotals } from '../lib/displayTotals.ts';
import { buildResources } from '../lib/resources.ts';
import { commissionDisclosure, earnsCommission, omioUrl } from '../lib/bookLinks.ts';
import { ESTIMATE_BAND, estimateRange, formatEstimateRange, formatPriceForKind } from '../lib/priceRanges.ts';
import { assignWayBadges, buildWaysToGetThere, WAYS_COMPARISON_NOTE } from '../lib/waysToGetThere.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function italy() {
  const plan = buildPlan('Italy', 2, 9);
  const card = buildTripCard({ destination: 'Italy', travelers: 2, days: 9, month: 5, origin: 'New York', tier: 1 });
  const totals = displayTotals(plan, card, 1);
  return { plan, card, totals };
}

// --- #2: ranges for estimates, exact for fetched fares. ---

test('estimateRange: stated ±15% band, point estimate strictly inside', () => {
  assert.equal(ESTIMATE_BAND, 0.15);
  for (const price of [35, 99, 180, 660, 1402, 2482]) {
    const { low, high } = estimateRange(price);
    assert.ok(low < price && price < high, `${price} inside ${low}–${high}`);
    assert.ok(Math.abs(low - price * 0.85) <= 5, 'low is -15% (rounded)');
    assert.ok(Math.abs(high - price * 1.15) <= 5, 'high is +15% (rounded)');
  }
  assert.equal(formatEstimateRange(200), '$170–230');
  assert.equal(formatEstimateRange(0), '$0');
});

test('formatPriceForKind: estimates range, live/cached/stale/test stay exact', () => {
  assert.match(formatPriceForKind(660, 'estimate'), /^\$[\d,]+–[\d,]+$/);
  for (const kind of ['live', 'cached', 'stale', 'test']) {
    assert.equal(formatPriceForKind(1402, kind), '$1,402', `${kind} exact, never a range`);
  }
});

test('resources: estimate cards carry ranges, point prices still sum to the one total', () => {
  const { plan, card, totals } = italy();
  const resources = buildResources({
    plan,
    tripCard: card,
    totals,
    kids: [],
    flightBooking: null,
    flightChip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null },
    photoForCity: () => null,
    destinationPhoto: null,
  });
  // Point prices unchanged — they sum exactly to the all-in total.
  assert.equal(resources.reduce((s, r) => s + r.price, 0), totals.chosenTotal);
  for (const r of resources.filter((x) => x.chip.kind === 'estimate')) {
    assert.match(formatPriceForKind(r.price, r.chip.kind), /–/, `${r.title} shows a range`);
  }
  // Live flight chip: exact, no range.
  const live = buildResources({
    plan,
    tripCard: card,
    totals,
    kids: [],
    flightBooking: { provider: 'letsfg', url: 'https://example.com/book' },
    flightChip: { source: 'LetsFG', kind: 'live', checkedAt: '2026-12-09T12:00:00.000Z' },
    photoForCity: () => null,
    destinationPhoto: null,
  });
  const flights = live.find((r) => r.kind === 'flights');
  assert.equal(formatPriceForKind(flights.price, flights.chip.kind), `$${flights.price.toLocaleString()}`);
});

test('surfaces render ranges via formatPriceForKind; total stays one number', () => {
  for (const rel of ['../components/fujin2/ResourceCard.tsx', '../components/fujin2/BookingSheet.tsx', '../components/fujin2/FareCard.tsx']) {
    assert.match(src(rel), /formatPriceForKind/, `${rel} uses the range rule`);
  }
  const list = src('../components/fujin2/ResourcesList.tsx');
  assert.match(list, /ESTIMATE_RANGE_NOTE/, 'range band stated where prices show');
  assert.match(list, /WaysToGetThere/, 'ways expander inside resources');
  const sheet = src('../components/fujin2/BookingSheet.tsx');
  assert.match(sheet, /totals\.chosenTotal\.toLocaleString\(\)/, 'sheet total is the one point total');
});

// --- #1: ways to get there per leg, from real data only. ---

test('ways: Italy legs show chosen train (range) + bus + drive; no Omio link while Omio is pending', () => {
  const { card, totals } = italy();
  const legs = buildWaysToGetThere(card, totals);
  assert.equal(legs.length, card.stops.length - 1, 'one ways block per between-cities leg');
  for (const leg of legs) {
    assert.ok(leg.ways.length >= 2 && leg.ways.length <= 3, '2–3 ways');
    const chosen = leg.ways.find((w) => w.inPlan);
    assert.ok(chosen, 'chosen way present');
    assert.equal(chosen.mode, 'train');
    assert.match(chosen.priceText, /^\$[\d,]+–[\d,]+ planning estimate$/, 'chosen price is a range');
    // Superseded Dec 26, 2026: Omio's owner-given tracked link is built in.
    assert.equal(chosen.action?.url, 'https://omio.sjv.io/Agb55R', 'Omio tracked link, exact');
    const bus = leg.ways.find((w) => w.mode === 'bus');
    assert.ok(bus, 'bus counterpart shown, never hidden');
    assert.equal(bus.price, null, 'no invented bus price');
    assert.match(bus.priceText, /not quoted/);
    assert.match(bus.operator, /FlixBus/, 'operator named only from guidance data');
    // Superseded Dec 26, 2026: Omio's owner-given tracked link is built in.
    assert.equal(bus.action?.url, 'https://omio.sjv.io/Agb55R', 'Omio tracked link, exact');
    assert.match(bus.priceText, /check on Omio/);
    const drive = leg.ways.find((w) => w.mode === 'drive');
    assert.ok(drive, 'drive shown when car estimate in plan');
    assert.equal(drive.price, null, 'drive adds no second price');
    assert.match(drive.priceText, /Included in the \$[\d,]+–[\d,]+ car estimate/);
    assert.match(drive.note, /Fuel, tolls and parking are not included/);
    for (const w of leg.ways) {
      assert.equal(w.durationLabel, null, 'no invented duration');
    }
    assert.ok(leg.distanceKm > 0, 'straight-line distance from city coords');
  }
});

test('ways: badges compute from shown numbers — cheapest lowest priced, best in-plan', () => {
  const mk = (price, inPlan) => ({
    mode: 'train', icon: '', label: '', operator: null, durationLabel: null,
    price, priceText: '', inPlan, badges: [], note: '', action: null,
  });
  const ways = assignWayBadges([mk(200, true), mk(90, false), mk(null, false)]);
  assert.deepEqual(ways[0].badges, ['best']);
  assert.deepEqual(ways[1].badges, ['cheapest']);
  assert.deepEqual(ways[2].badges, [], 'unpriced way gets no price badge');
  const { card, totals } = italy();
  for (const leg of buildWaysToGetThere(card, totals)) {
    const chosen = leg.ways.find((w) => w.inPlan);
    assert.ok(chosen.badges.includes('best'));
    assert.ok(chosen.badges.includes('cheapest'), 'only priced way is cheapest shown');
  }
});

test('ways: comparison-only — totals identical with and without ways built', () => {
  const { plan, card, totals } = italy();
  const before = totals.chosenTotal;
  buildWaysToGetThere(card, totals);
  const after = displayTotals(plan, card, 1);
  assert.equal(after.chosenTotal, before);
  assert.equal(after.chosenTotal, card.total + card.flight.serviceFee, 'approval-gate arithmetic intact');
  assert.match(WAYS_COMPARISON_NOTE, /Comparison only/);
  assert.match(WAYS_COMPARISON_NOTE, /total still uses/);
});

test('ways: single-stop and ferry routes invent no alternatives', () => {
  const plan = buildPlan('Paris', 2, 5);
  const card = buildTripCard({ destination: 'Paris', travelers: 2, days: 5, month: 3, origin: 'New York', tier: 1 });
  assert.deepEqual(buildWaysToGetThere(card, displayTotals(plan, card, 1)), [], 'no intercity leg, no ways block');
  const gPlan = buildPlan('Greece', 2, 9);
  const gCard = buildTripCard({ destination: 'Greece', travelers: 2, days: 9, month: 6, origin: 'New York', tier: 1 });
  assert.deepEqual(buildWaysToGetThere(gCard, displayTotals(gPlan, gCard, 1)), [], 'ferry legs: no invented bus/drive across the sea');
});

// Superseded Dec 26, 2026: Omio's tracked link is built in; omioUrl() stays the plain homepage helper (unused for cards).
test('omio disclosure: tracked built-in link, earning disclosed with "may"', () => {
  assert.equal(omioUrl(), 'https://www.omio.com/');
  assert.match(commissionDisclosure('omio'), /may earn a commission/);
  assert.equal(earnsCommission('omio'), true);
});

test('ways UI: expander, badges, in-plan tag, no backdrop-filter', () => {
  const ui = src('../components/fujin2/WaysToGetThere.tsx');
  assert.match(ui, /Ways to get there/);
  assert.match(ui, /In your plan/);
  assert.match(ui, /Duration not quoted/);
  const css = src('../app/globals.css');
  assert.match(css, /\.f2-way-badge/);
  assert.ok(!/\.f2-way[^{]*\{[^}]*backdrop-filter/.test(css), 'no backdrop-filter on ways');
});
