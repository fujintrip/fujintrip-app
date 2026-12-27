// Review #17 (Dec 27 2026): "Rome" also listed Gomel, New Delhi, Osaka and
// Araxa, and "Everywhere" was labelled City. Real matches only (a word that
// starts with the query, or the IATA code); an alias the source knows still
// shows when nothing else matches; Everywhere says "Any destination".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keepRealMatches, matchesQuery, searchPlaces, suggestionMeta, __clearPlacesCache } from '../lib/places.ts';

const tp = (rows) => async () => ({ ok: true, json: async () => rows });

test('"Rome" drops the fuzzy hits and keeps Rome and its airports', async () => {
  __clearPlacesCache();
  const rows = [
    { type: 'city', code: 'ROM', name: 'Rome', country_name: 'Italy' },
    { type: 'city', code: 'GME', name: 'Gomel', country_name: 'Belarus' },
    { type: 'city', code: 'DEL', name: 'New Delhi', country_name: 'India' },
    { type: 'airport', code: 'FCO', name: 'Leonardo da Vinci–Fiumicino Airport', city_name: 'Rome', country_name: 'Italy' },
    { type: 'city', code: 'OSA', name: 'Osaka', country_name: 'Japan' },
    { type: 'city', code: 'AAX', name: 'Araxa', country_name: 'Brazil' },
  ];
  const r = await searchPlaces('Rome', tp(rows));
  assert.deepEqual(r.places.map((p) => p.name), ['Rome', 'Leonardo da Vinci–Fiumicino Airport']);
});

test('word starts, accents and IATA codes still match', () => {
  assert.ok(matchesQuery({ name: 'São Paulo', value: 'São Paulo', kind: 'city' }, 'sao'));
  assert.ok(matchesQuery({ name: 'New York', value: 'New York', kind: 'city' }, 'york'));
  assert.ok(matchesQuery({ name: 'Heathrow Airport', value: 'London', kind: 'airport', iata: 'LHR' }, 'LHR'));
  assert.ok(!matchesQuery({ name: 'Gomel', value: 'Gomel', kind: 'city' }, 'rome'));
});

test('an alias the source knows still shows when nothing else matches', () => {
  const mumbai = [{ name: 'Mumbai', value: 'Mumbai', kind: 'city', iata: 'BOM' }];
  assert.deepEqual(keepRealMatches(mumbai, 'Bombay'), mumbai);
});

test('Everywhere is labelled Any destination, not City', () => {
  assert.equal(suggestionMeta({ name: 'Everywhere', value: 'Everywhere', kind: 'anywhere' }), 'Any destination');
  const widget = readFileSync(new URL('../components/SearchWidget.tsx', import.meta.url), 'utf8');
  assert.match(widget, /name: 'Everywhere', value: 'Everywhere', kind: 'anywhere'/);
});
