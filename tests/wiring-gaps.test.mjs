// Wiring gaps + resources (Dec 15, 2026): one link-source list for
// /status and link visibility, pending sources show no link, LetsFG
// primary for flights, Expedia + Booking.com for stays, local guide
// with source labels, top-rated library sort, free own-plan download,
// the $2.99 paid download as a hook only.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/wiring-gaps.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINK_SOURCES, linkAllowed, linkSource, slotLink, sourceStatusRows } from '../lib/linkSources.ts';
import { TOURRADAR_SHARE_LINKS, tourRadarLinksFor } from '../lib/tourRadarLinks.ts';
import { buildPlan } from '../lib/planner.ts';
import { buildTripCard } from '../lib/tripCard.ts';
import { displayTotals } from '../lib/displayTotals.ts';
import { buildWaysToGetThere } from '../lib/waysToGetThere.ts';
import { buildResources } from '../lib/resources.ts';
import { buildLocalGuide, guideIsEmpty } from '../lib/localGuide.ts';
import { checkedLabel } from '../lib/checkedLabel.ts';
import { parseLibrarySort, ratingScore, sortCards } from '../lib/tripLibrary.ts';
import { PAID_PLAN_DOWNLOAD, downloadAccess, downloadFileName, planToHtml } from '../lib/planDownload.ts';
import { letsfgCard, toolResultText } from '../lib/plannerAgent.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const plan = (over = {}) => ({
  title: 'Lisbon & Porto <script>alert(1)</script>',
  summary: 'Five days of tiles and tascas',
  origin: 'Chicago',
  startDate: '2027-04-10',
  endDate: '2027-04-14',
  adults: 2,
  children: 0,
  budget: 'mid',
  pace: 'balanced',
  stops: [
    { city: 'Lisbon', country: 'Portugal', nights: 3, lat: 38.7, lng: -9.1, stayArea: 'Alfama' },
    { city: 'Porto', country: 'Portugal', nights: 2, lat: 41.1, lng: -8.6, stayArea: '' },
  ],
  days: [
    {
      day: 1, date: '2027-04-10', city: 'Lisbon', title: 'Old town', summary: '',
      activities: [
        { time: '09:00', title: 'Castle', kind: 'sight', place: 'São Jorge Castle', description: 'Views', lat: null, lng: null, durationMin: 90, estCostUsd: 17 },
        { time: '13:00', title: 'Lunch', kind: 'food', place: 'Time Out Market', description: 'Food hall', lat: null, lng: null, durationMin: 60, estCostUsd: 20 },
        { time: '15:00', title: 'Castle again', kind: 'sight', place: 'São Jorge Castle', description: 'dupe', lat: null, lng: null, durationMin: 30, estCostUsd: null },
        { time: '18:00', title: 'Tram 28', kind: 'transport', place: '', description: '', lat: null, lng: null, durationMin: 30, estCostUsd: 3 },
      ],
    },
  ],
  tiers: [{ name: 'Best value', totalUsd: 2400, note: 'Mid hotels' }],
  tips: ['Buy a Viva Viagem card'],
  ...over,
});

// ---- link sources ------------------------------------------------------

test('link sources: owner-reported statuses', () => {
  const st = (id) => linkSource(id)?.status;
  assert.equal(st('letsfg'), 'live');
  assert.equal(st('ignav'), 'fare_source', 'Ignav: fare source only, no commission');
  assert.match(linkSource('ignav').note, /no commission/i);
  assert.equal(st('duffel'), 'not_approved');
  assert.equal(st('etraveli'), 'pending');
  // Tiqets (partner id) and Cruisebound (Impact link) live since Dec 18, 2026.
  for (const id of ['viator', 'getyourguide', 'klook', 'tourradar', 'discovercars', 'welcomepickups', 'liteapi', 'expedia', 'tiqets', 'cruisebound']) assert.equal(st(id), 'live', id);
  for (const id of ['booking', 'civitatis', 'walksdevour', 'fareharbor', 'mozio', 'raileurope']) assert.equal(st(id), 'pending', id);
  // Omio approved via Impact (Dec 16, 2026): live, but its only link is the tracked slot link.
  assert.equal(st('omio'), 'live');
  assert.equal(new Set(LINK_SOURCES.map((s) => s.id)).size, LINK_SOURCES.length, 'ids unique');
});

