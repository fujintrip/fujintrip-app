// The travel home page (owner, Dec 21, 2026): category nav + AI Planner
// button, tabbed search, destinations, deals, ready plans, ad slots.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/home-page.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('home: the header has one Travel menu with every booking section and a Plan button (Dec 25 2026)', () => {
  assert.match(src('../components/home/Home.tsx'), /<SiteTop active="\/" \/>/);
  const top = src('../components/site/SiteTop.tsx');
  assert.match(top, /href="\/planner" className=\{s\.planBtn\}/);
  assert.match(top, /TRAVEL_MENU\.map/);
  assert.ok(!/BOOK_MENU\.map\(link\)/.test(top), 'no category row');
  for (const c of ['Flights', 'Hotels', 'Activities', 'Cars', 'Cruises', 'Food', 'Packages']) assert.match(src('../lib/siteMenu.ts'), new RegExp(`label: '${c}'`));
  // Trains, Buses and Taxis take their label from one place (P1, Jan 2 2027).
  for (const k of ['trains', 'buses', 'taxis']) assert.match(src('../lib/siteMenu.ts'), new RegExp(`label: CATEGORY_NAMES\\.${k}\\.label`));
});

// Superseded Dec 26 2026 (owner home order): eight tabs, Flights, Stays,
// Activities, Cars, Cruises, Trains, Food, Packages. Trains and Food open
// their pages (no engine on home); Packages opens the planner filled in.
test('home: eight hero tabs in the owner order; Trains/Food open their pages, Packages opens the planner filled in', async () => {
  const { HERO_TABS } = await import('../components/home/HeroSearch.tsx').catch(() => ({ HERO_TABS: null }));
  const hero = src('../components/home/HeroSearch.tsx');
  // Search-tab names come from HOME_TABS (review #14, Dec 27 2026).
  const { HOME_TABS } = await import('../lib/homeTabs.ts');
  const labels = [...hero.matchAll(/label: (?:'([^']+)'|searchLabel\('(\w+)'\)),\s*widget/g)].map((m) => m[1] ?? HOME_TABS.find((t) => t.id === m[2]).label);
  assert.deepEqual(labels, ['Flights', 'Stays', 'Activities', 'Cars', 'Cruises', 'Trains', 'Food', 'Packages']);
  if (HERO_TABS) assert.equal(HERO_TABS.length, 8);
  assert.match(hero, /href: '\/trains'/);
  assert.match(hero, /href: '\/food'/);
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

// Superseded Dec 26 2026: the "ways to save" strip left home (not in the
// owner's eleven sections); packages sit inside Deals as an h3 shelf.
test('home: no invented prices; deals sourced; packages inside Deals; estimates say so', () => {
  const home = src('../components/home/Home.tsx');
  assert.ok(!/priceFrom/.test(home), 'destination cards show no static "from $" price');
  assert.match(home, /priceDropsSourceLabel\(\)/);
  assert.match(home, /not today's prices/);
  assert.match(home, /<PartnerPackages title="Complete packages from our partners" level=\{3\} \/>/);
  assert.ok(home.indexOf('id="deals-h"') < home.indexOf('<PartnerPackages'), 'packages are inside Deals');
  assert.ok(!/ready-h|Ready plans: package deals/.test(home), 'no ready-plans shelf on home');
});

test('home: two AdSense slots from env IDs, nothing shown to travelers until set', () => {
  const home = src('../components/home/Home.tsx');
  assert.match(home, /NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID/);
  assert.match(home, /NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER/);
  const ad = src('../components/AdSlot.tsx');
  assert.match(ad, /process\.env\.NODE_ENV !== 'production' \|\| process\.env\.NEXT_PUBLIC_ADSENSE_PLACEHOLDERS === 'on'/);
  assert.match(ad, /if \(!showPlaceholder\) return null;/);
  assert.ok(home.indexOf('NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID') > home.indexOf('<StillLooking />'), 'first ad after sections 1–4, never in the hero or search');
  assert.ok(home.indexOf('NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER') > home.indexOf('<LiveHotelDeals />') && home.indexOf('NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER') < home.indexOf('<RecentPlans '), 'second ad between hotel deals and plans');
  assert.match(ad, /<span className="adslot-label">Ad<\/span>/, 'labelled Ad');
  assert.match(src('../app/globals.css'), /\.adslot:has\(ins\[data-ad-status='unfilled'\]\)\{display:none\}/, 'an unfilled slot hides');
});

test('site chrome: every inside page uses the one header and footer; no old header markup left', () => {
  const pages = ['app/about/page.tsx', 'app/faq/page.tsx', 'app/contact/page.tsx', 'app/privacy/page.tsx', 'app/community/page.tsx', 'app/reels/page.tsx', 'app/reels/[id]/page.tsx', 'app/routes/page.tsx', 'app/routes/[slug]/page.tsx', 'app/hotels/[code]/page.tsx', 'app/activities/[code]/page.tsx', 'app/plan/[id]/SharedPlanClient.tsx', 'app/poll/[id]/PollVoteClient.tsx'];
  for (const f of pages) {
    const s = src(`../${f}`);
    assert.match(s, /<SiteTop \/>/, `${f}: site header`);
    assert.match(s, /<SiteFooter \/>/, `${f}: site footer`);
    assert.ok(!/className="wrap topbar"|<header/.test(s), `${f}: no old header`);
  }
  for (const f of ['app/trips/page.tsx', 'app/trips/[id]/page.tsx', 'app/trips/d/[slug]/page.tsx', 'components/partners/SimpleCategory.tsx', 'components/CategoryLanding.tsx', 'app/destination/[name]/page.tsx']) assert.match(src(`../${f}`), /<SiteFooter/, f);
  assert.match(src('../components/library/LibraryHeader.tsx'), /<SiteTop /);
  assert.match(src('../components/SiteHeader.tsx'), /<SiteTop /);
  assert.match(src('../components/planner/Planner.tsx'), /<SiteTop\n/);
  assert.ok(!/myTripsHref="\/#mytrips"/.test(src('../app/destination/[name]/page.tsx')), 'no link to the gone #mytrips anchor');
});

test('deep links: ?plan= (MCP and route pages) becomes a filled-in planner request', async () => {
  const { planLinkRequest } = await import('../lib/planLink.ts');
  assert.equal(planLinkRequest({}), null);
  assert.equal(planLinkRequest({ plan: 'France' }), 'Plan a trip to France, 2 travelers');
  assert.equal(planLinkRequest({ plan: 'Japan', from: 'Boston', days: '9', travelers: '3', month: '4', tier: '2' }), 'Plan a trip to Japan from Boston in April for 9 days, 3 travelers, premium');
  assert.equal(planLinkRequest({ plan: 'Rome', days: '999', month: '13', travelers: '50', tier: 'x' }), 'Plan a trip to Rome, 2 travelers', 'bad numbers are dropped');
  assert.match(src('../app/page.tsx'), /if \(planAsk\) redirect\(`\/planner\?q=\$\{encodeURIComponent\(planAsk\)\}`\)/);
});
