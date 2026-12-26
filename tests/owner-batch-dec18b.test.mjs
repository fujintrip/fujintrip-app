// Dec 18, 2026 evening batch: partner ids that can't drift, the Tripadvisor
// flag, Viator failure classes, links under the cards, and the step-flow
// bugs found on the preview.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';
import { viatorSearchUrl } from '../lib/bookLinks.ts';
import { placeCard } from '../lib/placeCards.ts';
import { missingTiers, orderByTier } from '../lib/choices.ts';
import { namedNewPlace } from '../lib/newPlace.ts';
import { isFlowTap, nextStep, offerProblem } from '../lib/offerGuard.ts';
import { chosenBookLink, otherLinks, planBookings, tripInvolvesCruise } from '../lib/planBookings.ts';
import { runSearchActivities, toolResultText } from '../lib/plannerAgent.ts';
import { sanitizeTrip, staleLiveChoices } from '../lib/tripPlan.ts';
import { __resetTripadvisor, tripadvisorEnabled, tripadvisorPlace } from '../lib/tripadvisor.ts';
import { __resetViator, viatorActivities, viatorHealth, viatorLastState } from '../lib/viator.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = (p) => readFileSync(join(root, p), 'utf8');
const files = (dir) => readdirSync(join(root, dir)).flatMap((f) => (statSync(join(root, dir, f)).isDirectory() ? files(join(dir, f)) : /\.tsx?$/.test(f) ? [join(dir, f)] : []));
const trip = (city, extra = {}) =>
  sanitizeTrip({ title: `Trip to ${city}`, summary: 's', origin: 'New York', startDate: '2027-01-10', endDate: '2027-01-14', adults: 2, children: 0, budget: 'mid', pace: 'moderate', stops: [{ city, country: 'X', nights: 4, lat: 1, lng: 1, stayArea: 'c' }], days: [{ date: null, city, title: 'Day 1', summary: '', activities: [] }], tiers: [], tips: [], food: [], ...extra });
const chosen = (step, label, extra = {}) => ({ step, label, usd: 100, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: false, ...extra });
const CRUISE = 'https://cruisebound.sjv.io/VOGqAM'; // built in since Dec 25, 2026; the env value no longer changes it

// ---- partner ids ------------------------------------------------------------

test('every partner link the app emits carries our own id, whatever the env says', () => {
  const cfg = affiliatesFromEnv({ GETYOURGUIDE_PARTNER_ID: 'Q5UDK7G', VIATOR_PID: 'P00000001', TIQETS_AFFILIATE_LINK: 'https://www.tiqets.com/?partner=car_source_llc-192442', CRUISEBOUND_AFFILIATE_LINK: 'https://cruisebound.pxf.io/from-env' });
  const t = { ...trip('Lisbon'), chosen: [chosen('cruise', 'MSC Seaside')] };
  const links = [...planBookings(t, cfg).items, ...otherLinks('activities', 'Lisbon', t, cfg, null)];
  for (const [step, place] of [['activities', 'Alfama walking tour'], ['activities', 'Belém Tower'], ['food', 'Lisbon food tour'], ['cruise', 'MSC Seaside']]) links.push(chosenBookLink({ step, place, city: 'Lisbon' }, t, cfg));
  const of = (host) => links.map((l) => new URL(l.url)).filter((u) => u.hostname.endsWith(host));
  for (const [host, param, id] of [['viator.com', 'pid', 'P00333805'], ['getyourguide.com', 'partner_id', 'OAG9JIZ'], ['tiqets.com', 'partner', 'car_source_llc-192442']]) {
    assert.ok(of(host).length >= 2, host);
    for (const u of of(host)) assert.equal(u.searchParams.get(param), id, u.href);
  }
  assert.ok(of('cruisebound.sjv.io').length >= 2);
  for (const u of of('cruisebound.sjv.io')) assert.equal(u.href, CRUISE, 'exact built-in Cruisebound link, env ignored');
  for (const l of links) assert.match(l.disclosure, /may earn a commission|earns nothing|LetsFG/);
});

