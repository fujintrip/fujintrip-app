// Dec 18, 2026 batch: step-flow guards, tier order, kids' ages, stay
// photos, Tiqets + Cruisebound links, the Viator key diagnostic, the
// Terra search shape, and the cards-first second turn.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { asksToChange, isNewDestination, offerProblem } from '../lib/offerGuard.ts';
import { orderByTier } from '../lib/choices.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';
import { TOOLS, SYSTEM_PROMPT, OFFER_STEPS } from '../lib/plannerAgent.ts';
import { tiqetsSearchUrl, tiqetsPartner, cruiseboundUrl, linkCarriesTracking, commissionDisclosure, bookingSearchUrl, TIQETS_PARTNER_ID } from '../lib/bookLinks.ts';
import { chosenBookLink, planBookings, prefersTiqets } from '../lib/planBookings.ts';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';
import { placeCard } from '../lib/placeCards.ts';
import { viatorDiagnose, viatorKey, viatorKeyShape } from '../lib/viator.ts';
import { __resetTripadvisor, tripadvisorLastLookup, tripadvisorPlace } from '../lib/tripadvisor.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const trip = (city, extra = {}) =>
  sanitizeTrip({
    title: `Trip to ${city}`,
    summary: 's',
    origin: 'New York',
    startDate: '2027-03-10',
    endDate: '2027-03-14',
    adults: 2,
    children: 0,
    budget: 'mid',
    pace: 'moderate',
    stops: [{ city, country: 'X', nights: 4, lat: 1, lng: 1, stayArea: 'centre' }],
    days: [{ date: null, city, title: 'Day 1', summary: '', activities: [] }],
    tiers: [],
    tips: [],
    food: [],
    ...extra,
  });

// ---- step guards ---------------------------------------------------------

test('a decided step is never offered again unless the traveler asks to change it', () => {
  const offered = { question: 'Which nonstop?', step: 'flights', options: [{ label: 'JFK', detail: '', estUsd: 900 }, { label: 'LGA', detail: '', estUsd: 950 }, { label: 'Flex', detail: '', estUsd: 1400 }] };
  const chosen = [{ step: 'flights', label: 'Nonstop from JFK or LGA', usd: null, priceKind: 'none', own: false }];
  const base = { chosen, shownSteps: new Set(), pricedRetries: 0 };
  assert.match(offerProblem(offered, { ...base, lastUser: 'Nonstop from JFK or LGA' }), /already decided the flights step/);
  assert.equal(offerProblem(offered, { ...base, lastUser: 'Change my flights choice to: Premium' }), null);
  assert.equal(offerProblem(offered, { ...base, lastUser: 'can you show me something cheaper?' }), null);
  assert.ok(asksToChange('Change my stay choice to: Alfama'));
  assert.ok(!asksToChange('Book an airport transfer'));
});

test('one set of cards per step per reply; a priced step needs three priced options (sent back once)', () => {
  const two = { question: 'Flights?', step: 'flights', options: [{ label: 'Nonstop', detail: '' }, { label: 'One stop', detail: '' }] };
  const none = { chosen: [], lastUser: 'go', shownSteps: new Set(), pricedRetries: 0 };
  assert.match(offerProblem(two, none), /three options with a price/);
  assert.equal(offerProblem(two, { ...none, pricedRetries: 1 }), null, 'never loops: shown after one retry');
  const three = { ...two, options: [{ label: 'a', detail: '', estUsd: 800 }, { label: 'b', detail: '', ref: 'f1' }, { label: 'c', detail: '', estUsd: 1400 }] };
  assert.equal(offerProblem(three, none), null);
  assert.match(offerProblem(three, { ...none, shownSteps: new Set(['flights']) }), /already on screen/);
  assert.equal(offerProblem({ ...two, step: 'destination' }, none), null, 'destination picks carry no price');
});

test('a new destination is a new trip; the same place is not', () => {
  assert.equal(isNewDestination(trip('Miami Beach'), trip('Tokyo')), true);
  assert.equal(isNewDestination(trip('Miami Beach'), trip('Miami')), false);
  assert.equal(isNewDestination(null, trip('Tokyo')), false);
  const route = src('../app/api/planner/route.ts');
  assert.match(route, /isNewDestination\(before, drafted\)/);
  assert.match(route, /chosenNow = \[\]/);
  assert.match(route, /fresh: true/);
  assert.match(route, /id: freshTrip \? null : save\.id/, 'a new trip saves as a new trip');
  const page = src('../components/planner/Planner.tsx');
  assert.match(page, /ev\.fresh === true/);
});

