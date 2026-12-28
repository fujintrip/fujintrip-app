// Review #18 (Dec 28, 2026): the same live search within 10 minutes reuses
// the last answer; empty answers and stale ones are fetched again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cachedSearch, clearSearchCache, searchKey, SEARCH_CACHE_MS } from '../lib/searchCache.ts';

const full = (x) => x.items.length > 0;

test('the same search within 10 minutes runs once', async () => {
  clearSearchCache();
  let runs = 0;
  const run = async () => ({ items: [++runs] });
  const a = await cachedSearch('search_flights', { origin: 'NYC', destination: 'ROM' }, run, full, () => 0);
  const b = await cachedSearch('search_flights', { destination: 'rom ', origin: 'nyc' }, run, full, () => 60_000);
  assert.equal(runs, 1);
  assert.deepEqual(a, b);
});

test('a stale answer is fetched again', async () => {
  clearSearchCache();
  let runs = 0;
  const run = async () => ({ items: [++runs] });
  await cachedSearch('search_hotels', { city: 'Rome' }, run, full, () => 0);
  await cachedSearch('search_hotels', { city: 'Rome' }, run, full, () => SEARCH_CACHE_MS + 1);
  assert.equal(runs, 2);
});

test('an empty answer is never kept', async () => {
  clearSearchCache();
  let runs = 0;
  const run = async () => (++runs, { items: [] });
  await cachedSearch('search_activities', { city: 'Rome' }, run, full, () => 0);
  await cachedSearch('search_activities', { city: 'Rome' }, run, full, () => 1);
  assert.equal(runs, 2);
});

test('other dates or another tool are separate searches', () => {
  assert.notEqual(searchKey('search_flights', { date: '2027-02-01' }), searchKey('search_flights', { date: '2027-02-02' }));
  assert.notEqual(searchKey('search_flights', { city: 'Rome' }), searchKey('search_hotels', { city: 'Rome' }));
});

test('the planner uses the cache for all three live searches', () => {
  const src = readFileSync('app/api/planner/route.ts', 'utf8');
  for (const tool of ['search_flights', 'search_hotels', 'search_activities']) assert.match(src, new RegExp(`cachedSearch\\('${tool}'`));
});