test('no other Viator pid or GetYourGuide id in the code; links are built only by the tracked builders', () => {
  for (const f of ['app', 'components', 'lib'].flatMap(files)) {
    const code = src(f);
    for (const pid of code.match(/\bP00\d{6}\b/g) ?? []) assert.equal(pid, 'P00333805', f);
    assert.ok(!code.includes('Q5UDK7G'), f);
    if (!['lib/bookLinks.ts', 'lib/viator.ts'].includes(f)) assert.doesNotMatch(code, /https:\/\/www\.viator\.com/, `${f}: use viatorSearchUrl`);
    assert.doesNotMatch(code, /pxf\.io/, `${f}: no placeholder Impact link`);
    if (f !== 'lib/bookLinks.ts' && f !== 'lib/linkSources.ts') assert.ok(!code.includes('cruisebound.sjv.io'), `${f}: Cruisebound link only via cruiseboundUrl`);
  }
  assert.equal(new URL(viatorSearchUrl('Rome')).searchParams.get('pid'), 'P00333805');
});

test('Cruisebound: the built-in link with or without the env var; a cruise trip gets it, a dinner cruise does not', () => {
  assert.equal(chosenBookLink({ step: 'cruise', city: 'Miami' }, null, affiliatesFromEnv({})).url, CRUISE);
  assert.equal(chosenBookLink({ step: 'cruise', city: 'Miami' }, null, affiliatesFromEnv({ CRUISEBOUND_AFFILIATE_LINK: 'https://cruisebound.pxf.io/other' })).url, CRUISE);
  assert.equal(tripInvolvesCruise({ title: 'Caribbean cruise from Miami', summary: '' }), true);
  assert.equal(tripInvolvesCruise({ title: 'Paris weekend', summary: 'With a Seine river cruise and a dinner cruise.' }), false);
  assert.equal(tripInvolvesCruise({ title: 'Cruise week', summary: '', chosen: [chosen('cruise', 'Skipped', { own: true })] }), false);
});

// ---- Tripadvisor flag ---------------------------------------------------------

test('Tripadvisor: off without TRIPADVISOR_FOLDOUT=on, and no call is made; an empty answer is no fold-out', async () => {
  assert.equal(tripadvisorEnabled({ TRIPADVISOR_API_KEY: 'k' }), false);
  assert.equal(tripadvisorEnabled({ TRIPADVISOR_FOLDOUT: 'on' }), false);
  assert.equal(tripadvisorEnabled({ TRIPADVISOR_API_KEY: 'k', TRIPADVISOR_FOLDOUT: 'on' }), true);
  assert.match(src('app/api/tripadvisor/route.ts'), /on: tripadvisorEnabled\(\)/);
  assert.match(src('app/api/tripadvisor/route.ts'), /noindex/);
  const prev = { ...process.env };
  const usage = { get: async (_s, p) => Object.fromEntries(p.map((x) => [x, 0])), add: async () => {} };
  const bare = { id: 1, names: 'Cafe X', urls: { tripadvisor: { main: 'https://www.tripadvisor.com/R-1' } } };
  let calls = 0;
  const fake = async (u) => (calls++, { ok: true, status: 200, json: async () => (String(u).includes('/search') ? { data: [{ location: bare }] } : { data: [] }) });
  try {
    process.env.TRIPADVISOR_API_KEY = 'k';
    delete process.env.TRIPADVISOR_FOLDOUT;
    assert.equal((await tripadvisorPlace({ name: 'Cafe X', city: 'Lisbon', category: 'RESTAURANT' }, { fetch: fake, usage })).state, 'not_configured');
    assert.equal(calls, 0);
    process.env.TRIPADVISOR_FOLDOUT = 'on';
    assert.equal((await tripadvisorPlace({ name: 'Cafe X', city: 'Lisbon', category: 'RESTAURANT' }, { fetch: fake, usage })).state, 'not_found');
    const broken = { get: async () => Promise.reject(new Error('db down')), add: async () => {} };
    calls = 0;
    assert.equal((await tripadvisorPlace({ name: 'Cafe Y', city: 'Lisbon', category: 'RESTAURANT' }, { fetch: fake, usage: broken })).state, 'unavailable');
    assert.equal(calls, 0, 'no meter → no unmetered lookup');
  } finally {
    process.env = prev;
    __resetTripadvisor();
  }
});

