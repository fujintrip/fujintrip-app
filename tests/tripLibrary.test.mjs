// Trip library (Dec 12, 2026): review checks, privacy, ranking, and the
// file-backed store (the Postgres path shares the same functions).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/tripLibrary.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  sanitizeReview,
  containsContactOrLink,
  cleanDisplayName,
  isReviewDue,
  publicPlan,
  reviewStats,
  libraryCard,
  rankCards,
  matchesQuery,
  communityEvidence,
  destinationSlug,
  isIndexable,
  destinationWords,
  suggestScore,
  countDestinations,
} from '../lib/tripLibrary.ts';
import { parseYoutubeSearch } from '../lib/youtube.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';

const plan = sanitizeTrip({
  title: 'Lisbon & Porto',
  summary: 'Two cities.',
  origin: 'New York',
  startDate: '2026-03-01',
  endDate: '2026-03-06',
  adults: 2,
  children: 0,
  budget: 'mid',
  pace: 'moderate',
  stops: [
    { city: 'Lisbon', country: 'Portugal', nights: 3, lat: 38.72, lng: -9.14, stayArea: 'Alfama' },
    { city: 'Porto', country: 'Portugal', nights: 2, lat: 41.15, lng: -8.61, stayArea: 'Ribeira' },
  ],
  days: [{ date: null, city: 'Lisbon', title: 'Tiles', summary: '', activities: [] }],
  tiers: [{ name: 'Best value', totalUsd: 3200, note: '' }],
  tips: [],
});

const goodReview = { overall: 5, asPlanned: 4, budget: 'on', highlight: 'The Alfama walk at sunset was perfect.', change: '' };

test('sanitizeReview accepts a complete review and rejects bad ones', () => {
  const ok = sanitizeReview({ ...goodReview, actualSpendUsd: 3100.4, authorName: 'Sam' });
  assert.equal(ok.ok, true);
  assert.equal(ok.review.actualSpendUsd, 3100);
  assert.equal(ok.review.publish, true);
  assert.equal(sanitizeReview({ ...goodReview, overall: 6 }).ok, false);
  assert.equal(sanitizeReview({ ...goodReview, asPlanned: 2.5 }).ok, false);
  assert.equal(sanitizeReview({ ...goodReview, budget: 'cheap' }).ok, false);
  assert.equal(sanitizeReview({ ...goodReview, highlight: 'ok' }).ok, false);
  assert.equal(sanitizeReview({ ...goodReview, highlight: 'Book with me at www.mytours.com, great prices!' }).ok, false);
  assert.equal(sanitizeReview({ ...goodReview, publish: false }).review.publish, false);
});

test('contact and link detection', () => {
  assert.ok(containsContactOrLink('mail me at a.b@example.org'));
  assert.ok(containsContactOrLink('call +351 912 345 678'));
  assert.ok(containsContactOrLink('see https://x.y/z'));
  assert.ok(containsContactOrLink('visit cheaptours.com'));
  assert.ok(!containsContactOrLink('We spent 3 days in Lisbon and 2 in Porto, 1200 euros.'));
  assert.equal(cleanDisplayName('Sam <b>'), 'Sam b');
  assert.equal(cleanDisplayName('sam@example.com'), '');
});

test('reviews are due after the trip ends; undated trips any time', () => {
  assert.equal(isReviewDue({ startDate: '2026-03-01', endDate: '2026-03-06' }, new Date('2026-03-05T12:00:00Z')), false);
  assert.equal(isReviewDue({ startDate: '2026-03-01', endDate: '2026-03-06' }, new Date('2026-03-06T12:00:00Z')), true);
  assert.equal(isReviewDue({ startDate: null, endDate: null }), true);
});

// Superseded Dec 27, 2026 (maskPlanForPublic): the public copy also drops the
// exact dates (month + length instead); the departure city is left out entirely.
test('the public copy drops the departure city and exact dates, keeps the title', () => {
  const pub = publicPlan(plan);
  assert.ok(!('origin' in pub));
  assert.ok(!('startDate' in pub) && !('endDate' in pub));
  assert.equal(pub.title, plan.title);
  assert.equal(plan.origin, 'New York');
});

