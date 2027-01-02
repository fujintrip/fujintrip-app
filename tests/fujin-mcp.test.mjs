// Fujin MCP (Dec 9, 2026 — Dec 6 weekly learning #3): the endpoint
// that lets a plan made in ChatGPT/Claude land in Fujin. Pinned
// here: JSON-RPC protocol shape (initialize negotiation, ping,
// tools/list, notifications, errors), plan_trip totals identical to
// displayTotals (the site's one all-in total) with a seeding deep
// link, search_flights honest labeling + empty state with the
// supplier MOCKED (no live billable Ignav call in tests),
// list_packages identical to lib/packages.ts, and the bearer-token
// gate on/off. Route wiring (auth, rate limits, 405s) is source-
// pinned; the seed extension is pinned in FujinApp/FujinChat2.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/fujin-mcp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  handleMcpMessage,
  mcpAuthorized,
  MCP_TOOLS,
  planDeepLink,
  resolvePlanDestination,
} from '../lib/mcp.ts';
import { buildPlan } from '../lib/planner.ts';
import { buildTripCard } from '../lib/tripCard.ts';
import { displayTotals } from '../lib/displayTotals.ts';
import { allPackages, PACKAGE_ESTIMATE_LABEL } from '../lib/packages.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const call = (name, args, deps) =>
  handleMcpMessage(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } },
    deps
  );

// --- Protocol shape ---------------------------------------------------

test('initialize negotiates the protocol version and names the server', async () => {
  const known = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } },
  });
  assert.equal(known.status, 200);
  assert.equal(known.body.result.protocolVersion, '2025-03-26');
  assert.equal(known.body.result.serverInfo.name, 'FujinTrip');
  assert.ok(known.body.result.capabilities.tools);

  const unknown = await handleMcpMessage({
    jsonrpc: '2.0',
    id: 2,
    method: 'initialize',
    params: { protocolVersion: '1999-01-01' },
  });
  assert.equal(unknown.body.result.protocolVersion, '2025-06-18', 'unknown version answers the latest supported');
});

