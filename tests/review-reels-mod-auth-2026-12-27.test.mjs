// Handoff risk, Dec 27 2026: /api/reels/review (the moderation queue and
// its approve/reject actions) was open to anyone when REELS_MOD_TOKEN was
// unset. It now fails closed on a deployed (production) build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reelsModAuth } from '../lib/reelsModAuth.ts';

test('no token on a deployed build: closed, whatever is sent', () => {
  assert.equal(reelsModAuth(null, undefined, 'production'), 'closed');
  assert.equal(reelsModAuth('', '  ', 'production'), 'closed');
  assert.equal(reelsModAuth('anything', '', 'production'), 'closed');
});

test('no token in local development: open, labelled not_configured', () => {
  assert.equal(reelsModAuth(null, undefined, 'development'), 'not_configured');
  assert.equal(reelsModAuth(null, undefined, undefined), 'not_configured');
});

test('token set: only the exact token passes', () => {
  assert.equal(reelsModAuth('s3cret-team', 's3cret-team', 'production'), 'ok');
  assert.equal(reelsModAuth(' s3cret-team ', 's3cret-team', 'production'), 'ok');
  assert.equal(reelsModAuth('s3cret-tean', 's3cret-team', 'production'), 'denied');
  assert.equal(reelsModAuth('s3cret', 's3cret-team', 'production'), 'denied');
  assert.equal(reelsModAuth(null, 's3cret-team', 'development'), 'denied');
});

test('the route gates GET and POST through reelsModAuth, and the page sends the token on load', () => {
  const route = readFileSync(new URL('../app/api/reels/review/route.ts', import.meta.url), 'utf8');
  assert.ok(route.includes('export async function GET(req: NextRequest)'), 'GET reads the request');
  assert.equal((route.match(/const blocked = gate\(req\);/g) ?? []).length, 2, 'both GET and POST are gated');
  assert.ok(!route.includes('if (token) {'), 'the old open-when-unset branch is gone');
  const page = readFileSync(new URL('../app/reels/review/page.tsx', import.meta.url), 'utf8');
  assert.ok(page.includes("fetch('/api/reels/review', { headers: token ? { 'x-reels-mod-token': token } : {} })"));
});

test('a closed queue answers 403 with JSON, not 503 (DigitalOcean replaces a 503 body with its outage page)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../app/api/reels/review/route.ts', import.meta.url), 'utf8');
  assert.ok(src.includes("auth: 'not_configured' }, { status: 403 })"));
  assert.ok(!/status: 503/.test(src));
});