test('link sources: pending = no link (except Booking.com plain link), fare sources never link', () => {
// Superseded Dec 26, 2026: the owner gave Omio's tracked link (https://omio.sjv.io/Agb55R); it is built in, so Omio is linked and disclosed as earning even with no slot.
  assert.equal(linkAllowed('omio', {}), true, 'omio: built-in tracked link');
  for (const id of ['civitatis', 'walksdevour', 'fareharbor', 'mozio', 'raileurope', 'etraveli']) {
    assert.equal(linkAllowed(id, {}), false, id);
  }
  assert.equal(linkAllowed('booking', {}), true, 'plain Booking.com link, disclosed as earning nothing');
  assert.equal(linkAllowed('ignav', { IGNAV_API_KEY: 'x' }), false);
  assert.equal(linkAllowed('duffel', { DUFFEL_API_KEY: 'x' }), false);
  assert.equal(linkAllowed('nope', {}), false);
  // A slot only opens with a real https link pasted after approval.
  // Superseded Dec 26, 2026: a bad slot value is never used; Omio falls back to the owner's built-in tracked link.
  assert.equal(slotLink('omio', { OMIO_AFFILIATE_LINK: '12345' }), 'https://omio.sjv.io/Agb55R', 'bare ID is not a link');
  assert.equal(slotLink('omio', { OMIO_AFFILIATE_LINK: 'http://omio.com/x' }), 'https://omio.sjv.io/Agb55R', 'https only');
  assert.equal(slotLink('omio', { OMIO_AFFILIATE_LINK: ' https://omio.pxf.io/abc ' }), 'https://omio.pxf.io/abc');
  assert.equal(linkAllowed('omio', { OMIO_AFFILIATE_LINK: 'https://omio.pxf.io/abc' }), true);
});

test('status rows: one per link source, with the env vars each needs', () => {
  const rows = sourceStatusRows({});
  assert.equal(rows.length, LINK_SOURCES.length);
  for (const r of rows) assert.ok(r.env.length > 0, `${r.name} lists its env`);
  const by = (n) => rows.find((r) => r.name === n);
  assert.equal(by('Cruisebound').state, 'ok', 'built-in tracked link, no env needed (Dec 25, 2026)');
  assert.equal(sourceStatusRows({ CRUISEBOUND_AFFILIATE_LINK: 'https://cruisebound.pxf.io/x' }).find((r) => r.name === 'Cruisebound').state, 'ok');
  for (const n of ['Rail Europe', 'Mozio']) {
    assert.equal(by(n).state, 'pending', n);
    assert.match(by(n).detail, /no link shown/, n);
    assert.match(by(n).env, /_AFFILIATE_LINK \(slot\)/, n);
  }
  assert.equal(by('Ignav').state, 'missing');
  assert.equal(sourceStatusRows({ IGNAV_API_KEY: 'k' }).find((r) => r.name === 'Ignav').state, 'info');
  assert.equal(by('LetsFG').state, 'missing');
  assert.equal(sourceStatusRows({ LETSFG_API_KEY: 'k' }).find((r) => r.name === 'LetsFG').state, 'ok');
  assert.equal(by('DiscoverCars').state, 'ok', 'built-in ID');
  assert.equal(by('Booking.com').state, 'pending');
  assert.equal(sourceStatusRows({ BOOKING_AFFILIATE_ID: '1' }).find((r) => r.name === 'Booking.com').state, 'test');
// Superseded Dec 26, 2026: the owner gave Omio's tracked link (https://omio.sjv.io/Agb55R); it is built in, so Omio is linked and disclosed as earning even with no slot.
  assert.equal(by('Omio').state, 'ok', 'built-in tracked link');
  assert.equal(sourceStatusRows({ OMIO_AFFILIATE_LINK: 'https://x.example/y' }).find((r) => r.name === 'Omio').state, 'ok');
  assert.equal(JSON.stringify(sourceStatusRows({ LETSFG_API_KEY: 'secret-key-value' })).includes('secret-key-value'), false, 'never prints a key');
});

