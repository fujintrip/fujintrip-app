// Review #15 (Dec 27, 2026): on the preview, the sign-in panel said
// "Sign-in works on fujintrip.com" while My Trips said "sign-in isn't
// set up yet". Both now take their words from unavailableCopy.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/review-signin-wording-2026-12-27.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unavailableCopy } from '../lib/authPanel.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('one wording for each reason', () => {
  assert.equal(unavailableCopy({ kind: 'wrong-host', domain: 'fujintrip.com' }).title, 'Sign-in works on fujintrip.com');
  assert.match(unavailableCopy({ kind: 'wrong-host', domain: 'fujintrip.com' }).text, /test copy of Fujin/);
  assert.equal(unavailableCopy({ kind: 'off' }).title, 'Sign-in isn’t available yet');
});

test('My Trips and the sign-in panel both use it', () => {
  const app = src('../components/FujinApp.tsx');
  assert.match(app, /unavailableCopy\(signInUnavailable\)\.title/);
  assert.doesNotMatch(app, /sign-in isn&apos;t set up yet/);
  assert.match(src('../components/auth/AuthPanel.tsx'), /unavailableCopy\(status\)\.title/);
});
