// Owner batch, Dec 18, 2026: Viator API activities in the step-5 cards,
// Tripadvisor only in an opened fold-out (reviews as returned, truncation
// marked), the Omio FIRSTTRIP10 window, a tracked link when no live fares,
// robots blocking /api/, and no setup text for travelers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { __resetViator, parseProduct, pickImage, trackedProductUrl, viatorActivities, viatorProbe } from '../lib/viator.ts';
import { parseOfferedOptions, runSearchActivities, toolResultText, TOOLS, SYSTEM_PROMPT } from '../lib/plannerAgent.ts';
import { resolveOption } from '../lib/choices.ts';
import { chosenBookLink } from '../lib/planBookings.ts';
import { parseReviews, REVIEW_TRUNCATE_AT } from '../lib/tripadvisor.ts';
import { placeCard } from '../lib/placeCards.ts';
import { OMIO_PROMO, omioPromoActive, omioPromoEnabledFromEnv } from '../lib/omioPromo.ts';
import { planBookings } from '../lib/planBookings.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const PRODUCT = {
  productCode: '5678P1',
  title: 'Sintra and Cascais Small-Group Day Trip',
  description: 'long text',
  images: [
    { isCover: false, variants: [{ url: 'https://media.tacdn.com/x-100.jpg', width: 100, height: 100 }] },
    {
      isCover: true,
      variants: [
        { url: 'https://hare-media-cdn.tripadvisor.com/media/a-200.jpg', width: 200, height: 200 },
        { url: 'https://hare-media-cdn.tripadvisor.com/media/a-720.jpg', width: 720, height: 480 },
        { url: 'https://hare-media-cdn.tripadvisor.com/media/a-1100.jpg', width: 1100, height: 733 },
      ],
    },
  ],
  reviews: { totalReviews: 4210, combinedAverageRating: 4.8 },
  duration: { fixedDurationInMinutes: 480 },
  pricing: { summary: { fromPrice: 89.5 }, currency: 'USD' },
  flags: ['FREE_CANCELLATION', 'LIKELY_TO_SELL_OUT'],
  productUrl: 'https://www.viator.com/tours/Lisbon/Sintra/d538-5678P1?mcid=42383&pid=P00333805&medium=api&api_version=2.0',
};

function fakeViator(log, { status = 200, products = [PRODUCT] } = {}) {
  return async (url, init) => {
    log.push({ url: String(url), headers: init.headers, body: JSON.parse(init.body) });
    if (status !== 200) return { ok: false, status, json: async () => ({}) };
    if (String(url).endsWith('/search/freetext')) return { ok: true, status: 200, json: async () => ({ destinations: { results: [{ id: 538, name: 'Lisbon' }] } }) };
    return { ok: true, status: 200, json: async () => ({ products }) };
  };
}

test('Viator: parse a product — cover image ~720px, rating + count, per-person USD from-price, duration, free cancellation, tracked URL', () => {
  const a = parseProduct(PRODUCT);
  assert.equal(a.imageUrl, 'https://hare-media-cdn.tripadvisor.com/media/a-720.jpg');
  assert.deepEqual([a.rating, a.reviewCount, a.fromPriceUsd, a.durationText, a.freeCancellation], [4.8, 4210, 89.5, '8 h', true]);
  assert.match(a.bookUrl, /pid=P00333805/);
  assert.equal(parseProduct({ ...PRODUCT, pricing: { summary: { fromPrice: 80 }, currency: 'EUR' } }).fromPriceUsd, null, 'non-USD is never shown as dollars');
  assert.equal(parseProduct({ ...PRODUCT, reviews: { totalReviews: 0, combinedAverageRating: 0 } }).rating, null, 'no reviews → no rating');
  assert.equal(parseProduct({ ...PRODUCT, productUrl: 'https://www.viator.com/tours/x?pid=P99999999' }), null, 'someone else’s PID: no link, no card');
  assert.equal(trackedProductUrl('https://evil.example/?pid=P00333805'), null);
  assert.equal(pickImage([]), null);
});

