// Partner wiring (owner, Jan 2 2027): approved earning partners with a
// verified tracked link, shown per category in compact click-to-expand
// cards, search-only links labelled as such. Hrefs are compared with the
// links already in the repo, character for character.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/partner-wiring-2027-01-02.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./tsx-hooks.mjs', import.meta.url);
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { shelvesFor, providerShelf } = await import('../lib/providerShelves.ts');
const { FIXED_PARTNERS } = await import('../lib/partnerCatalog.ts');
const { default: ProviderShelf, shelfCardDetails, SEARCH_ONLY_TAG } = await import('../components/partners/ProviderShelf.tsx');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const NOW = new Date('2027-01-10T12:00:00Z');
const render = (shelf) => renderToStaticMarkup(React.createElement(ProviderShelf, { shelf }));

test('shelf cards are compact and click-to-expand: Search only tag, Details fold, per-card disclosure', () => {
  const shelf = providerShelf('ground', {}, NOW);
  const html = render(shelf);
  const cards = html.match(/<article /g) ?? [];
  assert.equal(cards.length, shelf.items.length);
  assert.equal((html.match(/data-search-only="yes"/g) ?? []).length, shelf.items.length, 'every shelf card is tagged search-only');
  assert.equal((html.match(new RegExp(`>${SEARCH_ONLY_TAG}<`, 'g')) ?? []).length, shelf.items.length);
  assert.equal((html.match(/<details/g) ?? []).length, shelf.items.length, 'one Details fold per card');
  assert.match(html, /<summary>Details<\/summary>/);
  assert.doesNotMatch(html, /<details[^>]* open/, 'folded by default');
  // Haramain earns nothing, and its fold says so; Omio may earn.
  assert.match(shelfCardDetails({ name: 'Haramain', earns: false }).disclosure, /earns nothing/);
  assert.doesNotMatch(shelfCardDetails({ name: 'Haramain', earns: false }).disclosure, /commission/);
  assert.match(shelfCardDetails({ name: 'Omio', earns: true }).disclosure, /may earn a commission/);
});

test('shelf hrefs are still exactly the provider hrefs (nothing rebuilt)', () => {
  for (const page of ['flights', 'hotels', 'cars', 'tours', 'cruises', 'buses', 'taxis', 'trains', 'food', 'packages']) {
    for (const shelf of shelvesFor(page, {}, NOW)) {
      const rendered = [...render(shelf).matchAll(/ href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
      assert.deepEqual(rendered, shelf.items.map((i) => i.href), `${page}/${shelf.id}`);
    }
  }
});

test('search-result partner cards label links that open the site empty as Search only', () => {
  assert.match(read('components/PartnerCardList.tsx'), /c\.prefilled \? 'Opens your search' : 'Search only'/);
  assert.match(read('components/SearchResults.tsx'), /c\.prefilled === 'city' \? `Opens \$\{query\.dest\}` : 'Search only'/);
});

test('fixed partner links used by the wiring are the ones on file', () => {
  assert.equal(FIXED_PARTNERS.carla.url, 'https://www.dpbolvw.net/click-101959577-17094338');
  assert.equal(FIXED_PARTNERS.vipcars.url, 'https://www.dpbolvw.net/click-101959577-17257114');
  assert.equal(FIXED_PARTNERS.expediacj.url, 'https://www.tkqlhce.com/click-101959577-12639039');
  assert.equal(FIXED_PARTNERS.bookingcj.url, 'https://www.kqzyfj.com/click-101959577-17293139');
});
