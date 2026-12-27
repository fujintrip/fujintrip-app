// Rome2rio lesson #4 (Dec 9, 2026): route pages for SEO.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/rome2rio-route-pages.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTE_STOPS } from '../lib/planner.ts';
import { buildPlan } from '../lib/planner.ts';
import { buildTripCard, cityCoords } from '../lib/tripCard.ts';
import { formatEstimateRange } from '../lib/priceRanges.ts';
import { commissionDisclosure } from '../lib/bookLinks.ts';
import {
  allRoutePages,
  popularRoutePages,
  routeFaqJsonLd,
  routePageForSlug,
  routeSlug,
} from '../lib/routePages.ts';
import sitemap from '../app/sitemap.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const pages = allRoutePages();
const bySlug = new Map(pages.map((p) => [p.slug, p]));

test('route params generate only data-backed pairs: the 38 planner legs, both directions', () => {
  const legs = new Set();
  for (const stops of Object.values(ROUTE_STOPS)) {
    for (let i = 1; i < stops.length; i++) {
      legs.add(routeSlug(stops[i - 1].city, stops[i].city));
      legs.add(routeSlug(stops[i].city, stops[i - 1].city));
    }
  }
  assert.equal(pages.length, legs.size);
  assert.equal(new Set(pages.map((p) => p.slug)).size, pages.length, 'slugs unique');
  for (const page of pages) {
    assert.ok(legs.has(page.slug), `${page.slug} is a real planner leg`);
  }
  // No data, no page — never thousands of thin pairs.
  assert.equal(routePageForSlug('new-york-to-paris'), null);
  assert.equal(routePageForSlug('london-to-paris'), null);
  assert.equal(routePageForSlug(''), null);
});

test('every page: reverse and related links resolve to generated pages', () => {
  for (const page of pages) {
    assert.ok(bySlug.has(page.reverseSlug), `${page.slug} reverse exists`);
    assert.equal(bySlug.get(page.reverseSlug).from, page.to);
    for (const rel of page.related) {
      assert.ok(bySlug.has(rel.slug), `${page.slug} related ${rel.slug} exists`);
    }
  }
  for (const popular of popularRoutePages()) {
    assert.ok(bySlug.has(popular.slug), `popular ${popular.slug} is a real page`);
  }
});

test('FAQ answers derive from data: estimate range, distance, no invented duration', () => {
  // Recompute the Prague→Vienna leg price the way the chat does.
  const plan = buildPlan('Central Europe', 1, 14);
  const card = buildTripCard({
    destination: 'Central Europe',
    travelers: 1,
    days: 14,
    month: 5,
    origin: '',
    tier: 1,
  });
  const leg = card.stops.find((s) => s.city === 'Vienna').transportIn;
  const page = routePageForSlug('prague-to-vienna');
  const cheapest = page.faq.find((f) => /cheapest/i.test(f.q));
  assert.ok(cheapest.a.includes(formatEstimateRange(leg.price)), 'FAQ quotes the leg estimate range');
  assert.match(cheapest.a, /planning estimate/);
  assert.match(cheapest.a, /not a quoted fare/);
  const fastest = page.faq.find((f) => /fastest/i.test(f.q));
  assert.match(fastest.a, /don't quote journey times/, 'no invented duration');
  assert.doesNotMatch(fastest.a, /\d+\s*(h|hours|minutes)\b/, 'no duration figure anywhere');
  // Distance is the straight line between the map coordinates.
  const a = cityCoords('Prague');
  const b = cityCoords('Vienna');
  const rad = (d) => (d * Math.PI) / 180;
  const s =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  const km = Math.round((2 * 6371 * Math.asin(Math.sqrt(s))) / 10) * 10;
  assert.equal(page.distanceKm, km);
  const distance = page.faq.find((f) => /how far/i.test(f.q));
  assert.ok(distance.a.includes(`${km.toLocaleString()} km`));
  assert.match(distance.a, /straight line/);
  void plan;
});

test('estimate labeling everywhere; live fares never claimed', () => {
  for (const page of pages) {
    assert.match(page.description, /planning estimate/, page.slug);
    assert.match(page.title, new RegExp(`^Fujin — ${page.from} to ${page.to}: ways to travel by `), page.slug);
    for (const way of page.ways) {
      if (way.price !== null) {
        assert.match(way.priceText, /planning estimate$/, `${page.slug} ${way.mode}`);
        assert.ok(way.priceText.startsWith(formatEstimateRange(way.price)));
      }
      if (way.action) {
        assert.equal(way.action.disclosure, commissionDisclosure(way.action.source));
        // Superseded Dec 26, 2026: Omio's owner-given tracked link is built in, so its disclosure says "may earn".
        assert.match(way.action.disclosure, way.action.source === 'omio' ? /may earn a commission/ : /earns nothing/, 'no commission overclaim');
      }
    }
    for (const tier of page.tiers) assert.match(tier.range, /^\$[\d,]+–[\d,]+$/);
  }
});

test('chat seed link opens the chat with the whole trip', () => {
  for (const page of pages) {
    assert.equal(page.chatHref, `/?plan=${encodeURIComponent(page.destination)}`);
    assert.equal(page.destinationHref, `/destination/${encodeURIComponent(page.destination)}`);
  }
});

test('JSON-LD FAQPage mirrors the real FAQ', () => {
  const page = routePageForSlug('tokyo-to-kyoto');
  const ld = JSON.parse(routeFaqJsonLd(page));
  assert.equal(ld['@type'], 'FAQPage');
  assert.deepEqual(
    ld.mainEntity.map((e) => e.name),
    page.faq.map((f) => f.q)
  );
  assert.deepEqual(
    ld.mainEntity.map((e) => e.acceptedAnswer.text),
    page.faq.map((f) => f.a)
  );
});

test('sitemap includes home, categories, destinations and every route page', async () => {
  const urls = (await sitemap()).map((e) => e.url);
  for (const path of ['/', '/flights', '/hotels', '/routes']) {
    assert.ok(urls.includes(`https://fujintrip.com${path}`), path);
  }
  for (const page of pages) {
    assert.ok(urls.includes(`https://fujintrip.com/routes/${page.slug}`), page.slug);
  }
  assert.equal(new Set(urls).size, urls.length, 'no duplicate sitemap URLs');
});

test('no billable fetch on render: route model and pages fetch nothing', () => {
  for (const rel of ['../lib/routePages.ts', '../app/routes/[slug]/page.tsx', '../app/routes/page.tsx', '../app/sitemap.ts']) {
    const code = src(rel);
    assert.doesNotMatch(code, /\bfetch\s*\(/, rel);
    assert.doesNotMatch(code, /from '[^']*(ignav|letsfg|duffel|hotelbeds)/, rel);
  }
  const page = src('../app/routes/[slug]/page.tsx');
  assert.match(page, /generateStaticParams/);
  assert.match(page, /dynamicParams = false/);
  assert.match(page, /generateMetadata/);
  assert.doesNotMatch(page, /backdrop-filter/);
  assert.doesNotMatch(src('../app/globals.css').slice(src('../app/globals.css').indexOf('.route-page')), /backdrop-filter/);
});
