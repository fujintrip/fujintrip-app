import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { picksToSave, picksToSaveLine, saveProfileFields } from '../lib/preferences.ts';

const pick = (tier, own = false) => ({ step: 'stay', own, tier });

test('two agreeing paid picks suggest a budget band', () => {
  assert.deepEqual(picksToSave({}, [pick('best'), pick('best'), pick('premium')], {}), { budgetBand: 'mid' });
  assert.deepEqual(picksToSave({}, [pick('cheapest')], {}), {}, 'one pick is not a pattern');
  assert.deepEqual(picksToSave({}, [pick('cheapest'), pick('premium')], {}), {}, 'a split is not a pattern');
  assert.deepEqual(picksToSave({}, [pick('premium', true), pick('premium')], {}), {}, 'own arrangements do not count');
});

test('pace, a known diet and kids ages come from the trip', () => {
  const add = picksToSave({ pace: 'relaxed', dietary: 'Halal please', childAges: [7, 10] }, [], {});
  assert.deepEqual(add, { pace: 'relaxed', dietary: 'halal', lastKidsAges: [7, 10] });
  assert.equal(picksToSaveLine(add), 'relaxed pace · halal · kids 7 and 10');
  assert.deepEqual(picksToSave({ pace: 'moderate', dietary: 'no nuts, vegan and halal' }, [], {}), {}, 'unclear diets are not guessed');
});

test('nothing already saved is offered again', () => {
  assert.deepEqual(picksToSave({ pace: 'packed', dietary: 'vegan' }, [pick('best'), pick('best')], { pace: 'fast', dietary: 'vegan', budgetBand: 'mid' }), {});
});

test('saving merges and validates', () => {
  assert.deepEqual(saveProfileFields({ seat: 'window' }, { budgetBand: 'premium' }), { seat: 'window', budgetBand: 'premium' });
});

test('the planner saves only when Save is tapped and asks once per trip', () => {
  const page = readFileSync(new URL('../components/planner/Planner.tsx', import.meta.url), 'utf8');
  assert.match(page, /onClick=\{\(\) => answerSave\(saveOffer\.id, saveOffer\.add\)\}/);
  assert.match(page, /onClick=\{\(\) => answerSave\(saveOffer\.id, null\)\}/);
  assert.match(page, /!askedSave\.includes\(save\.id\)/);
  assert.equal((page.match(/localStorage\.setItem\(PROFILE_KEY/g) ?? []).length, 1, 'one write, inside answerSave');
});
