// Modern redesign in the logo palette (owner, Dec 26 2026): white canvas,
// Ink text, Cream warm sections only, Cobalt CTA/links/active, Leaf
// accent/success; Inter only; no terracotta/peach/yellow/indigo/emoji;
// planner split 38/62 with a Chat | Plan switch on phones; no Kōrin on
// the planner; contact info@fujintrip.com; Taxis guide; Food ratings
// from Google Places fetched fresh and never stored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { register } from 'node:module';

register('./tsx-hooks.mjs', import.meta.url);

const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const ROOT = new URL('..', import.meta.url).pathname;

function walk(dir, out = []) {
  for (const f of readdirSync(join(ROOT, dir))) {
    const rel = join(dir, f);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out);
    else if (/\.(css|tsx|ts)$/.test(f)) out.push(rel);
  }
  return out;
}

const TOKENS = {
  '--ink': '#1e2a32',
  '--cobalt': '#34597e',
  '--leaf': '#4d9348',
  '--cream': '#efe6d5',
  '--canvas': '#ffffff',
  '--card': '#ffffff',
  '--danger': '#b3261e',
};

test('token list: the logo palette sits in :root, the canvas is white', () => {
  const css = read('app/globals.css');
  const root = css.match(/:root\{--ink:[^}]*\}/)[0];
  for (const [k, v] of Object.entries(TOKENS)) assert.ok(root.includes(`${k}:${v};`) || root.includes(`${k}:${v}}`), `${k} = ${v}`);
  for (const k of ['--brand:#34597e', '--link:#34597e', '--success:#3b7337', '--warn-bg:#efe6d5']) assert.ok(root.includes(k), k);
  for (const k of ['--fs-xs:12px', '--fs-sm:14px', '--fs-base:16px', '--fs-lg:18px', '--fs-xl:22px', '--fs-2xl:28px']) assert.ok(root.includes(k), `type scale ${k}`);
  assert.match(css, /body\{margin:0;background:#ffffff;/);
});

// Hue check: every colour in the interface code is a neutral, a cobalt /
// blue-grey tint (190°–230°), a leaf tint (85°–145°), or one of the named
// cream and error shades. Terracotta, peach, yellow, indigo, purple and
// pink all fail.
const EXCEPTIONS = new Set(['efe6d5', '5a4a2e', 'd9ccb2', 'e3d6bd', '2e2a22', 'b3261e', 'fdecea', 'f2a49e', '3a1f1d']);
function offPalette(hex) {
  let h = hex.toLowerCase();
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  if (EXCEPTIONS.has(h)) return false;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  if (mx - mn < 0.1) return false;
  let H;
  if (mx === r) H = ((g - b) / (mx - mn)) % 6;
  else if (mx === g) H = (b - r) / (mx - mn) + 2;
  else H = (r - g) / (mx - mn) + 4;
  H = (H * 60 + 360) % 360;
  return !((H >= 190 && H <= 230) || (H >= 85 && H <= 145));
}

test('hex grep: no terracotta, peach, yellow or indigo anywhere in the interface', () => {
  assert.equal(offPalette('c2410c'), true, 'terracotta fails');
  assert.equal(offPalette('fdba74'), true, 'peach fails');
  assert.equal(offPalette('fdf1cf'), true, 'yellow fails');
  assert.equal(offPalette('191e3b'), true, 'indigo fails');
  assert.equal(offPalette('34597e'), false);
  assert.equal(offPalette('4d9348'), false);
  const bad = [];
  for (const f of [...walk('app'), ...walk('components'), ...walk('lib')]) {
    read(f)
      .split('\n')
      .forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        for (const m of line.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
          if (/^\d+$/.test(m[1]) && m[1].length === 3) continue; // "#123" anchors / counts
          if (offPalette(m[1])) bad.push(`${f}:${i + 1} #${m[1]}`);
        }
      });
  }
  assert.deepEqual(bad, []);
});

test('Inter only: no second typeface anywhere', () => {
  assert.equal(existsSync(join(ROOT, 'components/planner/fonts.ts')), false, 'planner Bricolage/JetBrains loader removed');
  const layout = read('app/layout.tsx');
  assert.match(layout, /localFont\(/);
  assert.match(layout, /InterVariable-latin\.woff2/);
  for (const f of [...walk('app'), ...walk('components')]) {
    const code = stripComments(read(f));
    assert.doesNotMatch(code, /Bricolage|JetBrains|Plus Jakarta|Georgia|next\/font\/google/, f);
  }
});

// ★ ☆ (rating stars) are typography, not emoji; everything pictographic fails.
const PICTO = /[\u{1F300}-\u{1FAFF}\u{1F000}-\u{1F2FF}\u2600-\u2604\u2607-\u26FF\u2708\u270D]/u;
test('no emoji in the interface components and pages', () => {
  const bad = [];
  for (const f of [...walk('app'), ...walk('components')]) {
    read(f)
      .split('\n')
      .forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (PICTO.test(line)) bad.push(`${f}:${i + 1}`);
      });
  }
  assert.deepEqual(bad, []);
});