test('status page: keyed live checks + every link source', () => {
  const page = src('../app/status/page.tsx');
  for (const n of ['Anthropic (Claude)', 'Clerk', 'LiteAPI', 'Google Places', 'YouTube Data API', 'Postgres', 'Stripe', 'Travelpayouts']) {
    assert.ok(page.includes(`'${n}'`), n);
  }
  assert.match(page, /sourceStatusRows\(process\.env\)/);
  assert.match(page, /Awaiting approval/);
  assert.match(page, /TOURRADAR_SHARE_LINKS\.length/);
});

// ---- TourRadar slots ---------------------------------------------------

test('TourRadar: the owner’s curated list (Dec 20), only tourradar.com https links match', () => {
  assert.equal(TOURRADAR_SHARE_LINKS.length, 8);
  assert.deepEqual(tourRadarLinksFor(['Peru']).map((l) => l.destination), ['Peru']);
  assert.deepEqual(tourRadarLinksFor(['Portugal']), []);
  const list = [
    { destination: 'Peru', title: 'Inca Trail', url: 'https://www.tourradar.com/t/123?share=abc' },
    { destination: 'Peru', title: 'Fake', url: 'https://evil.example.com/t/1' },
    { destination: 'Japan', title: 'Japan', url: 'https://www.tourradar.com/t/9' },
  ];
  assert.deepEqual(tourRadarLinksFor(['Cusco', 'peru'], list).map((l) => l.title), ['Inca Trail']);
  assert.match(src('../lib/tourRadarLinks.ts'), /cbpid/);
});

// ---- ground: Omio pending ---------------------------------------------

test('ways: Omio uses the built-in tracked link; a configured Impact link is used as-is', () => {
  const p = buildPlan('Italy', 2, 9);
  const card = buildTripCard({ destination: 'Italy', travelers: 2, days: 9, month: 5, origin: 'New York', tier: 1 });
  const totals = displayTotals(p, card, 1);
// Superseded Dec 26, 2026: the owner gave Omio's tracked link (https://omio.sjv.io/Agb55R); it is built in, so Omio is linked and disclosed as earning even with no slot.
  const bare = buildWaysToGetThere(card, totals);
  assert.equal(bare[0].ways.find((w) => w.inPlan).action.url, 'https://omio.sjv.io/Agb55R');
  const withSlot = buildWaysToGetThere(card, totals, { slots: { OMIO_AFFILIATE_LINK: 'https://omio.pxf.io/fj' } });
  const train = withSlot[0].ways.find((w) => w.inPlan);
  assert.equal(train.action.url, 'https://omio.pxf.io/fj');
  assert.ok(!/omio\.com/.test(src('../lib/routePages.ts').replace(/\/\/.*$/gm, '')), 'no Omio link on route pages');
});

test('resources: pending activity sources hidden; live ones kept', () => {
  const p = buildPlan('Italy', 2, 9);
  const card = buildTripCard({ destination: 'Italy', travelers: 2, days: 9, month: 5, origin: 'New York', tier: 1 });
  const totals = displayTotals(p, card, 1);
  const resources = buildResources({ plan: p, tripCard: card, totals, kids: [], flightBooking: null, flightChip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null }, photoForCity: () => null, destinationPhoto: null });
  const acts = resources.find((r) => r.kind === 'activities').actions.map((a) => a.source);
  for (const id of ['fareharbor', 'civitatis', 'walksdevour', 'tiqets']) assert.ok(!acts.includes(id), id);
  for (const id of ['viator', 'klook', 'getyourguide']) assert.ok(acts.includes(id), id);
});

// ---- flights / hotels in the AI planner -------------------------------

