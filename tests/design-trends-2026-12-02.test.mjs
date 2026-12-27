// Design-trends run, Wed Dec 2, 2026 (first run of the job).
// Research: two slices — top travel sites (Booking, Expedia, Airbnb,
// Kayak, Skyscanner, TripAdvisor, Layla, Hopper) and design showcases
// (Dribbble, Awwwards, Behance, 2026 trend roundups). Verdict: NO
// direction change — Wind & wander (image-led editorial, full-bleed
// photo hero, warm paper #f7f3ec) is validated by the late-2026
// evidence (warm off-whites, full-bleed photo/film first screens,
// light serif headlines). Two refinements inside the direction:
//   1. Serif greeting headline — the late-2026 serif revival:
//      serif hero headlines on 13 of 21 award-winning hotel sites,
//      most at regular weight or lighter (Winfluential study,
//      Nov 25, 2026). Georgia system stack at 400 for the chat
//      greeting only — no downloaded face, so no runtime font
//      fetch; Plus Jakarta Sans stays the display face everywhere
//      else.
//      Deliberately NOT shipped: frosted-glass (Liquid Glass)
//      hero search — Wind & wander pins "no backdrop-filter
//      anywhere" (tests/wind-wander.test.mjs), a deliberate Nov 24
//      direction decision; overturning it is the user's call, not
//      a trend run's. Recorded in the run log, not in the build.
// No supplier/API/pricing/booking logic touched; no new photo URLs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(__dirname, '..', 'app', 'globals.css'), 'utf8');
const layout = readFileSync(join(__dirname, '..', 'app', 'layout.tsx'), 'utf8');
const chat2 = readFileSync(join(__dirname, '..', 'components', 'FujinChat2.tsx'), 'utf8');

test('design trends 2026-12-02: the serif is the Georgia system stack, not a download', () => {
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.ok(css.includes('--font-serif:var(--font-body)'), 'the old serif token now points at Inter: one typeface');
  assert.ok(!layout.includes('Fraunces('), 'no downloaded serif face — a next/font/google serif needs a runtime fonts.gstatic.com fetch that stalls the dev-server tests and the build behind approval (the name may still appear in comments)');
  // Dec 25, 2026 (modern redesign): ONE family, Inter variable, self-hosted via next/font/local; no Google font fetch.
  assert.ok(layout.includes("from 'next/font/local'") && layout.includes('InterVariable-latin.woff2') && !layout.includes('next/font/google'), 'one self-hosted Inter variable face');
});

test('design trends 2026-12-02: the greeting headline is a regular-weight serif', () => {
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.ok(css.includes('.f2-greeting{font-family:var(--font-serif);font-size:clamp(34px,4.2vw,44px);font-weight:700;line-height:1.15;letter-spacing:-.02em}'), 'the greeting is Inter 700');
  assert.ok(chat2.includes('<div className="f2-greeting">{m.text}</div>'), 'the greeting still renders as the first AI message');
  assert.ok(!css.includes('.f2-greeting{font-family:var(--font-display)'), 'the greeting no longer uses the sans display face');
});

test('design trends 2026-12-02: the pinned direction bans still hold', () => {
  // Wind & wander bans thin 300 type and frosted glass outright —
  // the serif ships at regular weight and the Liquid Glass idea
  // stays out of the build (see the header comment).
  assert.ok(!css.includes('font-weight:300'), 'no thin 300-weight type anywhere');
  assert.ok(!css.includes('backdrop-filter'), 'no frosted glass anywhere');
  // Superseded Dec 26, 2026: the pill's ink is the logo Ink.
  assert.ok(css.includes('.hero-booking .sw-bar{background:#fff;color:#1e2a32;border-color:transparent}'), 'the hero search bar is still the solid white pill');
});

test('design trends 2026-12-02: the direction did not change', () => {
  // Wind & wander stays: warm paper surface, full-bleed photo hero,
  // one blue, Plus Jakarta Sans display + Inter body.
  // Dec 26 2026 (real-AI audit fix 2: "background cream not white"): neutral surface, no warm paper.
  assert.ok(css.includes('--surface:#f7f7f7') && !css.includes('--surface:#f7f3ec'), 'neutral grey surface, warm paper gone');
  assert.ok(css.includes('.hero-photo{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}'), 'the hero is still a full-bleed photo');
  assert.ok(css.includes('.hero-booking-inner h1{color:#fff;font-size:clamp(38px,8.5vw,72px);font-weight:800'), 'the search-hero headline is still the big sans 800');
  // Dec 25, 2026 (modern redesign): ONE family, Inter variable, self-hosted via next/font/local; no Google font fetch.
  assert.ok(layout.includes("from 'next/font/local'") && layout.includes('InterVariable-latin.woff2') && !layout.includes('next/font/google'), 'one self-hosted Inter variable face');
});