// ---- Viator failure classes ------------------------------------------------------

test('Viator: each failure has a class; another account’s pid is never shown; health says nothing about the key', async () => {
  const env = { VIATOR_API_KEY: 'secret-key-value' };
  const dest = { destinations: { results: [{ id: 9, name: 'Lisbon District' }, { id: 538, name: 'Lisbon' }] } };
  const product = (pid) => ({ productCode: 'X', title: 'Tour', productUrl: `https://www.viator.com/tours/x?pid=${pid}&mcid=1`, pricing: { summary: { fromPrice: 50 }, currency: 'USD' } });
  const http = (status, body) => ({ ok: status === 200, status, json: async () => body });
  const run = async (second) => {
    __resetViator();
    const bodies = [];
    const r = await viatorActivities({ city: 'Lisbon, Portugal' }, { env, fetch: async (u, init) => (bodies.push(JSON.parse(init.body)), String(u).includes('freetext') ? http(200, dest) : second()) });
    return { r, bodies, cls: viatorLastState().cls };
  };
  const ok = await run(() => http(200, { products: [product('P00333805')] }));
  assert.equal(ok.cls, 'ok');
  assert.equal(ok.bodies[0].searchTerm, 'Lisbon');
  assert.equal(ok.bodies[1].filtering.destination, '538', 'the destination of that very name');
  const wrong = await run(() => http(200, { products: [product('P00000001')] }));
  assert.equal(wrong.cls, 'wrong_pid');
  assert.deepEqual(wrong.r.activities, []);
  assert.equal((await run(() => http(200, { products: [] }))).cls, 'no_products');
  for (const [status, cls] of [[401, 'auth_refused'], [400, 'bad_request'], [429, 'rate_limited'], [503, 'server_error']]) assert.equal((await run(() => http(status, {}))).cls, cls);
  assert.equal((await run(() => Promise.reject(Object.assign(new Error('t'), { name: 'TimeoutError' })))).cls, 'timeout');
  __resetViator();
  const health = await viatorHealth({ env, fetch: async (u) => http(String(u).includes('sandbox') ? 200 : 401, {}) });
  assert.deepEqual([health.present, health.lastResult], [true, 'sandbox_key']);
  assert.deepEqual(Object.keys(health).sort(), ['checkedAt', 'lastResult', 'present']);
  assert.equal((await viatorHealth({ env, fetch: async () => http(403, {}) })).lastResult, 'auth_refused');
  assert.deepEqual((({ present, lastResult }) => [present, lastResult])(await viatorHealth({ env: {} })), [false, 'key_absent']);
  __resetViator();
});

// ---- flow bugs ---------------------------------------------------------------------

test('a bare place name for somewhere else is a new trip; the same trip, its origin or an unknown origin is not', () => {
  const lisbon = trip('Lisbon', { stops: [{ city: 'Lisbon', country: 'Portugal', nights: 4, lat: 1, lng: 1, stayArea: 'c' }] });
  for (const [text, place] of [['Tokyo', 'Tokyo'], ['tokyo!', 'tokyo'], ['What about Japan instead?', 'Japan'], ['I want to go to Saudi Arabia', 'Saudi Arabia']]) assert.equal(namedNewPlace(text, lisbon), place, text);
  for (const text of ['Lisbon', 'Portugal', 'New York', 'Make it more relaxed', 'Skip', 'TAP nonstop', 'add a day trip to Sintra and Cascais please']) assert.equal(namedNewPlace(text, lisbon), null, text);
  assert.equal(namedNewPlace('Boston', { ...lisbon, origin: null }), null, 'may answer "where are you flying from?"');
  assert.equal(namedNewPlace('Tokyo', null), null);
});

