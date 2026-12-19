// The ground step never hides a real train (owner, Dec 19, 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hasGround, railFor, railLegs, railProblem, withRail, RAIL_LINES } from '../lib/railRoutes.ts';
import { chosenBookLink } from '../lib/planBookings.ts';
import { nextStep, offerProblem } from '../lib/offerGuard.ts';
import { assemblePlan, settleFromDraft } from '../lib/planAssembly.ts';

const trip = (country, ...cities) => ({ title: 'T', summary: '', origin: null, startDate: '2027-01-10', endDate: null, adults: 2, children: 0, childAges: [], stops: cities.map((c) => { const [city, own] = Array.isArray(c) ? c : [c]; return { city, country: own ?? country, nights: 2, lat: 1, lng: 1, stayArea: '' }; }), days: [], tiers: [], tips: [], food: [] });
const omio = { slots: { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/x' } };
const car = { label: 'Rental car', detail: 'x', kind: 'ground', estUsd: 300 };
const driver = { label: 'Private driver', detail: 'x', kind: 'ground', estUsd: 500 };

test('Saudi: the Haramain line joins Jeddah, Makkah and Madinah, under any spelling', () => {
  assert.deepEqual(railLegs(trip('Saudi Arabia', 'Jeddah', 'Mecca', 'Medina')).map((g) => [g.line.id, g.from, g.to]), [['haramain', 'Jeddah', 'Makkah'], ['haramain', 'Makkah', 'Madinah']]);
  assert.equal(railFor(trip('Saudi Arabia', 'Jeddah', 'AlUla')).to, 'Madinah');
  assert.equal(railFor(trip('Saudi Arabia', 'Jeddah')).to, 'Makkah');
  assert.equal(railFor(trip('Saudi Arabia', 'Riyadh', 'Al-Ula')), null, 'no train is invented to AlUla');
  assert.equal(railFor(trip('Saudi Arabia', 'Riyadh', 'Dammam')).line.id, 'sar-east');
});

test('a Jeddah-only trip still has a ground step; a Lisbon-only one does not', () => {
  const done = ['arrival', 'flights', 'stay', 'activities', 'food'].map((step) => ({ step, label: step, usd: 1, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: false }));
  assert.equal(nextStep(done, trip('Saudi Arabia', 'Jeddah')), 'ground');
  assert.equal(nextStep(done, trip('Portugal', 'Lisbon')), null);
  assert.equal(hasGround(null), false);
});

test('cards without the train go back once, then the train is added without a price', () => {
  const t = trip('Saudi Arabia', 'Jeddah', 'Makkah');
  const offered = { step: 'ground', question: 'q', options: [car, driver, { ...car, label: 'Shared van' }] };
  const check = { chosen: [], lastUser: 'x', shownSteps: new Set(), pricedRetries: 0, trip: t };
  assert.match(offerProblem(offered, check), /^No train card: .*Haramain High Speed Railway from Jeddah to Makkah/);
  assert.equal(offerProblem(offered, { ...check, railRetries: 1 }), null);
  const out = withRail(offered.options, t);
  assert.equal(out.length, 3);
  const train = out.at(-1);
  assert.match(train.label, /Haramain High Speed Railway, Jeddah to Makkah/);
  assert.equal(train.estUsd, undefined, 'no fare is made up');
  assert.ok(train.facts.includes('Makkah: entry for Muslims only'));
});

test('the model’s own train card keeps its estimate and gets the line’s name', () => {
  const t = trip('Saudi Arabia', 'Jeddah', 'Makkah');
  const opts = [car, { label: 'High-speed train', detail: 'x', estUsd: 45, way: 'round_trip' }, driver];
  assert.equal(railProblem(opts, t), null);
  const out = withRail(opts, t);
  assert.equal(out[1].estUsd, 45);
  assert.match(out[1].label, /^Haramain/);
  const wrong = [car, { label: 'Riyadh to Jeddah train', detail: 'x', estUsd: 45 }, driver];
  assert.match(railProblem(wrong, trip('Saudi Arabia', 'Riyadh', 'Jeddah', 'Makkah')), /Haramain/);
});

test('links: the official railway site where Omio doesn’t sell, named as such; Omio where it does', () => {
  const ksa = trip('Saudi Arabia', 'Jeddah', 'Makkah');
  const l = chosenBookLink({ step: 'ground', label: railProblem([car], ksa) && 'Haramain High Speed Railway, Jeddah to Makkah', city: 'Jeddah' }, ksa, omio);
  assert.equal(l.url, 'https://sar.hhr.sa/');
  assert.equal(l.label, 'Search on the official Haramain railway site ↗');
  assert.match(l.disclosure, /earns nothing/);
  assert.equal(l.exact, false);
  assert.equal(chosenBookLink({ step: 'ground', label: 'Train to Porto' }, trip('Portugal', 'Lisbon', 'Porto'), omio).source, 'omio');
  assert.equal(chosenBookLink({ step: 'ground', label: 'Rental car' }, ksa, omio).source, 'discovercars');
  assert.equal(chosenBookLink({ step: 'ground', label: 'Intercity bus' }, ksa, omio), null, 'Omio is not offered where it does not sell');
});

test('known lines elsewhere follow the same rule, and names never cross countries', () => {
  for (const [c, a, b, id] of [['Japan', 'Tokyo', 'Kyoto', 'tokaido'], ['USA', 'Miami', 'Orlando', 'brightline'], ['Morocco', 'Marrakesh', 'Fes', 'oncf'], ['Italy', 'Rome', 'Florence', 'it'], ['South Korea', 'Seoul', 'Busan', 'ktx']]) assert.equal(railFor(trip(c, a, b))?.line.id, id, `${a}-${b}`);
  assert.equal(railFor(trip('', ['London', 'United Kingdom'], ['Paris', 'France'])).line.id, 'fr');
  assert.equal(railFor(trip('', ['Lagos', 'Nigeria'], ['Lisbon', 'Portugal'])), null);
  assert.equal(railFor(trip('Italy', 'Venice', 'Palermo')), null);
  for (const l of RAIL_LINES) assert.ok(l.omio ? l.url === null : /^https:\/\//.test(l.url), l.id);
});

test('"Just build it" and ready-made plans use the train where there is one', () => {
  const t = { ...trip('Saudi Arabia', 'Jeddah', 'Madinah'), days: [1, 2, 3, 4].map((day) => ({ day, date: null, city: day < 3 ? 'Jeddah' : 'Madinah', title: '', summary: '', activities: [] })) };
  const built = settleFromDraft(t, []);
  const g = built.find((c) => c.step === 'ground');
  assert.match(g.label, /Haramain High Speed Railway, Jeddah to Madinah/);
  assert.equal(g.usd, null);
  const line = (chosen) => assemblePlan(t, chosen, omio).days.flatMap((d) => d.lines.map((l) => ({ ...l, day: d.day }))).find((l) => l.step === 'ground');
  assert.equal(line(built).link.url, 'https://sar.hhr.sa/');
  assert.equal(line([]).link.url, 'https://sar.hhr.sa/');
  assert.equal(line(built).day, 3);
});
