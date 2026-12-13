// AI planner free-message gate (Dec 12, 2026): 2 free replies, then a
// free account; the full plan after Day 2 needs an account too.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/plannerGate.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { freeMessageLimit, plannerGate, isDayLocked } from '../lib/plannerGate.ts';

const base = { authConfigured: true, signedIn: false, ipAllowed: true, free: 2 };

test('plannerGate: the first two messages are free, the third asks for sign-up', () => {
  assert.equal(plannerGate({ ...base, userTurns: 1 }), 'ok');
  assert.equal(plannerGate({ ...base, userTurns: 2 }), 'ok');
  assert.equal(plannerGate({ ...base, userTurns: 3 }), 'signup');
});

test('plannerGate: signed-in travelers are never gated', () => {
  assert.equal(plannerGate({ ...base, signedIn: true, userTurns: 40, ipAllowed: false }), 'ok');
});

test('plannerGate: no sign-in configured means no gate (nobody could sign up)', () => {
  assert.equal(plannerGate({ ...base, authConfigured: false, userTurns: 40, ipAllowed: false }), 'ok');
});

test('plannerGate: clearing the chat does not reset the IP allowance', () => {
  assert.equal(plannerGate({ ...base, userTurns: 1, ipAllowed: false }), 'signup');
});

test('freeMessageLimit: env override within bounds, else the default 2', () => {
  assert.equal(freeMessageLimit(undefined), 2);
  assert.equal(freeMessageLimit('5'), 5);
  assert.equal(freeMessageLimit('0'), 0);
  assert.equal(freeMessageLimit('-1'), 2);
  assert.equal(freeMessageLimit('abc'), 2);
  assert.equal(freeMessageLimit('2.5'), 2);
});

test('isDayLocked: days 1–2 are open to visitors; everything is open once unlocked', () => {
  assert.equal(isDayLocked(1, false), false);
  assert.equal(isDayLocked(2, false), false);
  assert.equal(isDayLocked(3, false), true);
  assert.equal(isDayLocked(9, true), false);
});
