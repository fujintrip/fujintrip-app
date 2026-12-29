// Headings show trip dates the way people read them, not as ISO strings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dayLabel, dateRangeLabel } from '../lib/displayDate.ts';
import { searchRequestLabel } from '../lib/searchPlaces.ts';

test('dayLabel and dateRangeLabel', () => {
  assert.equal(dayLabel('2027-03-10'), 'Mar 10, 2027');
  assert.equal(dayLabel('2027-03-10', false), 'Mar 10');
  assert.equal(dayLabel('next week'), 'next week');
  assert.equal(dateRangeLabel('2027-03-10', '2027-03-17'), 'Mar 10 \u2013 Mar 17, 2027');
  assert.equal(dateRangeLabel('2026-12-28', '2027-01-04'), 'Dec 28, 2026 \u2013 Jan 4, 2027');
  assert.equal(dateRangeLabel('2027-03-10'), 'Mar 10, 2027');
  assert.equal(dateRangeLabel('', ''), 'Flexible dates');
  assert.equal(dateRangeLabel(undefined, null, 'Flexible'), 'Flexible');
});

test('search headings carry no ISO dates', () => {
  const q = { tab: 'hotels', dest: 'Lisbon', from: '', to: '', depart: '2027-03-10', ret: '2027-03-17', travelers: 2, guests: 2, rooms: 1, legs: [], cabin: 'Economy' };
  const label = searchRequestLabel(q);
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(label), label);
  assert.match(label, /Mar 10 \u2013 Mar 17, 2027/);
  const f = searchRequestLabel({ ...q, tab: 'flights', from: 'Boston', to: 'Lisbon' });
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(f), f);
});

test('no heading template prints raw depart and return strings', () => {
  const src = readFileSync('components/SearchResults.tsx', 'utf8');
  assert.ok(!src.includes("${query.depart}${query.ret ? ` \u2013 ${query.ret}`"));
  assert.ok(!src.includes("${q.depart}${q.ret ? ` \u2013 ${q.ret}`"));
  assert.ok(!src.includes('<span className="plan-muted"> \u00b7 {singleFlight}</span>'));
  const landing = readFileSync('components/CategoryLanding.tsx', 'utf8');
  assert.ok(!landing.includes('{dates.depart} \u2013 {dates.return}'));
});