test('Viator: server-side headers (exp-api-key, version 2.0), destination then products, cached; a refused key falls back honestly', async () => {
  const env = { VIATOR_API_KEY: 'secret-key' };
  __resetViator();
  const log = [];
  const r = await viatorActivities({ city: 'Lisbon', startDate: '2027-03-10', endDate: '2027-03-14' }, { fetch: fakeViator(log), env });
  assert.equal(r.state, 'ok');
  assert.equal(r.activities.length, 1);
  assert.equal(log[0].url, 'https://api.viator.com/partner/search/freetext');
  assert.equal(log[0].headers['exp-api-key'], 'secret-key');
  assert.equal(log[0].headers.Accept, 'application/json;version=2.0');
  assert.equal(log[1].url, 'https://api.viator.com/partner/products/search');
  assert.deepEqual(log[1].body.filtering, { destination: '538', startDate: '2027-03-10', endDate: '2027-03-14' });
  assert.equal(log[1].body.currency, 'USD');
  assert.ok(!log.some((l) => l.url.includes('secret-key')), 'the key is never in a URL');
  await viatorActivities({ city: 'Lisbon', startDate: '2027-03-10', endDate: '2027-03-14' }, { fetch: fakeViator(log), env });
  assert.equal(log.length, 2, 'search results cached (≤ 1 h, Viator terms)');

  __resetViator();
  const refused = await viatorActivities({ city: 'Lisbon' }, { fetch: fakeViator([], { status: 401 }), env });
  assert.equal(refused.state, 'unauthorized');
  assert.equal(refused.activities.length, 0, 'nothing invented');
  assert.equal(await viatorProbe({ fetch: fakeViator([], { status: 403 }), env }), 'unauthorized');
  assert.equal((await viatorActivities({ city: 'Lisbon' }, { env: {} })).state, 'not_configured');
  __resetViator();
});

