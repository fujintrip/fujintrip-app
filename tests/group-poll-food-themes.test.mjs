// Group poll + food-first Discover themes (Dec 9, 2026 — Dec 6
// weekly learning #1 + #2). Poll rules are pure and pinned here;
// storage runs against a temp file store (DATABASE_URL deleted —
// tests never touch the real database). Food themes must stay
// package-backed: same prices, same verified photos, planning
// estimate labels, behind the Browse trips toggle so the S0
// first-viewport budget (10, pinned live in dev-server.test.mjs)
// is untouched.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/group-poll-food-themes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { validatePollInput, stayPollInput, pollResults, publicPoll, isPollShape } from '../lib/poll.ts';
import { foodThemes } from '../lib/foodThemes.ts';
import { packageFor, PACKAGE_ESTIMATE_LABEL } from '../lib/packages.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// --- #1 poll rules ---

test('validatePollInput: 2–4 different options pass; malformed input is refused whole', () => {
  const ok = validatePollInput({
    question: 'Stay in Paris — which level?',
    context: 'Stay in Paris · Paris trip',
    options: [{ label: 'Cheapest stay', detail: '$660 planning estimate' }, { label: 'Premium stay' }],
  });
  assert.equal(ok.question, 'Stay in Paris — which level?');
  assert.equal(ok.options.length, 2);
  assert.equal(validatePollInput({ question: 'Q?', options: [{ label: 'Only one' }] }), null);
  assert.equal(
    validatePollInput({ question: 'Q?', options: [{ label: 'a' }, { label: 'b' }, { label: 'c' }, { label: 'd' }, { label: 'e' }] }),
    null
  );
  assert.equal(validatePollInput({ question: 'Q?', options: [{ label: 'Same' }, { label: 'same' }] }), null);
  assert.equal(validatePollInput({ question: '   ', options: [{ label: 'a' }, { label: 'b' }] }), null);
  assert.equal(validatePollInput({ question: 'Q?', options: [{ label: '' }, { label: 'b' }] }), null);
  assert.equal(validatePollInput(null), null);
  assert.equal(validatePollInput('poll'), null);
});

test('stayPollInput: options are the plan tiers’ stay legs, labeled planning estimates', () => {
  const input = stayPollInput({
    city: 'Paris',
    destination: 'France',
    tiers: [
      { name: 'Cheapest', hotel: 660 },
      { name: 'Best value', hotel: 990 },
      { name: 'Premium', hotel: 1860 },
    ],
  });
  assert.match(input.question, /Stay in Paris/);
  assert.equal(input.context, 'Stay in Paris · France trip');
  assert.deepEqual(
    input.options.map((o) => o.label),
    ['Cheapest stay', 'Best value stay', 'Premium stay']
  );
  assert.equal(input.options[0].detail, '$660 planning estimate');
  assert.ok(validatePollInput(input), 'the built input passes its own validation');
});

test('pollResults: no votes is an honest zero with no leader; ties have no leader', () => {
  const base = {
    id: 'x',
    question: 'Q?',
    context: '',
    options: [{ label: 'a' }, { label: 'b' }, { label: 'c' }],
    createdAt: new Date().toISOString(),
  };
  assert.deepEqual(pollResults({ ...base, votes: {} }), { counts: [0, 0, 0], totalVotes: 0, leader: null });
  assert.deepEqual(pollResults({ ...base, votes: { t1: 0, t2: 0, t3: 1 } }), {
    counts: [2, 1, 0],
    totalVotes: 3,
    leader: 0,
  });
  assert.equal(pollResults({ ...base, votes: { t1: 0, t2: 1 } }).leader, null);
});

test('publicPoll: counts are real and voter tokens never leave the server', () => {
  const poll = {
    id: 'abc',
    question: 'Q?',
    context: 'ctx',
    options: [{ label: 'a' }, { label: 'b' }],
    votes: { secretToken1: 1, secretToken2: 1 },
    createdAt: new Date().toISOString(),
  };
  const pub = publicPoll(poll);
  assert.equal(pub.totalVotes, 2);
  assert.deepEqual(pub.counts, [0, 2]);
  assert.ok(!JSON.stringify(pub).includes('secretToken'), 'no voter token in the public view');
  assert.ok(isPollShape(poll));
  assert.ok(!isPollShape({ ...poll, votes: { t: 9 } }), 'out-of-range vote breaks the shape');
});

