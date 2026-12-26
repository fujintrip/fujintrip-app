// What the real model got wrong on preview 7957282 (owner, Dec 19, 2026).
import { freeDay, openDays } from '../lib/dayPlan.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { maySay, namedDates, namedOrigin, sentenceGate } from '../lib/sayGuard.ts';
import { alignDays, chosenTotal, sanitizeTrip, tripNights } from '../lib/tripPlan.ts';
import { assemblePlan } from '../lib/planAssembly.ts';
import { homeProblem, offerProblem, openStays, nextStep } from '../lib/offerGuard.ts';
import { chosenBookLink, VRBO_CHOICE } from '../lib/planBookings.ts';
import { atAGlance, stepCount } from '../lib/plannerUi.ts';
import { groundWay, railProblem, withRail } from '../lib/railRoutes.ts';
import { parseOfferedOptions } from '../lib/plannerAgent.ts';
import { chosenFrom, resolveOption } from '../lib/choices.ts';

const J = [21.4858, 39.1925], M = [21.3891, 39.8579];
const act = (title, place, at, kind = 'activity') => ({ time: '10:00', title, kind, place, description: '', lat: at?.[0] ?? null, lng: at?.[1] ?? null, durationMin: 60, estCostUsd: 10 });
const day = (city, ...activities) => ({ date: null, city, title: `${city} day`, summary: 's', activities });
const stop = (city, nights, at) => ({ city, country: 'Saudi Arabia', nights, lat: at[0], lng: at[1], stayArea: '' });
const saudi = (extra = {}) => sanitizeTrip({ title: 'Jeddah and Makkah', summary: '', origin: 'New York', startDate: '2027-01-10', adults: 2, children: 2, child_ages: [7, 10], stops: [stop('Jeddah', 2, J), stop('Makkah', 4, M)],
  days: [day('Jeddah'), day('Jeddah', act('Al-Balad', 'Al-Balad', J)), day('Makkah'), day('Makkah', act('Makkah Museum', 'Makkah Museum', M)), day('Jeddah', act('Red Sea snorkeling', 'Obhur', [21.7, 39.1])), day('Jeddah'), day('Jeddah')], tiers: [], tips: [], food: [], ...extra });
const c = (step, label, usd, city = 'Jeddah', more = {}) => ({ step, label, usd, priceKind: usd === null ? 'none' : 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, city, place: null, own: false, ...more });
const picks = [c('arrival', 'Taxi', 25), c('flights', 'Nonstop', 3400), c('stay', 'Al-Hamra', 400), c('stay', 'Ajyad hotel', 500, 'Makkah'), c('activities', 'Red Sea snorkeling', 100, 'Jeddah', { lat: 21.7, lng: 39.1 }), c('food', 'Najd Village', 25), c('ground', 'Haramain High Speed Railway, Jeddah to Makkah', 90, 'Jeddah', { way: 'round_trip' })];

test('a total is said only when it is the picks’ own sum', () => {
  assert.equal(maySay('Your total comes to $2,000.', [1890]), false);
  assert.equal(maySay('Your total comes to $1,890.', [1890]), true);
  assert.equal(maySay('That is $4,800 altogether.', [4450]), false);
  assert.equal(maySay('The cheapest fare is $850 with one stop.', [1890]), true, 'a price of one thing is not a total');
});

test('steps are never announced by the model: the bar shows them', () => {
  for (const x of ['There is no transfer step left.', 'Every step is decided.', "Pick a card and we'll move on to ground travel.", 'Key West is a one-city trip, so no ground travel is needed.', 'The plan is ready to review in the panel.']) assert.equal(maySay(x, []), false, x);
  for (const x of ['Old Town is the base I’d pick.', 'Take the steps up to the castle.', 'The trip starts by the sea.']) assert.equal(maySay(x, []), true, x);
});

test('sentences split across chunks are still caught, the rest streams on', () => {
  let out = '';
  const g = sentenceGate(() => [1890], (t) => (out += t));
  for (const part of ['Old Town', ' it is. Your tot', 'al is $2,', '000. Which ', 'hotel fits?']) g.push(part);
  g.flush();
  assert.equal(out, 'Old Town it is. Which hotel fits?');
});

test('dates already given are recognised, so they are not asked again', () => {
  for (const x of ['Florida from JFK, Feb 12-16 2027', 'Jan 10 to 16', '10 January', '2027-02-12']) assert.ok(namedDates(x), x);
  for (const x of ['sometime in March', 'a week in 2027', 'we may go']) assert.equal(namedDates(x), false, x);
});