test('planner: search_activities tool, a1… ids, model text without links, cards resolve to from-price × party, tracked book link', async () => {
  assert.ok(TOOLS.some((t) => t.name === 'search_activities'));
  assert.match(SYSTEM_PROMPT, /call search_activities/);
  const prev = { ...process.env };
  delete process.env.VIATOR_API_KEY;
  try {
    const off = await runSearchActivities({ city: 'Lisbon', start_date: null, end_date: null, travelers: 2 });
    assert.equal(off.live, false);
    assert.match(off.bookUrl, /viator\.com\/searchResults\/all\?text=Lisbon&pid=P00333805/, 'fallback: the tracked Viator search');
    assert.match(toolResultText(off), /Do not quote any activity price/);
  } finally {
    process.env = prev;
  }
  const live = { kind: 'activities', city: 'Lisbon', travelers: 3, source: 'Viator API', live: true, checkedAt: '2026-12-18T10:00:00Z', bookUrl: 'x', activities: [{ ...parseProduct(PRODUCT), id: 'a1' }] };
  const text = toolResultText(live);
  assert.match(text, /"id":"a1"/);
  assert.doesNotMatch(text, /https?:\/\//, 'no links or photos in the model context');
  const offered = parseOfferedOptions({ question: 'Day 2?', step: 'activities', options: [{ label: 'Sintra day trip', detail: 'x', kind: 'activity', offer_ref: 'a1', city: 'Lisbon' }, { label: 'Alfama walk', detail: 'y', est_usd: 40 }] });
  assert.equal(offered.options[0].ref, 'a1');
  const r = resolveOption(offered.options[0], null, {}, { Lisbon: live });
  assert.equal(r.usd, Math.round(89.5 * 3));
  assert.equal(r.priceKind, 'live');
  assert.equal(r.source, 'Viator from-price × 3');
  const notLive = resolveOption(offered.options[0], null, {}, { Lisbon: { ...live, live: false } });
  assert.equal(notLive.priceKind, 'none');
  const link = chosenBookLink({ step: 'activities', place: null, city: 'Lisbon', liveUrl: r.activity.bookUrl }, null, {});
  assert.match(link.url, /pid=P00333805&medium=api/);
  const planner = src('../components/planner/Planner.tsx');
  assert.match(planner, /case 'activities'/);
  assert.match(src('../components/planner/ChoiceFlow.tsx'), /liveUrl: r\.flight\?\.bookUrl \?\? r\.activity\?\.bookUrl/);
  assert.equal(link.label, 'Book on Viator ↗');
  assert.match(src('../app/api/planner/route.ts'), /tu\.name === 'search_activities'/);
});

test('Tripadvisor: never on card lookups or the food list; reviews as returned, long ones marked truncated with a link', async () => {
  const prev = { ...process.env };
  process.env.TRIPADVISOR_API_KEY = 'k';
  delete process.env.GOOGLE_PLACES_API_KEY;
  const calls = [];
  try {
    await placeCard({ name: 'Pastéis de Belém', city: 'Lisbon', kind: 'restaurant' }, { fetch: async (u) => (calls.push(String(u)), { ok: false, status: 500, json: async () => ({}) }), wiki: async () => null });
  } finally {
    process.env = prev;
  }
  assert.ok(!calls.some((u) => u.includes('tripadvisor')), 'a chat card never spends Tripadvisor entities');
  assert.doesNotMatch(src('../lib/foodRatings.ts'), /from '\.\/tripadvisor'/);
  assert.doesNotMatch(src('../lib/planDownload.ts'), /tripadvisor/i, 'no Tripadvisor content in the PDF');

  const long = 'x'.repeat(REVIEW_TRUNCATE_AT + 50);
  const rows = Array.from({ length: 7 }, (_, i) => ({ id: i, rating: 5, publish_ts: '2026-11-02T10:00:00Z', title: [{ language: 'en', primary: true, value: `T${i}` }], text: [{ language: 'en', primary: true, value: i === 0 ? long : 'Great custard tarts, worth the queue.' }], url: `https://www.tripadvisor.com/ShowUserReviews-r${i}`, user: { username: `u${i}` } }));
  const reviews = parseReviews({ data: rows });
  assert.equal(reviews.length, 5, 'at most 5');
  assert.deepEqual(reviews.map((r) => r.by), ['u0', 'u1', 'u2', 'u3', 'u4'], 'in the order returned');
  assert.equal(reviews[0].truncated, true);
  assert.ok(reviews[0].text.length <= REVIEW_TRUNCATE_AT + 1 && REVIEW_TRUNCATE_AT >= 200, 'never cut below 200 chars');
  assert.equal(reviews[1].truncated, false);
  assert.equal(reviews[1].published, '2026-11-02');
  assert.equal(parseReviews({ data: [{ ...rows[1], url: 'https://evil.example/' }] }).length, 0, 'every review links back to Tripadvisor');

  const fold = src('../components/planner/TripadvisorFoldout.tsx');
  assert.match(fold, /onClick=\{load\}/, 'fetched only when asked for');
  assert.ok(fold.indexOf("state !== 'ok' || !place") < fold.indexOf('<details'), 'no fold-out until there is content to put in it');
  assert.match(fold, /read the full review on Tripadvisor/);
  assert.match(fold, /No Tripadvisor reviews to show for this place right now/, 'failure or cap: one plain line, not an empty box');
  const route = src('../app/api/tripadvisor/route.ts');
  assert.match(route, /'Cache-Control': 'no-store'/);
  assert.doesNotMatch(route, /TRIPADVISOR_API_KEY/);
});

test('Omio FIRSTTRIP10: off by default; only Dec 25, 2026 – Mar 31, 2027 when switched on; tracked Omio link only', () => {
  assert.equal(omioPromoEnabledFromEnv({}), false);
  assert.equal(omioPromoEnabledFromEnv({ OMIO_PROMO_FIRSTTRIP10: 'on' }), true);
  assert.equal(omioPromoActive(true, new Date('2026-12-18T12:00:00Z')), false, 'hidden before the window');
  assert.equal(omioPromoActive(true, new Date('2026-12-25T00:00:00Z')), true);
  assert.equal(omioPromoActive(true, new Date('2027-03-31T23:00:00Z')), true);
  assert.equal(omioPromoActive(true, new Date('2027-04-01T00:00:00Z')), false, 'hidden after the window');
  assert.equal(omioPromoActive(false, new Date('2027-01-10T00:00:00Z')), false, 'off unless the owner switches it on');
  assert.match(OMIO_PROMO.text, /10% off.*up to €80.*Dec 25, 2026 – Mar 31, 2027.*conditions apply/);
  const trip = sanitizeTrip({ title: 'Iberia', summary: 's', stops: [{ city: 'Lisbon', lat: 38.7, lng: -9.1, days: 3 }, { city: 'Porto', lat: 41.1, lng: -8.6, days: 2 }], days: [{ day: 1, title: 'a', city: 'Lisbon', activities: [] }] });
  const cfg = { slots: { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/Agb55R' }, omioPromo: true };
  const omio = planBookings(trip, cfg).items.find((i) => i.source === 'omio');
  assert.ok(omio, 'Omio shows for a multi-city trip with the tracked link');
  assert.equal(omio.offer, undefined, 'Dec 18: outside the window, no offer shown');
});

test('no dead ends, no leaks: tracked link when no live fares, plain error text, robots blocks /api/, Viator on /status', () => {
  const sr = src('../components/SearchResults.tsx');
  assert.match(sr, /<NoFaresBookLink\s/);
  const nf = src('../components/NoFaresBookLink.tsx');
  assert.match(nf, /linkCarriesTracking\('aviasales', config\)/, 'only a tracked link, never an untracked one');
  assert.doesNotMatch(src('../lib/travelpayouts.ts'), /add the free Travelpayouts token/);
  assert.doesNotMatch(src('../lib/plannerErrors.ts'), /rejected our key/);
  assert.match(src('../app/robots.ts'), /disallow: \['\/api\/'\]/);
  const status = src('../app/status/page.tsx');
  assert.match(status, /name: 'Viator API'/);
  assert.match(status, /viatorHealth\(\)/);
  for (const p of ['../lib/viator.ts', '../lib/tripadvisor.ts']) assert.doesNotMatch(src(p), /^'use client'/);
});
