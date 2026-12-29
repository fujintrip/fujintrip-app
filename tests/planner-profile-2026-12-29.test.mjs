import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { plannerProfileNote, PROFILE_KEY } from '../lib/preferences.ts';

test('an empty profile adds nothing to the planner', () => {
  assert.equal(plannerProfileNote({}, true), '');
});

test('saved preferences reach the planner as starting answers to confirm', () => {
  const note = plannerProfileNote({ flightStyle: 'direct', seat: 'window', pace: 'relaxed' }, true);
  assert.match(note, /direct flights, window seat, relaxed pace/);
  assert.match(note, /Never invent a preference/);
  assert.match(note, /ask if anything changed\. Ask once\./);
});

test('on a trip already under way the planner is not told to ask again', () => {
  const note = plannerProfileNote({ flightStyle: 'direct' }, false);
  assert.doesNotMatch(note, /new trip/);
});

test('a saved diet and kids\' ages are confirmed, never applied silently', () => {
  const note = plannerProfileNote({ dietary: 'halal', lastKidsAges: [7, 10] }, true);
  assert.match(note, /saved diet is halal: confirm it once before the food step/);
  assert.match(note, /ask whether the same kids are coming/);
});

test('the planner page sends the profile and the route reads it', () => {
  const page = readFileSync(new URL('../components/planner/Planner.tsx', import.meta.url), 'utf8');
  assert.match(page, /localStorage\.getItem\(PROFILE_KEY\)/);
  assert.match(page, /\n\s+profile,\n/);
  const route = readFileSync(new URL('../app/api/planner/route.ts', import.meta.url), 'utf8');
  assert.match(route, /parseProfile\(body\.profile\)/);
  assert.match(route, /plannerProfileNote\(profile,/);
  const app = readFileSync(new URL('../components/FujinApp.tsx', import.meta.url), 'utf8');
  assert.ok(app.includes(`'${PROFILE_KEY}'`), 'My trips writes the same key');
  const welcome = readFileSync(new URL('../components/planner/Welcome.tsx', import.meta.url), 'utf8');
  assert.match(welcome, /what you told me before/);
});
