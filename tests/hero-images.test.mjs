// Home hero photos (owner request, Dec 25 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/hero-images.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { HERO_IMAGES, DEFAULT_HERO_ID, HERO_LAST_KEY, pickHero, heroSources, heroCredit, heroClientList, heroNoRepeatScript } from '../lib/heroImages.ts';

const pub = new URL('../public', import.meta.url).pathname;

test('at least 12 photos, varied regions and kinds, unique ids', () => {
  assert.ok(HERO_IMAGES.length >= 12, `${HERO_IMAGES.length} photos`);
  assert.equal(new Set(HERO_IMAGES.map((h) => h.id)).size, HERO_IMAGES.length);
  const regions = new Set(HERO_IMAGES.map((h) => h.region));
  for (const r of ['Europe', 'Asia', 'Middle East & North Africa', 'Americas', 'Islands & beaches']) assert.ok(regions.has(r), r);
  const kinds = new Set(HERO_IMAGES.map((h) => h.kind));
  for (const k of ['city', 'mountains', 'beach']) assert.ok(kinds.has(k), k);
});

test('every photo has caption, author, licence and Commons source; files are local (no hotlinking) and compressed', () => {
  for (const h of HERO_IMAGES) {
    assert.ok(h.place && /, /.test(h.place), `${h.id} caption "Place, Country"`);
    assert.ok(h.author.trim().length > 1, `${h.id} author`);
    assert.match(h.license, /^(CC BY(-SA)? [0-9.]+|CC0|Public domain)$/, `${h.id} licence ${h.license}`);
    if (h.licenseUrl) assert.match(h.licenseUrl, /^https:\/\/creativecommons\.org\//);
    assert.match(h.sourceUrl, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    const src = heroSources(h);
    for (const f of [src.avif900, src.avif1800, src.jpg]) {
      assert.ok(f.startsWith('/images/hero/'), f);
      assert.ok(existsSync(pub + f), `missing ${f}`);
    }
    assert.ok(statSync(pub + src.avif900).size < 160_000, `${src.avif900} is small`);
    assert.ok(statSync(pub + src.avif1800).size < 450_000, `${src.avif1800} is compressed`);
    assert.ok(statSync(pub + src.jpg).size < 600_000, `${src.jpg} is compressed`);
    assert.match(heroCredit(h), new RegExp(`Photo: .+ · ${h.license.replace(/[.]/g, '\\.')} · Wikimedia Commons`));
  }
  assert.equal(DEFAULT_HERO_ID, HERO_IMAGES[0].id);
});

test('pickHero: never repeats the last photo, covers the whole pool', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const last = HERO_IMAGES[i % HERO_IMAGES.length].id;
    const h = pickHero(last, (i * 0.6180339) % 1);
    assert.notEqual(h.id, last);
    seen.add(h.id);
  }
  assert.equal(seen.size, HERO_IMAGES.length, 'every photo can be picked');
  assert.equal(pickHero(null, 0).id, HERO_IMAGES[0].id);
  assert.equal(pickHero(null, 0.9999999).id, HERO_IMAGES.at(-1).id);
  assert.ok(pickHero('x', NaN), 'bad random falls back safely');
  const one = [HERO_IMAGES[0]];
  assert.equal(pickHero(HERO_IMAGES[0].id, 0.5, one).id, HERO_IMAGES[0].id, 'a single photo is still shown');
});

// Run the pre-paint script against a tiny DOM stub.
function runScript({ serverId, last, random = 0.5, storageFails = false }) {
  const attrs = { 'data-hero-id': serverId };
  const listeners = {};
  const img = {
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => (attrs[k] = v),
    addEventListener: (t, f) => (listeners[t] = f),
    removeEventListener: () => {},
  };
  const source = { setAttribute: (k, v) => (attrs[`source:${k}`] = v) };
  const caption = { textContent: '' };
  const credit = { textContent: '', setAttribute: (k, v) => (attrs[`credit:${k}`] = v) };
  const store = { [HERO_LAST_KEY]: last };
  const sessionStorage = storageFails
    ? { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } }
    : { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v) };
  const document = { getElementById: (id) => ({ 'hero-photo': img, 'hero-photo-avif': source, 'hero-caption': caption, 'hero-credit-link': credit })[id] || null };
  const window = {};
  const math = Object.create(Math);
  math.random = () => random;
  new Function('document', 'sessionStorage', 'window', 'Math', heroNoRepeatScript(heroClientList()))(document, sessionStorage, window, math);
  return { attrs, store, caption, credit, listeners, window };
}

