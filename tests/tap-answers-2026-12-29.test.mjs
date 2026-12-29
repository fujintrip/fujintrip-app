import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ASKS, TOOLS } from '../lib/plannerAgent.ts';
import { budgetAmountAnswer, interestsAnswer, INTERESTS } from '../lib/quickAnswers.ts';

test('budget, pace and interests are quick-answer asks the model can name', () => {
  for (const a of ['budget', 'pace', 'interests']) assert.ok(ASKS.includes(a), a);
  const offer = TOOLS.find((t) => t.name === 'offer_options');
  assert.deepEqual(offer.input_schema.properties.ask.enum, [...ASKS]);
});

test('a budget amount becomes a plain sentence, and nonsense is refused', () => {
  assert.equal(budgetAmountAnswer('3000'), 'Budget: about $3,000 for the whole trip');
  assert.equal(budgetAmountAnswer('$4,500'), 'Budget: about $4,500 for the whole trip');
  assert.equal(budgetAmountAnswer('abc'), null);
  assert.equal(budgetAmountAnswer('5'), null);
});

test('interests tapped become the traveler\'s words', () => {
  assert.equal(interestsAnswer(['Food', 'History']), "I'm into: food, history");
  assert.ok(INTERESTS.length >= 8 && INTERESTS.length <= 10, 'one screen of chips');
});

test('each new ask renders its own group of taps', () => {
  const ui = readFileSync(new URL('../components/planner/QuickAnswers.tsx', import.meta.url), 'utf8');
  for (const a of ['budget', 'pace', 'interests']) assert.match(ui, new RegExp(`ask === '${a}'`));
  assert.match(ui, /aria-pressed=\{likes\.includes\(x\)\}/);
});
