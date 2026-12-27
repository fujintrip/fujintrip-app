// Field photos + guide bands (owner, Dec 26 2026): page tops are real
// photos of the field, the owner's mascot scenes sit in each page's guide
// band with accurate alt text, the Kōrin leftover is off the home page
// and footer, and the logo palette is in the tokens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { register } from 'node:module';
register('./tsx-hooks.mjs', import.meta.url);
const React = (await import('react')).default;
const { renderToStaticMarkup } = await import('react-dom/server');
const { FIELD_PHOTOS, fieldSources } = await import('../lib/fieldPhotos.ts');
const { FIELD_GUIDES } = await import('../lib/fieldGuides.ts');
const { SCENES } = await import('../lib/brandArt.ts');
const { FieldPhoto } = await import('../components/brand/FieldPhoto.tsx');
const { default: FieldGuide, faqJsonLd } = await import('../components/brand/FieldGuide.tsx');
const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

const FIELDS = ['flights', 'stays', 'cars', 'trains', 'buses', 'activities', 'food', 'packages', 'cruises'];

test('every field has a real, credited, light photo', () => {
  for (const id of FIELDS) {
    const p = FIELD_PHOTOS[id];
    assert.ok(p, id);
    assert.match(p.sourceUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, id);
    assert.ok(p.author && p.license, id);
    for (const f of Object.values(fieldSources(p))) {
      const path = new URL(`../public${f}`, import.meta.url);
      assert.ok(existsSync(path), f);
      if (f.endsWith('.avif')) assert.ok(statSync(path).size < 200 * 1024, `${f} under 200 KB`);
    }
  }
});

test('alt text says what the photo shows: buses are buses, food is a dish', () => {
  assert.match(FIELD_PHOTOS.buses.alt, /bus/i);
  assert.doesNotMatch(FIELD_PHOTOS.buses.alt, /train|rail/i);
  assert.doesNotMatch(FIELD_PHOTOS.food.alt, /paris|caf[eé]/i);
  assert.match(FIELD_PHOTOS.food.alt, /dish|platter|plate/i);
  assert.match(FIELD_PHOTOS.flights.alt, /jet|plane|airliner/i);
  assert.match(FIELD_PHOTOS.trains.alt, /train/i);
  assert.match(FIELD_PHOTOS.cruises.alt, /ship/i);
  for (const id of FIELDS) assert.doesNotMatch(FIELD_PHOTOS[id].alt, /mascot|fujin/i, id);
});

test('mascot scenes only where they show that field; emblem elsewhere', () => {
  // Dec 26, 2026: the owner's café scene now heads the Food guide.
  const want = { flights: 'flights', trains: 'trains', cars: 'cars', activities: 'paris', packages: 'egypt', stays: null, buses: null, food: 'food', cruises: null };
  for (const id of FIELDS) assert.equal(FIELD_GUIDES[id].scene, want[id], id);
  assert.match(SCENES.trains.alt, /train/);
});

test('guides: useful, honest, structured', () => {
  for (const id of FIELDS) {
    const g = FIELD_GUIDES[id];
    assert.ok(g.intro.length >= 2 && g.tips.length >= 4 && g.helps.length >= 3 && g.faqs.length >= 3, id);
    const all = [g.heading, ...g.intro, ...g.tips, ...g.helps, ...g.faqs.flatMap((f) => [f.q, f.a])].join(' ');
    assert.doesNotMatch(all, /\$\d|cheapest guaranteed|best price guarantee|commission|book (it )?on fujin\b(?! *\?)/i, id);
    const ld = JSON.parse(faqJsonLd(id));
    assert.equal(ld['@type'], 'FAQPage');
    assert.equal(ld.mainEntity.length, g.faqs.length);
  }
  const html = renderToStaticMarkup(React.createElement(FieldGuide, { id: 'buses' }));
  assert.match(html, /data-testid="field-guide"/);
  assert.match(html, /alt="The Fujin emblem/);
  assert.doesNotMatch(html, /data-brand-scene="trains"/);
  const fl = renderToStaticMarkup(React.createElement(FieldGuide, { id: 'flights' }));
  assert.match(fl, /data-brand-scene="flights"[\s\S]*loading="lazy"/, 'mascot scene below the fold loads lazily');
});

test('field photo markup: AVIF + JPEG, dimensions, credit link', () => {
  const html = renderToStaticMarkup(React.createElement(FieldPhoto, { id: 'trains', className: 'hero-photo' }));
  assert.match(html, /type="image\/avif"/);
  assert.match(html, /src="\/images\/field\/trains-1800\.jpg"/);
  assert.match(html, /width="1800" height="1013"/);
  assert.match(html, /fetchPriority="high"|fetchpriority="high"/);
  assert.match(html, /data-testid="field-credit"[^>]*>Photo: David Gubler/);
});

test('pages: category tops use field photos, guide bands at the bottom', () => {
  const landing = read('components/CategoryLanding.tsx');
  assert.match(landing, /<FieldPhoto id=\{cfg\.field\}/);
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.match(landing, /<FieldGuide id=\{\(cfg\.guide \?\? cfg\.field\)!\} \/>\}\s*<SiteFooter/);
  assert.doesNotMatch(landing, /BrandScene/);
  const simple = read('components/partners/SimpleCategory.tsx');
  assert.match(simple, /<FieldPhoto id=\{field\}/);
  assert.match(simple, /<FieldGuide id=\{field\} \/>\}\s*<SiteFooter/);
});

test('Kōrin leftover gone from home and footer; header is the small head + wordmark', () => {
  assert.doesNotMatch(read('components/home/Home.tsx'), /fujin-wind-god|K[oō]rin/);
  assert.doesNotMatch(read('components/site/SiteFooter.tsx'), /K[oō]rin|Wind God/);
  // Dec 26, 2026: the header mark is the owner's FUJIN logo.
  assert.match(read('components/site/SiteTop.tsx'), /<BrandLogo size=\{44\} alt="" \/>[\s\S]*<span>Fujin<\/span>/);
  assert.doesNotMatch(read('components/site/SiteTop.tsx'), /BrandScene|BrandEmblem/);
});

test('logo palette tokens', () => {
  const css = read('app/globals.css');
  for (const t of ['--ink:#1e2a32', '--cobalt:#34597e', '--leaf:#4d9348', '--cream:#efe6d5', '--brand:#34597e', '--link:#34597e']) assert.ok(css.includes(t), t);
  assert.doesNotMatch(read('components/site/Site.module.css'), /#6d3fd8|#0066cc/i, 'no old blue/violet in the header');
});
