// What the owner found on preview 04f3e39 (Dec 19, 2026), kept fixed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { sanitizeTrip, sanitizeChosen, stayNights, tripNights, chosenTotal } from '../lib/tripPlan.ts';
import { assemblePlan } from '../lib/planAssembly.ts';
import { coveredNights, fitCards, fitProblem, offerProblem, ownPicks } from '../lib/offerGuard.ts';
import { coverage } from '../lib/priceLabel.ts';
import { atAGlance } from '../lib/plannerUi.ts';
import { foodTitle } from '../lib/placeFit.ts';
import { railFor } from '../lib/railRoutes.ts';
import { chosenBookLink } from '../lib/planBookings.ts';
import { datedNights, maySay, namedNights, sentenceGate, withoutOldTotals } from '../lib/sayGuard.ts';
import { namedNewPlace } from '../lib/newPlace.ts';
register('./tsx-hooks.mjs', import.meta.url);
const { ChoiceCards, ChosenLine } = await import('../components/planner/ChoiceFlow.tsx');
const { PlanDays } = await import('../components/planner/PlanDays.tsx');
const { TripBar } = await import('../components/planner/TripBar.tsx');
const { TripView } = await import('../components/planner/TripCard.tsx');

const J = { city: 'Jeddah', country: 'Saudi Arabia', lat: 21.543, lng: 39.173, stayArea: 'Al-Hamra' };
const M = { city: 'Makkah', country: 'Saudi Arabia', lat: 21.389, lng: 39.858, stayArea: 'Ajyad' };
const act = (title, place, x = {}) => ({ time: '10:00', title, kind: 'sight', place, description: '', lat: null, lng: null, durationMin: 60, estCostUsd: 10, ...x });
const day = (city, ...activities) => ({ date: null, city, title: city, summary: '', activities });
const saudi = (x = {}, nights) =>
  sanitizeTrip({ title: 'Jeddah and Makkah, 7 nights', summary: 'x', origin: 'New York', startDate: '2027-01-10', endDate: '2027-01-18', adults: 2, children: 2, child_ages: [7, 10], budget: 'mid', pace: 'moderate', stops: [{ ...J, nights: 5 }, { ...M, nights: 2 }], days: ['Jeddah', 'Jeddah', 'Jeddah', 'Jeddah', 'Jeddah', 'Makkah', 'Makkah', 'Makkah'].map((c) => day(c)), tiers: [], tips: [], food: [{ city: 'Jeddah', dishes: [], restaurants: [{ name: 'Al Baik', area: 'Al-Balad', dish: 'Chicken', priceLevel: '$' }] }], ...x }, nights);
const pick = (step, label, x = {}) => ({ step, label, usd: 100, priceKind: 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, city: null, place: null, own: false, ...x });
const picks = [pick('arrival', 'Private car', { city: 'Jeddah' }), pick('flights', 'One-stop economy'), pick('stay', 'Al-Hamra', { city: 'Jeddah', facts: ['5 nights, whole party', 'Pool'] }), pick('stay', 'Ajyad', { city: 'Makkah' }), pick('activities', 'Al-Balad walk', { city: 'Jeddah' }), pick('food', 'Al Baik', { city: 'Jeddah' }), pick('ground', 'Haramain High Speed Railway, Jeddah to Makkah', { city: 'Jeddah', way: 'round_trip', place: 'Haramain High Speed Railway' })];
const sum = (t) => t.stops.reduce((n, s) => n + s.nights, 0);

test('the nights the traveler said are the nights of the whole trip, everywhere', () => {
  for (const t of [saudi({}, 8), saudi({ stops: [{ ...J, nights: 5 }, { ...M, nights: 2 }, { ...J, nights: 1 }] }), saudi({ days: ['Jeddah', 'Makkah'].map((c) => day(c)) }, 8), saudi({ days: Array.from({ length: 12 }, () => day('Jeddah')) }, 8)]) {
    assert.deepEqual([tripNights(t), sum(t), t.days.length, t.endDate], [8, 8, 9, '2027-01-18']);
    assert.equal(coveredNights(t, picks), 8);
    assert.match(coverage(picks, coveredNights(t, picks)).covered, /\b8 nights\b/);
    assert.equal(atAGlance(t, picks)[0].value, '9 days · 8 nights');
    assert.match(t.title, /8 nights/);
    assert.equal([...new Set(t.stops.map((s) => s.city))].reduce((n, c) => n + stayNights(t, c), 0), 8);
    // The same plan read back again says the same.
    assert.deepEqual(sanitizeTrip(t), t);
  }
});