const review = (over) => ({
  id: 'r' + Math.random(),
  tripId: 't1',
  authorId: 'a',
  authorName: '',
  overall: 4,
  asPlanned: 4,
  budget: 'on',
  actualSpendUsd: null,
  highlight: 'Great trip overall, loved it.',
  change: '',
  publish: true,
  hidden: false,
  createdAt: '2026-04-01T00:00:00Z',
  ...over,
});

test('stats count only published, unhidden reviews', () => {
  const st = reviewStats([review({ overall: 5 }), review({ overall: 3, budget: 'over' }), review({ publish: false, overall: 1 }), review({ hidden: true, overall: 1 })]);
  assert.equal(st.count, 2);
  assert.equal(st.avgOverall, 4);
  assert.deepEqual(st.budget, { under: 0, on: 1, over: 1 });
});

test('cards, ranking, search and evidence', () => {
  const stored = (id, over = {}) => ({ id, ownerId: 'o', plan, visibility: 'public', authorName: '', forkedFrom: null, reuseCount: 0, hidden: false, createdAt: '2026-01-01', updatedAt: '2026-01-01', ...over });
  const a = libraryCard(stored('aaaaaaaa'), []);
  const b = libraryCard(stored('bbbbbbbb'), [review({ overall: 5 })]);
  const c = libraryCard(stored('cccccccc', { reuseCount: 9 }), []);
  // Superseded Dec 27, 2026: the owner's wording, "A Fujin traveller".
  assert.equal(a.authorName, 'A Fujin traveller');
  assert.equal(b.bestValueUsd, 3200);
  assert.deepEqual(rankCards([a, c, b]).map((x) => x.id), ['bbbbbbbb', 'cccccccc', 'aaaaaaaa']);
  assert.ok(matchesQuery(plan, 'porto portugal'));
  assert.ok(!matchesQuery(plan, 'tokyo'));
  const ev = communityEvidence(stored('dddddddd'), [review({ highlight: 'Pastéis in Belém', authorName: 'Secret Name' })]);
  assert.ok(!JSON.stringify(ev).includes('Secret Name'));
  assert.equal(ev.whatTravelersSaid[0].loved, 'Pastéis in Belém');
});

test('YouTube parsing keeps valid videos only and decodes titles', () => {
  const vids = parseYoutubeSearch({
    items: [
      { id: { videoId: 'abc123DEF45' }, snippet: { title: 'Lisbon &amp; Porto in 5 days', channelTitle: 'Wander', publishedAt: '2026-05-01T00:00:00Z', thumbnails: { medium: { url: 'https://i.ytimg.com/x.jpg' } } } },
      { id: { channelId: 'UC1' }, snippet: { title: 'A channel' } },
      { id: { videoId: 'bad id!' }, snippet: { title: 'x' } },
    ],
  });
  assert.equal(vids.length, 1);
  assert.equal(vids[0].title, 'Lisbon & Porto in 5 days');
  assert.equal(vids[0].url, 'https://www.youtube.com/watch?v=abc123DEF45');
});

