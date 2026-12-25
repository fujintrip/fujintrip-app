// Partner catalogue (Dec 24, 2026): Stay22 Allez links prefilled only from
// the traveller's own search; CJ / Awin / Bounce fixed links exactly as
// the owner gave them, never prefilled, never priced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FIXED_PARTNERS,
  STAY22_PROVIDERS,
  STAY22_BY_TAB,
  fixedCard,
  stay22Cards,
  stay22Url,
  tripDetailsLine,
} from '../lib/partnerCatalog.ts';
import { carProviderCards } from '../lib/carProviders.ts';
import { providerCards } from '../lib/providerCards.ts';
import { tripExtras } from '../lib/planBookings.ts';
import { linkCarriesTracking } from '../lib/bookLinks.ts';
import { linkAllowed, linkSource } from '../lib/linkSources.ts';

const src = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('Stay22: the documented Allez template, typed values only', () => {
  assert.equal(
    stay22Url('booking', { city: 'Rome', checkin: '2027-03-10', checkout: '2027-03-13', adults: 2 }),
    'https://www.stay22.com/allez/booking?aid=fujintrip&address=Rome&checkin=2027-03-10&checkout=2027-03-13&adults=2'
  );
  // Nothing entered → nothing filled in.
  assert.equal(stay22Url('vrbo', { city: 'Lisbon' }), 'https://www.stay22.com/allez/vrbo?aid=fujintrip&address=Lisbon');
  assert.equal(stay22Url('agoda', { city: '' }), null, 'no address is guessed');
  assert.equal(stay22Url('booking', { city: 'Rome', checkin: '10/03/2027' }), 'https://www.stay22.com/allez/booking?aid=fujintrip&address=Rome');
  assert.ok(!stay22Url('booking', { city: 'Rome', checkin: '2027-03-13', checkout: '2027-03-10' }).includes('checkout'), 'a checkout before checkin drops');
  assert.ok(stay22Url('expedia', { city: 'New York, NY' }).includes('address=New+York%2C+NY'));
  assert.deepEqual(Object.keys(STAY22_PROVIDERS).sort(), ['agoda', 'airalo', 'booking', 'expedia', 'getyourguide', 'hotels', 'kiwi', 'klook', 'omio', 'tripadvisor', 'viator', 'vrbo'].sort());
  for (const list of Object.values(STAY22_BY_TAB)) for (const id of list) assert.ok(id in STAY22_PROVIDERS);
});

test('Stay22 cards: "Check price on X", no price, tracked disclosure', () => {
  const cards = stay22Cards('hotels', { city: 'Rome', checkin: '2027-03-10', checkout: '2027-03-13', adults: 2 });
  assert.deepEqual(cards.map((c) => c.name), ['Booking.com', 'Expedia', 'Hotels.com', 'Vrbo', 'Agoda']);
  for (const c of cards) {
    assert.match(c.label, /^Check price on .+ ↗$/);
    assert.ok(c.href.startsWith('https://www.stay22.com/allez/') && c.href.includes('aid=fujintrip'));
    assert.equal('price' in c, false);
    assert.match(c.disclosure, /may earn a commission/);
  }
  assert.deepEqual(stay22Cards('hotels', { city: '' }), []);
  assert.deepEqual(stay22Cards('flights', { city: 'Rome' }), [], 'no Stay22 cards where none were asked for');
});

test('fixed links: exactly as given, "Search on X", details to enter there', () => {
  assert.equal(FIXED_PARTNERS.carla.url, 'https://www.dpbolvw.net/click-101959577-17094338');
  assert.equal(FIXED_PARTNERS.expediacj.url, 'https://www.tkqlhce.com/click-101959577-12639039');
  assert.equal(FIXED_PARTNERS.vipcars.url, 'https://www.dpbolvw.net/click-101959577-17257114');
  assert.equal(FIXED_PARTNERS.alternativeairlines.url, 'https://www.awin1.com/cread.php?awinmid=28351&awinaffid=3193770');
  assert.equal(FIXED_PARTNERS.bounce.url, 'https://go.bounce.com/FUJINTRIP85682564936');
  const c = fixedCard('carla', tripDetailsLine({ city: 'Rome', checkin: '2027-03-10', checkout: '2027-03-13', adults: 2 }));
  assert.equal(c.label, 'Search on Carla Car Rental ↗');
  assert.equal(c.enterThere, 'Enter there: Rome · Mar 10 – Mar 13 · 2 adults');
  assert.equal(c.prefilled, false);
  assert.equal(fixedCard('vipcars', '').enterThere, 'Enter your trip details there.');
});

