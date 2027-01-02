import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { LOGO, HEAD, FAVICONS } from '../lib/brandArt.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const sha = (p) => createHash('sha256').update(readFileSync(new URL(p, import.meta.url))).digest('hex');

test('favicon.ico: a real multi-size icon in app/, so Next serves /favicon.ico with 200', () => {
  const p = new URL('../app/favicon.ico', import.meta.url);
  assert.ok(existsSync(p));
  const d = readFileSync(p);
  assert.equal(d.readUInt16LE(0), 0, 'ICO reserved word');
  assert.equal(d.readUInt16LE(2), 1, 'type 1 = icon');
  const n = d.readUInt16LE(4);
  assert.ok(n >= 4, `${n} sizes`);
  const sizes = Array.from({ length: n }, (_, i) => d[6 + i * 16] || 256);
  for (const s of [16, 32, 48, 64]) assert.ok(sizes.includes(s), `${s}px inside`);
  // The middleware never runs for .ico files.
  assert.match(src('../middleware.ts'), /\|ico\|/);
});

test('declared icons 16/32/64/180/256/512 are the clean no-text circle', () => {
  assert.deepEqual(FAVICONS.map((f) => f.w), [16, 32, 64, 180, 256, 512]);
  for (const [app, brand] of [['icon1.png', 'favicon-16.png'], ['icon2.png', 'favicon-32.png'], ['icon3.png', 'favicon-64.png'], ['icon.png', 'favicon-256.png'], ['icon4.png', 'favicon-512.png']]) {
    assert.equal(sha(`../app/${app}`), sha(`../public/brand/${brand}`), app);
  }
  assert.ok(existsSync(new URL('../app/apple-icon.png', import.meta.url)));
});

test('logo paths: FUJIN-text logo in header, footer, sign-in and PDF; clean circle for the avatar', () => {
  for (const v of Object.values(LOGO).filter((x) => typeof x === 'string' && x.startsWith('/'))) assert.match(v, /^\/brand\/logo-\d+\.(webp|avif|png|jpg)$/);
  for (const v of [HEAD.webp, HEAD.webp2x, HEAD.avif, HEAD.avif2x]) assert.match(v, /^\/brand\/head-\d+\./);
  assert.match(src('../components/site/SiteTop.tsx'), /<BrandLogo /);
  assert.match(src('../components/site/SiteFooter.tsx'), /<BrandLogo /);
  assert.match(src('../components/auth/AuthPanel.tsx'), /<BrandLogo /);
  assert.match(src('../components/planner/Planner.tsx'), /<BrandHead /);
  assert.match(src('../app/api/trips/[id]/download/route.ts'), /'brand', 'logo-480\.jpg'/);
});

test('palette: logo tokens in globals; no navy/slate left in the sign-in styles or package cards', () => {
  const g = src('../app/globals.css');
  for (const t of ['--ink:#1e2a32', '--cobalt:#34597e', '--leaf:#4d9348']) assert.ok(g.includes(t), t);
  assert.match(g, /#efe6d5/i);
  assert.match(g, /\.leaflet-container \.leaflet-control-attribution a\{color:var\(--cobalt\)\}/);
  const auth = src('../components/auth/Auth.module.css').split('\n').filter((l) => !l.includes("data-theme='dark'")).join('\n');
  for (const old of ['#0d1b3a', '#24324f', '#4a5672', '#6b7690', '#0057ad', '#d4dbe7', '#f5f9ff', '#e8f1fc']) assert.doesNotMatch(auth, new RegExp(old, 'i'), old);
  assert.doesNotMatch(src('../components/home/PartnerPackages.module.css'), /#2c3550/i);
  // No slate, indigo, terracotta, peach or yellow utility colours anywhere in the light styles.
  for (const bad of ['#0f172a', '#1e293b', '#334155', '#475569', '#64748b', '#4f46e5', '#6366f1', '#e07a5f', '#c2410c', '#facc15', '#fbbf24']) assert.doesNotMatch(g, new RegExp(bad, 'i'), bad);
});