test('ping, tools/list, notifications, and errors follow JSON-RPC', async () => {
  const ping = await handleMcpMessage({ jsonrpc: '2.0', id: 3, method: 'ping' });
  assert.deepEqual(ping.body.result, {});

  const list = await handleMcpMessage({ jsonrpc: '2.0', id: 4, method: 'tools/list' });
  assert.deepEqual(
    list.body.result.tools.map((t) => t.name),
    ['plan_trip', 'search_flights', 'list_packages']
  );
  for (const tool of list.body.result.tools) {
    assert.equal(tool.inputSchema.type, 'object', `${tool.name} schema`);
    assert.equal(tool.annotations.readOnlyHint, true, `${tool.name} is read-only`);
  }

  const notif = await handleMcpMessage({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif.status, 202);
  assert.equal(notif.body, null);

  const badMethod = await handleMcpMessage({ jsonrpc: '2.0', id: 5, method: 'resources/list' });
  assert.equal(badMethod.body.error.code, -32601);

  const badTool = await call('book_flight', {});
  assert.equal(badTool.body.error.code, -32602, 'no booking tool exists');

  const malformed = await handleMcpMessage({ hello: 'world' });
  assert.equal(malformed.body.error.code, -32600);

  const batch = await handleMcpMessage([
    { jsonrpc: '2.0', id: 1, method: 'ping' },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
  ]);
  assert.equal(batch.body.length, 2, 'batch answers requests, skips notifications');
});

// --- plan_trip --------------------------------------------------------

test('plan_trip totals are the site totals (displayTotals) and the link seeds the same trip', async () => {
  const res = await call('plan_trip', {
    destination: 'Paris',
    origin: 'New York',
    nights: 5,
    travelers: 2,
    tier: 'best_value',
    start_date: '2027-03-10',
    end_date: '2027-03-15',
  });
  const result = res.body.result;
  assert.ok(!result.isError);
  const s = result.structuredContent;
  assert.equal(s.destination, 'France', 'Paris prices as the France route, like the chat');
  assert.equal(s.requestedCity, 'Paris');
  assert.equal(s.nights, 5);
  assert.equal(s.days, 6);
  assert.equal(s.priceKind, 'planning estimate');

  // The exact arithmetic the site renders for this trip.
  const plan = buildPlan('France', 2, 6);
  const card = buildTripCard({ destination: 'France', travelers: 2, days: 6, month: 3, origin: 'New York', tier: 1 });
  const totals = displayTotals(plan, card, 1);
  assert.deepEqual(
    s.tiers.map((t) => t.total),
    totals.tiers.map((t) => t.total)
  );
  assert.equal(s.selectedTotal, totals.chosenTotal);
  for (const t of s.tiers) {
    assert.equal(t.flight + t.serviceFee + t.stay + t.car + t.activities, t.total, 'legs sum to the all-in total');
  }

  assert.match(s.link, /^https:\/\/fujintrip\.com\/\?plan=France/);
  assert.match(s.link, /from=New\+York/);
  assert.match(s.link, /days=6/);
  assert.match(s.link, /month=3/);
  assert.match(result.content[0].text, /planning estimates/);
  assert.match(result.content[0].text, /Nothing is booked or paid/);
});

test('plan_trip refuses an unpriced destination instead of inventing a total', async () => {
  const res = await call('plan_trip', { destination: 'Atlantis' });
  const result = res.body.result;
  assert.equal(result.isError, true);
  assert.equal(result.structuredContent.priced, false);
  assert.ok(!/\$\d/.test(result.content[0].text), 'no dollar figure for an unpriced place');
  assert.match(result.content[0].text, /does not price/);
});

test('resolvePlanDestination: known places, routes, route cities; unknown is null', () => {
  assert.deepEqual(resolvePlanDestination('Kyoto'), { destination: 'Kyoto' });
  assert.deepEqual(resolvePlanDestination('central europe'), { destination: 'Central Europe' });
  assert.deepEqual(resolvePlanDestination('Paris'), { destination: 'France', requestedCity: 'Paris' });
  assert.equal(resolvePlanDestination('Atlantis'), null);
  assert.equal(resolvePlanDestination(''), null);
});

test('planDeepLink extends ?plan= and old destination-only links stay identical', () => {
  assert.equal(planDeepLink({ destination: 'France' }), 'https://fujintrip.com/?plan=France');
  const full = planDeepLink({ destination: 'France', origin: 'New York', travelers: 4, days: 6, month: 3, tier: 0 });
  assert.match(full, /travelers=4/);
  assert.match(full, /tier=0/);
});

// --- search_flights (supplier mocked — never a live billable call) ----

const mockItinerary = {
  ignavId: 'ign-test-1',
  price: 1402,
  currency: 'USD',
  priceStatus: 'verified',
  legs: [
    {
      airline: 'Aer Lingus',
      price: 1402,
      currency: 'USD',
      stops: 1,
      duration: '10h 5m',
      departTime: '6:30 PM',
      arriveTime: '11:35 AM',
      segments: [
        { carrierName: 'Aer Lingus', carrierCode: 'EI', flightNumber: 'EI104', from: 'JFK', to: 'DUB', departIso: '2027-03-10T18:30:00' },
        { carrierName: 'Aer Lingus', carrierCode: 'EI', flightNumber: 'EI524', from: 'DUB', to: 'CDG', departIso: '2027-03-11T09:00:00' },
      ],
    },
    {
      airline: 'Aer Lingus',
      price: 1402,
      currency: 'USD',
      stops: 1,
      duration: '11h 20m',
      segments: [
        { carrierName: 'Aer Lingus', carrierCode: 'EI', flightNumber: 'EI525', from: 'CDG', to: 'DUB', departIso: '2027-03-15T12:00:00' },
      ],
    },
  ],
};

test('search_flights labels live fares with source, checked time, provider booking, no commission', async () => {
  let searched = null;
  const deps = {
    searchFares: async (input) => {
      searched = input;
      return {
        live: true,
        configured: true,
        source: 'ignav',
        observedAt: '2026-12-09T21:00:00Z',
        tripType: 'roundtrip',
        itineraries: [mockItinerary],
        legs: [],
      };
    },
    fetchBookingLinks: async () => ({
      available: true,
      configured: true,
      links: [{ providerName: 'Aer Lingus', providerType: 'airline', specificity: 'exact_flight', url: 'https://example.com/book' }],
    }),
  };
  const res = await call(
    'search_flights',
    { origin: 'New York', destination: 'Paris', depart_date: '2027-03-10', return_date: '2027-03-15', travelers: 2 },
    deps
  );
  const result = res.body.result;
  assert.ok(!result.isError);
  assert.equal(searched.origin, 'JFK', 'city resolves through the airport map, never guessed');
  assert.ok(searched.destination, 'destination code resolved');
  const text = result.content[0].text;
  assert.match(text, /from \$1,402/);
  // The fixture's fare was checked Dec 9 2026: cached now, never called live (P0, Jan 2 2027).
  assert.match(text, /Ignav · cached, checked/);
  assert.match(text, /^Cached fares /);
  assert.match(text, /Book on the provider's site/);
  assert.match(text, /earns nothing on Ignav links/);
  assert.match(text, /Cancellation terms: not provided by this source/);
  assert.equal(result.structuredContent.fares[0].bookingUrl, 'https://example.com/book');
  assert.equal(result.structuredContent.source, 'ignav');
});

test('search_flights honest empty state: no fare quoted, no supplier internals leaked', async () => {
  const deps = {
    searchFares: async () => ({
      live: false,
      configured: true,
      source: 'ignav',
      observedAt: null,
      tripType: 'roundtrip',
      itineraries: [],
      legs: [],
      reason: 'unauthorized',
    }),
    fetchBookingLinks: async () => ({ available: false, configured: true, links: [] }),
  };
  const res = await call(
    'search_flights',
    { origin: 'JFK', destination: 'CDG', depart_date: '2027-03-10', return_date: '2027-03-15' },
    deps
  );
  const result = res.body.result;
  assert.equal(result.isError, true);
  assert.ok(!/\$\d/.test(result.content[0].text), 'no invented fare');
  assert.ok(!/API key|IGNAV_API_KEY|DigitalOcean/.test(result.content[0].text), 'no internal config detail');
  assert.match(result.content[0].text, /No fare is quoted/);
});

test('search_flights validates dates before any supplier call', async () => {
  let called = false;
  const deps = {
    searchFares: async () => {
      called = true;
      throw new Error('must not be called');
    },
    fetchBookingLinks: async () => ({ available: false, configured: false, links: [] }),
  };
  const res = await call(
    'search_flights',
    { origin: 'JFK', destination: 'CDG', depart_date: '2027-03-15', return_date: '2027-03-10' },
    deps
  );
  assert.equal(res.body.result.isError, true);
  assert.equal(called, false);
});

// --- list_packages ------------------------------------------------------

test('list_packages matches lib/packages.ts exactly, labeled planning estimates', async () => {
  const res = await call('list_packages', {});
  const result = res.body.result;
  const packages = allPackages();
  assert.equal(result.structuredContent.packages.length, packages.length);
  assert.equal(result.structuredContent.priceKind, PACKAGE_ESTIMATE_LABEL);
  packages.forEach((p, i) => {
    const got = result.structuredContent.packages[i];
    assert.equal(got.destination, p.destination);
    assert.equal(got.nights, p.nights);
    assert.equal(got.perTraveler.best_value, p.tiers[1].perTraveler);
    assert.match(got.link, /^https:\/\/fujintrip\.com\/\?plan=/);
  });
  assert.match(result.content[0].text, /planning estimates/);
});

// --- Auth gate ----------------------------------------------------------

test('bearer-token gate: open when unset, exact token required when set', () => {
  assert.equal(mcpAuthorized(null, undefined), true);
  assert.equal(mcpAuthorized(null, ''), true);
  assert.equal(mcpAuthorized('Bearer secret-token', 'secret-token'), true);
  assert.equal(mcpAuthorized('bearer secret-token', 'secret-token'), true);
  assert.equal(mcpAuthorized(null, 'secret-token'), false);
  assert.equal(mcpAuthorized('Bearer wrong-token!', 'secret-token'), false);
  assert.equal(mcpAuthorized('secret-token', 'secret-token'), false, 'scheme required');
});

// --- Route + seed wiring (source pins) ----------------------------------

test('route: auth first, rate limits, flight-search cap, 405 for GET/DELETE', () => {
  const route = src('../app/api/mcp/route.ts');
  assert.match(route, /mcpAuthorized\(req\.headers\.get\('authorization'\), process\.env\.FUJIN_MCP_TOKEN\)/);
  assert.match(route, /rateLimitOk\(`mcp:\$\{clientIp|rateLimitOk\(`mcp:/);
  assert.match(route, /mcp-flights:/);
  assert.match(route, /status: 429/);
  assert.match(route, /status: 405/);
  assert.match(route, /handleMcpMessage\(body\)/);
});

test('seed extension: ?plan= params validated in FujinApp, applied in Chat2', () => {
  const app = src('../components/FujinApp.tsx');
  assert.match(app, /params\.get\('from'\)/);
  assert.match(app, /num\('travelers', 1, 9\)/);
  assert.match(app, /num\('days', 2, 30\)/);
  assert.match(app, /num\('month', 1, 12\)/);
  assert.match(app, /num\('tier', 0, 2\)/);
  const chat = src('../components/FujinChat2.tsx');
  assert.match(chat, /seed\.durationDays/);
  assert.match(chat, /seed\.origin \? \{ origin: seed\.origin \}/);
  assert.match(chat, /tierPickedRef\.current = true/);
});

test('docs name the endpoint, the tools, and the directory-submission limit', () => {
  const docs = src('../docs/fujin-mcp.md');
  assert.match(docs, /https:\/\/fujintrip\.com\/api\/mcp/);
  assert.match(docs, /plan_trip/);
  assert.match(docs, /earns nothing on Ignav links/);
  assert.match(docs, /Directory listing/);
});

test('tool list stays read-only: no book/pay tool can sneak in', () => {
  assert.deepEqual(
    MCP_TOOLS.map((t) => t.name),
    ['plan_trip', 'search_flights', 'list_packages']
  );
});