test('cars: the five tracked sites plus Carla, VIP Cars and Expedia (CJ)', () => {
  const cards = carProviderCards({ city: 'Rome', depart: '2027-03-10', ret: '2027-03-13', pickupTime: '', dropoffTime: '', sameLocation: true, dropoff: '' });
  assert.deepEqual(cards.map((c) => c.id), ['discovercars', 'economybookings', 'autoeurope', 'qeeq', 'localrent', 'carla', 'vipcars', 'expediacj']);
  const carla = cards.find((c) => c.id === 'carla');
  assert.equal(carla.href, FIXED_PARTNERS.carla.url, 'no parameter added to a CJ click link');
  assert.match(carla.enterThere, /Pick-up Rome/);
});

test('flights: Alternative Airlines card, fixed link, no price; Expedia CJ never on flights or cruises', () => {
  const cards = providerCards({
    tripType: 'roundtrip',
    travelers: 1,
    typedDates: true,
    alternativeAirlines: { link: FIXED_PARTNERS.alternativeairlines.url, disclosure: 'x' },
  });
  const alt = cards.find((c) => c.id === 'alternativeairlines');
  assert.equal(alt.price, null);
  assert.equal(alt.action.href, FIXED_PARTNERS.alternativeairlines.url);
  assert.equal(alt.action.label, 'Search on Alternative Airlines ↗');
  const sr = src('../components/SearchResults.tsx');
  const flights = sr.slice(sr.indexOf('function FlightResults('), sr.indexOf('function EstimateCard('));
  const cruises = sr.slice(sr.indexOf('function CruiseResults('), sr.indexOf('function BusResults('));
  assert.ok(!flights.includes('expediacj') && !cruises.includes('expediacj'));
});

test('Bounce: live with the owner’s link, in trip extras, no price', () => {
  assert.equal(linkSource('bounce').status, 'live');
  assert.equal(linkAllowed('bounce', {}), true);
  assert.equal(linkCarriesTracking('bounce', {}), true);
  const b = tripExtras({}).find((x) => x.source === 'bounce');
  assert.equal(b.link.url, 'https://go.bounce.com/FUJINTRIP85682564936');
  assert.ok(!tripExtras({}).some((x) => x.source === 'radicalstorage'), 'one luggage card');
});

test('Airalo via Stay22 in extras only with a trip city; Trip.com nowhere', () => {
  assert.ok(!tripExtras({}).some((x) => x.source === 'airalo'));
  assert.equal(tripExtras({}, 'Rome').find((x) => x.source === 'airalo').link.url, 'https://www.stay22.com/allez/airalo?aid=fujintrip&address=Rome');
  assert.ok(!/trip\.com/i.test(src('../lib/partnerCatalog.ts').replace(/Not here on purpose: Trip\.com[^\n]*/, '')));
});

test('audit fixes are in place', () => {
  const app = src('../components/FujinApp.tsx');
  assert.match(app, /setSearch\(\(cur\) => \(cur && cur\.tab !== id \? null : cur\)\)/, 'a tab switch clears another tab’s results');
  assert.match(app, /key=\{searchQueryToParams\(search\)\}/, 'a new search remounts the results');
  const sr = src('../components/SearchResults.tsx');
  assert.ok(sr.includes('Sample activities (test data)'), 'sandbox activities behind a test-data disclosure');
  assert.ok(sr.includes('data-cruise-general="true"'), 'cruise estimates labelled general');
  for (const p of ['../app/hotels/[code]/page.tsx', '../app/activities/[code]/page.tsx']) {
    const s = src(p);
    assert.match(s, /robots: \{ index: false/);
    assert.match(s, /Test data: a sandbox/);
  }
  const lib = src('../app/trips/page.tsx');
  assert.ok(lib.includes('listPublicTrips(q, 60') && lib.includes('initialCards={initialCards}'), 'library listed on the server');
  assert.ok(src('../components/library/TripLibrary.tsx').includes('data-library-empty="none"'), 'empty state explains why');
});
