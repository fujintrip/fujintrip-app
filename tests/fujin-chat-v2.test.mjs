// Fujin AI 2.0 — new chat (Dec 1, 2026): undo stack, preference
// memory, honest empty states, price labelling, fare-observation log,
// deal-veracity gating, approval-gate arithmetic.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/fujin-chat-v2.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPlan, tripDays } from '../lib/planner.ts';
import {
  MAX_PLAN_VERSIONS, currentVersion, emptyPlanHistory, lightenDay, pushVersion, redoVersion, revisionLabel,
  swapCrowdedSpot, undoVersion,
} from '../lib/planVersions.ts';
import {
  parsePreferenceSignals, parseProfile, preferenceChips, profileLine, profileSummary, tierForBudgetBand,
} from '../lib/preferences.ts';
import {
  ACTIVITY_COMPLAINTS_EMPTY, ACTIVITY_QA_EMPTY, QA_CANONICAL_QUESTIONS, QA_COMING_LINE,
  STAY_COMPLAINTS_EMPTY, STAY_QA_EMPTY, activitySlots, staySlots, wikivoyageNoteLine,
} from '../lib/reviewSlots.ts';
import {
  appendFareObservations, isFareObservation, parseFareObservations, pruneFareObservations,
  thirtyDayLow, thirtyDayLowLine,
} from '../lib/fareObservations.ts';
import { formatCheckedAt, pickAnchoredFlight } from '../lib/priceAnchor.ts';
import { checkedText, kindLabel, priceChipText } from '../lib/priceLabels.ts';
import { compareSaleToLive, dealVeracityNoHistoryNote } from '../lib/dealVeracity.ts';

const planFor = (dest = 'Kyoto', travelers = 2, days = 7) => buildPlan(dest, travelers, days, {});

const version = (plan, label = 'Initial plan', choice = 1) => ({
  label,
  plan,
  choice,
  durationDays: tripDays(7),
  lastParsed: { destination: 'Kyoto', travelers: 2 },
});

// --- §10.3 Undo stack -------------------------------------------------

test('undo stack: push grows by 1, version increments, label matches', () => {
  const plan = planFor();
  let h = emptyPlanHistory();
  h = pushVersion(h, version(plan));
  assert.equal(h.versions.length, 1);
  assert.equal(h.versions[0].version, 1);
  assert.equal(h.versions[0].label, 'Initial plan');
  h = pushVersion(h, version(planFor('Kyoto', 2, 7), 'Made it cheaper — saved $212'));
  assert.equal(h.versions.length, 2);
  assert.equal(h.versions[1].version, 2);
  assert.equal(h.versions[1].label, 'Made it cheaper — saved $212');
});

test('undo stack: undo restores the previous plan + choice exactly, redo restores the undone version', () => {
  const v1 = planFor('Kyoto', 2, 7);
  const v2 = planFor('Kyoto', 2, 5);
  let h = emptyPlanHistory();
  h = pushVersion(h, version(v1));
  h = pushVersion(h, { ...version(v2, 'Shortened to 5 days', 0), durationDays: 5 });
  const undone = undoVersion(h);
  assert.ok(undone);
  assert.equal(undone.versions.length, 1);
  assert.deepEqual(currentVersion(undone).plan, v1);
  assert.equal(currentVersion(undone).choice, 1);
  const redone = redoVersion(undone);
  assert.ok(redone);
  assert.equal(redone.versions.length, 2);
  assert.deepEqual(currentVersion(redone).plan, v2);
  assert.equal(currentVersion(redone).choice, 0);
});

test('undo stack: undo at depth 1 is a no-op; redo with nothing undone is a no-op', () => {
  let h = emptyPlanHistory();
  h = pushVersion(h, version(planFor()));
  assert.equal(undoVersion(h), null);
  assert.equal(redoVersion(h), null);
});

