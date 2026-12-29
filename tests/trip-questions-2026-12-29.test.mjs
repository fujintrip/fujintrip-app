import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeTrip, carryDetails, toldNotes } from '../lib/tripPlan.ts';
import { toldLine } from '../lib/plannerUi.ts';
import { maskPlanForPublic } from '../lib/planPrivacy.ts';
import { TOOLS, SYSTEM_PROMPT } from '../lib/plannerAgent.ts';

const base = {
  title: 'Barcelona food week',
  summary: 'Tapas and Gaudí.',
  origin: 'Boston',
  startDate: '2027-05-10',
  endDate: '2027-05-15',
  adults: 2,
  children: 0,
  child_ages: [],
  budget: 'mid',
  pace: 'relaxed',
  stops: [{ city: 'Barcelona', country: 'Spain', nights: 5, lat: 41.39, lng: 2.17, stayArea: 'Eixample' }],
  days: [],
  tiers: [],
  tips: [],
  food: [],
};

test('trip questions are kept from update_trip, in the traveler\'s words', () => {
  const t = sanitizeTrip({
    ...base,
    interests: ['food', 'history', 'Food'],
    must_see: 'Sagrada Família and Park Güell',
    avoid: ['crowds', 'none'],
    accessibility: 'wheelchair, no stairs',
    occasion: 'honeymoon',
    rooms: 'one king bed',
    cabin: 'business',
  });
  assert.deepEqual(t.interests, ['food', 'history']);
  assert.deepEqual(t.mustSee, ['Sagrada Família', 'Park Güell']);
  assert.deepEqual(t.avoid, ['crowds']);
  assert.equal(t.accessibility, 'wheelchair, no stairs');
  assert.equal(t.occasion, 'honeymoon');
  assert.equal(t.rooms, 'one king bed');
  assert.equal(t.cabin, 'business');
});

test('an answer not given stays empty, never filled in', () => {
  const t = sanitizeTrip({ ...base, accessibility: 'none', occasion: '""', cabin: 'spaceship', interests: [] });
  for (const k of ['interests', 'mustSee', 'avoid', 'accessibility', 'occasion', 'rooms', 'cabin']) assert.equal(t[k], undefined, k);
  assert.deepEqual(toldNotes(t), []);
  assert.equal(toldLine(t), '');
});

test('answers told once ride along when a later plan leaves them out', () => {
  const before = sanitizeTrip({ ...base, interests: ['food'], accessibility: 'step-free', cabin: 'premium_economy' });
  const after = carryDetails(before, sanitizeTrip({ ...base, title: 'Barcelona, slower' }));
  assert.deepEqual(after.interests, ['food']);
  assert.equal(after.accessibility, 'step-free');
  assert.equal(after.cabin, 'premium_economy');
});

test('the model is told each answer as settled, and the trip card shows them', () => {
  const t = sanitizeTrip({ ...base, interests: ['food', 'history'], must_see: ['Sagrada Família'], avoid: ['crowds'], accessibility: 'wheelchair', occasion: 'honeymoon', rooms: '2 rooms', cabin: 'business' });
  const notes = toldNotes(t).join('\n');
  assert.match(notes, /Interests are known \(food, history\)/);
  assert.match(notes, /Sagrada Família\. Each one goes on a day/);
  assert.match(notes, /skip: crowds\. Never offer/);
  assert.match(notes, /Access needs are known \(wheelchair\)/);
  assert.match(notes, /Business/);
  assert.equal(toldLine(t), 'For honeymoon · Likes food & history · Must-see Sagrada Família · Skip crowds · Access: wheelchair · 2 rooms · Business class');
});

test('a public copy drops the private answers and keeps the interests', () => {
  const t = sanitizeTrip({ ...base, interests: ['food'], must_see: ['Sagrada Família'], avoid: ['my ex\'s street'], accessibility: 'wheelchair', occasion: 'honeymoon', rooms: 'one king bed' });
  const pub = maskPlanForPublic(t).plan;
  assert.deepEqual(pub.interests, ['food']);
  assert.deepEqual(pub.mustSee, ['Sagrada Família']);
  for (const k of ['avoid', 'accessibility', 'occasion', 'rooms']) assert.equal(pub[k], undefined, k);
});

test('update_trip carries the new fields and the prompt says to use them', () => {
  const props = TOOLS.find((x) => x.name === 'update_trip').input_schema.properties;
  for (const k of ['interests', 'must_see', 'avoid', 'accessibility', 'occasion', 'rooms', 'cabin']) assert.ok(props[k], k);
  assert.match(SYSTEM_PROMPT, /must-sees \(must_see\)/);
  assert.match(SYSTEM_PROMPT, /never fill one in yourself/);
  const route = readFileSync(new URL('../app/api/planner/route.ts', import.meta.url), 'utf8');
  assert.match(route, /toldNotes\(trip\)/);
});