test('file store: save, owner-only update, reuse credit, reviews roll up to the original', async () => {
  const prevCwd = process.cwd();
  const prevDb = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.chdir(mkdtempSync(path.join(tmpdir(), 'fj-lib-')));
  try {
    const store = await import('../lib/tripStore.ts?file-test');
    assert.equal(store.storeMode(), 'file');
    const t = await store.saveTrip({ id: null, ownerId: 'anon:A', plan, visibility: 'public', authorName: 'Sam', forkedFrom: null });
    await assert.rejects(store.saveTrip({ id: t.id, ownerId: 'anon:B', plan, visibility: 'private', authorName: '', forkedFrom: null }), store.NotOwnerError);
    const fork = await store.saveTrip({ id: null, ownerId: 'anon:B', plan, visibility: 'private', authorName: '', forkedFrom: t.id });
    await store.bumpReuse(t.id);
    await store.upsertReview(t.id, 'anon:A', sanitizeReview(goodReview).review);
    await store.upsertReview(fork.id, 'anon:B', sanitizeReview({ ...goodReview, overall: 3 }).review);
    await store.upsertReview(fork.id, 'anon:B', sanitizeReview({ ...goodReview, overall: 4 }).review); // replaces
    const roll = (await store.reviewsForRoots([t.id])).get(t.id);
    assert.equal(roll.length, 2);
    assert.equal(reviewStats(roll).avgOverall, 4.5);
    assert.equal((await store.getTrip(t.id)).reuseCount, 1);
    assert.deepEqual((await store.listPublicTrips('lisbon')).map((x) => x.id), [t.id]);
    assert.equal((await store.listPublicTrips('tokyo')).length, 0);
    assert.equal(await store.setHidden('trip', t.id, true), true);
    assert.equal((await store.listPublicTrips('')).length, 0);
    assert.equal(await store.deleteTrip(fork.id, 'anon:A'), false);
    assert.equal(await store.deleteTrip(fork.id, 'anon:B'), true);
  } finally {
    process.chdir(prevCwd);
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
  }
});

test('SEO helpers: slugs, indexable plans, destination words, matching', () => {
  assert.equal(destinationSlug('São Paulo'), 'sao-paulo');
  assert.equal(destinationSlug('  Kyoto!! '), 'kyoto');
  assert.equal(isIndexable(plan), false, 'one thin day is not indexed');
  const rich = { ...plan, days: [0, 1, 2].map((i) => ({ ...plan.days[0], day: i + 1, activities: [1, 2, 3].map((n) => ({ time: '', title: `A${n}`, kind: 'sight', place: '', description: '', lat: null, lng: null, durationMin: null, estCostUsd: null })) })) };
  assert.equal(isIndexable(rich), false, 'summary too short');
  assert.equal(isIndexable({ ...rich, summary: 'A relaxed first visit to Lisbon and Porto with food.' }), true);
  assert.deepEqual(destinationWords('5 days in Lisbon on a budget, from New York'), ['lisbon', 'york']);
  assert.ok(suggestScore(plan, ['lisbon']) >= 3);
  assert.equal(suggestScore(plan, ['york']), 0);
  assert.equal(suggestScore(plan, ['tokyo']), 0);
  const counts = countDestinations([plan, plan, { ...plan, stops: [plan.stops[0]] }]);
  assert.deepEqual(counts.map((c) => [c.slug, c.count]), [['lisbon', 3], ['porto', 2]]);
});

test('file store: suggestions, destinations, sitemap ids, and claiming trips at sign-in', async () => {
  const prevCwd = process.cwd();
  const prevDb = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.chdir(mkdtempSync(path.join(tmpdir(), 'fj-lib2-')));
  try {
    const store = await import('../lib/tripStore.ts?file-test-2');
    const pub = await store.saveTrip({ id: null, ownerId: 'anon:X', plan, visibility: 'public', authorName: '', forkedFrom: null });
    await store.saveTrip({ id: null, ownerId: 'anon:X', plan: { ...plan, title: 'Secret' }, visibility: 'private', authorName: '', forkedFrom: null });
    assert.deepEqual((await store.suggestTrips(destinationWords('Plan 4 days in Porto please'))).map((t) => t.id), [pub.id]);
    assert.equal((await store.suggestTrips(destinationWords('Trip to Tokyo'))).length, 0);
    assert.deepEqual((await store.listDestinations()).map((d) => d.slug), ['lisbon', 'porto']);
    assert.equal((await store.listPublicIds()).length, 1, 'private trips stay out of the sitemap');
    assert.equal(await store.claimTrips('anon:X', 'user:42'), 2);
    assert.equal((await store.listOwnerTrips('user:42')).length, 2);
    assert.equal((await store.listOwnerTrips('anon:X')).length, 0);
  } finally {
    process.chdir(prevCwd);
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
  }
});
