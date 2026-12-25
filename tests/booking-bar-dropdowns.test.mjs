// Booking-bar dropdowns, date fields and the fare calendar (owner
// requests, Dec 25 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/booking-bar-dropdowns.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { placePopover } from '../lib/popoverPlace.ts';
import { openDatePicker, datePickerProps, OPEN_PICKER_KEYS } from '../lib/datePicker.ts';
import { dayBandClass, cheapestDay, fareCalendarKey, daysForView, cachedFaresNote, FARE_LEGEND } from '../lib/fareCalendarGrid.ts';

const root = new URL('..', import.meta.url).pathname;
const read = (f) => readFileSync(join(root, f), 'utf8');
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });

// ── Placement ──
test('placePopover: opens below the field when it fits', () => {
  const p = placePopover(rect(100, 200, 200, 44), { width: 360, height: 280 }, { width: 1366, height: 900 });
  assert.equal(p.above, false);
  assert.equal(p.top, 250);
  assert.equal(p.left, 100);
  assert.equal(p.width, 360);
});

test('placePopover: flips above near the bottom of the viewport', () => {
  const p = placePopover(rect(100, 780, 200, 44), { width: 360, height: 280 }, { width: 1366, height: 900 });
  assert.equal(p.above, true);
  assert.ok(p.top >= 8 && p.top + 280 <= 780, JSON.stringify(p));
});

test('placePopover: phone width — panel fits the viewport with a margin, never sideways', () => {
  for (const left of [0, 20, 200, 300]) {
    const p = placePopover(rect(left, 300, 70, 44), { width: 420, height: 400 }, { width: 360, height: 760 });
    assert.ok(p.left >= 8, JSON.stringify(p));
    assert.ok(p.left + p.width <= 352, JSON.stringify(p));
  }
});

test('placePopover: a long list gets a max height and scrolls inside the panel', () => {
  const p = placePopover(rect(100, 300, 200, 44), { width: 360, height: 2000 }, { width: 1366, height: 900 });
  assert.ok(p.maxHeight <= 900 - 344 - 6 - 8 + 1, JSON.stringify(p));
});

