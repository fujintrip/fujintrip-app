// Home: partner packages first; saved public plans reused with no AI call
// (owner decision, Dec 25 2026 22:00 EST).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { PARTNER_PACKAGES, filterPackages, customiseHref } from '../lib/partnerPackages.ts';
import { TOURRADAR_SHARE_LINKS } from '../lib/tourRadarLinks.ts';
import { FIXED_PARTNERS } from '../lib/partnerCatalog.ts';
import { CRUISEBOUND_LINK } from '../lib/bookLinks.ts';
import { reusePlan, sameRequest, requestKey } from '../lib/tripLibrary.ts';

register('./tsx-hooks.mjs', import.meta.url);
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('partner packages: every href is an exact existing tracked link; 8 TourRadar Share tours', () => {
  const tr = PARTNER_PACKAGES.filter((p) => p.partner === 'TourRadar');
  assert.equal(tr.length, 8);
  assert.deepEqual(new Set(tr.map((p) => p.href)), new Set(TOURRADAR_SHARE_LINKS.map((l) => l.url)));
  for (const p of tr) assert.match(p.href, /^https:\/\/travelagents\.tourradar\.com\/t\/\d+\?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp$/);
  assert.equal(PARTNER_PACKAGES.find((p) => p.partner === 'Expedia').href, FIXED_PARTNERS.expediacj.url);
  assert.equal(PARTNER_PACKAGES.find((p) => p.partner === 'Cruisebound').href, CRUISEBOUND_LINK);
  assert.ok(!PARTNER_PACKAGES.some((p) => /trip\.com/.test(p.href)), 'no Trip.com packages link until the owner supplies one');
});

test('partner packages: honest labels, no prices, no commission in traveller copy, ratings dated and sourced', () => {
  for (const p of PARTNER_PACKAGES) {
    assert.ok(!('price' in p) && !('priceUsd' in p), `${p.id}: no price field`);
    assert.ok(!/%|commission/i.test(JSON.stringify({ t: p.title, i: p.included, e: p.excluded, l: p.labels })), `${p.id}: no commission`);
    if (p.partner === 'TourRadar') {
      assert.equal(p.cta, 'Book on TourRadar', 'a link to that very tour');
      assert.ok(p.labels.includes('Partner package') && p.labels.includes('Fixed itinerary'));
      assert.ok(p.rating && p.rating.source === 'TourRadar' && p.rating.checked === '2026-12-25');
      assert.ok(p.days > 0 && p.route.length > 1);
    } else {
      assert.match(p.cta, /^Search .* on (Expedia|Cruisebound)$/, 'a partner home page is a search');
      assert.equal(p.rating, null);
    }
  }
  assert.ok(PARTNER_PACKAGES.find((p) => p.id === 'tr-egypt').labels.includes('Some flights included'));
  assert.ok(PARTNER_PACKAGES.find((p) => p.id === 'tr-italy').labels.includes('Flights excluded'));
});

test('partner packages: filters hide nothing real, sort by rating uses real ratings only', () => {
  assert.equal(filterPackages(PARTNER_PACKAGES, { region: 'Asia' }).length, 2);
  assert.ok(filterPackages(PARTNER_PACKAGES, { days: 'short' }).every((p) => p.days <= 7));
  const top = filterPackages(PARTNER_PACKAGES, { sort: 'rating' });
  assert.equal(top[0].rating.score, 4.8);
  assert.equal(top.at(-1).rating, null, 'unrated cards come last');
  assert.match(customiseHref(PARTNER_PACKAGES[0]), /^\/planner\?q=/);
  assert.equal(customiseHref(PARTNER_PACKAGES.find((p) => p.partner === 'Expedia')), null);
});

test('partner packages render: exact hrefs in the raw DOM, Book primary, Customise secondary', async () => {
  const { renderToString } = await import('react-dom/server');
  const React = await import('react');
  const { default: PartnerPackages } = await import('../components/home/PartnerPackages.tsx');
  const html = renderToString(React.createElement(PartnerPackages));
  const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
  for (const p of PARTNER_PACKAGES) assert.ok(hrefs.includes(p.href), `${p.id} href exact in DOM`);
  assert.equal((html.match(/data-cta="book"/g) ?? []).length, PARTNER_PACKAGES.length);
  // Owner wording Dec 26 2026 (supersedes "Book on TourRadar" on the button): Book it now + partner small.
  assert.equal((html.match(/>Book it now</g) ?? []).length, 8);
  assert.equal((html.match(/on TourRadar · you book and pay there/g) ?? []).length, 8);
  assert.equal((html.match(/>Search deals</g) ?? []).length, PARTNER_PACKAGES.length - 8);
  assert.equal((html.match(/target="_blank"/g) ?? []).length, PARTNER_PACKAGES.length, 'every partner button opens a new tab');
  assert.match(html, /Customise with Fujin AI/);
  assert.ok(!/\$\d/.test(html), 'no price anywhere on the shelf');
  assert.match(html, /4\.8<\/b>/);
  // TourRadar attribution unconfirmed: no earning claim on its cards (owner, Dec 25 2026).
  for (const card of html.split('data-testid="partner-package"').slice(1).filter((c) => c.includes('data-partner="TourRadar"') || /Book on TourRadar/.test(c))) assert.ok(!/commission|may earn/i.test(card), 'no earning claim on a TourRadar card');
  assert.ok(!/Fujin may earn/.test(html.slice(0, html.indexOf('data-testid="partner-package"'))), 'no earning claim in the shelf intro');
});

