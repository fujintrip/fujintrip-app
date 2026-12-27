// Brand rename (owner, Dec 25 2026): the traveller sees "Fujin", never
// "FujinTrip". The domain, email, affiliate IDs, routes, env vars and
// outbound User-Agent strings keep their spelling.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/brand-rename.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { BRAND, BRAND_URL, OPERATED_BY, brandTitle, siteJsonLd } from '../lib/brand.ts';
import { planToPdf, planToHtml } from '../lib/planDownload.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';
import { CATEGORY_LANDING } from '../lib/categoryLanding.ts';

const root = new URL('..', import.meta.url).pathname;
const src = (p) => readFileSync(join(root, p), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else if (/\.(tsx?|js|mjs|css|json)$/.test(name)) out.push(rel);
  }
  return out;
}

// The only places "FujinTrip" may remain in shipped code, each with why.
const ALLOWED = [
  /User-Agent|const UA =|NOMINATIM_USER_AGENT/, // outbound identity to Wikipedia/OSM/Nominatim, never shown
  /MCP_SERVER_NAME = 'FujinTrip'/, // MCP protocol server id that connected AI clients already know
  /Booked with FujinTrip/, // migrates trips saved before the rename
  /keep their FujinTrip spelling/, // lib/brand.ts comment
  /FUJINTRIP85682564936/, // Bounce tracked link ID
];

test('no "FujinTrip" left in app, components, lib or public outside the allowed list', () => {
  const left = [];
  for (const f of ['app', 'components', 'lib', 'public'].flatMap((d) => walk(d))) {
    src(f).split('\n').forEach((line, i) => {
      if (/FujinTrip|FUJINTRIP/.test(line) && !ALLOWED.some((re) => re.test(line))) left.push(`${f}:${i + 1}: ${line.trim().slice(0, 120)}`);
    });
  }
  assert.deepEqual(left, []);
});

test('header and footer wordmarks read Fujin; footer names the operator', () => {
  const top = src('components/site/SiteTop.tsx');
  const foot = src('components/site/SiteFooter.tsx');
  const app = src('components/FujinApp.tsx');
  for (const s of [top, foot]) {
    assert.match(s, /aria-label="Fujin home"/);
    assert.ok(!/Fujin<(b|span)>Trip/.test(s), 'no split Fujin|Trip wordmark');
  }
  assert.ok(!/Fujin<span>Trip<\/span>/.test(app), 'planner header wordmark is Fujin');
  assert.match(foot, /Fujin is operated by Car Source LLC\./);
  assert.match(src('app/privacy/page.tsx'), /Fujin is operated by Car Source LLC\./);
  assert.equal(OPERATED_BY, 'Fujin is operated by Car Source LLC.');
});

test('every page title follows "Fujin — {page}"', () => {
  assert.equal(brandTitle('Contact'), 'Fujin — Contact');
  const titles = [];
  for (const f of walk('app').filter((f) => /page\.tsx$/.test(f))) {
    for (const m of src(f).matchAll(/\btitle: (['"`])((?:(?!\1).)*)\1/g)) titles.push([f, m[2]]);
  }
  titles.push(['app/layout.tsx', src('app/layout.tsx').match(/title: '([^']+)'/)[1]]);
  for (const c of Object.values(CATEGORY_LANDING)) titles.push(['categoryLanding', c.metaTitle]);
  assert.ok(titles.length >= 25, `found ${titles.length} titles`);
  for (const [f, t] of titles) assert.ok(t.startsWith('Fujin — '), `${f}: ${t}`);
  assert.match(src('lib/routePages.ts'), /title: `Fujin — \$\{from\} to \$\{to\}/);
});

test('structured data: name Fujin, url fujintrip.com; canonical host unchanged', () => {
  const data = JSON.parse(siteJsonLd());
  assert.deepEqual(data.map((d) => [d['@type'], d.name, d.url]), [['Organization', 'Fujin', 'https://fujintrip.com'], ['WebSite', 'Fujin', 'https://fujintrip.com']]);
  assert.equal(BRAND, 'Fujin');
  assert.equal(BRAND_URL, 'https://fujintrip.com');
  assert.match(src('lib/routePages.ts'), /SITE_URL = 'https:\/\/fujintrip\.com'/);
  assert.match(src('app/page.tsx'), /siteJsonLd\(\)/);
  assert.match(src('app/layout.tsx'), /siteName: 'Fujin'/);
});

test('"Fujin AI" stays the assistant name; the slogan stays', () => {
  assert.match(src('components/planner/Welcome.tsx') + src('app/chat/page.tsx'), /Fujin AI/);
  assert.match(src('components/site/SiteFooter.tsx'), /Travel globally, act locally\./);
});

test('plan PDF and HTML export say Fujin, never FujinTrip', () => {
  const plan = sanitizeTrip({
    title: 'Rome', summary: 'A short trip.', origin: 'Boston', startDate: '2027-05-03', endDate: '2027-05-05', adults: 1, children: 0, budget: 'mid', pace: 'moderate',
    stops: [{ city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, nights: 2, stayArea: 'Monti' }],
    days: [1, 2].map((day) => ({ day, city: 'Rome', title: `Day ${day}`, summary: '', activities: [] })),
    tiers: [], food: [], tips: [], chosen: [],
  });
  const pdf = Buffer.from(planToPdf(plan, {}, { generatedAt: new Date('2026-12-25T00:00:00Z') })).toString('latin1');
  assert.match(pdf, /Planned with Fujin/);
  assert.ok(!/FujinTrip/.test(pdf));
  const html = planToHtml(plan, { generatedAt: new Date('2026-12-25T00:00:00Z') });
  assert.match(html, /<title>Fujin — Rome<\/title>/);
  assert.match(html, /Planned with Fujin on/);
  assert.ok(!/FujinTrip/.test(html));
});

test('domain, contact email and affiliate IDs are untouched by the rename', () => {
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.match(src('app/contact/page.tsx'), /info@fujintrip\.com/);
  assert.match(src('lib/partnerCatalog.ts'), /go\.bounce\.com\/FUJINTRIP85682564936/);
  assert.match(src('lib/bookLinks.ts'), /fujintrip/);
});

test('Clerk sign-in/up screens name Fujin, not the dashboard app name', () => {
  const gate = src('components/AccountGate.tsx');
  assert.match(gate, /localization=\{CLERK_BRAND_TEXT\}/);
  assert.match(gate, /title: 'Sign in to Fujin'/);
  assert.match(gate, /title: 'Create your Fujin account'/);
  for (const [f, t] of [['app/sign-in/[[...sign-in]]/page.tsx', 'Fujin — Sign in'], ['app/sign-up/[[...sign-up]]/page.tsx', 'Fujin — Create an account']]) assert.ok(src(f).includes(`title: '${t}'`), f);
  // /search builds its title per search now (review #21, Dec 27 2026); the
  // general title still names Fujin.
  assert.ok(src('lib/pageTitles.ts').includes("SEARCH_TITLE = 'Fujin — Search travel: flights, stays, cars and more'"));
});
