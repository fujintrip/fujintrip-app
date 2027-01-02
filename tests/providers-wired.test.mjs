// Every approved provider wired visibly (owner, Dec 26 2026): category pages,
// search results and planner steps. Rendered hrefs are compared with the
// owner's links character for character. Pending programs show nothing.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/providers-wired.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./tsx-hooks.mjs', import.meta.url);
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { shelvesFor, providerShelf, shelfItems, SHELVES_BY_PAGE } = await import('../lib/providerShelves.ts');
const { default: ProviderShelf } = await import('../components/partners/ProviderShelf.tsx');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const MARKER = { travelpayoutsMarker: '821524', travelpayoutsPrograms: { welcomepickups: '8919' } };
const hrefs = (shelf) => [...renderToStaticMarkup(React.createElement(ProviderShelf, { shelf })).matchAll(/ href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'));
const pageHrefs = (page, cfg = MARKER, now = new Date('2027-01-10T12:00:00Z')) => shelvesFor(page, cfg, now).flatMap(hrefs);

// The owner's links, exactly as pasted on Dec 26, 2026.
const OWNER = {
  omio: 'https://omio.sjv.io/Agb55R',
  haramain: 'https://www.hhr.sa/en',
  bookingcj: 'https://www.kqzyfj.com/click-101959577-17293139',
  kiwitaxi: 'https://kiwitaxi.tp.st/6oOXeQwS',
  gettransfer: 'https://gettransfer.tp.st/DCBgXpNH',
  citypass: 'https://www.tkqlhce.com/click-101959577-15733674',
  gocity: 'https://gocity.tp.st/CNivzu4J',
  kkday: 'https://kkday.tp.st/2FctccNu',
  wegotrip: 'https://wegotrip.tp.st/fujQtcUb',
  yesim: 'https://yesim.tp.st/bx6plj4b',
  saily: 'https://saily.tp.st/ONY59uor',
  bounce: 'https://go.bounce.com/FUJINTRIP85682564936',
  radicalstorage: 'https://radicalstorage.tp.st/A5BJvSES',
  airhelp: 'https://airhelp.tp.st/QGYyqWmf',
  compensair: 'https://compensair.tp.st/gFO4EAOq',
  bikesbooking: 'https://bikesbooking.tp.st/yLkmluSl',
};

test('trains / buses: Omio (owner link, promo in window), Trip.com trains, Haramain no-commission', () => {
  const h = pageHrefs('trains');
  assert.ok(h.includes(OWNER.omio), 'trains: Omio exact');
  assert.ok(h.includes(OWNER.haramain), 'trains: Haramain exact');
  assert.ok(h.includes('https://www.trip.com/trains/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589'), 'trains: Trip.com trains with the verified affiliate params');
  // Dec 26, 2026 (owner: "Haramain remove Buses"): Buses shows Omio's bus search only.
  assert.deepEqual(pageHrefs('buses'), [OWNER.omio]);
  const ground = providerShelf('ground', {}, new Date('2027-01-10T12:00:00Z'));
  assert.match(ground.items.find((i) => i.id === 'omio').note, /FIRSTTRIP10/);
  assert.equal(providerShelf('ground', {}, new Date('2027-04-02T12:00:00Z')).items.find((i) => i.id === 'omio').note, undefined, 'promo hidden after Mar 31, 2027');
  const html = renderToStaticMarkup(React.createElement(ProviderShelf, { shelf: ground }));
  assert.match(html, /Fujin earns nothing on this link/);
  assert.equal(ground.items.find((i) => i.id === 'haramain').earns, false);
});

test('taxis / transfers: Booking CJ, Kiwitaxi, GetTransfer, Welcome Pickups (marker only, existing builder)', () => {
  const h = pageHrefs('taxis');
  for (const id of ['bookingcj', 'kiwitaxi', 'gettransfer']) assert.ok(h.includes(OWNER[id]), id);
  assert.ok(h.includes('https://tp.media/r?marker=821524&p=8919&u=https%3A%2F%2Fwww.welcomepickups.com%2F'), 'Welcome Pickups via the Travelpayouts wiring');
  assert.ok(!pageHrefs('taxis', {}).some((x) => /welcomepickups/.test(x)), 'no marker → no untracked Welcome Pickups link');
});

test('food and activities: GetYourGuide, Klook, Tiqets, Viator, Go City, KKday, WeGoTrip, CityPASS (its cities only)', () => {
  const food = pageHrefs('food');
  assert.ok(food.includes('https://www.getyourguide.com/?partner_id=OAG9JIZ&utm_medium=online_publisher'));
  assert.ok(food.includes('https://www.klook.com/?aid=148236'));
  assert.ok(food.includes('https://www.tiqets.com/en/search?q=food+tour&partner=car_source_llc-192442'));
  assert.ok(food.includes('https://www.viator.com/searchResults/all?text=food+tour&pid=P00333805&medium=link'));
  const act = pageHrefs('tours');
  for (const id of ['gocity', 'kkday', 'wegotrip', 'citypass']) assert.ok(act.includes(OWNER[id]), id);
  assert.match(shelfItems('activities', {}).find((i) => i.id === 'citypass').note, /^Only for New York, Chicago, Boston, Seattle, San Francisco, Houston\.$/);
});

test('extras, luggage, claims: every approved extra, exact; SafetyWing only with its link; Airalo only with the marker', () => {
  const ex = pageHrefs('flights');
  for (const id of ['yesim', 'saily', 'bounce', 'radicalstorage', 'airhelp', 'compensair', 'bikesbooking']) assert.ok(ex.includes(OWNER[id]), id);
  assert.ok(ex.some((x) => x.startsWith('https://tp.media/r?marker=821524') && x.includes('airalo')), 'Airalo through the marker');
  assert.ok(!pageHrefs('flights', {}).some((x) => /airalo|safetywing/i.test(x)), 'neither untracked');
  const sw = pageHrefs('flights', { ...MARKER, slots: { SAFETYWING_AFFILIATE_LINK: 'https://safetywing.com/?referenceID=owner' } });
  assert.ok(sw.includes('https://safetywing.com/?referenceID=owner'), 'SafetyWing: the slot link as given');
  // Dec 26, 2026: core hotel sellers come first, then luggage storage.
  assert.deepEqual(pageHrefs('hotels'), ['https://www.kqzyfj.com/click-101959577-17293139', 'https://www.trip.com/hotels/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589', 'https://www.tkqlhce.com/click-101959577-12639039', OWNER.bounce, OWNER.radicalstorage]);
});

test('pending programs: no card, no claim (Rail Europe, 12Go, Mozio, HolidayTaxis)', () => {
  const all = Object.keys(SHELVES_BY_PAGE).flatMap((p) => shelvesFor(p, MARKER).flatMap((s) => s.items));
  assert.ok(!all.some((i) => /rail ?europe|12go|mozio|holiday ?taxi/i.test(`${i.id} ${i.name} ${i.href}`)));
});

test('every shelf button: "Search deals", new tab, noopener, partner named small; no page is left without a shelf', () => {
  for (const page of Object.keys(SHELVES_BY_PAGE)) {
    const shelves = shelvesFor(page, MARKER);
    assert.ok(shelves.length && shelves.every((s) => s.items.length), `${page} has providers`);
    for (const shelf of shelves) {
      const html = renderToStaticMarkup(React.createElement(ProviderShelf, { shelf }));
      assert.equal((html.match(/>Search deals</g) ?? []).length, shelf.items.length);
      assert.equal((html.match(/target="_blank"/g) ?? []).length, shelf.items.length);
      assert.equal((html.match(/rel="sponsored noopener noreferrer"/g) ?? []).length, shelf.items.length);
      // P1 (Jan 2 2027): shelf links open the partner's own search, so they say so.
      for (const i of shelf.items) assert.ok(html.includes(`search on ${i.name} · enter your trip there`), i.id);
      assert.doesNotMatch(html, /\$\d/, 'no price claimed');
    }
  }
});

test('pages, search results and planner are wired', async () => {
  for (const [file, tab] of [['flights', 'flights'], ['hotels', 'hotels'], ['cars', 'cars'], ['activities', 'tours'], ['cruises', 'cruises'], ['buses', 'buses'], ['taxis', 'taxis']]) {
    assert.match(read(`app/${file}/page.tsx`), new RegExp(`<CategoryLanding tab="${tab}" shelves=\\{shelvesFor\\('${tab}', affiliatesFromEnv\\(\\)\\)\\} />`), file);
  }
  for (const page of ['trains', 'food']) assert.match(read(`app/${page}/page.tsx`), new RegExp(`shelvesFor\\('${page}', config\\)`));
  assert.match(read('app/packages/page.tsx'), /shelvesFor\('packages', affiliatesFromEnv\(\)\)/);
  const sr = read('components/SearchResults.tsx');
  assert.match(sr, /\['tiqets', 'gocity', 'kkday', 'wegotrip'\]\.includes\(p\.id\)/, 'tours results');
  assert.match(sr, /shelfItems\('ground', \{\}\)\s*\.filter\(\(p\) => p\.id !== 'haramain'\)/, 'buses results');
  assert.match(sr, /p\.id === 'kiwitaxi' \|\| p\.id === 'gettransfer'/, 'taxis results');
  assert.match(read('components/PartnerCardList.tsx'), /Search deals\s*<\/a>\s*\{\/\*.*\*\/\}\s*<small className="car-provider-partner">\{c\.prefilled \? `on \$\{c\.name\} · you book and pay there` : `search on \$\{c\.name\} · enter your trip there`\}<\/small>/s);
  const { otherLinks, tripExtras } = await import('../lib/planBookings.ts');
  const arrival = otherLinks('arrival', 'Lisbon', null, MARKER, null);
  assert.ok(arrival.some((l) => l.url === 'https://tp.media/r?marker=821524&p=8919&u=https%3A%2F%2Fwww.welcomepickups.com%2F'));
  assert.ok(arrival.some((l) => l.url === OWNER.kiwitaxi) && arrival.some((l) => l.url === OWNER.gettransfer));
  const food = otherLinks('food', 'Lisbon', null, MARKER, null);
  assert.deepEqual(food.map((l) => l.source), ['tiqets', 'klook', 'viator', 'getyourguide']);
  assert.ok(food.some((l) => l.url === 'https://www.klook.com/search/result/?query=Lisbon+food+tour&aid=148236'));
  const extras = tripExtras(MARKER).map((x) => x.link.url);
  for (const id of ['saily', 'compensair', 'bikesbooking', 'airhelp', 'bounce']) assert.ok(extras.includes(OWNER[id]), `planner extra ${id}`);
});

test('core sellers: Flights, Hotels and Cruises provider cards with exact verified links', () => {
  const f = pageHrefs('flights');
  for (const href of [
    'https://www.trip.com/flights/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
    'https://www.awin1.com/cread.php?awinmid=28351&awinaffid=3193770',
    'https://www.anrdoezrs.net/click-101959577-15736018',
    'https://www.kqzyfj.com/click-101959577-17293139',
  ]) assert.ok(f.includes(href), href);
  assert.ok(f.some((x) => /^https:\/\/tp\.media\/r\?marker=821524&/.test(x)), 'Aviasales through the existing Travelpayouts builder, marker 821524');
  assert.ok(!pageHrefs('flights', {}).some((x) => /tp\.media/.test(x)), 'no marker → no untracked Aviasales link');
  assert.ok(pageHrefs('cruises').includes('https://cruisebound.sjv.io/VOGqAM'), 'Cruisebound exact');
  assert.ok(!pageHrefs('buses').includes(OWNER.haramain), 'no Haramain on Buses');
});
