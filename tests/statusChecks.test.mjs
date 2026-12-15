// /status live checks (Dec 14, 2026): honest states from real answers,
// with fake fetch responses — no keys or network needed.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/statusChecks.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkClerk, checkLiteApi, checkPlaces, checkYouTube } from '../lib/statusChecks.ts';
import { liteApiEnv } from '../lib/liteapi.ts';

function withEnv(vars, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}
const reply = (status, body = {}) => async () => new Response(JSON.stringify(body), { status });
const boom = async () => {
  throw new Error('network');
};

test('LiteAPI: missing, sandbox key works (test), production works (ok), rejected key (error)', async () => {
  await withEnv({ LITEAPI_API_KEY: undefined }, async () => assert.equal((await checkLiteApi(reply(200), null)).state, 'missing'));
  await withEnv({ LITEAPI_API_KEY: 'san_x' }, async () => {
    let sent;
    const r = await checkLiteApi(async (url, init) => ((sent = init.headers['X-API-Key']), new Response('{}')), 'sandbox');
    assert.equal(r.state, 'test');
    assert.match(r.detail, /SANDBOX/);
    assert.equal(sent, 'san_x');
    assert.equal((await checkLiteApi(reply(200), 'production')).state, 'ok');
    assert.equal((await checkLiteApi(reply(401), 'sandbox')).state, 'error');
    assert.equal((await checkLiteApi(boom, 'sandbox')).state, 'error');
  });
});

test('liteApiEnv: Nuitée "san" sandbox keys are never labeled production', () =>
  withEnv({ LITEAPI_API_KEY: 'san_abc123', LITEAPI_ENV: 'production' }, () => {
    assert.equal(liteApiEnv(), 'sandbox');
    return withEnv({ LITEAPI_ENV: undefined }, () => assert.equal(liteApiEnv(), 'sandbox'));
  }));

test('YouTube and Places: works → ok; Google error reasons are explained', async () => {
  await withEnv({ YOUTUBE_API_KEY: 'k', GOOGLE_PLACES_API_KEY: 'k' }, async () => {
    assert.equal((await checkYouTube(reply(200, { items: [] }))).state, 'ok');
    assert.equal((await checkPlaces(reply(200, { places: [] }))).state, 'ok');
    const referrer = reply(403, { error: { status: 'PERMISSION_DENIED', details: [{ reason: 'API_KEY_HTTP_REFERRER_BLOCKED' }] } });
    assert.match((await checkPlaces(referrer)).detail, /referrer/);
    const disabled = reply(403, { error: { errors: [{ reason: 'accessNotConfigured' }] } });
    assert.match((await checkYouTube(disabled)).detail, /not enabled/);
    assert.equal((await checkYouTube(boom)).state, 'error');
  });
  await withEnv({ YOUTUBE_API_KEY: undefined, GOOGLE_PLACES_API_KEY: undefined }, async () => {
    assert.equal((await checkYouTube(reply(200))).state, 'missing');
    assert.equal((await checkPlaces(reply(200))).state, 'missing');
  });
});

test('Clerk: both keys needed, modes must match, live works → ok, test keys → test', async () => {
  const pk = 'pk_live_' + 'x'.repeat(30);
  const sk = 'sk_live_' + 'y'.repeat(30);
  await withEnv({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: undefined, CLERK_SECRET_KEY: undefined }, async () =>
    assert.equal((await checkClerk(reply(200))).state, 'missing')
  );
  await withEnv({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: pk, CLERK_SECRET_KEY: undefined }, async () =>
    assert.match((await checkClerk(reply(200))).detail, /both are needed/)
  );
  await withEnv({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: pk, CLERK_SECRET_KEY: 'sk_test_' + 'y'.repeat(30) }, async () =>
    assert.match((await checkClerk(reply(200))).detail, /different instances/)
  );
  await withEnv({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: pk, CLERK_SECRET_KEY: sk }, async () => {
    let auth;
    const r = await checkClerk(async (url, init) => ((auth = init.headers.Authorization), new Response('[]')));
    assert.equal(r.state, 'ok');
    assert.equal(auth, `Bearer ${sk}`);
    assert.equal((await checkClerk(reply(401))).state, 'error');
  });
  await withEnv({ NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test_' + 'x'.repeat(30), CLERK_SECRET_KEY: 'sk_test_' + 'y'.repeat(30) }, async () =>
    assert.equal((await checkClerk(reply(200))).state, 'test')
  );
});