test('poll store (file): create, vote, re-vote replaces, unknown id is null', async () => {
  process.env.FUJIN_POLLS_DIR = mkdtempSync(path.join(tmpdir(), 'fujin-polls-'));
  delete process.env.DATABASE_URL;
  const { getPollStore, pollStoreKind } = await import('../lib/pollStore.ts');
  const store = await getPollStore();
  assert.equal(store.kind, 'file');
  assert.equal(await pollStoreKind(), 'file');

  const input = stayPollInput({
    city: 'Rome',
    destination: 'Italy',
    tiers: [
      { name: 'Cheapest', hotel: 500 },
      { name: 'Best value', hotel: 800 },
      { name: 'Premium', hotel: 1400 },
    ],
  });
  const poll = await store.create(input);
  assert.ok(poll.id.length >= 6);
  assert.deepEqual(poll.votes, {});

  const after1 = await store.vote(poll.id, 'device-a', 2);
  assert.equal(after1.votes['device-a'], 2);
  const after2 = await store.vote(poll.id, 'device-b', 2);
  assert.equal(Object.keys(after2.votes).length, 2);
  // Same device voting again replaces, never double-counts.
  const after3 = await store.vote(poll.id, 'device-a', 0);
  assert.equal(after3.votes['device-a'], 0);
  assert.equal(Object.keys(after3.votes).length, 2);

  const fetched = await store.get(poll.id);
  assert.equal(fetched.question, input.question);
  assert.equal(await store.get('no-such-poll'), null);
  assert.equal(await store.vote('no-such-poll', 'device-a', 0), null);
  assert.equal(await store.vote(poll.id, 'device-c', 9), null, 'out-of-range option refused');
});

test('poll API route: create/vote/get with store kind reported, honest 404', () => {
  const route = src('../app/api/polls/route.ts');
  assert.match(route, /validatePollInput/);
  assert.match(route, /store: store\.kind/, 'the storage kind is reported, fallback never silent');
  assert.match(route, /rateLimitOk/, 'unauthenticated writes are rate-limited');
  assert.match(route, /status: 404/);
  assert.match(route, /publicPoll/, 'only the public view (no voter tokens) is returned');
});

test('poll UI: Ask your group on the stay card, honest empty state, one vote per device', () => {
  const resources = src('../components/fujin2/ResourcesList.tsx');
  assert.match(resources, /<GroupPoll city=\{leg\.city\}/, 'poll sits on the stay resource card');
  const groupPoll = src('../components/fujin2/GroupPoll.tsx');
  assert.match(groupPoll, /Ask your group about the stay in/);
  assert.match(groupPoll, /No votes yet/, 'empty state says so, never invented counts');
  assert.match(groupPoll, /one vote per device/);
  assert.match(groupPoll, /Copy link/);
  const votePage = src('../app/poll/[id]/PollVoteClient.tsx');
  assert.match(votePage, /No votes yet — yours would be the first/);
  assert.match(votePage, /One vote per device/);
  assert.match(votePage, /no account needed/);
});

// --- #2 food-first themes ---

test('foodThemes: six package-backed themes, prices and photos from the package', () => {
  const themes = foodThemes();
  assert.equal(themes.length, 6);
  for (const theme of themes) {
    const pkg = packageFor(theme.destination);
    assert.ok(pkg, `${theme.destination} is a real package`);
    assert.equal(theme.perTraveler, pkg.best.perTraveler, 'price is the package price, never invented');
    assert.equal(theme.photo, pkg.photo, 'photo is the package photo (verified pool)');
    assert.deepEqual(theme.stops, pkg.stops);
    assert.match(theme.title, /^Eat your way through /);
  }
  assert.deepEqual(
    themes.map((t) => t.destination),
    ['Italy', 'Thailand', 'Japan', 'Spain', 'Morocco', 'Mexico']
  );
});

test('Discover food themes: behind the Browse trips toggle, estimate-labeled, seed food-first', () => {
  const discover = src('../components/fujin2/DiscoverCards.tsx');
  const openIdx = discover.indexOf('{open && (');
  const foodIdx = discover.indexOf('f2-discover-food-head');
  assert.ok(openIdx > -1 && foodIdx > openIdx, 'food themes render only once the toggle opens — S0 budget untouched');
  assert.match(discover, /Food-first trips/);
  assert.match(discover, /onSelect\(theme\.destination, theme\.stops, 'food'\)/, 'tap seeds the chat food-first');
  assert.match(discover, /PACKAGE_ESTIMATE_LABEL/, 'prices stay labeled planning estimates');
  assert.equal(PACKAGE_ESTIMATE_LABEL, 'planning estimate');

  const chat = src('../components/FujinChat2.tsx');
  assert.match(chat, /food-first trip through/, 'seed greeting is food-first');
  const app = src('../components/FujinApp.tsx');
  assert.match(app, /theme \? \{ theme \}/, 'theme rides the seed into the chat');
});

test('no backdrop-filter anywhere (Wind & wander pin still holds)', () => {
  const css = src('../app/globals.css');
  assert.ok(!css.includes('backdrop-filter'));
  assert.match(css, /\.f2-poll-option\{/);
  assert.match(css, /\.f2-group-poll\{/);
});
