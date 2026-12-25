// Exact partner hrefs (preview audit, Dec 25, 2026). Every tracked
// link the traveller can click is asserted here as the exact string the
// owner gave, and the placeholder/wrong values the audit reported are
// grepped out of the shipped code. Nothing here opens a link.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/exact-hrefs.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { FIXED_PARTNERS, flightPartnerCards } from '../lib/partnerCatalog.ts';
import { carProviderCards } from '../lib/carProviders.ts';
import { CRUISEBOUND_LINK, aviasalesUrl, cruiseboundUrl } from '../lib/bookLinks.ts';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';

const EXACT = {
  alternativeairlines: 'https://www.awin1.com/cread.php?awinmid=28351&awinaffid=3193770',
  tripcomflights: 'https://www.trip.com/flights/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
  tripcomhotels: 'https://www.trip.com/hotels/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589',
  iberia: 'https://www.anrdoezrs.net/click-101959577-15736018',
  bookingcj: 'https://www.kqzyfj.com/click-101959577-17293139',
  citypass: 'https://www.tkqlhce.com/click-101959577-15733674',
  carla: 'https://www.dpbolvw.net/click-101959577-17094338',
  vipcars: 'https://www.dpbolvw.net/click-101959577-17257114',
  expediacj: 'https://www.tkqlhce.com/click-101959577-12639039',
};

test('fixed partner links are exactly the owner-given strings', () => {
  for (const [id, url] of Object.entries(EXACT)) assert.equal(FIXED_PARTNERS[id].url, url, id);
});

test('Cruisebound is always exactly https://cruisebound.sjv.io/VOGqAM, env or not', () => {
  assert.equal(CRUISEBOUND_LINK, 'https://cruisebound.sjv.io/VOGqAM');
  assert.equal(cruiseboundUrl(), 'https://cruisebound.sjv.io/VOGqAM');
  assert.equal(cruiseboundUrl(affiliatesFromEnv({ CRUISEBOUND_AFFILIATE_LINK: 'https://cruisebound.pxf.io/old' })), 'https://cruisebound.sjv.io/VOGqAM');
});

test('flight cards carry the exact Alternative Airlines / Iberia / Trip.com / Booking.com hrefs', () => {
  const cards = flightPartnerCards({ from: 'New York', to: 'Rome', depart: '2027-05-10', ret: '2027-05-14', adults: 1 });
  const by = Object.fromEntries(cards.map((c) => [c.id, c.href]));
  for (const id of ['alternativeairlines', 'iberia', 'tripcomflights', 'bookingcj']) assert.equal(by[id], EXACT[id], id);
  assert.equal(by['stay22-kiwi'], 'https://www.stay22.com/allez/kiwi?aid=fujintrip&address=Rome&checkin=2027-05-10&checkout=2027-05-14&adults=1');
});

test('Aviasales: marker 821524 comes only from the configured template/marker, never a code constant', () => {
  const tpl = 'https://tp.media/r?campaign_id=100&marker=821524&p=4114&trs=616411&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2F{origin}{depart_ddmm}{destination}{return_ddmm}{adults}';
  const cfg = affiliatesFromEnv({ TRAVELPAYOUTS_MARKER: '821524', TRAVELPAYOUTS_PROGRAM_AVIASALES: '4114', AVIASALES_LINK_TEMPLATE: tpl });
  const deep = aviasalesUrl({ origin: 'JFK', destination: 'FCO', depart: '2027-05-10', ret: '2027-05-14', adults: 1 }, cfg);
  assert.equal(deep.url, 'https://tp.media/r?campaign_id=100&marker=821524&p=4114&trs=616411&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2FJFK1005FCO14051');
  const plain = aviasalesUrl({ origin: null, destination: null, depart: null, ret: null, adults: 1 }, cfg);
  assert.equal(plain.url, 'https://tp.media/r?marker=821524&p=4114&u=https%3A%2F%2Fwww.aviasales.com%2F');
  assert.equal(aviasalesUrl({ origin: 'JFK', destination: 'FCO', depart: '2027-05-10', ret: null, adults: 1 }, {}).url, 'https://www.aviasales.com/', 'no marker configured → untracked brand page, not an invented marker');
});

test('car tab: every card is a verified tracked link — exact host and path for each', () => {
  const cards = carProviderCards({ city: 'Rome', depart: '2027-05-10', ret: '2027-05-14', pickupTime: '', dropoffTime: '', sameLocation: true, dropoff: '' });
  const got = cards.map((c) => [c.id, c.href]);
  assert.deepEqual(got, [
    ['discovercars', 'https://www.discovercars.com/italy-mainland/rome?a_aid=fujintrip'],
    ['economybookings', 'https://economybookings.tp.st/BX90IVn9'],
    ['autoeurope', 'https://autoeurope.tp.st/fH3Lfsez'],
    ['qeeq', 'https://qeeq.tp.st/sv7HDsoU'],
    ['localrent', 'https://localrent.tp.st/cHqDELo8'],
    ['carla', EXACT.carla],
    ['vipcars', EXACT.vipcars],
    ['expediacj', EXACT.expediacj],
  ]);
  const anywhere = carProviderCards({ city: '', depart: '', ret: '', pickupTime: '', dropoffTime: '', sameLocation: true, dropoff: '' });
  assert.equal(anywhere[0].href, 'https://www.discovercars.com/?a_aid=fujintrip');
  for (const c of [...cards, ...anywhere]) {
    assert.doesNotMatch(new URL(c.href).hostname, /rentalcars|europcar|sixt|hertz|avis|budget/, `${c.id}: no untracked brand link`);
    assert.match(c.disclosure, /may earn a commission/);
  }
});

// ---- grep: the wrong values the audit reported never ship --------------------

function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx|js|mjs|json|html)$/.test(n) ? [p] : [];
  });
}
const SHIPPED = ['app', 'components', 'lib', 'public'].flatMap((d) => files(new URL(`../${d}`, import.meta.url).pathname));

test('grep: no D12345678, no marker 738465, no direct alternativeairlines.com awinaffid, no hand-built tp.media search', () => {
  for (const f of SHIPPED) {
    const code = readFileSync(f, 'utf8');
    assert.ok(!code.includes('D12345678'), `${f}: Trip.com placeholder trip_sub3`);
    assert.ok(!code.includes('738465'), `${f}: wrong Travelpayouts marker`);
    assert.doesNotMatch(code, /alternativeairlines\.com\/?\?awinaffid/, `${f}: Alternative Airlines must go through awin1.com`);
    assert.doesNotMatch(code, /marker=\d/, `${f}: no hard-coded Travelpayouts marker`);
    assert.doesNotMatch(code, /tp\.media\/r\?[^'"`\s]*aviasales\.com%2Fsearch/i, `${f}: no hand-built Aviasales search link`);
  }
  // Trip.com: every Allianceid in the code is the exact owner pair.
  for (const f of SHIPPED) {
    for (const m of readFileSync(f, 'utf8').match(/Allianceid=[^'"`\s]+/g) ?? []) {
      assert.equal(m, 'Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589', f);
    }
  }
});