test('only the nights of chosen stays count as covered', () => {
  const t = saudi({}, 8);
  assert.equal(coveredNights(t, picks.filter((c) => c.label !== 'Ajyad')), 5);
  assert.equal(coveredNights(t, picks.map((c) => (c.label === 'Ajyad' ? { ...c, label: 'Skipped', own: true } : c))), 5);
  assert.equal(coveredNights(t, picks.filter((c) => c.step !== 'stay')), 0);
});

test('a stay says the nights this trip has there, whatever its card said', () => {
  const t = saudi({ stops: [{ ...J, nights: 5 }, { ...M, nights: 2 }, { ...J, nights: 1 }] }, 8);
  const lines = assemblePlan(t, picks, {}).days.flatMap((d) => d.lines);
  assert.deepEqual(lines.find((l) => l.title === 'Al-Hamra').facts, ['6 nights', 'Pool']);
  assert.match(lines.find((l) => l.title === 'Back in Jeddah').note, /1 night more, part of your 6 nights in Jeddah/);
  const cards = { step: 'stay', question: 'Where to sleep for five nights?', options: ['A', 'B', 'C'].map((label) => ({ label, detail: 'Quiet, 5 nights', city: 'Jeddah', estUsd: 500, facts: ['Estimate for 5 nights', 'Pool'] })) };
  assert.match(fitProblem(cards, t), /^Wrong nights: .*6 nights in Jeddah \(all visits together\)/);
  const shown = fitCards(cards, t);
  assert.equal(shown.question, 'Where to sleep for 6 nights?');
  assert.deepEqual([shown.options[0].detail, shown.options[0].facts], ['Quiet, 6 nights', ['6 nights', 'Pool']]);
  assert.equal(shown.options[0].estUsd, 600, 'an estimate for 5 nights is not passed off as one for 6');
});

test('nights are read from what the traveler wrote', () => {
  for (const [x, n] of [['Feb 12-16 2027', 4], ['Jan 10 to Jan 18 2027', 8], ['Jan 28 to Feb 3', 6], ['Jeddah and Makkah, 8 nights', 8], ['eight nights in Saudi', 8], ['5 nights in Jeddah and 3 nights in Makkah', 8], ['8 nights: 6 nights in Jeddah and 2 nights in Makkah', 8], ['2 adults in May', null]]) assert.equal(namedNights(x), n, x);
  assert.equal(datedNights('Add 2 nights in Makkah'), null);
});

test('nights in the chat add up to the trip', () => {
  const real = { total: 8, stays: [6, 2] };
  for (const x of ['Five nights in Jeddah and two in Makkah.', 'A 7-night trip.', 'I planned 5 nights in Jeddah, then 2 nights in Makkah.']) assert.equal(maySay(x, [], real), false, x);
  for (const x of ['Six nights in Jeddah and two in Makkah.', 'Your 8 nights start in Jeddah.', 'Two nights in Makkah.', 'Jeddah has a long Corniche.']) assert.equal(maySay(x, [], real), true, x);
});

test('what a day holds is in that day’s city, also on the day the bed changes', () => {
  const days = ['Jeddah', 'Jeddah', 'Jeddah', 'Jeddah', 'Jeddah', 'Makkah', 'Makkah', 'Makkah', 'Makkah'].map((c) => day(c));
  days[5] = day('Makkah', act('Red Sea Mall', 'Red Sea Mall', { lat: 21.628, lng: 39.11 }), act('Lunch', 'Al Baik, Jeddah', { kind: 'food' }), act('Dinner', 'Al Baik', { kind: 'food' }), act('Corniche walk', 'Corniche', { city: 'Jeddah' }), act('Train to Makkah', 'Haramain', { kind: 'transport' }), act('Masjid al-Haram', 'Masjid al-Haram', { city: 'Makkah' }));
  const t = saudi({ days }, 8);
  assert.deepEqual(t.days[5].activities.map((a) => a.title), ['Train to Makkah', 'Masjid al-Haram']);
  const inJeddah = t.days.slice(0, 5).flatMap((d) => d.activities.map((a) => a.title));
  assert.deepEqual(inJeddah.sort(), ['Corniche walk', 'Dinner at Al Baik', 'Lunch at Al Baik', 'Red Sea Mall']);
  const plan = assemblePlan(t, [...picks, pick('activities', 'Red Sea Mall', { city: 'Makkah', day: 6, lat: 21.628, lng: 39.11 }), pick('food', 'Al Baik, Jeddah', { city: 'Makkah', day: 7, place: 'Al Baik, Jeddah' })], {});
  for (const d of plan.days) for (const x of [...d.lines.map((l) => l.title), ...d.ideas.map((i) => i.title)]) if (/Red Sea|Al Baik|Corniche/.test(x)) assert.equal(d.city, 'Jeddah', `${x} on day ${d.day}`);
});

