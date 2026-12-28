import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeTabIdFromQuery } from '../lib/homeTabs.ts';
import { shortDate } from '../lib/displayDate.ts';
import { HOTEL_DETAIL_TITLE, ACTIVITY_DETAIL_TITLE } from '../lib/pageTitles.ts';

test('page names people share open the matching tab', () => {
  assert.equal(homeTabIdFromQuery('activities'), 'tours');
  assert.equal(homeTabIdFromQuery('Stays'), 'hotels');
  assert.equal(homeTabIdFromQuery(['car']), 'cars');
  assert.equal(homeTabIdFromQuery('tours'), 'tours');
  assert.equal(homeTabIdFromQuery('nonsense'), 'flights');
  assert.equal(homeTabIdFromQuery(undefined), 'flights');
});

test('shortDate gives the same text on server and browser', () => {
  assert.equal(shortDate('2026-12-28T23:30:00Z'), 'Dec 28, 2026');
  assert.equal(shortDate('2026-12-28T23:30:00Z', false), 'Dec 28');
  assert.equal(shortDate('not a date'), '');
});

test('detail pages have their own tab titles', () => {
  assert.match(HOTEL_DETAIL_TITLE, /Stay details/);
  assert.match(ACTIVITY_DETAIL_TITLE, /Activity details/);
  const hotel = readFileSync('app/hotels/[code]/page.tsx', 'utf8');
  const act = readFileSync('app/activities/[code]/page.tsx', 'utf8');
  assert.match(hotel, /HOTEL_DETAIL_TITLE/);
  assert.match(act, /ACTIVITY_DETAIL_TITLE/);
});

test('reels and shared plans format dates without the visitor locale', () => {
  for (const f of ['components/ReelCard.tsx', 'app/plan/[id]/SharedPlanClient.tsx']) {
    const src = readFileSync(f, 'utf8');
    assert.match(src, /shortDate\(/, f);
    assert.doesNotMatch(src, /toLocaleDateString\(\)/, f);
  }
});

test('no-fares line waits for live suppliers to finish', () => {
  const src = readFileSync('components/SearchResults.tsx', 'utf8');
  assert.match(src, /liveSettled &&/);
});

test('my saved trips has its own heading', () => {
  const src = readFileSync('app/trips/page.tsx', 'utf8');
  assert.match(src, /My saved trips/);
  assert.doesNotMatch(src, /travellers/);
});
