// Review #7 (Dec 27, 2026): the planner asked about the airport
// transfer before the traveler had a flight or a hotel. The flow, the
// step dots and the model's instructions now go Flights, Stay,
// Transfer, Days.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/review-step-order-2026-12-27.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStep } from '../lib/offerGuard.ts';
import { STEP_SHORT } from '../lib/plannerUi.ts';
import { SYSTEM_PROMPT } from '../lib/plannerAgent.ts';

const pick = (step) => ({ step, label: step, usd: 1, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: false });

test('the flow starts with flights, then stay, then the transfer', () => {
  assert.equal(nextStep([], null), 'flights');
  assert.equal(nextStep([pick('flights')], null), 'stay');
  assert.equal(nextStep([pick('flights'), pick('stay')], null), 'arrival');
  assert.equal(nextStep([pick('flights'), pick('stay'), pick('arrival')], null), 'activities');
});

test('the step dots read Flights, Stay, Taxis, Days (Taxis named once, P1 Jan 2 2027)', () => {
  assert.deepEqual(Object.values(STEP_SHORT).slice(0, 4), ['Flights', 'Stay', 'Taxis', 'Days']);
});

test('the model is told the same order', () => {
  const i = (s) => SYSTEM_PROMPT.indexOf(s);
  assert.ok(i('1. flights') > 0 && i('1. flights') < i('2. stay') && i('2. stay') < i('3. arrival') && i('3. arrival') < i('4. days'));
});
