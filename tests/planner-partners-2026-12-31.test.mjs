import { test } from 'node:test';
import assert from 'node:assert/strict';
import { otherLinks, chosenBookLink } from '../lib/planBookings.ts';
import { linkCarriesTracking, BOOK_SOURCE_NAMES } from '../lib/bookLinks.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';

const trip = sanitizeTrip({
  title: 'Lisbon', summary: 's', origin: 'New York', startDate: '2027-03-10', endDate: '2027-03-17', adults: 2,
  stops: [{ city: 'Lisbon', lat: 38.7, lng: -9.1, days: 7 }],
  days: [{ day: 1, title: 'a', city: 'Lisbon', activities: [] }],
});

test('new built-in partners are tracked and named', () => {
  for (const [id, name] of [['tripcom', 'Trip.com'], ['bookingcj', 'Booking.com'], ['kiwi', 'Kiwi.com']]) {
    assert.equal(linkCarriesTracking(id, {}), true, id);
    assert.equal(BOOK_SOURCE_NAMES[id], name, id);
  }
});

test('flights step offers Trip.com, Kiwi.com, Booking.com and Alternative Airlines, all earning', () => {
  const links = otherLinks('flights', 'Lisbon', trip, {}, null);
  const sources = links.map((l) => l.source);
  for (const s of ['tripcom', 'kiwi', 'bookingcj', 'alternativeairlines']) assert.ok(sources.includes(s), s);
  assert.ok(links.every((l) => /may earn a commission/.test(l.disclosure)));
  const kiwi = links.find((l) => l.source === 'kiwi');
  assert.match(kiwi.url, /stay22\.com\/allez\/kiwi/);
  assert.match(kiwi.url, /checkin=2027-03-10/);
});

test('stay step adds Booking.com and Trip.com hotels; a stay pick always earns', () => {
  const sources = otherLinks('stay', 'Lisbon', trip, {}, null).map((l) => l.source);
  assert.ok(sources.includes('bookingcj'));
  assert.ok(sources.includes('tripcom'));
  assert.equal(chosenBookLink({ step: 'stay', city: 'Lisbon' }, trip, {})?.source, 'bookingcj');
});

test('arrival step adds Booking.com airport taxis', () => {
  assert.ok(otherLinks('arrival', 'Lisbon', trip, {}, null).some((l) => l.source === 'bookingcj'));
});

test('ground: Trip.com trains folded beside a real train leg, with that leg; none without one', () => {
  const jp = sanitizeTrip({ title: 'Japan', summary: 's', startDate: '2027-04-01', endDate: '2027-04-06', stops: [{ city: 'Tokyo', lat: 35.7, lng: 139.7, days: 3 }, { city: 'Kyoto', lat: 35.0, lng: 135.8, days: 2 }], days: [{ day: 1, title: 'a', city: 'Tokyo', activities: [] }] });
  assert.equal(chosenBookLink({ step: 'ground', label: 'Shinkansen train Tokyo to Kyoto' }, jp, {})?.source, 'rail', 'the official line keeps its card');
  const t = otherLinks('ground', 'Tokyo', jp, {}, 'rail').find((x) => x.source === 'tripcom');
  assert.ok(t, 'Trip.com trains beside it');
  assert.match(t.hint, /Tokyo to Kyoto/);
  assert.equal(otherLinks('ground', 'Lisbon', trip, {}, null).some((x) => x.source === 'tripcom'), false, 'one city, no train: no train link');
});
