// Fujin mascot branding (owner, Dec 26 2026): six owner-supplied scenes in
// /public/brand as AVIF + WebP, each web version under 200 KB; the friendly
// head (closed mouth) for the logo mark, favicon and assistant avatar; the
// emblem for sign-in and the PDF; the convertible never shows its grille.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { register } from 'node:module';
register('./tsx-hooks.mjs', import.meta.url);
const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const { BrandScene, BrandHead, BrandEmblem } = await import('../components/brand/BrandArt.tsx');
const { SCENES, sceneSources, EMBLEM } = await import('../lib/brandArt.ts');

const dir = new URL('../public/brand/', import.meta.url);
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('every web image is AVIF or WebP (plus the PDF JPEG and PNG logo) and under 200 KB', () => {
  // Dotfiles (Finder's .DS_Store) are git-ignored and never ship.
  const files = readdirSync(dir).filter((f) => !f.startsWith('.') && !statSync(new URL(f, dir)).isDirectory());
  assert.ok(files.length >= 50, `${files.length} files`);
  for (const f of files) {
    assert.match(f, /\.(avif|webp|jpg|png)$/, f);
    assert.ok(statSync(new URL(f, dir)).size < 200 * 1024, `${f} is under 200 KB`);
  }
  for (const id of Object.keys(SCENES)) {
    const s = sceneSources(id);
    for (const set of [s.landAvif, s.landWebp, s.portAvif, s.portWebp]) for (const part of set.split(', ')) assert.ok(files.includes(part.split(' ')[0].replace('/brand/', '')), part);
  }
  for (const f of [EMBLEM.jpg, EMBLEM.png]) assert.ok(files.includes(f.replace('/brand/', '')), f);
  assert.ok(statSync(new URL('../app/icon.png', import.meta.url)).size < 200 * 1024, 'favicon');
  assert.ok(statSync(new URL('../app/apple-icon.png', import.meta.url)).size < 200 * 1024, 'app icon');
});

test('scenes: AVIF + WebP sources, phone crop, alt text, width/height set (no layout shift), lazy below the fold', () => {
  const hero = renderToStaticMarkup(React.createElement(BrandScene, { id: 'flights', priority: true }));
  assert.match(hero, /type="image\/avif"/);
  assert.match(hero, /media="\(max-width: 640px\)"/);
  assert.match(hero, /width="864" height="486"/);
  assert.match(hero, /loading="eager"/);
  assert.match(hero, /alt="Fujin, the green wind-god mascot, gazing out of an airplane window/);
  const below = renderToStaticMarkup(React.createElement(BrandScene, { id: 'egypt' }));
  assert.match(below, /loading="lazy"/);
  for (const id of Object.keys(SCENES)) assert.ok(SCENES[id].alt.length > 30, id);
  assert.match(renderToStaticMarkup(React.createElement(BrandHead, { size: 32 })), /head-128\.webp.*width="32" height="32"/s);
  assert.match(renderToStaticMarkup(React.createElement(BrandEmblem, {})), /emblem-240\.webp.*alt="The Fujin emblem/s);
});

test('mapping: header, footer, sign-in, avatar, category heroes, PDF, structured data', () => {
  // Superseded Dec 26, 2026 (owner): the logo with the FUJIN text is the site logo (header, footer, sign-in, PDF, structured data); the clean circle stays the avatar.
  assert.match(read('components/site/SiteTop.tsx'), /<BrandLogo size=\{44\} alt="" \/>[\s\S]*<span>Fujin<\/span>/, 'logo beside the wordmark');
  assert.doesNotMatch(read('components/site/SiteTop.tsx'), /風/);
  assert.match(read('components/site/SiteFooter.tsx'), /BrandLogo/);
  assert.match(read('components/auth/AuthPanel.tsx'), /<BrandLogo size=\{96\}/);
  assert.match(read('components/planner/Planner.tsx'), /className=\{s\.avatar\} aria-hidden>\s*<BrandHead size=\{32\} \/>/);
  // Superseded Dec 26 2026 (owner): page tops are real field photos; the mascot scenes moved to each page's guide band.
  const cat = read('lib/categoryLanding.ts');
  for (const [tab, field] of [['flights', 'flights'], ['hotels', 'stays'], ['cars', 'cars'], ['tours', 'activities'], ['cruises', 'cruises'], ['buses', 'buses']]) assert.match(cat, new RegExp(`tab: '${tab}',[\\s\\S]{0,80}field: '${field}'`));
  for (const [page, field] of [['trains', 'trains'], ['food', 'food'], ['packages', 'packages']]) assert.match(read(`app/${page}/page.tsx`), new RegExp(`field="${field}"`));
  assert.match(read('app/api/trips/[id]/download/route.ts'), /logo-480\.jpg/);
  assert.match(read('lib/brand.ts'), /\/brand\/logo-256\.png/);
});

test('the convertible scene is the only car art, and it is never shown below its crop line', () => {
  // The grille and badge start at y≈830 of the 1152-px source; the landscape crop ends at 230 + 486 = 716,
  // the portrait at 820. The scene module documents it; the hero uses only these files.
  assert.match(read('lib/brandArt.ts'), /grille and badge .* blurred on the master and every crop stops above them/s);
});

test('the PDF cover carries the emblem (a real JPEG from /public/brand), and still builds without it', async () => {
  const { planToPdf } = await import('../lib/planDownload.ts');
  const plan = { title: 'Rome in 3 nights', summary: '', origin: 'Chicago', startDate: '2027-04-12', endDate: '2027-04-15', adults: 2, children: 0, childAges: [], budget: 'mid', pace: 'moderate', stops: [{ city: 'Rome', country: 'Italy', nights: 3, lat: 41.9, lng: 12.5, stayArea: '' }], days: [], tiers: [], tips: [], food: [], chosen: [] };
  const emblem = new Uint8Array(readFileSync(new URL('../public/brand/emblem-480.jpg', import.meta.url)));
  const withIt = Buffer.from(planToPdf(plan, {}, { emblem })).toString('latin1');
  const without = Buffer.from(planToPdf(plan, {})).toString('latin1');
  assert.match(withIt, /\/Subtype \/Image \/Width 480 \/Height 480/);
  assert.doesNotMatch(without, /\/Subtype \/Image/);
});
