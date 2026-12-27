// Review #8 (Dec 27, 2026): a transfer card whose photo failed showed a
// big faint "L" (the first letter of "Licensed taxi") behind the icon,
// which read as a broken glyph. The letter now shows on named places
// only, and card photos have an empty alt: the card title names them.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/review-card-fallback-2026-12-27.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../components/planner/ChoiceFlow.tsx', import.meta.url), 'utf8');

test('the fallback letter is limited to named places', () => {
  assert.match(src, /export const INITIAL_KINDS = new Set\(\['stay', 'activity', 'restaurant', 'place'\]\)/);
  assert.match(src, /\{INITIAL_KINDS\.has\(kind\) && <span className=\{s\.fallbackInitial\}>/);
});

test('card photos are decorative: empty alt', () => {
  assert.match(src, /<img ref=\{img\} src=\{photo\.url\} alt="" /);
  assert.doesNotMatch(src, /<img ref=\{img\} src=\{photo\.url\} alt=\{name\}/);
});