test('an origin already given is recognised, so it is not asked again', () => {
  for (const x of ['Florida trip from JFK, Feb 12-16 2027', 'Jeddah and Makkah, from New York', 'Leaving London in May']) assert.ok(namedOrigin(x), x);
  for (const x of ['Florida from Feb 12 to 16', 'from Monday', 'a week in Rome', 'from the beach']) assert.equal(namedOrigin(x), false, x);
});

const fl = { origin: 'New York', stops: [{ city: 'Miami Beach', nights: 2 }, { city: 'Orlando', nights: 2 }], days: [] };
const cards = (step, question, label = 'Nonstop') => ({ step, question, options: ['a', 'b', 'c'].map((x, i) => ({ label: `${label} ${x}`, detail: 'x', estUsd: 100 + i })) });

// Superseded Dec 25 2026 (owner: open-jaw by default, home from the LAST
// city): this test used to require the flight home from the first city.
test('flight cards go home from the city the plan flies home from', () => {
  const bad = cards('flights', 'Which flight style fits, round trip to Miami Beach and home from Miami Beach?');
  assert.match(homeProblem(bad, fl), /^Wrong way home: this plan is open-jaw.*home from Orlando, not Miami Beach/);
  const check = { chosen: [], lastUser: 'x', shownSteps: new Set(), pricedRetries: 0, trip: fl };
  assert.match(offerProblem(bad, check), /^Wrong way home/);
  assert.equal(offerProblem(bad, { ...check, homeRetries: 1 }), null); // sent back once, never a dead end
  assert.equal(homeProblem(bad, fl, 'we want a round trip to Miami Beach'), null, 'unless the traveler asked');
  for (const q of ['Which flight fits you?', 'JFK to Miami Beach, home from Orlando?', 'Home from Orlando?']) assert.equal(homeProblem(cards('flights', q), fl), null, q);
  assert.equal(homeProblem(bad, { ...fl, stops: [fl.stops[0]] }), null);
});

test('after a pick, cards without a step are not shown', () => {
  const pick = (step, label, city = null) => ({ step, label, usd: 1, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city, place: null, own: false });
  const some = [pick('arrival', 'Van'), pick('flights', 'Nonstop')];
  const all = [...some, pick('stay', 'A', 'Miami Beach'), pick('stay', 'B', 'Orlando'), pick('activities', 'Park'), pick('food', 'Cafe'), pick('ground', 'Train')];
  const base = { shownSteps: new Set(), pricedRetries: 0, trip: fl };
  const stray = cards(undefined, 'How do you get from the airport?');
  assert.match(offerProblem(stray, { ...base, chosen: all, lastUser: 'Train' }), /Every step is decided/);
  assert.match(offerProblem(stray, { ...base, chosen: some, lastUser: 'Nonstop' }), /next step is stay/);
  assert.equal(offerProblem(stray, { ...base, chosen: all, lastUser: 'Where else could we go?' }), null);
});

test('an empty diet is no diet, however it is spelled', () => {
  for (const dietary of ['""', "''", '“”', ' ', 'none', 'None.', 'N/A', 'no dietary needs']) assert.equal(saudi({ dietary }).dietary, undefined, JSON.stringify(dietary));
  assert.equal(saudi({ dietary: '"vegetarian, no nuts"' }).dietary, 'vegetarian, no nuts');
});

test('each day is in the city where that night’s bed is; things to do move to a day there', () => {
  const t = saudi();
  assert.deepEqual(t.days.map((d) => d.city), ['Jeddah', 'Jeddah', 'Makkah', 'Makkah', 'Makkah', 'Makkah', 'Makkah']);
  const at = t.days.find((d) => d.activities.some((a) => /snorkel/.test(a.title)));
  assert.equal(at.city, 'Jeddah');
  assert.equal(t.days.flatMap((d) => d.activities).length, 3, 'nothing is lost');
  assert.deepEqual(sanitizeTrip(t).days, t.days, 'aligning twice changes nothing');
});

test('a day trip keeps its town, and one-stop plans are left alone', () => {
  const stops = [{ ...stop('Lisbon', 3, [38.72, -9.14]) }, { ...stop('Porto', 2, [41.15, -8.62]) }];
  const days = [day('Lisbon'), day('Sintra', act('Pena Palace', 'Pena Palace', [38.79, -9.39])), day('Lisbon'), day('Porto'), day('Porto'), day('Porto')].map((d, i) => ({ ...d, day: i + 1 }));
  assert.deepEqual(alignDays(days, stops), days);
});