test('pre-paint script: a repeat of the last photo is swapped before paint, and the shown one is recorded', () => {
  const a = HERO_IMAGES[0].id;
  const r = runScript({ serverId: a, last: a });
  assert.notEqual(r.attrs['data-hero-id'], a, 'swapped');
  assert.equal(r.store[HERO_LAST_KEY], r.attrs['data-hero-id']);
  const shown = HERO_IMAGES.find((h) => h.id === r.attrs['data-hero-id']);
  assert.equal(r.caption.textContent, shown.place);
  assert.equal(r.attrs.src, heroSources(shown).jpg);
  assert.equal(r.attrs['source:srcset'], heroSources(shown).srcSet);
  assert.equal(r.credit.textContent, heroCredit(shown));
});

test('pre-paint script: a fresh pick is kept; six loads in a row never repeat consecutively', () => {
  const r = runScript({ serverId: HERO_IMAGES[3].id, last: HERO_IMAGES[1].id });
  assert.equal(r.attrs['data-hero-id'], HERO_IMAGES[3].id);
  let last = null;
  const seq = [];
  for (let i = 0; i < 6; i++) {
    const server = pickHero(null, [0, 0, 0.3, 0.3, 0.7, 0.99][i]).id; // server sometimes repeats
    const out = runScript({ serverId: server, last, random: (i * 0.37) % 1 });
    seq.push(out.attrs['data-hero-id']);
    last = out.store[HERO_LAST_KEY];
  }
  for (let i = 1; i < seq.length; i++) assert.notEqual(seq[i], seq[i - 1], seq.join(' > '));
});

test('pre-paint script: storage blocked still shows a photo; a failed image falls back to the default once', () => {
  const r = runScript({ serverId: HERO_IMAGES[2].id, last: null, storageFails: true });
  assert.equal(r.attrs['data-hero-id'], HERO_IMAGES[2].id);
  r.listeners.error();
  assert.equal(r.attrs['data-hero-id'], DEFAULT_HERO_ID, 'falls back to the default photo');
  assert.equal(typeof r.window.__fujinHero, 'function', 'exposed for in-app navigation');
});

test('home wiring: hero is decorative, preloaded, caption + credit shown, no external hero URL, no zoom animation', () => {
  const home = readFileSync(new URL('../components/home/Home.tsx', import.meta.url), 'utf8');
  const photo = readFileSync(new URL('../components/home/HeroPhoto.tsx', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../components/home/Home.module.css', import.meta.url), 'utf8');
  assert.match(home, /<HeroPhoto image=\{hero\} \/>/);
  assert.doesNotMatch(home, /HERO_PHOTO/, 'the old hotlinked hero constant is gone');
  const lib = readFileSync(new URL('../lib/heroImages.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(photo + lib, /upload\.wikimedia\.org|images\.unsplash\.com/, 'no hotlinked hero image');
  assert.match(photo, /aria-hidden="true"/);
  assert.match(photo, /alt=""/);
  assert.match(photo, /rel="preload"/);
  assert.match(photo, /id="hero-caption"/);
  assert.match(photo, /id="hero-credit"/);
  assert.doesNotMatch(css, /@keyframes|animation:/, 'no Ken Burns / zoom animation at all');
  assert.match(css, /\.heroShade \{[^}]*rgba\(255, 255, 255, 0\.82\)/, 'white wash for readability');
  assert.match(css, /\.hero \{[^}]*background: #eef3f9/, 'solid light fallback behind the photo');
});
