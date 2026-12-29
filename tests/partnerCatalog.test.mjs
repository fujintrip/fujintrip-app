// Partner catalogue (Dec 24, 2026): Stay22 Allez links prefilled only from
// the traveller's own search; CJ / Awin / Bounce fixed links exactly as
// the owner gave them, never prefilled, never priced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FIXED_PARTNERS,
  flightDetailsLine,
  flightPartnerCards,
  isCityPassCity,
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
  // Booking.com on stays is its CJ link now; Stay22 Booking was the interim.
  assert.deepEqual(cards.map((c) => c.name), ['Expedia', 'Hotels.com', 'Vrbo', 'Agoda']);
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

test('flights: Kiwi via Stay22 prefilled, then Alternative Airlines, Iberia, Trip.com, Booking.com fixed; no price; never Expedia', () => {
  const f = flightPartnerCards({ from: 'New York', to: 'Rome', depart: '2027-03-10', ret: '2027-03-17', adults: 1 });
  assert.deepEqual(f.map((c) => c.id), ['stay22-kiwi', 'alternativeairlines', 'iberia', 'tripcomflights', 'bookingcj']);
  assert.equal(f[0].href, 'https://www.stay22.com/allez/kiwi?aid=fujintrip&address=Rome&checkin=2027-03-10&checkout=2027-03-17&adults=1');
  assert.equal(f[0].label, 'Check price on Kiwi.com ↗');
  for (const c of f.slice(1)) {
    assert.equal(c.href, FIXED_PARTNERS[c.id].url, `${c.id}: exactly as given`);
    assert.equal(c.enterThere, 'Enter there: New York → Rome · Mar 10 – Mar 17 · 1 adult');
    assert.equal(c.prefilled, false);
  }
  assert.ok(!f.some((c) => /expedia/i.test(c.href)));
  assert.equal(flightDetailsLine({ from: 'New York', to: 'Rome' }), 'New York → Rome', 'no dates invented');
  assert.ok(!flightPartnerCards({ from: 'New York', to: 'Rome' })[0].href.includes('checkin'));
  const cards = providerCards({ tripType: 'roundtrip', travelers: 1, typedDates: true, partners: f.map((c) => ({ id: c.id, name: c.name, link: c.href, label: c.label, prefilled: c.prefilled, enterThere: c.enterThere, disclosure: c.disclosure })) });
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

test('addendum links exactly as given; CityPASS only in the owner’s cities', () => {
  assert.equal(FIXED_PARTNERS.iberia.url, 'https://www.anrdoezrs.net/click-101959577-15736018');
  assert.equal(FIXED_PARTNERS.citypass.url, 'https://www.tkqlhce.com/click-101959577-15733674');
  assert.equal(FIXED_PARTNERS.tripcomflights.url, 'https://www.trip.com/flights/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589');
  assert.equal(FIXED_PARTNERS.tripcomhotels.url, 'https://www.trip.com/hotels/?Allianceid=11799950&SID=338868825&trip_sub1=&trip_sub3=D22637589');
  assert.equal(FIXED_PARTNERS.bookingcj.url, 'https://www.kqzyfj.com/click-101959577-17293139');
  for (const c of ['New York', 'NYC', 'Chicago', 'Boston', 'Seattle', 'San Francisco', 'Houston']) assert.ok(isCityPassCity(c), c);
  for (const c of ['Rome', 'Lisbon', 'Los Angeles', '']) assert.ok(!isCityPassCity(c), c);
  const sr = src('../components/SearchResults.tsx');
  assert.match(sr, /isCityPassCity\(query\.dest\)/);
  assert.ok(!/lufthansa|brussels/i.test(src('../lib/partnerCatalog.ts').replace(/Not here on purpose:[^\n]*/, '')));
});

test('Airalo via Stay22 in extras only with a trip city; Trip.com nowhere', () => {
  assert.ok(!tripExtras({}).some((x) => x.source === 'airalo'));
  assert.equal(tripExtras({}, 'Rome').find((x) => x.source === 'airalo').link.url, 'https://www.stay22.com/allez/airalo?aid=fujintrip&address=Rome');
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

test('planner flight step: without the Aviasales marker, flights still reach Alternative Airlines; LetsFG/Ignav earn nothing', async () => {
  const { otherLinks } = await import('../lib/planBookings.ts');
  const { commissionDisclosure } = await import('../lib/bookLinks.ts');
  // Only the fields the flight link reads.
  const t = { origin: 'New York', startDate: '2027-03-10', endDate: '2027-03-17', adults: 1, children: 0, childAges: [], stops: [{ city: 'Rome' }], airports: null };

  const f = otherLinks('flights', 'Rome', t, {}, null);
  assert.equal(f[0].source, 'alternativeairlines');
  assert.equal(f[0].url, FIXED_PARTNERS.alternativeairlines.url);
  assert.equal(f[0].hint, 'Enter New York to Rome, 2027-03-10 to 2027-03-17 there.');
  assert.match(f[0].disclosure, /may earn a commission/);
  assert.equal(commissionDisclosure('letsfg'), 'You book and pay on LetsFG’s site. Fujin earns nothing on this fare.');
  assert.match(commissionDisclosure('ignav'), /Fujin earns nothing on this fare\./);
  const cf = src('../components/planner/ChoiceFlow.tsx');
  assert.match(cf, /step === 'flights' && trip && [\s\S]{0,80}<PartnerCardList[\s\S]{0,120}flightPartnerCards\(/, 'flight sites shown in the planner flight step');
});

test('planner stay step: Agoda through Stay22, prefilled with the stop and its dates (Dec 29, 2026)', async () => {
  const { stayPartnerCards } = await import('../lib/planBookings.ts');
  const t = { startDate: '2027-05-10', adults: 2, children: 0, stops: [{ city: 'Lisbon', nights: 3 }, { city: 'Porto', nights: 2 }] };
  const porto = stayPartnerCards(t, 'Porto');
  assert.deepEqual(porto.map((c) => c.name), ['Agoda']);
  assert.equal(porto[0].href, 'https://www.stay22.com/allez/agoda?aid=fujintrip&address=Porto&checkin=2027-05-13&checkout=2027-05-15&adults=2');
  assert.equal(porto[0].label, 'Check price on Agoda ↗');
  assert.match(porto[0].disclosure, /may earn a commission/);
  // No dates on the plan: the city alone, nothing guessed.
  assert.equal(stayPartnerCards({ ...t, startDate: '' }, 'Lisbon')[0].href, 'https://www.stay22.com/allez/agoda?aid=fujintrip&address=Lisbon&adults=2');
  assert.deepEqual(stayPartnerCards(null, 'Lisbon'), []);
  assert.deepEqual(stayPartnerCards(t, '  '), []);
  const cf = src('../components/planner/ChoiceFlow.tsx');
  assert.match(cf, /step === 'stay' && trip && stepCity && \([\s\S]{0,40}<PartnerCardList[\s\S]{0,160}stayPartnerCards\(trip, stepCity\)/, 'hotel sites shown in the planner stay step');
});