test('planner flights: LetsFG first, Ignav fallback; links kept out of the model context', () => {
  const agent = src('../lib/plannerAgent.ts');
  const i = agent.indexOf('if (letsfgConfigured())');
  const j = agent.indexOf('if (ignavConfigured())');
  const k = agent.indexOf("if (process.env.DUFFEL_API_KEY && ret)");
  assert.ok(i > 0 && i < j && j < k, 'LetsFG → Ignav → Duffel');
  const card = letsfgCard({ letsfgId: 'x', price: 812.4, currency: 'USD', bookingUrl: 'https://letsfg.co/book/abc', legs: [{ airline: 'TAP', price: 812, currency: 'USD', stops: 0, duration: '7h' }] });
  assert.equal(card.bookUrl, 'https://letsfg.co/book/abc');
  assert.equal(card.price, 812);
  assert.equal(letsfgCard({ letsfgId: null, price: 1, currency: 'USD', bookingUrl: 'javascript:alert(1)', legs: [] }).bookUrl, undefined, 'only https links');
  const text = toolResultText({ kind: 'flights', from: 'A', to: 'B', departDate: '2027-01-01', returnDate: null, adults: 1, source: 'LetsFG live fares', live: true, offers: [card], bookUrl: 'https://g.co/x' });
  assert.ok(!text.includes('letsfg.co/book') && !text.includes('g.co/x'));
  const stays = toolResultText({ kind: 'stays', city: 'Lisbon', checkin: '', checkout: '', adults: 2, source: '', live: false, stays: [], bookUrl: 'https://b.example', expediaUrl: 'https://e.example' });
  assert.ok(!stays.includes('b.example') && !stays.includes('e.example'));
});

test('planner hotels + activities + ground: sandbox labelled, Expedia + Booking, cheapest first, live sources only', () => {
  const agent = src('../lib/plannerAgent.ts');
  assert.match(agent, /LiteAPI SANDBOX \(test rates, not real\)/);
  assert.match(agent, /\.sort\(\(a, b\) => a\.price - b\.price\)\.slice\(0, MAX_STAYS\)/, 'stays cheapest first');
  const ui = src('../components/planner/Planner.tsx') + src('../components/planner/ChoiceFlow.tsx') + src('../lib/planBookings.ts');
  for (const s of ['on Booking.com ↗', 'on Expedia ↗', 'commissionDisclosure(source, config)', 'getyourguideUrl(', 'klookSearchUrl(', "travelpayoutsUrl('welcomepickups'", 'tourRadarLinksFor(', '`Book on ${name} ↗`', 'sourceLine(r)', 'flights && !flights.live']) {
    assert.ok(ui.includes(s), s);
  }
  for (const s of ['civitatisUrl', 'fareHarborUrl', 'walksDevourUrl', 'omioUrl', 'fetchLiveFares']) assert.ok(!ui.includes(s), `no ${s} in the planner`);
});

// ---- traveller experience ---------------------------------------------

test('local guide: landmarks/food/neighbourhoods/tips from the plan, deduped, source-labelled, no ratings', () => {
  const g = buildLocalGuide(plan(), [
    { kind: 'tips', city: 'Lisbon', source: 'Wikivoyage traveler guide, fetched live', found: true, url: 'https://en.wikivoyage.org/wiki/Lisbon', checkedAt: '2026-12-15T10:00:00.000Z' },
    { kind: 'tips', city: 'Porto', source: '', found: false },
  ]);
  assert.deepEqual(g.landmarks.map((p) => p.name), ['São Jorge Castle'], 'deduped');
  assert.deepEqual(g.food.map((p) => p.name), ['Time Out Market']);
  assert.deepEqual(g.neighbourhoods, [{ city: 'Lisbon', area: 'Alfama' }], 'empty stay area skipped');
  assert.deepEqual(g.tips, ['Buy a Viva Viagem card']);
  assert.equal(g.guides.length, 1);
  assert.equal(g.guides[0].checkedAt, '2026-12-15T10:00:00.000Z');
  assert.ok(!JSON.stringify(g).includes('rating'), 'no rating in the model — fetched fresh in the browser only');
  assert.equal(guideIsEmpty(buildLocalGuide(plan({ days: [], stops: [], tips: [] }))), true);
});

test('checked labels: real timestamps only', () => {
  const now = new Date('2026-12-15T15:00:00');
  assert.equal(checkedLabel(null, now), '');
  assert.equal(checkedLabel('not a date', now), '');
  assert.match(checkedLabel('2026-12-15T09:05:00', now), /^checked 9:05/);
  assert.equal(checkedLabel('2026-12-01T09:05:00', now), 'checked Dec 1');
});

test('experience sources carry checked times; ratings never stored', () => {
  assert.match(src('../lib/youtube.ts'), /checkedAt: new Date\(hit\.at\)\.toISOString\(\)/);
  assert.match(src('../app/api/ratings/route.ts'), /checkedAt: new Date\(\)\.toISOString\(\)/);
  assert.ok(!/ratingCache|cache\.set/.test(src('../app/api/ratings/route.ts')), 'no server-side rating cache');
  assert.match(src('../lib/plannerAgent.ts'), /source: voices\.text \? voices\.source \|\| 'Wikivoyage'/, 'tips label their real source');
});