test('the Haramain return runs from Makkah to Jeddah in its title and its tooltip', () => {
  assert.deepEqual([railFor(saudi({}, 8), 'Haramain, Makkah to Jeddah')].map((g) => [g.from, g.to]), [['Makkah', 'Jeddah']]);
  assert.match(chosenBookLink({ step: 'ground', label: 'Haramain High Speed Railway, Jeddah to Makkah' }, saudi({}, 8), {}).hint, /Enter Jeddah to Makkah/);
  for (const t of [saudi({}, 8), saudi({ stops: [{ ...J, nights: 5 }, { ...M, nights: 2 }, { ...J, nights: 1 }] }, 8)]) {
    const back = assemblePlan(t, picks, {}).days.flatMap((d) => d.lines).filter((l) => l.key.startsWith('ground|back'));
    assert.equal(back.length, 1);
    assert.equal(back[0].title, 'Haramain High Speed Railway, Makkah to Jeddah');
    assert.match(back[0].link.hint, /Enter Makkah to Jeddah/);
  }
});

test('every meal names its restaurant, or is left out', () => {
  for (const [title, place, want] of [['Stone crab in South Beach', "Joe's Stone Crab", "Joe's Stone Crab"], ['Cuban lunch', 'Versailles Restaurant, Little Havana', 'Cuban lunch at Versailles Restaurant'], ['Lunch at Versailles', 'Versailles Restaurant', 'Lunch at Versailles'], ['Dinner in Little Havana', 'Little Havana', null], ['Seafood dinner', '', null], ['Food tour of Little Havana', 'Little Havana', 'Food tour of Little Havana']]) assert.equal(foodTitle(title, place, 'Miami'), want, title);
  const t = saudi({ days: [day('Jeddah', act('Seafood dinner', 'Corniche', { kind: 'food' }), act('Grills', 'Barn Cafe', { kind: 'food' })), ...Array.from({ length: 8 }, () => day('Jeddah'))] }, 8);
  assert.deepEqual(t.days[0].activities.map((a) => a.title), ['Barn Cafe']);
  const cards = { step: 'food', question: 'Where to eat?', options: [{ label: 'Stone crab in South Beach', detail: 'x', place: "Joe's Stone Crab", city: 'Miami', estUsd: 190 }, { label: 'Dinner in Little Havana', detail: 'x', place: 'Little Havana', city: 'Miami', estUsd: 60 }, { label: 'Versailles', detail: 'x', place: 'Versailles Restaurant', city: 'Miami', estUsd: 50 }] };
  const check = { chosen: [], lastUser: 'x', shownSteps: new Set(), pricedRetries: 1, trip: null };
  assert.match(offerProblem(cards, check), /^Wrong food cards/);
  assert.equal(offerProblem(cards, { ...check, fitRetries: 1 }), null);
  assert.deepEqual(fitCards(cards, null).options.map((o) => o.label), ["Joe's Stone Crab", 'Versailles']);
  assert.equal(sanitizeChosen([pick('food', 'Stone crab in South Beach', { place: "Joe's Stone Crab", city: 'Miami' })])[0].label, "Joe's Stone Crab");
});

test('a whole request for elsewhere is a new trip, typed into any conversation', () => {
  const t = saudi({}, 8);
  for (const x of ['Florida trip from JFK, Feb 12-16 2027, 2 adults', 'Florida trip to Miami and Orlando from JFK, Feb 12-16 2027', 'Three days in Rome with my wife', 'Tokyo']) assert.ok(namedNewPlace(x, t), x);
  for (const x of ['Saudi Arabia, Jeddah and Makkah, 8 nights', 'Add 2 nights in Medina', 'My dates: Jan 10 to Jan 18', 'Abraj Al Bait area stay', '2 adults from Boston', 'A day trip to Taif before Makkah', 'Change my stay choice to: Rome Hotel, 2 nights']) assert.equal(namedNewPlace(x, t), null, x);
});

test('a step that is sent back is not introduced twice', () => {
  let out = '';
  const gate = sentenceGate(() => [], (x) => (out += x));
  for (let i = 0; i < 2; i++) {
    gate.reset();
    gate.push('Next, where to sleep.');
    gate.flush();
  }
  assert.equal(out, 'Next, where to sleep.');
});

test('an old conversation never shows another total, nor another trip’s picks', () => {
  const total = chosenTotal(picks).totalUsd;
  assert.equal(withoutOldTotals(`All set. Your total is $4,800. Enjoy!\n\nYour picks come to $${total}.`, [total]), `All set. Enjoy!\n\nYour picks come to $${total}.`);
  assert.equal(withoutOldTotals('The nonstop is $612 with TAP.', []), 'The nonstop is $612 with TAP.');
  const florida = sanitizeTrip({ title: 'Florida', stops: [{ city: 'Miami', country: 'USA', nights: 4, lat: 25.76, lng: -80.19 }], days: [] });
  assert.deepEqual(ownPicks(florida, picks), []);
  assert.deepEqual(ownPicks(saudi({}, 8), picks), picks);
  assert.deepEqual(ownPicks(florida, [pick('stay', 'South Beach', { city: 'Miami Beach' })]).length, 1);
});