test('home: partner packages replace the ready-plans shelf; packages page lists partners first', () => {
  const home = src('../components/home/Home.tsx');
  assert.match(home, /<PartnerPackages title="Complete packages from our partners" level=\{3\} \/>/);
  assert.ok(!/Ready plans: package deals|<PackageTours/.test(home));
  const pkg = src('../app/packages/page.tsx');
  assert.ok(pkg.indexOf('<PartnerPackages') < pkg.indexOf('Ready-made plans from travelers'));
});

test('reuse: scrubbed copy, live → dated estimate, stale supplier links dropped, no flights', () => {
  const plan = {
    title: 'Rome', summary: '', origin: 'Boston', startDate: '2027-04-12', endDate: '2027-04-17', adults: 2, children: 0, budget: 'mid', pace: 'moderate',
    stops: [{ city: 'Rome', country: 'Italy', nights: 5, lat: 41.9, lng: 12.5, stayArea: 'Monti' }], days: [], tiers: [], tips: [], food: [],
    chosen: [
      { step: 'flights', label: 'BOS ⇄ FCO', usd: 900, priceKind: 'live', source: 'LetsFG', checkedAt: '2026-12-01', bookUrl: 'https://letsfg.co/b/1' },
      { step: 'activities', label: 'Colosseum tour', usd: 120, priceKind: 'live', source: 'Viator API', checkedAt: '2026-12-01', bookUrl: 'https://www.viator.com/tours/Rome/x/d511-1?pid=P00333805' },
    ],
  };
  const r = reusePlan(plan);
  assert.ok(!r.chosen.some((c) => c.step === 'flights'));
  assert.equal(r.chosen[0].priceKind, 'estimate');
  assert.equal(r.chosen[0].bookUrl, null, 'rebuilt from today’s tracked link when the plan opens');
  assert.equal(r.chosen[0].checkedAt, '2026-12-01', 'the price keeps its date');
});

test('reuse route and planner: zero AI calls; public page says No AI needed; PDF stays sign-in gated', () => {
  const route = src('../app/api/trips/[id]/reuse/route.ts');
  assert.ok(!/anthropic|runPlanner|messages\.create|fetch\(/i.test(route.replace(/\/\/.*$/gm, '')), 'no model call in the reuse route');
  const page = src('../app/trips/[id]/page.tsx');
  assert.match(page, /No AI needed — saved plan/);
  assert.match(page, /signedIn \? `\/api\/trips\/\$\{trip\.id\}\/download` : `\$\{CLERK_SIGN_IN_URL\}/);
  const planner = src('../components/planner/Planner.tsx');
  const open = planner.slice(planner.indexOf('const openLibraryTrip'), planner.indexOf('const openLibraryTrip') + 3000);
  assert.ok(!/\/api\/chat|\/api\/plan/.test(open), 'opening a saved plan never calls the AI endpoint');
});

test('saved plan first: the same request offers the saved plan before any AI call', () => {
  const card = { cities: ['Rome'], days: 6, budget: 'mid' };
  assert.equal(sameRequest(card, 'Rome, 5 nights'), true);
  assert.equal(sameRequest(card, '5 nights in Rome on a budget'), false, 'another budget is another request');
  assert.equal(sameRequest(card, 'Rome for a week'), false, 'no length named: just suggestions');
  assert.equal(sameRequest(card, 'Rome and Florence, 5 nights'), false);
  assert.equal(sameRequest({ cities: ['Lisbon', 'Porto'], days: 8, budget: 'mid' }, 'Porto and Lisbon, 7 nights'), true);
  assert.deepEqual(requestKey('Porto and Lisbon, 7 nights', ['Lisbon', 'Porto']), requestKey('7 nights: Lisbon, Porto', ['Lisbon', 'Porto']));
  const planner = src('../components/planner/Planner.tsx');
  const gate = planner.indexOf('sameRequest(c, text)');
  const ai = planner.indexOf('setBusy(true);', gate);
  assert.ok(gate > 0 && ai > gate, 'the check runs before the AI request starts');
  assert.match(planner.slice(gate, ai), /return;/, 'a match returns before the AI call');
  assert.match(planner, /fresh: true/, '"Plan fresh with AI" sends it anyway');
  assert.match(src('../components/planner/TripExtras.tsx'), /Use saved plan[\s\S]*Plan fresh with AI/);
});
