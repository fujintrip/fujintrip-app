// Header Travel menu + Plan button (owner, Dec 25 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/travel-menu.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOK_MENU, TRAVEL_MENU, activeTravelItem } from '../lib/siteMenu.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const top = src('../components/site/SiteTop.tsx');
const css = src('../components/site/Site.module.css');

test('Travel items link exactly the pages the old category row linked, in order', () => {
  assert.deepEqual(TRAVEL_MENU.map((m) => m.href), BOOK_MENU.map((m) => m.href));
  assert.deepEqual(TRAVEL_MENU.map((m) => m.label), ['Flights', 'Stays & hotels', 'Activities', 'Cars', 'Cruises', 'Trains', 'Buses', 'Taxis', 'Food', 'Packages', 'Trips']);
  for (const m of TRAVEL_MENU) {
    assert.ok(m.description.length > 8 && m.description.length < 45, `${m.label}: one-line description`);
    assert.ok(m.icon, `${m.label}: icon`);
  }
});

test('active section: exact page or sub-page; Travel button shows "Travel · {section}"', () => {
  assert.equal(activeTravelItem('/flights')?.short, 'Flights');
  assert.equal(activeTravelItem('/trips/d/rome')?.short, 'Trips');
  assert.equal(activeTravelItem('/hotels?x=1')?.short, 'Stays');
  assert.equal(activeTravelItem('/planner'), undefined);
  assert.equal(activeTravelItem('/'), undefined);
  assert.match(top, /current === myTripsHref \? undefined : activeTravelItem\(current\)/, 'My trips is not the public Trips section');
  assert.match(top, /<span aria-hidden> · <\/span>/);
});

test('no category row; Plan links /planner; the AI Planner pill is gone', () => {
  assert.ok(!/navRow|aria-label="Book by category/.test(top), 'no standalone nav row');
  assert.ok(!/\.navRow|\.nav \{/.test(css), 'row styles removed');
  assert.match(top, /<Link href="\/planner" className=\{s\.planBtn\} data-cta="ai-planner"/);
  assert.ok(!/AI Planner<|aiButton/.test(top), 'no duplicate AI Planner pill');
  assert.match(top, /My trips/);
  assert.match(top, /AccountButton/);
  assert.match(top, /Use dark theme/);
});

test('menu a11y and closing: aria, Escape (focus back), outside click, pick, route change, arrow keys', () => {
  assert.match(top, /aria-haspopup="menu"/);
  assert.match(top, /aria-expanded=\{open\}/);
  assert.match(top, /aria-controls=\{menuId\}/);
  assert.match(top, /role="menu"/);
  assert.match(top, /role="menuitem"/);
  assert.match(top, /e\.key === 'Escape'[\s\S]{0,60}close\(true\)/);
  assert.match(top, /addEventListener\('pointerdown'/);
  assert.match(top, /!wrapRef\.current\.contains\(e\.target as Node\)\) close\(false\)/);
  assert.match(top, /useEffect\(\(\) => setOpen\(false\), \[pathname\]\)/);
  for (const k of ['ArrowDown', 'ArrowUp', 'Home', 'End']) assert.ok(top.includes(`'${k}'`), k);
  assert.match(top, /onClick=\{\(\) => setOpen\(\(o\) => !o\)\}/, 'opens on click');
});

test('panel styles: white, shadow, not clipped; phone full-width, tappable, scrolls inside', () => {
  assert.match(css, /\.travelPanel \{[^}]*background: #fff;[^}]*box-shadow:/);
  assert.match(css, /\.travelPanel \{ position: absolute;[^}]*z-index: 60/);
  assert.match(css, /\.travelItem \{[^}]*min-height: 52px/);
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.match(phone, /\.travelWrap \{ position: static; \}/);
  assert.match(phone, /\.travelPanel \{ position: absolute; top: 100%; left: 0; right: 0;[^}]*overflow-y: auto/);
  assert.match(phone, /\.travelItem \{ min-height: 56px; \}/);
  assert.match(css, /:global\(\[data-theme='dark'\]\) \.travelPanel/);
});
