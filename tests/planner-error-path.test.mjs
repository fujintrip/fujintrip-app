// Planner error path (Dec 16, 2026). The owner's message
//   "five days in saudi arabia in january from nyc"
// got "Fujin AI hit a problem — please try again." on the preview. These
// tests replay that exact message through the real route handler
// (app/api/planner/route.ts) against an in-process stand-in for the AI
// service, so every failure kind is exercised without a key:
//   - each failure gets an honest reason category, never the generic line;
//   - transient failures are retried once on the server, invisibly;
//   - Retry (the same message again) works after a failure;
//   - a failed reply doesn't spend a free message.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';

const SAUDI = 'five days in saudi arabia in january from nyc';

const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

// ---- stand-in AI service -------------------------------------------------
let script = []; // one handler per request, in order; the last one repeats
let bodies = [];
let server;

const start = () => ({ type: 'message_start', message: { id: 'msg_t', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', content: [], stop_reason: null, usage: { input_tokens: 9, output_tokens: 0 } } });
const stop = (reason) => [
  ['message_delta', { type: 'message_delta', delta: { stop_reason: reason }, usage: { output_tokens: 4 } }],
  ['message_stop', { type: 'message_stop' }],
];
function sse(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'request-id': 'req_test' });
  for (const [ev, data] of events) res.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`);
  res.end();
}
const REPLY = 'Five days in Saudi Arabia in January is a great call: mild weather.';
const ok = (res) =>
  sse(res, [
    ['message_start', start()],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: REPLY } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ...stop('end_turn'),
  ]);
const overloadedMidStream = (res) =>
  sse(res, [
    ['message_start', start()],
    ['error', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }],
  ]);
const garbledToolCall = (res) =>
  sse(res, [
    ['message_start', start()],
    ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_t', name: 'update_trip', input: {} } }],
    ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{"title": "Saudi", "days": [ }' } }],
    ['content_block_stop', { type: 'content_block_stop', index: 0 }],
    ...stop('tool_use'),
  ]);
const status = (code, type, message) => (res) => {
  res.writeHead(code, { 'content-type': 'application/json', 'x-should-retry': 'false', 'request-id': 'req_test' });
  res.end(JSON.stringify({ type: 'error', error: { type, message } }));
};

let POST;
before(async () => {
  server = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      bodies.push(JSON.parse(b || '{}'));
      const h = script.length > 1 ? script.shift() : script[0];
      h(res);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_API_KEY = 'sk-ant-test-not-a-real-key';
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  // ROOT CAUSE (preview, Dec 16, 2026, from the route's own diagnostic):
  //   "api 404 not_found_error: model: claude-haiku-5-5\n"
  // PLANNER_MODEL was saved in DigitalOcean with a trailing line break.
  // The route is loaded here with exactly that value.
  process.env.PLANNER_MODEL = 'claude-haiku-5-5\n';
  process.env.PLANNER_EFFORT = 'low\n';
  // These transcripts pin one-request replies; the cards-first second
  // turn has its own test (tests/step-guards.test.mjs).
  process.env.PLANNER_CARDS_NUDGE = 'off';
  ({ POST } = await import('../app/api/planner/route.ts'));
});
after(() => server.close());

let ipN = 0;
async function ask(messages, ip = `10.0.0.${++ipN}`) {
  const req = new Request('http://local/api/planner', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-forwarded-for': ip },
    body: JSON.stringify({ messages, trip: null }),
  });
  const res = await POST(req);
  const raw = await res.text();
  const events = raw
    .split('\n\n')
    .map((p) => p.split('\n').find((l) => l.startsWith('data: ')))
    .filter(Boolean)
    .map((l) => JSON.parse(l.slice(6)));
  return { events, text: events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), error: events.find((e) => e.type === 'error') };
}
const run = async (handlers, messages = [{ role: 'user', content: SAUDI }]) => {
  script = handlers;
  bodies = [];
  return ask(messages);
};

// ---- the exact transcript --------------------------------------------------
test('saudi transcript: the reply streams, no error, one request with the message as sent', async () => {
  const r = await run([ok]);
  assert.equal(r.error, undefined);
  assert.equal(r.text, REPLY);
  assert.equal(r.events.at(-1).type, 'done');
  assert.equal(bodies.length, 1);
  assert.equal(bodies[0].model, 'claude-haiku-5-5', 'PLANNER_MODEL with a trailing line break is trimmed (the root cause)');
  assert.deepEqual(bodies[0].output_config, { effort: 'low' });
  assert.deepEqual(bodies[0].messages[0], { role: 'user', content: SAUDI });
  assert.equal(bodies[0].messages[1].role, 'system', 'context note follows the user turn');
  for (const k of ['temperature', 'top_p', 'top_k', 'thinking', 'fallbacks']) assert.ok(!(k in bodies[0]), `${k} not sent to Haiku 5.5`);
});

test('saudi transcript: an overloaded stream is retried once on the server and the reply arrives', async () => {
  const r = await run([overloadedMidStream, ok]);
  assert.equal(r.error, undefined, JSON.stringify(r.error));
  assert.equal(r.text, REPLY);
  assert.equal(bodies.length, 2);
});

test('saudi transcript: a garbled tool call is retried once and the reply arrives', async () => {
  const r = await run([garbledToolCall, ok]);
  assert.equal(r.error, undefined, JSON.stringify(r.error));
  assert.equal(r.text, REPLY);
  assert.equal(bodies.length, 2);
});

test('saudi transcript: still overloaded after the second try → honest "busy", Retry offered, no third call', async () => {
  const r = await run([overloadedMidStream]);
  assert.equal(r.error.category, 'busy');
  assert.equal(r.error.retry, true);
  assert.match(r.error.message, /overloaded/i);
  assert.match(r.error.message, /Retry/);
  assert.equal(bodies.length, 2);
});

test('saudi transcript: each setup failure names its reason; Retry then works', async () => {
  const cases = [
    [status(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), /credit or spend limit/],
    [status(404, 'not_found_error', 'model: claude-haiku-5-5'), /model claude-haiku-5-5 isn't available/],
    [status(403, 'permission_error', 'Your API key does not have permission to use the specified resource.'), /can't use claude-haiku-5-5/],
    [status(401, 'authentication_error', 'invalid x-api-key'), /problem on our side/],
  ];
  for (const [h, re] of cases) {
    const r = await run([h]);
    assert.equal(r.error.category, 'setup', r.error.detail);
    assert.match(r.error.message, re);
    assert.doesNotMatch(r.error.message, /hit a problem/);
    assert.equal(r.error.retry, true);
    assert.equal(bodies.length, 1, 'a setup failure is not retried automatically');
    // Retry: the page sends the same message again.
    const again = await run([ok]);
    assert.equal(again.text, REPLY);
  }
});

test('saudi transcript: a rejected request is a bug of ours, said so; detail carries the API words, never a key', async () => {
  const r = await run([status(400, 'invalid_request_error', 'tools.3.input_schema: bad schema (key sk-ant-abc123-XYZ)')]);
  assert.equal(r.error.category, 'request');
  assert.match(r.error.message, /bug on our side/);
  assert.match(r.error.detail, /^api 400 invalid_request_error: tools\.3\.input_schema/);
  assert.doesNotMatch(r.error.detail, /sk-ant-/);
  assert.equal(r.error.model, 'claude-haiku-5-5');
});

test('a failed message followed by a new one is one turn: merged, one request', async () => {
  const r = await run([ok], [
    { role: 'user', content: SAUDI },
    { role: 'user', content: 'hello?' },
  ]);
  assert.equal(r.text, REPLY);
  assert.equal(bodies[0].messages[0].role, 'user');
  assert.equal(bodies[0].messages[0].content, `${SAUDI}\n\nhello?`);
  assert.equal(bodies[0].messages[1].role, 'system');
});

// ---- the pieces ----------------------------------------------------------
test('plannerModelFrom / plannerEffortFrom: pasted whitespace never reaches the API', async () => {
  const { plannerModelFrom, plannerEffortFrom, DEFAULT_PLANNER_MODEL } = await import('../lib/plannerAgent.ts');
  assert.equal(plannerModelFrom('claude-haiku-5-5\n'), 'claude-haiku-5-5');
  assert.equal(plannerModelFrom('  claude-sonnet-5-5\r\n'), 'claude-sonnet-5-5');
  assert.equal(plannerModelFrom(undefined), DEFAULT_PLANNER_MODEL);
  assert.equal(plannerModelFrom(''), DEFAULT_PLANNER_MODEL);
  assert.equal(plannerModelFrom('"claude-haiku-5-5"'), DEFAULT_PLANNER_MODEL, 'quotes are not a model id');
  assert.equal(plannerEffortFrom('medium\n'), 'medium');
  assert.equal(plannerEffortFrom('HIGH'), 'high');
  assert.equal(plannerEffortFrom('max'), 'low');
  assert.equal(plannerEffortFrom(undefined), 'low');
});

test('classifyPlannerError: categories, retry flags, transient only where a second try can help', async () => {
  const { classifyPlannerError: c } = await import('../lib/plannerErrors.ts');
  const m = 'claude-haiku-5-5';
  const err = (status, type, message) => Object.assign(new Error(message), { status, error: { type: 'error', error: { type, message } } });
  const t = (e) => {
    const f = c(e, m);
    return `${f.category}/${f.transient ? 'T' : '-'}`;
  };
  assert.equal(t(err(429, 'rate_limit_error', 'slow down')), 'busy/T');
  assert.equal(t(err(529, 'overloaded_error', 'Overloaded')), 'busy/T');
  assert.equal(t(err(500, 'api_error', 'Internal')), 'service/T');
  assert.equal(t(Object.assign(new Error('Request timed out.'), { name: 'APIConnectionTimeoutError' })), 'timeout/T');
  assert.equal(t(Object.assign(new Error('Connection error.'), { name: 'APIConnectionError' })), 'network/T');
  assert.equal(t(new Error('Unable to parse tool parameter JSON from model. Please retry')), 'reply/T');
  const parse = c(new Error(`Unable to parse tool parameter JSON from model. Error: SyntaxError: Unexpected token '}', ""days": [ }" is not valid JSON. JSON: {"title": "my secret trip"`), m);
  assert.doesNotMatch(parse.detail, /secret/, 'the model\'s raw tool input (traveler words) stays out of the detail');
  assert.equal(t(err(401, 'authentication_error', 'invalid x-api-key')), 'setup/-');
  assert.equal(t(err(404, 'not_found_error', 'model')), 'setup/-');
  assert.equal(t(err(400, 'invalid_request_error', 'Your credit balance is too low')), 'setup/-');
  assert.equal(t(err(400, 'invalid_request_error', 'prompt is too long')), 'request/-');
  assert.equal(t(err(400, 'invalid_request_error', 'messages.1: bad')), 'request/-');
  assert.equal(t(new TypeError('x is undefined')), 'unknown/-');
  for (const e of [err(529, 'overloaded_error', 'o'), err(401, 'authentication_error', 'k'), new TypeError('x')]) {
    const f = c(e, m);
    assert.equal(f.retry, true, 'Retry is always offered: never a dead end');
    assert.doesNotMatch(f.message, /hit a problem/);
  }
});

test('apiKeyShape: says what is wrong with a pasted key without showing it', async () => {
  const { apiKeyShape } = await import('../lib/plannerErrors.ts');
  assert.equal(apiKeyShape(undefined), 'key: not set');
  assert.equal(apiKeyShape('sk-ant-api03-SECRETxyz'), 'key: prefix sk-ant- ok, no quotes, no whitespace');
  assert.equal(apiKeyShape('"sk-ant-api03-SECRETxyz"\n'), 'key: prefix sk-ant- ok, has quotes, whitespace at ends');
  assert.equal(apiKeyShape('ANTHROPIC_API_KEY=sk-ant-x'), 'key: prefix not sk-ant-, no quotes, no whitespace');
  for (const k of ['sk-ant-api03-SECRETxyz', '"sk-ant-api03-SECRETxyz"']) assert.doesNotMatch(apiKeyShape(k), /SECRET/);
});

test('refundRateLimit gives back the last hit', async () => {
  const { rateLimitOk, refundRateLimit } = await import('../lib/serverStore.ts');
  const k = `t-${Date.now()}`;
  assert.equal(rateLimitOk(k, 1, 60_000), true);
  assert.equal(rateLimitOk(k, 1, 60_000), false);
  refundRateLimit(k);
  assert.equal(rateLimitOk(k, 1, 60_000), true);
});

test('route: refunds a failed reply, heartbeats, caps slow searches, logs the category', () => {
  const r = src('../app/api/planner/route.ts');
  assert.match(r, /if \(!latestTrip\) refund\(\);/);
  assert.match(r, /setInterval\(\(\) => write\(': ping\\n\\n'\), HEARTBEAT_MS\)/);
  assert.match(r, /withDeadline\(cachedSearch\('search_flights', input, \(\) => runSearchFlights\(input\), [^)]*\)[^,]*, TOOL_DEADLINE_MS\)/);
  assert.match(r, /withDeadline\(cachedSearch\('search_hotels', input, \(\) => runSearchHotels\(input\), [^)]*\)[^,]*, TOOL_DEADLINE_MS\)/);
  assert.match(r, /retried \|\| emitted \|\| req\.signal\.aborted \|\| !f\.transient/);
  assert.match(r, /console\.error\('\[planner\] failed', f\.category, f\.detail/);
  assert.doesNotMatch(r, /hit a problem/);
});

test('page: the error box offers Retry, which replaces the failed attempt; links out for setup failures', () => {
  const p = src('../components/planner/Planner.tsx');
  assert.match(p, /function ErrorBox\(/);
  assert.match(p, />\s*Retry\s*</);
  assert.match(p, /send\(asked, m\.id\)/);
  assert.match(p, /messages\.slice\(0, failedAt - 1\)/);
  assert.match(p, /errorKind: typeof ev\.category === 'string' \? ev\.category : 'unknown'/);
  assert.match(p, /href="\/flights">search flights/);
});