test('undo stack: a new push after an undo clears the redo stack', () => {
  let h = emptyPlanHistory();
  h = pushVersion(h, version(planFor('Kyoto', 2, 7)));
  h = pushVersion(h, version(planFor('Kyoto', 2, 5), 'Shortened to 5 days'));
  h = undoVersion(h);
  assert.equal(h.undone.length, 1);
  h = pushVersion(h, version(planFor('Kyoto', 2, 6), 'Changed the trip to 6 days'));
  assert.equal(h.undone.length, 0);
  assert.equal(h.versions.length, 2);
});

test('undo stack: pushing a 21st version drops the oldest (cap 20)', () => {
  let h = emptyPlanHistory();
  for (let i = 0; i < 21; i++) h = pushVersion(h, version(planFor(), `v${i + 1}`));
  assert.equal(h.versions.length, MAX_PLAN_VERSIONS);
  assert.equal(h.versions[0].label, 'v2');
  assert.equal(h.versions[h.versions.length - 1].label, 'v21');
});

test('undo stack: a pushed snapshot is a deep copy — later mutation does not corrupt it', () => {
  const plan = planFor();
  let h = emptyPlanHistory();
  h = pushVersion(h, version(plan));
  plan.days[0].morning = 'MUTATED';
  assert.notEqual(h.versions[0].plan.days[0].morning, 'MUTATED');
});

test('day-level: "lighter Day 1" moves the afternoon and keeps title/stay/transport', () => {
  const plan = planFor('Kyoto', 2, 7);
  const result = lightenDay(plan, 1);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.label, 'Made Day 1 lighter');
  assert.equal(result.plan.days[0].title, plan.days[0].title);
  assert.equal(result.plan.days[0].stay, plan.days[0].stay);
  assert.match(result.plan.days[0].afternoon, /Free afternoon/);
  assert.notEqual(result.plan.days[0].afternoon, plan.days[0].afternoon);
});

test('day-level: "lighter Day 1" twice refuses the second lighten (no-op push)', () => {
  const plan = planFor('Kyoto', 2, 7);
  const once = lightenDay(plan, 1);
  assert.equal(once.ok, true);
  if (!once.ok) return;
  const twice = lightenDay(once.plan, 1);
  assert.equal(twice.ok, false);
  assert.match(twice.reply, /already the lightest day/);
});

