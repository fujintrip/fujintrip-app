// Review #14 (Dec 27, 2026): the home page said Flights, Stays,
// Activities, Cars, Cruises; /search said Flights, Stays, Car rental,
// Attractions, Cruises. Both now read their names from HOME_TABS.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/review-shared-tabs-2026-12-27.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HOME_TABS } from '../lib/homeTabs.ts';

test('the shared tabs use the home page names and order', () => {
  assert.deepEqual(HOME_TABS.slice(0, 5).map((t) => t.label), ['Flights', 'Stays', 'Activities', 'Cars', 'Cruises']);
});

test('the home hero takes its search-tab names from HOME_TABS', () => {
  const src = readFileSync(new URL('../components/home/HeroSearch.tsx', import.meta.url), 'utf8');
  for (const id of ['flights', 'hotels', 'tours', 'cars', 'cruises']) assert.match(src, new RegExp(`label: searchLabel\\('${id}'\\)`));
  assert.doesNotMatch(src, /label: 'Car rental'|label: 'Attractions'/);
});
