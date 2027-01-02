// Metasearch provider cards, the Aviasales link fix, and GTM (Dec 21, 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/providerCards.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { providerCards } from '../lib/providerCards.ts';
import { expediaHomeUrl, aviasalesUrl } from '../lib/bookLinks.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const base = { tripType: 'roundtrip', travelers: 2, typedDates: true };
const live = (cheapest, count = 3) => ({ live: true, cheapest, currency: 'USD', observedAt: '2026-12-21T15:00:00Z', count });
const av = { available: true, total: 905, currency: 'USD', checkedAt: '2026-12-21', link: 'https://tp.media/r?marker=1&u=x', deep: true, disclosure: 'You book and pay on Aviasales. Fujin may earn a commission…' };
const ex = [{ id: 'alternativeairlines', name: 'Alternative Airlines', link: 'https://www.awin1.com/cread.php?awinmid=28351&awinaffid=3193770', label: 'Search on Alternative Airlines ↗', prefilled: false, enterThere: 'Enter there: New York → Rome', disclosure: 'You book and pay on Alternative Airlines…' }];

test('cards: cheapest first, unpriced last, one "Cheapest here" badge', () => {
  const cards = providerCards({ ...base, ignav: live(980), letsfg: live(860, 2), aviasales: av, partners: ex });
  assert.deepEqual(cards.map((c) => [c.id, c.price]), [['letsfg', 860], ['aviasales', 905], ['ignav', 980], ['alternativeairlines', null]]);
  assert.deepEqual(cards.filter((c) => c.cheapest).map((c) => c.id), ['letsfg']);
  assert.equal(cards[0].action.type, 'scroll');
  assert.equal(cards[0].action.label, 'See 2 fares');
  assert.match(cards[1].freshness, /^Cached fare, checked 2026-12-21 · round trip for 2 travelers · not a live quote$/);
  assert.match(cards[2].freshness, /^Live fare, checked Dec 21, 3:00 PM UTC · total for 2 travelers$/);
  assert.equal(cards[3].action.label, 'Search on Alternative Airlines ↗');
  assert.equal(cards[3].enterThere, 'Enter there: New York → Rome');
  assert.match(cards[2].disclosure, /Fujin earns nothing on this fare\./);
  assert.match(cards[0].disclosure, /Fujin earns nothing on this fare\./, 'LetsFG: live fare data only');
});

test('cards: the cached round-trip price shows only on a round trip with typed dates', () => {
  for (const input of [{ ...base, tripType: 'oneway' }, { ...base, typedDates: false }]) {
    const a = providerCards({ ...input, ignav: live(500), aviasales: av }).find((c) => c.id === 'aviasales');
    assert.equal(a.price, null);
    assert.equal(a.kind, 'none');
    assert.match(a.freshness, /No price shown here/);
  }
});

test('cards: no live fare → no live card; failed cache → link only; mixed currencies → no badge', () => {
  const cards = providerCards({ ...base, ignav: { ...live(0), live: false }, letsfg: undefined, aviasales: { ...av, available: false, total: null }, partners: ex });
  assert.deepEqual(cards.map((c) => [c.id, c.price]), [['aviasales', null], ['alternativeairlines', null]]);
  const mixed = providerCards({ ...base, ignav: live(900), letsfg: { ...live(800), currency: 'EUR' } });
  assert.equal(mixed.some((c) => c.cheapest), false);
});

test('Expedia "Search on Expedia": the camref wrapper around the homepage, or the plain homepage', () => {
  const u = new URL(expediaHomeUrl({ expediaId: '1100l6ANw6', expediaCreativeRef: '1100l68075' }));
  assert.equal(u.pathname, '/affiliate');
  assert.equal(u.searchParams.get('landingPage'), 'https://www.expedia.com/');
  assert.equal(u.searchParams.get('camref'), '1100l6ANw6');
  assert.equal(u.searchParams.get('creativeref'), '1100l68075');
  assert.equal(expediaHomeUrl({}), 'https://www.expedia.com/');
});

test('Aviasales link: no typed origin or date → plain tracked link, never a deep link from defaults', () => {
  const cfg = { travelpayoutsMarker: '821524', aviasalesTemplate: 'https://tp.media/r?marker=821524&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2F{origin}{depart_ddmm}{destination}{return_ddmm}{adults}' };
  assert.equal(aviasalesUrl({ origin: null, destination: 'FCO', depart: '2027-03-10', ret: null, adults: 2 }, cfg).deep, false);
  assert.equal(aviasalesUrl({ origin: 'JFK', destination: 'FCO', depart: null, ret: null, adults: 2 }, cfg).deep, false);
  assert.equal(aviasalesUrl({ origin: 'JFK', destination: 'FCO', depart: '2027-03-10', ret: '2027-03-17', adults: 2 }, cfg).deep, true);
  // The results page passes only what the traveller typed.
  const r = src('components/SearchResults.tsx');
  assert.match(r, /<NoFaresBookLink\s+from=\{query\.from\.trim\(\)\}/);
  assert.match(r, /depart=\{query\.depart \|\| null\}/);
  assert.doesNotMatch(r, /<NoFaresBookLink from=\{ctx\.origin\}/);
  const nf = src('components/NoFaresBookLink.tsx');
  assert.match(nf, /link\.deep \? 'Search this route on Aviasales ↗' : 'Search on Aviasales ↗'/);
});

test('provider cards are wired into flights (not multi-city) and only for tracked partners', () => {
  const r = src('components/SearchResults.tsx');
  assert.match(r, /tripType !== 'multicity' && \(fares\.status === 'done' \|\| ignav\.status === 'done'\)[\s\S]*\{liveSettled && \(\s*<ProviderCards/, 'the Also search strip sits inside the flights (not multi-city) list');
  const c = src('components/ProviderCards.tsx');
  assert.match(c, /linkCarriesTracking\('aviasales', config\)/);
  assert.doesNotMatch(c, /linkCarriesTracking\('expedia', config\)/, 'Expedia is not a flight card (CJ air pays 0%)');
  assert.match(c, /flightPartnerCards\(/);
  assert.match(c, /rel="noopener noreferrer sponsored"/);
});

test('GTM: dormant without a valid container id; partner clicks carry no query string', () => {
  const g = src('components/Gtm.tsx');
  assert.match(g, /\/\^GTM-\[A-Z0-9\]\{4,12\}\$\//);
  assert.match(g, /if \(!id\) return null;/);
  assert.match(g, /= process\.env\.NEXT_PUBLIC_GTM_ID\)/, 'read literally so Next.js inlines it');
  const layout = src('app/layout.tsx');
  assert.match(layout, /<GtmHead \/>/);
  assert.match(layout, /<GtmBody \/>/);
  const t = src('components/PartnerClickTracker.tsx');
  assert.match(t, /page_path: pagePath\.split\('\?'\)\[0\]/);
  assert.match(t, /a\[rel~="sponsored"\]/);
  const event = t.slice(t.indexOf('return {'), t.indexOf('};', t.indexOf('return {')));
  const keys = [...event.matchAll(/^\s+(\w+):/gm)].map((m) => m[1]);
  assert.deepEqual(keys, ['event', 'partner', 'partner_host', 'page_path']);
});
