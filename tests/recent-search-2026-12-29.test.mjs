// Recent activity never shows a search that named no place, and a
// remembered search carries the place's photo when we have one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchHasPlace, searchPhoto, parseLastSearch, photoForSearchTitle } from '../lib/rememberSearch.ts';
import { parseActivity } from '../lib/activity.ts';

const base = { travelers: 2, depart: '', ret: '' };

test('a search with every place box empty names no place', () => {
  assert.equal(searchHasPlace({ ...base, tab: 'taxis', from: '', dropoff: '' }), false);
  assert.equal(searchHasPlace({ ...base, tab: 'buses' }), false);
  assert.equal(searchHasPlace({ ...base, tab: 'hotels', dest: '  ' }), false);
  assert.equal(searchHasPlace({ ...base, tab: 'hotels', dest: 'Lisbon' }), true);
  assert.equal(searchHasPlace({ ...base, tab: 'flights', from: 'Boston', to: '' }), true);
});

test('the photo comes from where the search goes', () => {
  assert.match(searchPhoto({ ...base, tab: 'hotels', dest: 'Lisbon' }) ?? '', /^https:\/\//);
  assert.match(searchPhoto({ ...base, tab: 'flights', from: 'Boston', to: 'Lisbon, Portugal' }) ?? '', /^https:\/\//);
  assert.equal(searchPhoto({ ...base, tab: 'hotels', dest: '' }), undefined);
});

test('stored searches with no place are dropped when read back', () => {
  const at = new Date().toISOString();
  const list = [
    { kind: 'searched', title: 'Taxis: Anywhere \u2192 Anywhere', href: '/search?tab=taxis', at },
    { kind: 'searched', title: 'Stays: Anywhere', href: '/search?tab=stays', at },
    { kind: 'searched', title: 'Stays: Lisbon', href: '/search?tab=stays&dest=Lisbon', at },
    { kind: 'searched', title: 'Flights: Boston \u2192 Anywhere', href: '/search?tab=flights&from=Boston', at },
  ];
  const out = parseActivity(JSON.stringify(list)).map((a) => a.title);
  assert.deepEqual(out, ['Stays: Lisbon', 'Flights: Boston \u2192 Anywhere']);
});

test('a stored last search with no place is not offered to resume', () => {
  assert.equal(parseLastSearch(JSON.stringify({ ...base, tab: 'taxis' })), null);
  assert.equal(parseLastSearch(JSON.stringify({ ...base, tab: 'hotels', dest: 'Lisbon' }))?.dest, 'Lisbon');
});

test('a search card saved without a photo gets the photo of where it goes', () => {
  assert.match(photoForSearchTitle('Stays: Lisbon') ?? '', /^https:\/\//);
  assert.equal(photoForSearchTitle('Flights: Boston \u2192 Lisbon'), photoForSearchTitle('Stays: Lisbon'));
  assert.equal(photoForSearchTitle('Taxis: Anywhere \u2192 Anywhere'), undefined);
  assert.equal(photoForSearchTitle('no colon'), undefined);
});