test('planner: split chat 38% / plan 62% on desktop, Chat | Plan on phones, no Kōrin', () => {
  const css = read('components/planner/Planner.module.css');
  assert.match(css, /grid-template-columns: minmax\(0, 38fr\) minmax\(0, 62fr\)/);
  assert.match(css, /@media \(min-width: 1024px\)/);
  const tsx = read('components/planner/Planner.tsx');
  assert.match(tsx, /data-testid="planner-pane-tabs"/);
  assert.match(tsx, /role="tab"[\s\S]{0,220}?>\s*Chat\s*</);
  assert.match(tsx, /data-testid="planner-plan-pane"/);
  assert.match(tsx, /matchMedia\('\(min-width: 1024px\)'\)/);
  const welcome = read('components/planner/Welcome.tsx');
  assert.doesNotMatch(welcome, /fujin-wind-god|K[oō]rin<|Ogata/);
  assert.match(welcome, /<FieldPhoto id="packages"/);
  for (const f of ['components/FujinChat.tsx', 'components/FujinChat2.tsx']) assert.doesNotMatch(read(f), /fujin-wind-god|src=\{FUJIN_IMG\}/, f);
});

test('planner book links: Book it now / Search deals with the partner underneath, new tab', () => {
  const src = read('components/planner/ChoiceFlow.tsx');
  assert.match(src, /link\.exact \? 'Book it now' : 'Search deals'/);
  assert.match(src, /`on \$\{link\.provider\} · you book and pay there`/);
  assert.match(src, /target="_blank"/);
});

test('contact is info@fujintrip.com; footer wording kept', () => {
  for (const f of ['app/contact/page.tsx', 'app/faq/page.tsx', 'app/privacy/page.tsx', 'components/site/SiteFooter.tsx']) {
    const src = read(f);
    assert.ok(src.includes('info@fujintrip.com'), f);
    assert.ok(!src.includes('fujintrip@gmail.com'), f);
  }
  assert.ok(read('components/site/SiteFooter.tsx').includes('Fujin may earn a commission on some partner links; it costs you nothing extra.'));
});

test('Taxis has its guide section (emblem, no invented scene)', async () => {
  const { FIELD_GUIDES } = await import('../lib/fieldGuides.ts');
  const g = FIELD_GUIDES.taxis;
  assert.ok(g, 'taxis guide');
  assert.equal(g.scene, null);
  assert.ok(g.faqs.length >= 3 && g.tips.length >= 3);
  const { CATEGORY_LANDING } = await import('../lib/categoryLanding.ts');
  assert.equal(CATEGORY_LANDING.taxis.guide, 'taxis');
  assert.match(read('components/CategoryLanding.tsx'), /cfg\.guide \?\? cfg\.field/);
});

test('Food: Google Places ratings fetched fresh, never stored, never invented', async () => {
  const gp = await import('../lib/googlePlaces.ts');
  assert.equal(gp.cleanCityQuery('Rome'), 'Rome');
  assert.equal(gp.cleanCityQuery('  São   Paulo '), 'São Paulo');
  assert.equal(gp.cleanCityQuery('a'), null);
  assert.equal(gp.cleanCityQuery('<script>'), null);
  const parsed = gp.parseTopRestaurants({
    places: [
      { id: 'a', displayName: { text: 'Trattoria A' }, rating: 4.6, userRatingCount: 1200, googleMapsUri: 'https://maps.google.com/?cid=1', formattedAddress: 'Via 1, Rome' },
      { id: 'b', displayName: { text: 'No rating' } },
      { id: 'c', displayName: { text: 'Zero reviews' }, rating: 4.9, userRatingCount: 0 },
    ],
  });
  assert.deepEqual(parsed.map((p) => p.name), ['Trattoria A'], 'unrated places are left out, never given a rating');
  assert.equal(parsed[0].address, 'Via 1, Rome');

  const old = process.env.GOOGLE_PLACES_API_KEY;
  delete process.env.GOOGLE_PLACES_API_KEY;
  const off = await gp.fetchTopRestaurants('Rome', async () => assert.fail('no key → no call'));
  assert.equal(off.configured, false);
  process.env.GOOGLE_PLACES_API_KEY = 'test-key';
  gp.__resetGooglePlacesQuota();
  let seen;
  const on = await gp.fetchTopRestaurants('Rome', async (url, init) => {
    seen = init;
    return new Response(JSON.stringify({ places: [{ id: 'x', displayName: { text: 'Roma Uno' }, rating: 4.4, userRatingCount: 88, googleMapsUri: 'https://maps.google.com/?cid=9' }] }), { status: 200 });
  });
  if (old === undefined) delete process.env.GOOGLE_PLACES_API_KEY;
  else process.env.GOOGLE_PLACES_API_KEY = old;
  assert.equal(seen.cache, 'no-store');
  assert.match(JSON.parse(seen.body).textQuery, /^restaurants in Rome$/);
  assert.equal(on.places[0].name, 'Roma Uno');
  assert.ok(on.checkedAt);

  const route = read('app/api/food-places/route.ts');
  assert.match(route, /no-store/);
  assert.match(route, /force-dynamic/);
  const ui = read('components/food/FoodRatings.tsx');
  assert.doesNotMatch(stripComments(ui), /localStorage|sessionStorage/, 'ratings never stored on the device');
  assert.match(ui, /cache: 'no-store'/);
  assert.match(ui, /Ratings from Google · live, checked/);
  assert.match(read('app/food/page.tsx'), /googlePlacesConfigured\(\) && <FoodRatings \/>/);
});

test('maps in the logo palette', () => {
  assert.match(read('components/planner/dayColors.ts'), /'#34597e', '#4d9348', '#1e2a32'/);
  assert.match(read('app/globals.css'), /\.leaflet-tile-pane\{filter:grayscale\(1\)/);
  assert.match(read('components/planner/PlannerMap.tsx'), /icon\(i \+ 1, '#34597e'/);
});
