// Car rental provider cards (Dec 21, 2026): never empty, tracked links,
// only verified DiscoverCars city pages, only the traveller's details.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/carProviders.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carProviderCards, carDetailsLine, discovercarsCityPage, DISCOVERCARS_CITY_PAGES } from '../lib/carProviders.ts';
import { isTpShortLink } from '../lib/partnerLinks.ts';

const q = (over = {}) => ({ city: 'Rome', depart: '2027-03-10', ret: '2027-03-13', pickupTime: '10:00', dropoffTime: '', sameLocation: true, dropoff: '', ...over });

test('tracked partners, in order, every search: the five, then Carla, VIP Cars, Expedia (CJ)', () => {
  for (const input of [q(), q({ city: 'Reykjavik' }), q({ city: '', depart: '', ret: '', pickupTime: '' })]) {
    const cards = carProviderCards(input);
    assert.deepEqual(cards.map((c) => c.id), ['discovercars', 'economybookings', 'autoeurope', 'qeeq', 'localrent', 'carla', 'vipcars', 'expediacj']);
    const dc = new URL(cards[0].href);
    assert.equal(dc.hostname, 'www.discovercars.com');
    assert.equal(dc.searchParams.get('a_aid'), 'fujintrip');
    for (const c of cards.slice(1)) {
      if (c.id.startsWith('carla') || c.id === 'vipcars' || c.id === 'expediacj') assert.match(c.href, /^https:\/\/www\.(dpbolvw\.net|tkqlhce\.com)\/click-101959577-\d+$/, `${c.id}: the CJ click link as given`);
      else assert.ok(isTpShortLink(c.href), `${c.id} uses its Travelpayouts short link`);
      assert.equal(c.label, `Search on ${c.name} ↗`);
      assert.equal(c.prefilled, null);
    }
    for (const c of cards) assert.match(c.disclosure, /may earn a commission/);
  }
});

test('DiscoverCars: a verified city page opens that city; anything else is the tracked homepage', () => {
  const rome = carProviderCards(q())[0];
  assert.equal(new URL(rome.href).pathname, '/italy-mainland/rome');
  assert.equal(rome.label, 'See Rome car rental on DiscoverCars ↗');
  assert.equal(rome.prefilled, 'city');
  assert.equal(rome.enterThere, 'Opens Rome: add your dates, times there.');
  const other = carProviderCards(q({ city: 'Reykjavik' }))[0];
  assert.equal(new URL(other.href).pathname, '/');
  assert.equal(other.label, 'Search on DiscoverCars ↗');
  assert.match(other.enterThere, /^Enter there: Pick-up Reykjavik · Mar 10 10:00 · to Mar 13$/);
  assert.equal(discovercarsCityPage('rome'), DISCOVERCARS_CITY_PAGES.Rome);
  assert.equal(discovercarsCityPage('Atlantis'), null);
  for (const url of Object.values(DISCOVERCARS_CITY_PAGES)) assert.match(url, /^https:\/\/www\.discovercars\.com\/[a-z-]+\/[a-z-]+$/);
});

test('details line: only what the traveller typed', () => {
  assert.equal(carDetailsLine(q({ sameLocation: false, dropoff: 'Florence', dropoffTime: '18:00' })), 'Pick-up Rome · Mar 10 10:00 · to Mar 13 18:00 · drop-off Florence');
  assert.equal(carDetailsLine(q({ depart: '', ret: '', pickupTime: '' })), 'Pick-up Rome');
  assert.equal(carDetailsLine(q({ city: '', depart: '', ret: '', pickupTime: '' })), '');
  assert.match(carProviderCards(q({ city: '', depart: '', ret: '', pickupTime: '' }))[1].enterThere, /^Enter your pick-up city and dates there\.$/);
});

test('wiring: car results always render the cards and follow sort / max price', () => {
  const r = readFileSync(new URL('../components/SearchResults.tsx', import.meta.url), 'utf8');
  const car = r.slice(r.indexOf('function CarResults('), r.indexOf('// Attractions results'));
  assert.match(car, /aria-label="Rental sites to compare"/);
  assert.doesNotMatch(car.slice(0, car.indexOf('aria-label="Rental sites to compare"')), /\{tiers && \(\s*<section className="car-providers"/);
  assert.match(car, /sort === 'cheapest' \? a\.car - b\.car/);
  assert.match(car, /maxPrice === null \|\| t\.perTraveler <= maxPrice/);
  assert.match(car, /rel="noopener noreferrer sponsored"/);
  assert.match(r, /unknownPlace && query\.tab !== 'flights' && query\.tab !== 'cars'/, 'an unknown city still gets the rental cards');
  assert.match(r, /<CarResults\s+query=\{query\}\s+carTier=\{carTier\}\s+sort=\{sort\}\s+maxPrice=\{maxPrice\}/);
});