test('next step, flow taps, and a tapped card is never read as "change my choice"', () => {
  const picks = [chosen('arrival', 'Airport transfer'), chosen('flights', 'Another airline, one stop')];
  assert.equal(nextStep(picks, trip('Riyadh')), 'stay');
  assert.equal(nextStep(['arrival', 'flights', 'stay', 'activities', 'food'].map((x) => chosen(x, x)), trip('Riyadh')), null);
  assert.ok(isFlowTap('Another airline, one stop', picks));
  assert.ok(isFlowTap('Skip the stay step.', picks));
  assert.ok(!isFlowTap('is it safe there?', picks));
  const again = { question: 'q', step: 'flights', options: [1, 2, 3].map((n) => ({ label: `o${n}`, detail: 'd', estUsd: n * 100 })) };
  assert.match(offerProblem(again, { chosen: picks, lastUser: 'Another airline, one stop', shownSteps: new Set(), pricedRetries: 0 }), /already decided/);
  const refs = { question: 'q', step: 'stay', options: ['h1', 'h2', 'h3'].map((ref) => ({ label: ref, detail: 'd', ref })) };
  const check = { chosen: [], lastUser: 'x', shownSteps: new Set(), pricedRetries: 0 };
  assert.match(offerProblem(refs, { ...check, liveRefs: new Set() }), /three options with a price|at least three options/, 'test rates are not prices');
  assert.equal(offerProblem(refs, { ...check, liveRefs: new Set(['h1', 'h2', 'h3']) }), null);
});

test('a tier with no priced option is named', () => {
  const r = (label, usd, tier) => ({ option: { label, detail: '', tier }, usd });
  assert.deepEqual(missingTiers(orderByTier([r('a', 300, 'premium'), r('b', 100, 'best'), r('c', 200, 'cheapest')])), []);
  assert.deepEqual(missingTiers(orderByTier([r('a', 100), r('b', 200)])), ['Premium']);
  assert.match(src('components/planner/ChoiceFlow.tsx'), /noTier\.length > 0/);
});

test('new dates or party: a live price picked before is no longer live', () => {
  const picks = [chosen('flights', 'TAP', { priceKind: 'live', usd: 612, bookUrl: 'https://letsfg.co/1' }), chosen('food', 'x')];
  assert.equal(staleLiveChoices(trip('Lisbon'), trip('Lisbon'), picks), picks);
  const [f, food] = staleLiveChoices(trip('Lisbon'), trip('Lisbon', { startDate: '2027-02-10' }), picks);
  assert.deepEqual([f.priceKind, f.usd, f.bookUrl], ['estimate', 612, null]);
  assert.equal(food, picks[1]);
});

test("children's ages reach the activity search and its wording", async () => {
  const prev = process.env.VIATOR_API_KEY;
  delete process.env.VIATOR_API_KEY;
  const r = await runSearchActivities({ city: 'Orlando', start_date: null, end_date: null, travelers: 4, child_ages: [7, 10] });
  if (prev !== undefined) process.env.VIATOR_API_KEY = prev;
  assert.deepEqual(r.childAges, [7, 10]);
  assert.match(toolResultText({ ...r, live: true }), /Children aged 7, 10/);
});

test('New trip clears the saved copy at once; a new destination keeps only what this reply found', () => {
  const p = src('components/planner/Planner.tsx');
  const reset = p.slice(p.indexOf('const reset = () =>'), p.indexOf('/** Record (or replace)'));
  assert.ok(reset.indexOf('window.confirm') < reset.indexOf('stop()'), 'Cancel leaves the reply running');
  for (const x of ['localStorage.removeItem(STORE_KEY)', 'setChoices([])', 'setHistory({})', 'setOffer(null)', 'choicesRef.current = []', 'setActivities({})']) assert.ok(reset.includes(x), x);
  const fresh = p.slice(p.indexOf('if (ev.fresh === true)'), p.indexOf('planNow = ev.trip'));
  for (const x of ['setFlights(found.flights)', 'setStays(found.stays)', 'setActivities(found.activities)', 'setEvidence(found.evidence)']) assert.ok(fresh.includes(x), x);
});

test('card photos: a locator map or flag is not a photo; a slow or failed picture never leaves an empty box', async () => {
  const wiki = (file) => async (title) => ({ title, photo: { url: 'https://upload.wikimedia.org/x.png', author: 'A', license: 'CC0', fileUrl: `https://commons.wikimedia.org/wiki/File:${file}` } });
  const get = async (file) => (await placeCard({ name: 'Diriyah', city: 'Riyadh', kind: 'place' }, { wiki: wiki(file) })).photo;
  for (const f of ['Diriyah_locator.png', 'Location_map_Riyadh.png', 'Diriyah.svg', 'Flag_of_Riyadh.png', 'Riyadh_map.png']) assert.equal(await get(f), null, f);
  for (const f of ['Diriyah_at_dusk.jpg', 'Maple_trees_Diriyah.jpg']) assert.ok(await get(f), f);
  const cf = src('components/planner/ChoiceFlow.tsx');
  assert.match(cf, /setTimeout\(\(\) => setState\('failed'\), PHOTO_WAIT_MS\)/);
  assert.match(cf, /onLoad=\{\(\) => setState\('shown'\)\}/);
  assert.match(cf, /figcaption hidden=\{state === 'waiting'\}/);
});

