// The travel home page (owner, Dec 21, 2026): category nav + AI Planner
// button, tabbed search, destinations, deals, ready plans, ad slots.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/home-page.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('home: the AI Planner button and every booking category are in the header', () => {
  const home = src('../components/home/Home.tsx');
  assert.match(home, /href="\/planner" className=\{s\.aiButton\}/);
  assert.match(home, /AI Planner/);
  assert.match(home, /BOOK_MENU\.map/);
  for (const c of ['Flights', 'Hotels', 'Activities', 'Cars', 'Cruises', 'Trains', 'Food', 'Packages']) assert.match(src('../lib/siteMenu.ts'), new RegExp(`label: '${c}'`));
});

test('home: six hero tabs in order; five use the tested search, Packages opens the planner filled in', async () => {
  const { HERO_TABS } = await import('../components/home/HeroSearch.tsx').catch(() => ({ HERO_TABS: null }));
  const hero = src('../components/home/HeroSearch.tsx');
  const labels = [...hero.matchAll(/label: '([^']+)', widget/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Flights', 'Stays', 'Cars', 'Packages', 'Cruises', 'Activities']);
  if (HERO_TABS) assert.equal(HERO_TABS.length, 6);
  assert.match(hero, /searchHomeHref\(searchQueryToParams\(q\)\)/, 'searches go to the /search deep link');
  assert.match(hero, /\/planner\?q=/, 'packages open the planner with the request filled in');
  assert.match(hero, /nothing is sent until you tap send/);
});

test('home: old planner links (/?q, /?reuse, /?pdf) are sent to /planner with their query', () => {
  const page = src('../app/page.tsx');
  assert.match(page, /const PLANNER_PARAMS = \['q', 'reuse', 'pdf', 'remix'\]/);
  assert.match(page, /redirect\(`\/planner\?\$\{qs\.toString\(\)\}`\)/);
  assert.match(src('../components/planner/Planner.tsx'), /replaceState\(null, '', '\/planner'\)/);
  assert.match(src('../components/partners/SimpleCategory.tsx'), /action="\/planner"/);
  assert.match(src('../app/sitemap.ts'), /'\/planner'/);
});

test('home: no invented prices; deals sourced; partner links say Search on; estimates say so', () => {
  const home = src('../components/home/Home.tsx');
  assert.ok(!/priceFrom/.test(home), 'destination cards show no static "from $" price');
  assert.match(home, /priceDropsSourceLabel\(\)/);
  assert.match(home, /not today's prices/);
  assert.match(home, /<PartnerStrip /, 'partner deals use the Search on <brand> cards');
  assert.match(home, /Best value estimate, flights included, not a quote/);
});

test('home: two AdSense slots from env IDs, nothing shown to travelers until set', () => {
  const home = src('../components/home/Home.tsx');
  assert.match(home, /NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID/);
  assert.match(home, /NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER/);
  const ad = src('../components/AdSlot.tsx');
  assert.match(ad, /process\.env\.NODE_ENV !== 'production' \|\| process\.env\.NEXT_PUBLIC_ADSENSE_PLACEHOLDERS === 'on'/);
  assert.match(ad, /if \(!showPlaceholder\) return null;/);
  assert.ok(home.indexOf('NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID') > home.indexOf('Popular destinations'), 'no ad in the hero or search');
});
