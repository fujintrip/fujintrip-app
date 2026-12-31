// Dec 31, 2026: the flight results heading and saved fares still showed
// ISO dates ("2027-03-10 – 2027-03-17") after the Dec 29 date fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateRangeLabel, dayLabel } from '../lib/displayDate.ts';

const src = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');

test('flight results heading uses readable dates', () => {
  assert.ok(!src.includes('${departIso} – ${returnIso}'));
  assert.ok(!src.includes('${ctx.origin} → ${destCity} · ${departIso} ·'));
  assert.match(src, /Flights · \$\{ctx\.origin\} → \$\{destCity\} · \$\{dateRangeLabel\(departIso, returnIso\)\}/);
});

test('multi-city leg labels and saved dates are readable', () => {
  assert.ok(!src.includes('${l.to} · ${l.depart}`'));
  assert.ok(!src.includes('`${queryLegs[0].depart} – ${queryLegs[queryLegs.length - 1].depart}`'));
});

test('the labels read as expected', () => {
  assert.equal(dateRangeLabel('2027-03-10', '2027-03-17'), 'Mar 10 – Mar 17, 2027');
  assert.equal(dayLabel('2027-03-10'), 'Mar 10, 2027');
});

test('Hotelbeds capital-letter names read in sentence case', async () => {
  const { readableLabel } = await import('../lib/hotelbeds.ts');
  assert.equal(readableLabel('BED AND BREAKFAST'), 'Bed and breakfast');
  assert.equal(readableLabel('ROOM ONLY'), 'Room only');
  assert.equal(readableLabel('Double Deluxe'), 'Double Deluxe');
  assert.equal(readableLabel(undefined), undefined);
});