test('cards: price order, tier badges set by price (Premium never missing, never out of order)', () => {
  const r = (label, usd, tier) => ({ option: { label, detail: '', tier }, usd, priceKind: usd === null ? 'none' : 'estimate' });
  const out = orderByTier([r('Hegra', 60, 'best'), r('Canyon', 120, 'cheapest'), r('Dinner', 240, 'premium'), r('Maraya', null)]);
  assert.deepEqual(out.map((x) => [x.option.label, x.option.tier]), [['Hegra', 'cheapest'], ['Canyon', 'best'], ['Dinner', 'premium'], ['Maraya', undefined]]);
  const four = orderByTier([r('a', 100), r('b', 200, 'best'), r('c', 150), r('d', 300)]);
  assert.deepEqual(four.map((x) => x.option.tier), ['cheapest', undefined, 'best', 'premium']);
  assert.equal(orderByTier([r('x', 50), r('y', 50)]).every((x) => !x.option.tier), true, 'equal prices: no fake tiers');
  assert.match(src('../components/planner/ChoiceFlow.tsx'), /orderByTier\(all\.map\(\(o\) => resolveOption/);
});

test('prompt + tools: cards first, one offer per step, three priced tiers, kids ages, cruise step', () => {
  assert.match(SYSTEM_PROMPT, /Cards first/);
  assert.match(SYSTEM_PROMPT, /Each step is offered once/);
  assert.match(SYSTEM_PROMPT, /never ask a flight-preference question before it/);
  assert.match(SYSTEM_PROMPT, /ask for all their ages once/);
  assert.match(SYSTEM_PROMPT, /even a bare name like "Tokyo"/);
  assert.ok(OFFER_STEPS.includes('cruise'));
  const tool = (n) => TOOLS.find((t) => t.name === n).input_schema;
  assert.ok(tool('update_trip').required.includes('child_ages'));
  assert.ok(tool('search_hotels').required.includes('child_ages'));
  assert.ok(tool('search_flights').required.includes('child_ages'));
  const route = src('../app/api/planner/route.ts');
  assert.match(route, /No choice cards were shown/);
  assert.match(route, /tool_choice: \{ type: 'none' \}/, 'out of time: the reply wraps up instead of stalling');
});

// ---- kids' ages ----------------------------------------------------------

test("children's ages: kept on the plan, used in hotel links and searches", () => {
  const t = trip('Orlando', { children: 2, child_ages: [7, 10, 15] });
  assert.deepEqual(t.childAges, [7, 10], 'one age per child');
  assert.deepEqual(sanitizeTrip({ ...t }).childAges, [7, 10], 'round-trips as childAges');
  assert.equal(trip('Orlando').childAges, undefined);
  const url = new URL(bookingSearchUrl({ city: 'Orlando', checkin: '2027-03-10', checkout: '2027-03-14', adults: 2, childrenAges: t.childAges }, { bookingAid: '1' }));
  assert.deepEqual(url.searchParams.getAll('age'), ['7', '10']);
  const agent = src('../lib/plannerAgent.ts');
  assert.match(agent, /searchLiteApiStays\(\{ city, lat: la, lng: ln, checkin, checkout, adults, childrenAges \}\)/);
  assert.match(agent, /travelers: Math\.min\(9, adults \+ childSeats\)/);
  assert.match(src('../lib/planBookings.ts'), /childrenAges: trip\.childAges/);
});

// ---- Tiqets + Cruisebound --------------------------------------------------

test('Tiqets: tracked search with our partner id; the dashboard link can override it', () => {
  assert.equal(TIQETS_PARTNER_ID, 'car_source_llc-192442');
  const u = new URL(tiqetsSearchUrl('Belém Tower Lisbon'));
  assert.equal(u.origin + u.pathname, 'https://www.tiqets.com/en/search');
  assert.equal(u.searchParams.get('partner'), 'car_source_llc-192442');
  assert.equal(u.searchParams.get('q'), 'Belém Tower Lisbon');
  assert.equal(tiqetsPartner({ tiqetsLink: 'https://www.tiqets.com/en/?partner=other_id-1' }), 'other_id-1');
  assert.equal(tiqetsPartner({ tiqetsLink: 'https://evil.example/?partner=x1x' }), 'car_source_llc-192442', 'only a tiqets.com link overrides');
  assert.ok(linkCarriesTracking('tiqets', {}));
  assert.match(commissionDisclosure('tiqets', {}), /may earn a commission/);
  assert.equal(affiliatesFromEnv({ TIQETS_AFFILIATE_LINK: ' https://www.tiqets.com/?partner=a1b ' }).tiqetsLink, 'https://www.tiqets.com/?partner=a1b');
  const items = planBookings(trip('Lisbon'), {}).items.filter((i) => i.source === 'tiqets');
  assert.equal(items.length, 1);
  assert.match(items[0].url, /partner=car_source_llc-192442/);
  // A ticketed sight books on Tiqets; a tour stays on Viator.
  assert.ok(prefersTiqets('Belém Tower'));
  assert.ok(prefersTiqets('Hegra tombs entry'));
  assert.ok(!prefersTiqets('Alfama walking tour'));
  const sight = chosenBookLink({ step: 'activities', place: 'Jerónimos Monastery', city: 'Lisbon' }, trip('Lisbon'), {});
  assert.equal(sight.source, 'tiqets');
  assert.match(sight.url, /q=Jer%C3%B3nimos\+Monastery\+Lisbon&partner=car_source_llc-192442/);
  const tour = chosenBookLink({ step: 'activities', place: 'Alfama food tour', city: 'Lisbon' }, trip('Lisbon'), {});
  assert.equal(tour.source, 'viator');
  assert.match(tour.url, /pid=P00333805/);
});

test('Cruisebound: the built-in Impact link exactly, only for a chosen cruise', () => {
  const link = 'https://cruisebound.sjv.io/VOGqAM';
  const cfg = affiliatesFromEnv({ CRUISEBOUND_AFFILIATE_LINK: 'https://cruisebound.pxf.io/abc123' });
  assert.equal(cruiseboundUrl(cfg), link, 'env value does not replace the built-in link');
  assert.equal(cruiseboundUrl({}), link);
  assert.ok(linkCarriesTracking('cruisebound', {}));
  const plain = trip('Miami');
  assert.equal(planBookings(plain, cfg).items.some((i) => i.source === 'cruisebound'), false, 'no cruise chosen → no cruise link');
  const withCruise = { ...plain, chosen: [{ step: 'cruise', label: 'Wonder of the Seas · 7 nights', usd: 3200, priceKind: 'estimate', own: false }] };
  const it = planBookings(withCruise, cfg).items.find((i) => i.source === 'cruisebound');
  assert.equal(it.url, link);
  assert.equal(it.step, 'cruise');
  assert.equal(planBookings(withCruise, {}).items.find((i) => i.source === 'cruisebound').url, link, 'no env needed');
  const pick = chosenBookLink({ step: 'cruise', place: 'Wonder of the Seas', city: 'Miami' }, plain, cfg);
  assert.equal(pick.url, link);
  assert.equal(chosenBookLink({ step: 'cruise', place: 'Wonder of the Seas' }, plain, {}).url, link, 'built-in link, no env needed');
});

// ---- stay photos -----------------------------------------------------------

test('stay cards: no hotel photo → the neighborhood photo, else the city photo marked as an area photo', async () => {
  const noGoogle = async () => ({ ok: false, status: 404, json: async () => ({}) });
  const photo = (title) => ({ title, photo: { url: `https://upload.wikimedia.org/${title}.jpg`, author: 'A', fileUrl: 'https://commons.wikimedia.org/f', license: 'CC BY-SA 4.0' } });
  const wikiOnly = (known) => async (name) => (known.includes(name) ? photo(name) : null);
  const hood = await placeCard({ name: 'Alfama', city: 'Lisbon', kind: 'stay' }, { fetch: noGoogle, wiki: wikiOnly(['Alfama', 'Lisbon']) });
  assert.equal(hood.photo.url, 'https://upload.wikimedia.org/Alfama.jpg');
  assert.equal(hood.photo.area, undefined);
  const area = await placeCard({ name: 'Budget guesthouse in town', city: 'AlUla', kind: 'stay' }, { fetch: noGoogle, wiki: wikiOnly(['AlUla']) });
  assert.equal(area.photo.area, 'AlUla');
  assert.equal(area.photo.source, 'Wikimedia Commons');
  const nothing = await placeCard({ name: 'Somewhere', city: 'Nowhere', kind: 'stay' }, { fetch: noGoogle, wiki: wikiOnly([]) });
  assert.equal(nothing.photo, null, 'designed fallback, never an invented image');
  assert.match(src('../components/planner/ChoiceFlow.tsx'), /Area photo: \$\{photo\.area\}/);
});

// ---- Viator key diagnostic -------------------------------------------------

test('Viator diagnostic: says sandbox key vs refused key vs working, never shows the key', async () => {
  const KEY = '0f8e2d1c-1234-4abc-9def-0123456789ab';
  assert.equal(viatorKey({ VIATOR_API_KEY: ` "${KEY}" ` }), KEY);
  assert.equal(viatorKey({ VIATOR_API_KEY: `exp-api-key: ${KEY}` }), KEY);
  assert.deepEqual(viatorKeyShape({ VIATOR_API_KEY: `"${KEY}"` }), { length: 36, uuidLike: true, hadWrapping: true, innerWhitespace: false, nonAscii: false });
  const answer = (prod, sand) => async (url, init) => {
    assert.equal(init.headers['exp-api-key'], KEY);
    const status = String(url).includes('sandbox') ? sand : prod;
    return { ok: status === 200, status, json: async () => (status === 200 ? {} : { code: 'UNAUTHORIZED', message: `Invalid API key ${KEY}` }) };
  };
  const env = { VIATOR_API_KEY: KEY };
  const sandboxKey = await viatorDiagnose({ env, fetch: answer(401, 200) });
  assert.match(sandboxKey.verdict, /SANDBOX key/);
  assert.deepEqual(sandboxKey.checks.map((c) => c.status), [401, 200]);
  assert.ok(!JSON.stringify(sandboxKey).includes(KEY), 'the key never appears, even when Viator echoes it');
  assert.match((await viatorDiagnose({ env, fetch: answer(401, 401) })).verdict, /refuse the key/);
  assert.match((await viatorDiagnose({ env, fetch: answer(200, 401) })).verdict, /works on production/);
  assert.equal((await viatorDiagnose({ env: {} })).configured, false);
  const route = src('../app/api/viator-status/route.ts');
  assert.match(route, /rateLimitOk/);
  assert.doesNotMatch(route, /VIATOR_API_KEY/);
});

// ---- Tripadvisor Terra search shape ---------------------------------------

test('Tripadvisor: Terra search rows are { location, matched_value } — parsed, reviews shown, reason kept', async () => {
  const prev = { ...process.env };
  process.env.TRIPADVISOR_API_KEY = 'k';
  process.env.TRIPADVISOR_FOLDOUT = 'on';
  __resetTripadvisor();
  const used = {};
  const usage = { get: async (_s, p) => Object.fromEntries(p.map((x) => [x, used[x] ?? 0])), add: async (_s, p, n) => p.forEach((x) => (used[x] = (used[x] ?? 0) + n)) };
  const location = {
    id: 189137,
    names: [{ language: 'pt', value: 'Torre de Belém', primary: false }, { language: 'en', value: 'Belem Tower', primary: true }],
    urls: { tripadvisor: { main: 'https://www.tripadvisor.com/Attraction_Review-g189158-d189137' } },
    traveler_ratings: { overall: { rating: 4.5, count: 40000, icon_url: 'https://static.tacdn.com/img/4.5.svg' } },
  };
  const review = { id: 1, rating: 5, publish_ts: '2026-11-02T10:00:00Z', title: [{ language: 'en', value: 'Iconic', primary: true }], text: [{ language: 'en', value: 'Go early.', primary: true }], url: 'https://www.tripadvisor.com/ShowUserReviews-1', user: { username: 'traveler1' } };
  const fake = async (url) => {
    const u = String(url);
    return { ok: true, status: 200, json: async () => (u.includes('/search') ? { data: [{ location, matched_value: { language: 'en', value: 'Belem Tower' } }] } : u.includes('/reviews') ? { data: [review] } : { data: [] }) };
  };
  try {
    const r = await tripadvisorPlace({ name: 'Belem Tower', city: 'Lisbon', category: 'ATTRACTION', planKey: 'x' }, { fetch: fake, usage, now: new Date('2026-12-18T00:00:00Z') });
    assert.equal(r.state, 'ok');
    assert.equal(r.place.name, 'Belem Tower', 'the primary name');
    assert.equal(r.place.reviewCount, 40000);
    assert.equal(r.place.reviews[0].text, 'Go early.');
    assert.equal(tripadvisorLastLookup().state, 'ok');
    const miss = await tripadvisorPlace({ name: 'Nope', city: 'Lisbon', category: 'ATTRACTION', planKey: 'x' }, { fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }), usage });
    assert.equal(miss.state, 'unavailable');
    assert.match(tripadvisorLastLookup().reason, /401/);
  } finally {
    process.env = prev;
    __resetTripadvisor();
  }
  assert.match(src('../app/api/tripadvisor/route.ts'), /last: tripadvisorLastLookup\(\)/);
});

