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

test('cars page: DiscoverCars (tracked homepage), Carla, VIP Cars and Expedia CJ join the Travelpayouts car sites', () => {
  const items = shelvesFor('cars', {}, NOW).flatMap((s) => s.items);
  assert.deepEqual(items.map((i) => i.id), ['discovercars', 'economybookings', 'autoeurope', 'qeeq', 'localrent', 'carla', 'vipcars', 'expediacj', 'bikesbooking']);
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(by.discovercars.href, 'https://www.discovercars.com/?a_aid=fujintrip');
  assert.equal(by.carla.href, FIXED_PARTNERS.carla.url);
  assert.equal(by.vipcars.href, FIXED_PARTNERS.vipcars.url);
  assert.equal(by.expediacj.href, FIXED_PARTNERS.expediacj.url);
  assert.ok(items.every((i) => i.earns), 'every car link on the page is a tracked, approved link');
});

test('tours page: Expedia CJ and Booking.com CJ join the activity sites; the tours search shows no duplicates', () => {
  const items = shelvesFor('tours', {}, NOW).flatMap((s) => s.items);
  const by = Object.fromEntries(items.map((i) => [i.id, i]));
  assert.equal(by.expediacj.href, FIXED_PARTNERS.expediacj.url);
  assert.equal(by.bookingcj.href, FIXED_PARTNERS.bookingcj.url);
  assert.equal(new Set(items.map((i) => i.id)).size, items.length, 'each partner once');
  // The tours search takes only Tiqets, Go City, KKday and WeGoTrip from this shelf (it adds its own Expedia and Booking cards).
  assert.match(read('components/SearchResults.tsx'), /\.filter\(\(p\) => \['tiqets', 'gocity', 'kkday', 'wegotrip'\]\.includes\(p\.id\)\)/);
});

test('no pending or unlinked candidate appears anywhere in the partner wiring', () => {
  const src = ['lib/providerShelves.ts', 'lib/partnerCatalog.ts', 'lib/partnerLinks.ts', 'lib/carProviders.ts', 'lib/planBookings.ts'].map(read).join('\n');
  for (const name of ['Wink', 'Busbud', 'Withlocals', 'Holafly', 'FlixBus', 'Greyhound', 'Daytrip', 'Mytransfers', 'gadventures.com']) {
    assert.doesNotMatch(src, new RegExp(name, 'i'), `${name} has no verified tracked link: not wired`);
  }
});

test('planner: a driving trip offers Carla and VIP Cars; CityPASS only in its cities', async () => {
  const { otherLinks } = await import('../lib/planBookings.ts');
  const { commissionDisclosure } = await import('../lib/bookLinks.ts');
  const plan = (city, title) => ({ title, summary: '', origin: 'Boston', startDate: '2027-05-10', adults: 2, stops: [{ city, nights: 3 }], days: [{ city, activities: [{ kind: 'sight', title: 'Old town' }] }] });
  const drive = otherLinks('ground', 'Lisbon', plan('Lisbon', 'Portugal road trip'), {}, null);
  const carla = drive.find((x) => x.source === 'carla');
  const vip = drive.find((x) => x.source === 'vipcars');
  assert.equal(carla.url, FIXED_PARTNERS.carla.url);
  assert.equal(vip.url, FIXED_PARTNERS.vipcars.url);
  assert.equal(carla.label, 'Search rental cars on Carla Car Rental ↗');
  assert.equal(carla.hint, 'Enter pickup in Lisbon and your dates there.');
  assert.match(commissionDisclosure('carla'), /may earn a commission/);
  const walk = otherLinks('ground', 'Lisbon', plan('Lisbon', 'Lisbon city break'), {}, null);
  assert.ok(!walk.some((x) => x.source === 'carla' || x.source === 'vipcars'), 'no driving, no rental cars');
  const ny = otherLinks('activities', 'New York', plan('New York', 'NYC'), {}, null).find((x) => x.source === 'citypass');
  assert.equal(ny.url, FIXED_PARTNERS.citypass.url);
  assert.equal(ny.label, 'Search city passes on CityPASS ↗');
  assert.ok(!otherLinks('activities', 'Lisbon', plan('Lisbon', 'Lisbon'), {}, null).some((x) => x.source === 'citypass'), 'CityPASS only in its cities');
});