test('Saudi plan: snorkeling in Jeddah, the train back and the flight home on the last day, total untouched', () => {
  const t = saudi();
  const plan = assemblePlan(t, picks, {});
  const snorkel = plan.days.find((d) => d.lines.some((l) => /snorkel/i.test(l.title)));
  assert.equal(snorkel.city, 'Jeddah');
  const last = plan.days.at(-1).lines;
  assert.deepEqual(last.map((l) => l.title), ['Haramain High Speed Railway, Makkah to Jeddah', 'Fly home to New York']);
  assert.match(last.at(-1).note ?? '', /^From Jeddah\./);
  assert.match(last[0].note, /Included in your round-trip price/);
  assert.ok(last.every((l) => l.derived && l.item === null));
  assert.equal(plan.days.flatMap((d) => d.lines).reduce((n, l) => n + (l.item?.usd ?? 0), 0), chosenTotal(picks).totalUsd);
  const oneWay = assemblePlan(t, picks.map((x) => (x.step === 'ground' ? { ...x, way: 'one_way' } : x)), {}).days.at(-1).lines[0];
  assert.match(oneWay.note, /Not in your total yet/);
});

test('a route that comes back to a city asks for its stay once', () => {
  const t = saudi({ stops: [stop('Jeddah', 2, J), stop('Makkah', 3, M), stop('Jeddah', 1, J)] });
  assert.equal(tripNights(t), 6);
  assert.deepEqual(openStays(t, []), ['Jeddah', 'Makkah']);
  assert.equal(nextStep([...picks, ...openDays(t, picks).map(freeDay)], t), null);
  assert.ok(assemblePlan(t, picks, {}).days.flatMap((d) => d.lines).some((l) => l.title === 'Back in Jeddah'));
});

test('the same step count everywhere; extras and a second stay are not steps', () => {
  const all = [...picks, c('extras', 'Travel eSIM', null, null), ...openDays(saudi(), picks).map(freeDay)];
  assert.deepEqual(stepCount(saudi(), all.slice(0, -1)), { done: 4, of: 5 });
  assert.deepEqual(stepCount(saudi(), all), { done: 5, of: 5 });
  assert.equal(atAGlance(saudi(), all).find((g) => g.label === 'Chosen').value, '5/5');
  const p = readFileSync(new URL('../components/planner/Planner.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(p, /\$\{choices\.length\} chosen/);
});

test('a train price says one way or round trip, or it is no price', () => {
  const t = saudi();
  assert.equal(groundWay(t), 'round_trip');
  const train = { label: 'Haramain High Speed Railway, Jeddah to Makkah', detail: 'x', estUsd: 45 };
  assert.match(railProblem([train], t), /^No train card shown: .*round trip/);
  assert.equal(railProblem([{ ...train, way: 'round_trip' }], t), null);
  const [unknown] = withRail([train], t);
  assert.equal(unknown.estUsd, undefined);
  const [known] = withRail([{ ...train, way: 'round_trip' }], t);
  assert.equal(known.estUsd, 45);
  const parsed = parseOfferedOptions({ question: 'q', step: 'ground', options: [{ label: 'a', detail: 'b', est_usd: 10, trip_type: 'one_way' }, { label: 'c', detail: 'd' }] });
  assert.equal(parsed.options[0].way, 'one_way');
  assert.equal(chosenFrom('ground', resolveOption(parsed.options[0], null, {})).way, 'one_way');
});

test('Vrbo: a stay choice with its tracked link while the link is set, nothing without it', () => {
  const url = 'https://vrbo.com/affiliate/ROwWlZb';
  const on = chosenBookLink({ step: 'stay', label: VRBO_CHOICE, city: 'Miami' }, null, { slots: { VRBO_AFFILIATE_LINK: url } });
  assert.equal(on.url, url);
  assert.equal(on.source, 'vrbo');
  assert.match(on.label, /^Search on Vrbo/);
  assert.notEqual(chosenBookLink({ step: 'stay', label: VRBO_CHOICE, city: 'Miami' }, null, {})?.source, 'vrbo');
});

test('New trip never depends on a browser confirm box', () => {
  const p = readFileSync(new URL('../components/planner/Planner.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(p, /\bconfirm\(/);
  assert.match(p, /text: 'New trip started', snap: back/);
});
