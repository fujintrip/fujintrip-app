// Chat-first landing (Dec 1, 2026): fujintrip.com (/) IS the chat now,
// and the old search homepage moved to /search. The routing itself is
// covered by tests/dev-server.test.mjs against the live routes; these
// pure tests pin the link builders every deep link goes through, so a
// drift back to /?tab=… fails here first.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/chat-homepage.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANDING_NAV_LINKS, SEARCH_HOME_PATH, searchHomeHref } from '../lib/landingNav.ts';
import { sharePathFor } from '../lib/share.ts';
import { HOME_TABS } from '../lib/homeTabs.ts';
import { categoryRouteFor } from '../lib/categoryLanding.ts';

test('landingNav: the search homepage lives at /search, and every deep link points there', () => {
  assert.equal(SEARCH_HOME_PATH, '/search');
  assert.equal(searchHomeHref(''), '/search');
  assert.equal(searchHomeHref('tab=flights'), '/search?tab=flights');
  assert.equal(searchHomeHref('?tab=hotels&dest=London'), '/search?tab=hotels&dest=London');
  assert.equal(
    searchHomeHref('tab=flights&from=New%20York&to=London&depart=2027-01-15&return=2027-01-22&travelers=2'),
    '/search?tab=flights&from=New%20York&to=London&depart=2027-01-15&return=2027-01-22&travelers=2'
  );
  // No deep link ever points at the chat landing again.
  assert.ok(!searchHomeHref('tab=flights').startsWith('/?'), 'no /?tab= link remains');
});

test('landingNav: the landing menu links My Trips, Search, and all 7 category pages', () => {
  const byHref = new Map(LANDING_NAV_LINKS.map((l) => [l.href, l.label]));
  assert.equal(byHref.get('/account'), 'My Trips');
  assert.equal(byHref.get('/search'), 'Search');
  for (const t of HOME_TABS) {
    assert.equal(byHref.get(categoryRouteFor(t.id)), t.label, `${t.id} links its landing page`);
  }
  assert.equal(LANDING_NAV_LINKS.length, 9, 'My Trips + Search + 7 categories, nothing else');
  // Every link is an absolute in-app path — never an external URL.
  for (const l of LANDING_NAV_LINKS) {
    assert.ok(l.href.startsWith('/'), `${l.label} links in-app`);
  }
});

test('landingNav: a shared destination link lands on the search homepage, not the chat', () => {
  assert.equal(sharePathFor('destination', 'Kyoto'), '/search?tab=hotels&dest=Kyoto');
});

test('landingNav: /search renders the old homepage, /planner the AI planner, / the travel home', () => {
  // The route files are the contract: / is the travel home page (Dec 21,
  // 2026), /planner the AI planner, /search the old homepage variant with
  // its tabs, and /chat keeps the previous chat as a safety net.
  const home = readFileSync(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.ok(home.includes('<Home '), '/ renders the travel home');
  assert.ok(!home.includes('variant="home"'), '/ is not the old homepage');
  const planner = readFileSync(new URL('../app/planner/page.tsx', import.meta.url), 'utf8');
  assert.ok(planner.includes('<Planner '), '/planner renders the AI planner');
  const search = readFileSync(new URL('../app/search/page.tsx', import.meta.url), 'utf8');
  assert.ok(search.includes('variant="home"'), '/search renders the old homepage variant');
  assert.ok(search.includes('initialTab={homeTabIdFromQuery'), '/search keeps the ?tab= deep link');
  assert.ok(search.includes('initialSearch={searchQueryFromParams'), '/search keeps the full search deep link');
  // /chat is untouched: same variant, no landing nav.
  const chat = readFileSync(new URL('../app/chat/page.tsx', import.meta.url), 'utf8');
  assert.ok(chat.includes('variant="chat"'), '/chat still renders the chat variant');
  assert.ok(!chat.includes('landingNav'), '/chat has no landing nav');
});
