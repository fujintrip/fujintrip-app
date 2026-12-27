// Review #20, #23 and #24 (Dec 27, 2026): no doubled space between home
// sections, meal slots only take places to eat, and the home tabs fit
// on a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { notAMeal } from '../lib/placeFit.ts';

test('a liqueur bar is not a lunch', () => {
  assert.equal(notAMeal('Lunch at Ginjinha Sem Rival', 'Ginjinha Sem Rival'), true);
  assert.equal(notAMeal('Cocktails at a rooftop bar', 'Park Bar'), true);
});

test('a sight is not a meal', () => {
  assert.equal(notAMeal('Lunch at the Jerónimos Monastery', 'Jerónimos Monastery'), true);
  assert.equal(notAMeal('Dinner by the cathedral', null), true);
});

test('real places to eat stay', () => {
  assert.equal(notAMeal('Dinner with fado at Tasca do Chico', 'Tasca do Chico'), false);
  assert.equal(notAMeal('Lunch at Time Out Market', 'Time Out Market'), false);
  assert.equal(notAMeal('Lunch at the museum café', 'Gulbenkian Museum'), false);
  assert.equal(notAMeal('Pastéis de Belém', 'Pastéis de Belém'), false);
  assert.equal(notAMeal('Dinner at a pub', 'The Old Pub'), false);
});

test('a food word in the detail keeps a bar that serves food', () => {
  assert.equal(notAMeal('Lunch at Bar Galeto', 'Bar Galeto', 'Grill plates and sandwiches'), false);
});

test('the day planner drops meal options that are not meals', () => {
  const src = readFileSync('lib/dayPlan.ts', 'utf8');
  assert.match(src, /meal && notAMeal\(o\.label, o\.place, o\.detail\)/);
});

test('home sections drop the global section padding', () => {
  const css = readFileSync('components/home/HomeSections.module.css', 'utf8');
  assert.match(css, /\.section \{ margin: 48px 0 0; padding: 0; \}/);
  assert.match(css, /\.dealsInner > section \{[^}]*padding: 0;/);
});

test('home tabs wrap into two rows of four on a phone', () => {
  const css = readFileSync('components/home/Home.module.css', 'utf8');
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.match(phone, /\.tabs \{[^}]*grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.tabs \{[^}]*justify-content: flex-start/);
  assert.match(css, /\.tab:first-child \{ margin-left: auto; \}/);
});