// ---- no live fares under the flight cards ----------------------------------

test('flight cards with no live fares: said plainly, tracked Aviasales search, never Google Flights', () => {
  const cf = src('../components/planner/ChoiceFlow.tsx');
  assert.match(cf, /step === 'flights' && flights && !flights\.live && <p className=\{s\.noFares\}>No live fares/);
  const l = chosenBookLink({ step: 'flights', label: 'Nonstop' }, trip('Lisbon'), { travelpayoutsMarker: '1' });
  assert.equal(l.source, 'aviasales');
  assert.equal(l.label, 'Search on Aviasales ↗', 'a search is never called booking');
  assert.doesNotMatch(cf, /google\.com\/travel/i);
});

// ---- the cards-first second turn, through the real route -------------------

let server;
let replies = [];
let bodies = [];
const ev = (res, events) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_t' });
  for (const [e, d] of events) res.write(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`);
  res.end();
};
const startMsg = { type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, usage: { input_tokens: 1, output_tokens: 0 } } };
const end = (r) => [['message_delta', { type: 'message_delta', delta: { stop_reason: r }, usage: { output_tokens: 1 } }], ['message_stop', { type: 'message_stop' }]];
const textOnly = (t) => (res) =>
  ev(res, [['message_start', startMsg], ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: t } }], ['content_block_stop', { type: 'content_block_stop', index: 0 }], ...end('end_turn')]);
const offer = (input) => (res) =>
  ev(res, [
    ['message_start', startMsg],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: 'offer_options', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ...end('tool_use'),
  ]);

let POST;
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

async function ask(body) {
  const res = await POST(new Request('http://local/api/planner', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `10.9.0.${Math.floor(Math.random() * 200)}` }, body: JSON.stringify(body) }));
  return (await res.text())
    .split('\n\n')
    .map((p) => p.split('\n').find((l) => l.startsWith('data: ')))
    .filter(Boolean)
    .map((l) => JSON.parse(l.slice(6)));
}

const ARRIVAL = {
  question: 'How do you get from the airport?',
  step: 'arrival',
  options: [
    { label: 'Taxi on my own', detail: 'd', est_usd: 40, tier: 'cheapest' },
    { label: 'Airport transfer', detail: 'd', est_usd: 70, tier: 'best' },
    { label: 'Rental car', detail: 'd', est_usd: 250, tier: 'premium' },
  ],
};

test('route: a first reply with questions only gets a second turn that shows cards (Paris / tight budget)', async () => {
  replies = [textOnly('Paris in spring is lovely. When are you going?'), offer(ARRIVAL), textOnly('Pick one.')];
  bodies = [];
  const events = await ask({ messages: [{ role: 'user', content: 'Paris for 4 days on a tight budget' }], trip: null });
  assert.ok(events.some((e) => e.type === 'options' && e.result.step === 'arrival'), 'cards shown');
  assert.equal(bodies.length, 3);
  assert.match(JSON.stringify(bodies[1].messages.at(-1)), /No choice cards were shown/);
});

test('route: a decided step offered again is sent back, never shown (Florida flights ×3)', async () => {
  const flights = { question: 'Which nonstop?', step: 'flights', options: [{ label: 'a', detail: 'd', est_usd: 900 }, { label: 'b', detail: 'd', est_usd: 1000 }, { label: 'c', detail: 'd', est_usd: 1400 }] };
  replies = [offer(flights), textOnly('Flights are set; on to your stay.')];
  bodies = [];
  const chosen = [{ step: 'flights', label: 'Nonstop from JFK', usd: null, priceKind: 'none' }];
  const events = await ask({ messages: [{ role: 'user', content: 'Nonstop from JFK' }], trip: null, choices: chosen });
  assert.equal(events.some((e) => e.type === 'options'), false);
  const back = JSON.stringify(bodies[1].messages.at(-1));
  assert.match(back, /already decided the flights step/);
});