test('day-level: "swap the crowded spot" with no alternative in Local Voices pushes nothing', () => {
  const plan = planFor('Kyoto', 2, 7);
  const result = swapCrowdedSpot(plan, [{ city: 'Kyoto', voices: { text: 'Kyoto is lovely.', source: 'Wikivoyage' } }]);
  assert.equal(result.ok, false);
  assert.match(result.reply, /don't have a verified quieter alternative/);
  assert.doesNotMatch(result.reply, /Shibuya|Ginza|Arashiyama/);
});

test('day-level: "swap the crowded spot" uses a named place from Local Voices material, never an invented one', () => {
  const plan = planFor('Kyoto', 2, 7);
  const voices = [
    {
      city: 'Kyoto',
      voices: {
        text: 'See\n* Fushimi Inari — thousands of vermilion gates.\n* Kiyomizu-dera — wooden stage over the hillside.',
        source: 'Wikivoyage',
      },
    },
  ];
  const result = swapCrowdedSpot(plan, voices);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.match(result.label, /Swapped .* for Fushimi Inari/);
  assert.doesNotMatch(JSON.stringify(result.plan.days), /Shibuya/);
});

test('revision labels: tier and budget revisions name the saving from the plan totals', () => {
  const plan = planFor('Kyoto', 2, 7);
  const label = revisionLabel({ type: 'tier', tier: 0 }, plan, 1);
  const saving = plan.options[1].total - plan.options[0].total;
  assert.equal(label, `Made it cheaper — saved $${saving.toLocaleString()}`);
  assert.equal(revisionLabel({ type: 'swap', from: 'Vienna', to: 'Porto' }, plan, 1), 'Swapped Vienna for Porto');
});

// --- §10.4 Preference memory -------------------------------------------

test('preferences: new fields round-trip through parseProfile; unknown values dropped', () => {
  assert.deepEqual(
    parseProfile({ departureTime: 'morning', budgetBand: 'budget', lastKidsAges: [4, 7] }),
    { departureTime: 'morning', budgetBand: 'budget', lastKidsAges: [4, 7] },
  );
  assert.deepEqual(parseProfile({ departureTime: 'night', budgetBand: 'ultra', lastKidsAges: [4, 99] }), {
    lastKidsAges: [4],
  });
  assert.deepEqual(parseProfile({ lastKidsAges: 'four' }), {});
});

test('preferences: "nonstop flights" is flightStyle direct — no nonstop field exists', () => {
  const signals = parsePreferenceSignals('nonstop flights please');
  assert.deepEqual(signals, { flightStyle: 'direct' });
  assert.ok(!('nonstop' in signals));
  assert.ok(!('nonstop' in parseProfile({ nonstop: true })));
});

test('preferences: "morning departures" sets departureTime; "my budget is $2000" sets NO budget band', () => {
  assert.deepEqual(parsePreferenceSignals('morning departures please'), { departureTime: 'morning' });
  assert.deepEqual(parsePreferenceSignals('fly in the morning'), { departureTime: 'morning' });
  assert.deepEqual(parsePreferenceSignals('my budget is $2000'), {});
  assert.deepEqual(parsePreferenceSignals('change the budget to $2000'), {});
  assert.deepEqual(parsePreferenceSignals('we want a budget trip'), { budgetBand: 'budget' });
  assert.deepEqual(parsePreferenceSignals('luxury hotels please'), { budgetBand: 'premium' });
});

test('preferences: summary renders the new fields in fixed order; empty profile says nothing', () => {
  assert.equal(profileSummary({}), '');
  assert.equal(profileLine({}), '');
  const summary = profileSummary({
    flightStyle: 'direct',
    seat: 'window',
    foodStyle: 'street',
    pace: 'slow',
    localGemsOnly: true,
    dietary: 'halal',
    latestStart: '10:00',
    maxSightsPerDay: 3,
    napWindow: true,
    departureTime: 'morning',
    budgetBand: 'budget',
    lastKidsAges: [4, 7],
  });
  assert.equal(
    summary,
    'direct flights, window seat, street food over fine dining, slow pace, local gems only, halal, starts no earlier than 10:00, max 3 sights a day, nap window after lunch, morning departures, budget band: budget, kids were 4 and 7 last time',
  );
});

test('preferences: budget band suggests a default tier only; chips carry only stated fields', () => {
  assert.equal(tierForBudgetBand('budget'), 0);
  assert.equal(tierForBudgetBand('mid'), 1);
  assert.equal(tierForBudgetBand('premium'), 2);
  assert.equal(tierForBudgetBand(undefined), null);
  assert.deepEqual(preferenceChips({}), []);
  assert.deepEqual(preferenceChips({ flightStyle: 'direct', departureTime: 'morning', lastKidsAges: [4, 7] }), [
    { field: 'flightStyle', label: 'Direct flights' },
    { field: 'departureTime', label: 'Morning departures' },
    { field: 'lastKidsAges', label: 'Kids 4, 7' },
  ]);
  // The pre-fill chip text for remembered kids' ages.
  const chips = preferenceChips({ lastKidsAges: [4, 7] });
  assert.equal(chips[0].label, 'Kids 4, 7');
});

// --- §10.5 Honest empty states ------------------------------------------

const DENYLIST = [/\d+(\.\d+)?\s*\/\s*5/, /\d+ reviews/, /guests say/i, /rated \d/i];

test('honest slots: Q&A and complaints empty states carry the exact copy, no invented rating', () => {
  assert.equal(QA_CANONICAL_QUESTIONS.length, 3);
  assert.ok(QA_CANONICAL_QUESTIONS.includes('Where will I be picked up?'));
  assert.ok(QA_CANONICAL_QUESTIONS.includes('Is this suitable for kids?'));
  assert.ok(QA_CANONICAL_QUESTIONS.includes('What happens if I need to cancel?'));
  assert.match(QA_COMING_LINE, /Answers from reviews coming/);
  assert.match(STAY_QA_EMPTY, /no live hotel supplier is connected/);
  assert.match(STAY_COMPLAINTS_EMPTY, /No guest reviews for this stay yet/);
  assert.match(ACTIVITY_QA_EMPTY, /Viator isn’t connected/);
  assert.match(ACTIVITY_COMPLAINTS_EMPTY, /isn’t connected/);
  assert.match(ACTIVITY_COMPLAINTS_EMPTY, /We won’t invent a review/);
  for (const text of [QA_COMING_LINE, STAY_QA_EMPTY, STAY_COMPLAINTS_EMPTY, ACTIVITY_QA_EMPTY, ACTIVITY_COMPLAINTS_EMPTY]) {
    for (const re of DENYLIST) assert.doesNotMatch(text, re);
  }
  // Slot state today is empty with the honest reason — never data.
  assert.deepEqual(staySlots().complaints, { state: 'empty', reason: 'no_supplier' });
  assert.deepEqual(activitySlots().complaints, { state: 'empty', reason: 'not_wired' });
  assert.equal(staySlots().qa.length, 3);
});

test('honest slots: Wikivoyage carve-out is framed as guide content, never a guest review', () => {
  const line = wikivoyageNoteLine('Kyoto', 'Wikivoyage', '2026-11-30', 'beware the crowds at Kiyomizu-dera at noon');
  assert.match(line, /curated guide content, not a guest review/);
  assert.match(line, /from Wikivoyage, 2026-11-30/);
});

// --- §10.6 Price labelling ----------------------------------------------

test('price labelling: formatCheckedAt never fakes a time', () => {
  assert.equal(formatCheckedAt(null), 'time not recorded');
  assert.equal(formatCheckedAt('not-a-date'), 'time not recorded');
  assert.notEqual(formatCheckedAt('2026-12-01T21:41:00.000Z'), 'time not recorded');
});

test('price labelling: kind labels and checked text are exact', () => {
  assert.equal(kindLabel('live'), 'live fare');
  assert.equal(kindLabel('cached'), 'cached fare');
  assert.equal(kindLabel('estimate'), 'planning estimate');
  assert.equal(kindLabel('test'), 'test fare');
  assert.equal(kindLabel('stale'), 'last checked — the live re-check failed');
  assert.equal(checkedText('estimate', null), 'Planning estimate — not a live quote.');
  assert.match(checkedText('stale', '2026-12-01T21:41:00.000Z'), /Last checked .* — the live re-check failed\./);
  assert.doesNotMatch(checkedText('stale', '2026-12-01T21:41:00.000Z'), /checked just now/);
  assert.match(checkedText('test', '2026-12-01T21:41:00.000Z'), /not a live quote/);
  assert.match(checkedText('live', null), /Checked time not recorded/);
  assert.equal(priceChipText('Planning estimate', 'estimate', null), 'Planning estimate · planning estimate');
  assert.match(priceChipText('Ignav', 'live', '2026-12-01T21:41:00.000Z'), /^Ignav · live fare · Checked /);
});

// --- §10.7 Fare-observation log + deal-veracity gate --------------------

const anchorFor = () => ({
  checkedAt: '2026-12-01T21:41:00.000Z',
  origin: 'New York',
  destCity: 'London',
  departDate: '2026-12-10',
  returnDate: '2026-12-17',
  travelers: 2,
  attempted: true,
  recheckFailed: false,
  sources: [
    {
      source: 'ignav',
      status: 'live',
      observedAt: '2026-12-01T21:41:00.000Z',
      out: [{ airline: 'ITA Airways', price: 1615, currency: 'USD', stops: 0, duration: '7h' }],
      back: [{ airline: 'ITA Airways', price: 1615, currency: 'USD', stops: 0, duration: '8h' }],
      itinerary: { price: 1615, currency: 'USD' },
    },
    { source: 'letsfg', status: 'unavailable', observedAt: null, reason: 'not_checked', out: [], back: [] },
    {
      source: 'duffel',
      status: 'live',
      observedAt: '2026-12-01T21:41:00.000Z',
      mode: 'test',
      out: [{ airline: 'Test Air', price: 600, currency: 'USD', stops: 0, duration: '7h' }],
      back: [{ airline: 'Test Air', price: 600, currency: 'USD', stops: 0, duration: '8h' }],
    },
  ],
});

test('fare log: live Ignav fares are recorded; Duffel test fares are never recorded', () => {
  const log = appendFareObservations([], anchorFor());
  assert.equal(log.length, 1);
  assert.equal(log[0].source, 'ignav');
  assert.equal(log[0].total, 1615);
  assert.equal(log[0].routeKey, 'new york|london');
  assert.equal(log[0].observedAt, '2026-12-01T21:41:00.000Z');
});

test('fare log: same route + date + total on the same day dedupes; a different total records', () => {
  const first = appendFareObservations([], anchorFor());
  const second = appendFareObservations(first, anchorFor());
  assert.equal(second.length, 1);
  const changed = anchorFor();
  changed.sources[0].itinerary.price = 1500;
  const third = appendFareObservations(second, changed);
  assert.equal(third.length, 2);
});

test('fare log: corrupt entries are dropped on load; old entries prune past 35 days', () => {
  const parsed = parseFareObservations([
    { routeKey: 'a|b', origin: 'A', destCity: 'B', departDate: '2026-12-10', returnDate: '2026-12-17', travelers: 2, source: 'ignav', total: 100, observedAt: '2026-12-01T00:00:00.000Z', status: 'live' },
    { routeKey: 'a|b', total: -5, observedAt: 'not-a-date' },
    null,
    'junk',
  ]);
  assert.equal(parsed.length, 1);
  assert.equal(isFareObservation({ total: 0, observedAt: '2026-12-01T00:00:00.000Z' }), false);
  const old = parseFareObservations([
    { routeKey: 'a|b', origin: 'A', destCity: 'B', departDate: '2026-12-10', returnDate: '2026-12-17', travelers: 2, source: 'ignav', total: 100, observedAt: '2026-10-01T00:00:00.000Z', status: 'live' },
  ]);
  assert.equal(pruneFareObservations(old, new Date('2026-12-01T00:00:00.000Z')).length, 0);
});

test('fare log: 30-day-low gate needs >= 3 observations across >= 2 dates within 30 days', () => {
  const trip = { routeKey: 'new york|london', departDate: '2026-12-10', returnDate: '2026-12-17', travelers: 2 };
  const now = new Date('2026-12-01T12:00:00.000Z');
  const mk = (total, at) => ({
    routeKey: 'new york|london', origin: 'New York', destCity: 'London', departDate: '2026-12-10',
    returnDate: '2026-12-17', travelers: 2, source: 'ignav', total, observedAt: at, status: 'live',
  });
  assert.equal(thirtyDayLow([mk(1615, '2026-11-30T10:00:00.000Z'), mk(1500, '2026-11-30T11:00:00.000Z')], trip, now), null);
  assert.equal(
    thirtyDayLow([mk(1615, '2026-11-30T10:00:00.000Z'), mk(1500, '2026-11-30T11:00:00.000Z'), mk(1550, '2026-11-30T12:00:00.000Z')], trip, now),
    null,
  ); // 3 observations, one date only
  const gated = thirtyDayLow(
    [mk(1615, '2026-11-29T10:00:00.000Z'), mk(1500, '2026-11-30T11:00:00.000Z'), mk(1550, '2026-12-01T09:00:00.000Z')],
    trip,
    now,
  );
  assert.deepEqual(gated, { low: 1500, date: '2026-11-30', count: 3 });
  assert.match(thirtyDayLowLine(gated), /Lowest price we've seen for this trip in the last 30 days: \$1,500 on 2026-11-30 \(from 3 checks on this device\)\./);
  // Older than 30 days does not count.
  assert.equal(
    thirtyDayLow(
      [mk(900, '2026-10-01T10:00:00.000Z'), mk(1500, '2026-11-30T11:00:00.000Z'), mk(1550, '2026-12-01T09:00:00.000Z')],
      trip,
      now,
    ),
    null,
  );
});

test('deal veracity: below/at/above verdicts carry the same-day suffix, never history', () => {
  const below = compareSaleToLive({ salePrice: 1400, livePrice: 1615, liveSource: 'Ignav' });
  assert.equal(below.verdict, 'below-live');
  assert.match(below.line, /Same-day comparison — not a price history/);
  const at = compareSaleToLive({ salePrice: 1615, livePrice: 1615, liveSource: 'Ignav' });
  assert.equal(at.verdict, 'at-live');
  const above = compareSaleToLive({ salePrice: 1800, livePrice: 1615, liveSource: 'Ignav' });
  assert.equal(above.verdict, 'above-live');
  assert.match(dealVeracityNoHistoryNote(), /keeps no 30-day price history/);
});

// --- §10.1 anchor reuse (gaps not already in priceAnchor.test.mjs) -----

test('anchor reuse: a stale pick is never re-labelled live, and the itinerary price is never summed', () => {
  const anchor = {
    checkedAt: '2026-12-01T21:41:00.000Z',
    origin: 'New York',
    destCity: 'London',
    departDate: '2026-12-10',
    returnDate: '2026-12-17',
    travelers: 2,
    attempted: true,
    recheckFailed: true,
    sources: [
      {
        source: 'ignav',
        status: 'stale',
        observedAt: '2026-11-30T21:41:00.000Z',
        out: [{ airline: 'ITA Airways', price: 1615, currency: 'USD', stops: 0, duration: '7h' }],
        back: [{ airline: 'ITA Airways', price: 1615, currency: 'USD', stops: 0, duration: '8h' }],
        itinerary: { price: 1615, currency: 'USD' },
      },
      { source: 'letsfg', status: 'unavailable', observedAt: null, out: [], back: [] },
      { source: 'duffel', status: 'unavailable', observedAt: null, out: [], back: [] },
    ],
  };
  const pick = pickAnchoredFlight(anchor);
  assert.ok(pick);
  assert.equal(pick.status, 'stale');
  assert.equal(pick.tripPrice, 1615);
  assert.equal(pick.itineraryPriced, true);
});

// --- §10.8 approval gate arithmetic -------------------------------------

test('approval gate: the all-in lines add up exactly (flights + fee + stays + car + activities)', () => {
  const plan = planFor('Kyoto', 2, 7);
  const chosen = plan.options[1];
  // Legs sum exactly to the option total (fixLegs invariant).
  assert.equal(chosen.flight + chosen.hotel + chosen.car + chosen.activities, chosen.total);
  const flightTotal = 1615; // anchored Ignav round trip
  const serviceFee = 0; // referral fare — $0 FujinTrip service fee
  // The card total swaps the planner flight leg for the anchored total.
  const cardTotal = chosen.total - chosen.flight + flightTotal;
  // Gate total: card total + service fee. Displayed lines: flights +
  // fee + stays + car + activities. Both must be the same number.
  const gateTotal = cardTotal + serviceFee;
  const linesSum = flightTotal + serviceFee + chosen.hotel + chosen.car + chosen.activities;
  assert.equal(gateTotal, linesSum);
  assert.equal(gateTotal, chosen.total - chosen.flight + flightTotal);
});