// ---- library: top rated ------------------------------------------------

test('library sort: top rated (capped weight), most reused, newest', () => {
  assert.equal(parseLibrarySort('popular'), 'popular');
  assert.equal(parseLibrarySort('drop table'), 'top');
  assert.equal(parseLibrarySort(null), 'top');
  assert.equal(ratingScore(5, 1), 5);
  assert.equal(ratingScore(4, 9), 20, 'weight caps at 5 reviews');
  const card = (id, avg, n, reuse, created) => ({ id, avgOverall: avg, reviewCount: n, reuseCount: reuse, createdAt: created });
  const cards = [card('one5', 5, 1, 0, '2026-12-01'), card('five4', 4, 5, 1, '2026-11-01'), card('none', null, 0, 9, '2026-12-10')];
  assert.deepEqual(sortCards(cards, 'top').map((c) => c.id), ['five4', 'one5', 'none']);
  assert.deepEqual(sortCards(cards, 'popular').map((c) => c.id), ['none', 'five4', 'one5']);
  assert.deepEqual(sortCards(cards, 'new').map((c) => c.id), ['none', 'one5', 'five4']);
});

test('library store: rating columns, kept in step, sorted in SQL', () => {
  const store = src('../lib/tripStore.ts');
  assert.match(store, /ADD COLUMN IF NOT EXISTS rating_avg real/);
  assert.match(store, /ADD COLUMN IF NOT EXISTS rating_count integer NOT NULL DEFAULT 0/);
  assert.match(store, /top: 'COALESCE\(rating_avg, 0\) \* LEAST\(rating_count, 5\) DESC/);
  assert.match(store, /r\.publish AND NOT r\.hidden/, 'only published, visible reviews count');
  const upsert = store.slice(store.indexOf('export async function upsertReview'));
  assert.match(upsert.slice(0, 1600), /refreshRating\(tripId\)/);
  assert.match(src('../app/api/library/route.ts'), /parseLibrarySort\(req\.nextUrl\.searchParams\.get\('sort'\)\)/);
  assert.match(src('../components/library/TripLibrary.tsx'), /Top rated/);
});

// ---- download ----------------------------------------------------------

test('download: own plan free; signed-out asked to sign in; others not; paid $2.99 is a hook only', () => {
  assert.deepEqual(downloadAccess({ isOwner: true, authConfigured: true, signedIn: true }), { kind: 'free' });
  assert.deepEqual(downloadAccess({ isOwner: true, authConfigured: false, signedIn: false }), { kind: 'sign_in' }, 'nobody can sign in here: no free copy either');
  assert.deepEqual(downloadAccess({ isOwner: true, authConfigured: true, signedIn: false }), { kind: 'sign_in' });
  assert.equal(downloadAccess({ isOwner: false, authConfigured: true, signedIn: true }).kind, 'not_available');
  assert.equal(PAID_PLAN_DOWNLOAD.priceUsd, 2.99);
  assert.equal(PAID_PLAN_DOWNLOAD.enabled, false, 'no checkout until built');
  const route = src('../app/api/trips/[id]/download/route.ts');
  assert.match(route, /Content-Disposition/);
  assert.match(route, /downloadAccess\(/);
  assert.ok(!/stripe/i.test(route), 'no checkout in the download route');
});

test('download file: escaped, complete, named from the title', () => {
  const html = planToHtml(plan(), { generatedAt: new Date('2026-12-15T00:00:00Z'), pageUrl: 'https://fujintrip.com/trips/abc' });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(!html.includes('<script>'), 'title escaped');
  assert.ok(html.includes('&lt;script&gt;'));
  for (const s of ['São Jorge Castle', 'Time Out Market', 'Alfama', 'Buy a Viva Viagem card', 'Best value', '2026-12-15', 'https://fujintrip.com/trips/abc']) {
    assert.ok(html.includes(s), s);
  }
  assert.equal(downloadFileName(plan()), 'fujintrip-lisbon-porto-scriptalert1script.pdf');
  assert.equal(downloadFileName(plan({ title: '!!!' })), 'fujintrip-trip.pdf');
});