// ---- words on the page ------------------------------------------------
const noop = () => {};
const t8 = saudi({}, 8);
const cfg = { slots: { VRBO_AFFILIATE_LINK: 'https://vrbo.com/affiliate/x', vrbo: 'https://vrbo.com/affiliate/x' }, expediaCamref: '1100l6ANw6', expediaCreativeRef: '1100l68075' };
const offer = fitCards({ step: 'stay', question: 'Where will you stay in Jeddah?', options: ['Al-Balad', 'Al-Hamra', 'Corniche'].map((label, i) => ({ label, detail: 'Quiet', kind: 'stay', city: 'Jeddah', estUsd: 400 + i * 100, facts: ['Pool'] })) }, t8);
const acts = { busy: false, onChange: noop, onRemove: noop, onAddIdea: noop, onBooked: noop };
const screens = {
  cards: () => h(ChoiceCards, { offer: { ...offer, at: 'a' }, trip: t8, flights: null, stays: {}, affiliates: cfg, saved: new Set(), onSave: noop, busy: false, foldedLine: null, previous: 'Flights', canBuild: true, onPick: noop, onSkip: noop, onKeep: noop, onPrevious: noop, onBuild: noop, onSomethingElse: noop, onFilter: noop, onAnswer: noop }),
  chosen: () => h(ChosenLine, { item: { ...picks[2], why: 'the middle option' }, trip: t8, affiliates: cfg, onReopen: noop, busy: false }),
  bar: () => h(TripBar, { trip: t8, chosen: picks, current: null, action: 'book', slim: false, onOpen: noop, onAction: noop }),
  days: () => h(PlanDays, { plan: assemblePlan(t8, picks, cfg), photos: {}, weather: null, focusKey: null, onPoint: noop, act: acts, more: () => null }),
  trip: () => h(TripView, { trip: t8, chosen: picks, flights: null, stays: {}, busy: false, dark: false, unlocked: true, affiliates: cfg, evidence: { community: null, tips: [], videos: null }, save: { id: null, visibility: 'private', forkedFrom: null }, setSave: noop, onReopen: noop, onAddIdea: noop, onRemove: noop, onStep: noop, onBuild: noop, onBooked: noop }),
};
const entities = (x) => x.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
/** Every piece of text on the page, each trimmed as page readers do. */
const pieces = (html) => entities(html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '')).split(/<!--.*?-->|<[^>]+>/).map((x) => x.trim()).filter(Boolean);

test('no sentence is split where a word joins the next (Stayin, on Expedia, for 2, 8 nights)', () => {
  for (const [name, make] of Object.entries(screens)) {
    const html = renderToString(make());
    // React marks two pieces of text side by side with an empty comment.
    const split = [...html.matchAll(/([^<>]{0,30})<!-- -->([^<>]{0,30})/g)].filter((m) => m[1].trim() && m[2].trim()).map((m) => `${m[1]}|${m[2]}`);
    assert.deepEqual(split, [], name);
    assert.doesNotMatch(pieces(html).join('\n'), /\b(Stayin|apartmentsin|onExpedia|onVrbo|for\d|\d+(nights?|adults?|days?)\b|nights?in)/, name);
  }
});

test('the words of a stay step, word for word', () => {
  const text = pieces(renderToString(screens.cards()));
  for (const want of ['Where will you stay in Jeddah?', '~$400', 'for 2 adults + kids 7 & 10 · $100 each · lowest here', 'Estimate by Fujin AI, not a quote. Taxes and fees may be extra.', '5 nights · Pool', 'Search deals', 'search on Vrbo · enter your trip there', 'Houses and apartments in Jeddah, good for families and groups. Photos and prices are on Vrbo.']) assert.ok(text.includes(want), `${want}\nin ${JSON.stringify(text)}`);
  assert.deepEqual(pieces(renderToString(screens.chosen())).slice(0, 3), ['Stay in Jeddah', 'Al-Hamra · 5 nights', 'Fujin picked the middle option.']);
  assert.ok(pieces(renderToString(screens.bar())).includes('Jan 10–18, 2027 · 2 adults + kids 7 & 10'));
  const card = pieces(renderToString(screens.trip())).join(' ');
  assert.match(card, /Jan 10–18, 2027 · 8 nights · 2 adults \+ kids 7 & 10/);
  assert.match(card, /9 days · 8 nights/);
  assert.match(card, /Covered: airport transfer, flights, 8 nights,/);
});