test('the city suggestions and the fare calendar are drawn in the body layer, so the hero/card cannot clip them', () => {
  assert.match(read('components/PlaceField.tsx'), /<AnchoredPopover anchorRef=\{inputRef\} className="sw-suggestions"/);
  assert.match(read('components/FareCalendar.tsx'), /<AnchoredPopover/);
  const pop = read('components/AnchoredPopover.tsx');
  assert.match(pop, /createPortal\(/);
  assert.match(pop, /document\.body/);
  assert.match(pop, /position: 'fixed'/);
});

// ── Click anywhere in a date field opens the calendar ──
test('openDatePicker: calls showPicker on a date input; safe when unsupported or refused', () => {
  let calls = 0;
  assert.equal(openDatePicker({ type: 'date', showPicker: () => calls++ }), true);
  assert.equal(calls, 1);
  assert.equal(openDatePicker({ type: 'date' }), false, 'old browser: no showPicker');
  assert.equal(openDatePicker({ type: 'date', showPicker: () => { throw new Error('NotAllowedError'); } }), false);
  assert.equal(openDatePicker({ type: 'date', disabled: true, showPicker: () => calls++ }), false);
  assert.equal(openDatePicker({ type: 'text', showPicker: () => calls++ }), false);
  assert.equal(calls, 1);
});

test('datePickerProps: click opens; Enter/Space/ArrowDown open; digits are never intercepted (manual typing works)', () => {
  const props = datePickerProps();
  let opened = 0;
  const el = { type: 'date', showPicker: () => opened++ };
  props.onClick({ currentTarget: el });
  assert.equal(opened, 1);
  for (const key of OPEN_PICKER_KEYS) {
    let prevented = false;
    props.onKeyDown({ key, currentTarget: el, preventDefault: () => (prevented = true) });
    assert.ok(prevented, key);
  }
  for (const key of ['1', '2', 'Tab', 'Backspace', 'ArrowLeft', 'ArrowRight', 'ArrowUp']) {
    let prevented = false;
    props.onKeyDown({ key, currentTarget: el, preventDefault: () => (prevented = true) });
    assert.equal(prevented, false, key);
  }
  assert.equal(opened, 1 + OPEN_PICKER_KEYS.length);
  assert.equal(props['aria-haspopup'], 'dialog');
});

test('every <input type="date"> uses the shared opener (DateField, datePickerProps) — report of fields', () => {
  const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]));
  const files = [...walk(join(root, 'components')), ...walk(join(root, 'app'))].filter((f) => f.endsWith('.tsx'));
  const raw = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/<input[^>]*type="date"[^>]*>/g)) {
      if (!m[0].includes('datePickerProps()')) raw.push(`${relative(root, f)}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(raw, [], 'date inputs not using the shared opener');
  const w = read('components/SearchWidget.tsx');
  assert.match(w, /type === 'date'\s*\? datePickerProps\(\)/, 'DateField opens the picker for every non-flight date');
});

// ── Fare calendar honesty ──
test('dayBandClass: lowest green, middle yellow, highest red, no data no colour', () => {
  assert.equal(dayBandClass({ date: '2027-01-18', price: 247, band: 'low' }), 'band-low');
  assert.equal(dayBandClass({ date: '2027-01-19', price: 300, band: 'typical' }), 'band-typical');
  assert.equal(dayBandClass({ date: '2027-01-20', price: 500, band: 'high' }), 'band-high');
  assert.equal(dayBandClass(undefined), 'no-price');
  assert.equal(dayBandClass({ date: '2027-01-20', price: 500 }), 'band-none', 'unbanded: price, no colour claim');
});

test('bandDays (server): the lowest price is green and the highest red', async () => {
  const { bandDays } = await import('../lib/fareCalendar.ts');
  const days = [400, 247, 520, 310, 610, 290].map((price, i) => ({ date: `2027-01-${String(18 + i).padStart(2, '0')}`, price, currency: 'USD', source: 'aviasales', checkedAt: '2026-12-25' }));
  const b = bandDays(days);
  assert.equal(b.find((d) => d.price === 247).band, 'low');
  assert.equal(b.find((d) => d.price === 610).band, 'high');
  assert.ok(b.some((d) => d.band === 'typical'));
});

test('cheapestDay: the minimum price shown, ties to the earliest, disabled days never cheapest', () => {
  const days = [
    { date: '2027-01-18', price: 300 },
    { date: '2027-01-19', price: 247 },
    { date: '2027-01-21', price: 247 },
    { date: '2027-01-02', price: 100 },
  ];
  assert.equal(cheapestDay(days, (d) => d < '2027-01-10').date, '2027-01-19');
  assert.equal(cheapestDay([], () => false), null, 'no data: no Cheapest marker');
});

test('stale route clearing: prices show only for the route and month they were fetched for', () => {
  const nyl = fareCalendarKey({ from: 'New York', to: 'London', fromIata: 'JFK', toIata: 'LHR', month: '2027-01' });
  const nyp = fareCalendarKey({ from: 'New York', to: 'Paris', fromIata: 'JFK', toIata: 'CDG', month: '2027-01' });
  const feb = fareCalendarKey({ from: 'New York', to: 'London', fromIata: 'JFK', toIata: 'LHR', month: '2027-02' });
  const loaded = { key: nyl, days: [{ date: '2027-01-18', price: 247 }] };
  assert.equal(daysForView(loaded, nyl).length, 1);
  assert.deepEqual(daysForView(loaded, nyp), [], 'new route: no old prices');
  assert.deepEqual(daysForView(loaded, feb), [], 'new month: no old prices');
  assert.deepEqual(daysForView(null, nyl), []);
});

test('cached label and legend text, and the calendar never uses estimates', () => {
  assert.equal(cachedFaresNote('2026-12-24'), 'Cached minimum fares, checked 2026-12-24 — confirm live price on booking site.');
  assert.equal(FARE_LEGEND, 'Green = cheaper · Red = pricier');
  const c = read('components/FareCalendar.tsx');
  assert.match(c, /cachedFaresNote\(data\.checkedAt\)/);
  assert.match(c, /\{FARE_LEGEND\}/);
  assert.match(c, /Cheapest/);
  assert.doesNotMatch(c, /priceFor\(|plannerTotals|estimate\w*\(/i);
  assert.doesNotMatch(c, /tp\.media/, 'never hand-build tp.media links');
});

test('scrollToFit: scrolls just enough for the panel to fit below; never hides the field under the header', async () => {
  const { scrollToFit } = await import('../lib/popoverPlace.ts');
  const r = (top, h = 44) => ({ left: 0, top, width: 200, height: h, right: 200, bottom: top + h });
  assert.equal(scrollToFit(r(100), 400, 900, 2000), 0, 'fits: no scroll');
  assert.equal(scrollToFit(r(500), 520, 900, 2000), 520 - (900 - 544 - 14), 'scrolls the shortfall');
  assert.equal(scrollToFit(r(500), 520, 900, 10), 0, 'page cannot scroll that far: no scroll, flip instead');
  assert.equal(scrollToFit(r(120), 900, 900, 5000), 0, 'would push the field under the header: no scroll');
});