// ---- through the real route ---------------------------------------------------------

let server;
let replies = [];
let bodies = [];
let POST;
const ev = (blocks, stop) => (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const w = (type, d = {}) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
  w('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } });
  blocks.forEach(([block, delta], index) => {
    w('content_block_start', { index, content_block: block });
    w('content_block_delta', { index, delta });
    w('content_block_stop', { index });
  });
  w('message_delta', { delta: { stop_reason: stop }, usage: { output_tokens: 1 } });
  w('message_stop');
  res.end();
};
const say = (text) => ev([[{ type: 'text', text: '' }, { type: 'text_delta', text }]], 'end_turn');
const use = (name, input) => ev([[{ type: 'tool_use', id: `t_${name}`, name, input: {} }, { type: 'input_json_delta', partial_json: JSON.stringify(input) }]], 'tool_use');
before(async () => {
  server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      bodies.push(JSON.parse(b || '{}'));
      (replies.length > 1 ? replies.shift() : replies[0])(res);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test-not-a-real-key';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  process.env.PLANNER_MODEL = 'claude-haiku-5-5';
  delete process.env.PLANNER_CARDS_NUDGE;
  ({ POST } = await import('../app/api/planner/route.ts'));
});
after(() => server.close());
let ip = 0;
async function ask(body) {
  bodies = [];
  const res = await POST(new Request('http://local/api/planner', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.8.0.${++ip}` }, body: JSON.stringify(body) }));
  return (await res.text()).split('\n\n').map((p) => p.split('\n').find((l) => l.startsWith('data: '))).filter(Boolean).map((l) => JSON.parse(l.slice(6)));
}
const STAY = { question: 'Where to stay?', step: 'stay', options: [1, 2, 3].map((n) => ({ label: `Area ${n}`, detail: 'd', est_usd: n * 300 })) };

test('route: after the flight pick a text-only reply goes on to the stay cards (Saudi stall)', async () => {
  replies = [say('Great choice!'), use('offer_options', STAY), say('Pick one.')];
  const picks = [chosen('arrival', 'Taxi'), chosen('flights', 'Saudia nonstop')];
  const events = await ask({ messages: [{ role: 'user', content: 'Saudia nonstop' }], trip: trip('Riyadh'), choices: picks });
  assert.ok(events.some((e) => e.type === 'options' && e.result.step === 'stay'));
  assert.match(JSON.stringify(bodies[1].messages.at(-1)), /The next step is stay/);
  // A question mid-flow is just answered.
  replies = [say('Yes, it is.')];
  await ask({ messages: [{ role: 'user', content: 'Is it safe there?' }], trip: trip('Riyadh'), choices: picks });
  assert.equal(bodies.length, 1);
});

test('route: "Tokyo" while a Lisbon plan is open starts a new trip with no old choices', async () => {
  const tokyo = trip('Tokyo');
  replies = [use('update_trip', tokyo), use('offer_options', { ...STAY, step: 'flights' }), say('New trip started.')];
  const events = await ask({ messages: [{ role: 'user', content: 'Tokyo' }], trip: trip('Lisbon'), choices: [chosen('flights', 'TAP nonstop')] });
  const note = JSON.stringify(bodies[0].messages.at(-1));
  assert.match(note, /different destination: Tokyo/);
  assert.doesNotMatch(note, /TAP nonstop/);
  const t = events.find((e) => e.type === 'trip');
  assert.equal(t.fresh, true);
  assert.ok(!t.trip.chosen?.length);
  assert.ok(events.some((e) => e.type === 'options' && e.result.step === 'flights'), 'flights are open again');
});
