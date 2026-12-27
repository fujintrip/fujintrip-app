// In-chat choice builder (Dec 19, 2026): picks by slot, links on every
// card and line, a plan made of picks only, "just build it", extras, and
// no trip ever carrying another trip's choices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { carryDetails, chosenTotal, keptPhoto, sanitizeChosen, sanitizeTrip, slotOf, withChoice } from '../lib/tripPlan.ts';
import { countedTurns, isFlowTap, isNewDestination, nextStep, offerProblem, openStays, pruneChoices, stayCity, wantsBuild } from '../lib/offerGuard.ts';
import { freeDay } from '../lib/dayPlan.ts';
import { assemblePlan, centreDistance, draftPick, mapTrip, settleFromDraft } from '../lib/planAssembly.ts';
import { chosenBookLink, otherLinks, tripExtras, VRBO_CHOICE } from '../lib/planBookings.ts';
import { coverage, feesLine, priceTag, sourceLine } from '../lib/priceLabel.ts';
import { overBudget, pickNote } from '../lib/plannerUi.ts';
import { chosenFrom, orderByTier, resolveOption, topThree } from '../lib/choices.ts';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';
import { parseSettled, SYSTEM_PROMPT, TOOLS } from '../lib/plannerAgent.ts';
import { locationNames, samePlaceName, tripadvisorPlace, __resetTripadvisor } from '../lib/tripadvisor.ts';
import { parseMediaList } from '../lib/wikipedia.ts';
import { pickImages } from '../lib/viator.ts';
import { placeCard } from '../lib/placeCards.ts';
import { publicPlan } from '../lib/tripLibrary.ts';
import { planToPdf } from '../lib/planDownload.ts';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const CFG = affiliatesFromEnv({ TRAVELPAYOUTS_MARKER: '821524', TRAVELPAYOUTS_PROGRAM_AIRALO: '8310', TRAVELPAYOUTS_PROGRAM_WELCOMEPICKUPS: '8919', TRAVELPAYOUTS_PROGRAM_AVIASALES: '4114', EXPEDIA_AFFILIATE_ID: '1100l6ANw6', OMIO_AFFILIATE_LINK: 'https://omio.example/x', AVIASALES_LINK_TEMPLATE: 'https://tp.media/r?marker=821524&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2F{origin}{depart_ddmm}{destination}{return_ddmm}{adults}' });
const AT = { Porto: [41.15, -8.61] };
const spot = (city) => ({ lat: (AT[city] ?? [38.7])[0], lng: (AT[city] ?? [0, -9.1])[1] });
const act = (title, city, cost, kind = 'sight', time = '10:00') => ({ time, title, kind, place: title, description: 'd', ...spot(city), durationMin: 60, estCostUsd: cost });
const trip = (cities, extra = {}) =>
  sanitizeTrip({ title: `Trip to ${cities[0]}`, summary: 's', origin: 'New York', startDate: '2027-05-10', adults: 2, children: 0, budget: 'mid', pace: 'moderate', stops: cities.map((city) => ({ city, country: 'X', nights: 2, ...spot(city), stayArea: 'Centre' })), days: cities.flatMap((city, i) => Array.from({ length: i === cities.length - 1 ? 3 : 2 }, (_, d) => ({ city, title: `Draft ${city}`, summary: 'draft words', activities: [act(`${city} sight ${d}`, city, 20), act(`${city} lunch ${d}`, city, 15, 'food', '13:00')] }))), tiers: [{ name: 'Best value', totalUsd: 2000, flightsUsd: 900, staysUsd: 800, note: '' }], tips: [], food: [], ...extra });
const c = (step, label, usd = 100, extra = {}) => ({ step, label, usd, priceKind: usd === null ? 'none' : 'estimate', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: false, ...extra });

// ---- no state from another trip ------------------------------------------------
test('Florida never inherits Saudi Arabia: the shared start city is not a shared destination', () => {
  const saudi = trip(['Riyadh']);
  const florida = trip(['Miami', 'Orlando']);
  // Both plans list their travel day under the start city, as the model wrote them.
  for (const t of [saudi, florida]) t.days.unshift({ day: 0, date: null, city: 'New York', title: 'Fly', summary: '', activities: [] });
  const saudiPicks = [c('flights', 'SV nonstop', 1200), c('stay', 'Olaya', 500, { city: 'Riyadh' })];
  assert.equal(chosenTotal(saudiPicks).totalUsd, 1700);
  assert.equal(isNewDestination(saudi, florida), true);
  assert.equal(isNewDestination(saudi, trip(['Riyadh', 'AlUla'])), false, 'adding a stop is the same trip');
  const page = src('components/planner/Planner.tsx');
  assert.match(page, /if \(ev\.fresh === true\) \{\s+closeTrip\(\);/);
  assert.match(page, /case 'new':[\s\S]{0,260}closeTrip\(\);\s+setTrip\(null\);/);
  const fresh = page.slice(page.indexOf('const closeTrip = ()'), page.indexOf('const watchdog'));
  for (const x of ['setOffer(null)', 'setPlanShown(false)', 'choicesRef.current = []', 'setChoices([])', 'setHistory({})', 'setOpenedBooking(false)', 'setSave(']) assert.ok(fresh.includes(x), x);
  const reset = page.slice(page.indexOf('const reset = ()'), page.indexOf('/** Everything as it stands now'));
  for (const x of ['setChoices([])', 'choicesRef.current = []', 'setPlanShown(false)', 'setOffer(null)', 'setUndo(back', 'changing.current = null']) assert.ok(reset.includes(x), x);
});

// ---- picks by slot -----------------------------------------------------------------
test('one flight, one stay per stop, many activities; a skip and a pick replace each other', () => {
  let x = [];
  for (const i of [c('flights', 'A', 900), c('stay', 'Alfama', 300, { city: 'Lisbon' }), c('stay', 'Ribeira', 200, { city: 'Porto' }), c('activities', 'Tram'), c('activities', 'Tower')]) x = withChoice(x, i);
  assert.equal(x.length, 5);
  x = withChoice(x, c('flights', 'B', 700));
  assert.deepEqual(x.map((i) => i.label), ['B', 'Alfama', 'Ribeira', 'Tram', 'Tower'], 'a change keeps its place and everything after it');
  x = withChoice(x, c('activities', 'Sailing'), slotOf(c('activities', 'Tram')));
  assert.deepEqual(x.filter((i) => i.step === 'activities').map((i) => i.label), ['Sailing', 'Tower']);
  const skipped = withChoice(x, c('activities', 'Skipped', null, { own: true }));
  assert.deepEqual(skipped.filter((i) => i.step === 'activities').map((i) => i.label), ['Skipped']);
  assert.deepEqual(withChoice(skipped, c('activities', 'Tower')).filter((i) => i.step === 'activities').map((i) => i.label), ['Tower']);
  assert.equal(sanitizeChosen(x).length, 5, 'all of it survives a save');
});

test('the stay step waits for every stop; picks for a stop that left the trip go with it', () => {
  const t = trip(['Lisbon', 'Porto']);
  const x = [c('arrival', 'Van'), c('flights', 'A'), c('stay', 'Alfama', 300, { city: 'Lisbon' }), c('activities', 'Tower', 20, { city: 'Porto' })];
  assert.deepEqual(openStays(t, x), ['Porto']);
  assert.equal(nextStep(x, t), 'stay');
  assert.equal(stayCity(t, x, null), 'Porto');
  assert.deepEqual(openStays(t, [c('stay', 'Skipped', null, { own: true })]), [], 'skipped without naming a stop covers them all');
  const { kept, dropped } = pruneChoices(trip(['Lisbon']), t, x);
  assert.deepEqual(dropped.map((i) => i.label), ['Tower']);
  assert.equal(kept.length, 3);
  const stay = { question: 'q', step: 'stay', options: [1, 2, 3].map((n) => ({ label: `s${n}`, detail: '', city: 'Porto', estUsd: n })) };
  const check = { chosen: x, lastUser: 'Alfama', shownSteps: new Set(), pricedRetries: 0, trip: t };
  assert.equal(offerProblem(stay, check), null, 'the second stop gets its own stay cards');
  assert.match(offerProblem({ ...stay, options: stay.options.map((o) => ({ ...o, city: 'Lisbon' })) }, { ...check, chosen: [...x, c('stay', 'P', 1, { city: 'Porto' })] }), /already decided/);
  assert.match(offerProblem({ ...stay, options: stay.options.map((o) => ({ ...o, city: 'Tokyo' })) }, check), /^Wrong trip/);
});

// ---- details told once ----------------------------------------------------------------
test('kids’ ages, diet and budget ride along when a later plan leaves them out', () => {
  const first = trip(['AlUla'], { children: 2, child_ages: [7, 10], dietary: 'halal, no nuts', budget_usd: 4000 });
  assert.deepEqual([first.childAges, first.dietary, first.budgetUsd], [[7, 10], 'halal, no nuts', 4000]);
  const later = carryDetails(first, trip(['AlUla'], { children: 2 }));
  assert.deepEqual([later.childAges, later.dietary, later.budgetUsd], [[7, 10], 'halal, no nuts', 4000]);
  assert.equal(carryDetails(first, trip(['AlUla'], { children: 1 })).childAges, undefined, 'another number of kids: their ages are not guessed');
  assert.equal(overBudget(first, [c('flights', 'A', 4120)]), '$120 over your $4,000 budget');
  assert.equal(overBudget(first, [c('flights', 'A', 4000)]), null);
  const open = publicPlan({ ...first, airports: { from: 'JFK', to: 'ULH' } });
  // Superseded Dec 27, 2026 (private by default + maskPlanForPublic): the public copy
  // leaves the departure city out entirely (was null) and keeps only the arrival airport.
  assert.deepEqual([open.origin ?? null, open.dietary, open.budgetUsd, open.airports], [null, undefined, undefined, { to: 'ULH' }], 'a shared trip tells nobody where you start, what you eat or spend');
  assert.ok(!('origin' in open) && !('startDate' in open) && !('endDate' in open), 'no departure city or exact dates in a shared trip');
});

// ---- links -----------------------------------------------------------------------------
test('"Book on" only for that very offer; every other tracked link is called a search', () => {
  const t = { ...trip(['Lisbon']), airports: { from: 'JFK', to: 'LIS' } };
  const l = (x) => chosenBookLink(x, t, CFG);
  const viator = 'https://www.viator.com/tours/Lisbon/x/d538-1?pid=P00333805&medium=api';
  assert.equal(l({ step: 'flights', liveUrl: 'https://letsfg.co/b/1' }).label, 'Book on LetsFG ↗');
  assert.equal(l({ step: 'activities', liveUrl: viator }).label, 'Book on Viator ↗');
  assert.equal(l({ step: 'flights', liveUrl: 'https://evil.example/pay' }).source, 'aviasales', 'a link we do not know is never used');
  const flight = l({ step: 'flights', label: 'Nonstop' });
  assert.match(decodeURIComponent(flight.url), /search\/JFK1005LIS1405?2$|search\/JFK1005LIS\d{4}2$/, 'the search opens on the route and dates');
  for (const [x, label] of [
    [{ step: 'flights', label: 'Nonstop' }, 'Search on Aviasales ↗'],
    [{ step: 'stay', label: 'Alfama', place: 'Alfama', city: 'Lisbon' }, 'Search on Expedia ↗'],
    [{ step: 'activities', label: 'Belém Tower', place: 'Belém Tower', city: 'Lisbon' }, 'Search on Tiqets ↗'],
    [{ step: 'activities', label: 'Sailing', city: 'Lisbon' }, 'Search on Viator ↗'],
    [{ step: 'arrival', label: 'Private transfer', city: 'Lisbon' }, 'Search on Welcome Pickups ↗'],
    [{ step: 'arrival', label: 'Rental car', city: 'Lisbon' }, 'Search on DiscoverCars ↗'],
    [{ step: 'ground', label: 'Fast train', city: 'Lisbon' }, 'Search on Omio ↗'],
    [{ step: 'food', label: 'Lisbon food tour', city: 'Lisbon' }, 'Search on Viator ↗'],
  ]) {
    assert.equal(l(x).label, label);
    assert.equal(l(x).exact, false);
  }
  assert.equal(l({ step: 'arrival', label: 'Metro, on my own', city: 'Lisbon' }), null, 'the metro has nothing to book');
  // Dec 25, 2026: a restaurant is never sent to a food-tour search; a free sight never to Viator.
  assert.equal(l({ step: 'food', label: 'Belcanto', place: 'Belcanto', city: 'Lisbon' }), null, 'a restaurant is not a food tour');
  assert.equal(l({ step: 'activities', label: 'Stroll the Jardim da Estrela park', city: 'Lisbon' }), null, 'a free park has nothing to book');
  assert.equal(l({ step: 'activities', label: 'Miradouro de Santa Luzia', city: 'Lisbon', usd: 0 }), null, 'free is free');
  assert.equal(l({ step: 'activities', label: 'Sintra guided tour', city: 'Lisbon' }).source, 'viator');
  assert.deepEqual(otherLinks('activities', 'Lisbon', t, CFG, 'viator').map((x) => x.source), ['tiqets', 'klook', 'getyourguide', 'kkday', 'wegotrip', 'gocity']);
  assert.ok(otherLinks('activities', 'Lisbon', t, CFG, 'viator').filter((x) => ['kkday', 'wegotrip', 'gocity'].includes(x.source)).every((x) => /^Search on /.test(x.label)), 'a partner homepage is a search');
});

test('SafetyWing and Vrbo: nothing until the owner’s link is set; Bounce live with its built-in link', () => {
  const off = affiliatesFromEnv({});
  // The Travelpayouts short links (Dec 20) carry their own tracking.
  // Dec 26, 2026: saily, compensair and bikesbooking join the extras (owner: wire every approved extra).
  const TP = new Set(['radicalstorage', 'gocity', 'yesim', 'airhelp', 'saily', 'compensair', 'bikesbooking']);
  const own = (cfg) => tripExtras(cfg).filter((x) => !TP.has(x.source));
  assert.deepEqual(own(off).map((x) => [x.source, x.link.url]), [['bounce', 'https://go.bounce.com/FUJINTRIP85682564936']]);
  assert.deepEqual(tripExtras(off).map((x) => x.source), ['bounce', 'gocity', 'yesim', 'airhelp', 'saily', 'compensair', 'bikesbooking']);
  assert.ok(!otherLinks('stay', 'Lisbon', trip(['Lisbon']), off, null).some((x) => x.source === 'vrbo'));
  assert.deepEqual(own(CFG).map((x) => x.source), ['airalo', 'bounce'], 'no lounge card without its own program');
  assert.ok(!tripExtras(CFG).some((x) => x.source === 'yesim'), 'one eSIM card');
  const on = affiliatesFromEnv({ SAFETYWING_AFFILIATE_LINK: 'https://safety.example/a?ref=1', VRBO_AFFILIATE_LINK: 'https://vrbo.example/b', BOUNCE_AFFILIATE_LINK: 'https://bounce.example/c' });
  assert.deepEqual(own(on).map((x) => [x.source, x.link.url]), [['safetywing', 'https://safety.example/a?ref=1'], ['bounce', 'https://go.bounce.com/FUJINTRIP85682564936']]);
  assert.ok(!tripExtras(on).some((x) => x.source === 'radicalstorage'), 'one luggage card');
  assert.equal(chosenBookLink({ step: 'stay', label: VRBO_CHOICE, city: 'Lisbon' }, trip(['Lisbon']), on).url, 'https://vrbo.example/b');
  assert.notEqual(chosenBookLink({ step: 'stay', label: VRBO_CHOICE, city: 'Lisbon' }, trip(['Lisbon']), CFG)?.source, 'vrbo');
  assert.deepEqual(own(affiliatesFromEnv({ SAFETYWING_AFFILIATE_LINK: 'safety-id-123' })).map((x) => x.source), ['bounce'], 'a bare id is not a link');
});

// ---- the plan made of picks ---------------------------------------------------------------
test('final plan: only picks, each on one line with its link; total = the lines; ideas and extras apart', () => {
  const t = trip(['Lisbon', 'Porto']);
  const picks = [c('arrival', 'Private car', 40, { city: 'Lisbon' }), c('flights', 'TAP', 900), c('stay', 'Alfama', 300, { city: 'Lisbon' }), c('stay', 'Ribeira', 200, { city: 'Porto' }), c('activities', 'Lisbon sight 1', 40, { city: 'Lisbon' }), c('activities', 'Port cellar', 60, { city: 'Porto' }), c('food', 'Skipped', null, { own: true }), freeDay(1), freeDay(4), freeDay(5), c('ground', 'Fast train', 70), c('extras', 'Travel eSIM', null)];
  const p = assemblePlan(t, picks, CFG);
  const lines = p.days.flatMap((d) => d.lines);
  assert.deepEqual(lines.filter((l) => !l.derived).map((l) => l.title).sort(), picks.filter((x) => !x.own && x.step !== 'extras').map((x) => x.label).sort());
  assert.equal(lines.reduce((n, l) => n + (l.item?.usd ?? 0), 0), chosenTotal(picks).totalUsd);
  assert.ok(lines.every((l) => l.link), 'a link on every line');
  assert.deepEqual(p.extras.map((l) => [l.title, l.link.source]), [['Travel eSIM', 'airalo']]);
  assert.deepEqual(p.open, []);
  const day = (title) => p.days.find((d) => d.lines.some((l) => l.title === title)).day;
  assert.equal(day('Lisbon sight 1'), 2, 'on the day the draft had it');
  assert.equal(day('Ribeira'), 3);
  assert.equal(day('Fast train'), 3);
  assert.ok(p.days.flatMap((d) => d.ideas).some((i) => i.title === 'Lisbon sight 0'));
  assert.ok(!JSON.stringify(p.days.map((d) => [d.title, d.summary])).includes('raft'), 'nothing from the draft’s wording passes as chosen');
  assert.equal(mapTrip(t, p).days[0].activities.length, p.days[0].lines.length, 'pin 1:0 is line 1:0');
});

test('a ready-made plan: every line has its link, travel and beds included', () => {
  const p = assemblePlan(trip(['Lisbon', 'Porto']), [], CFG);
  const lines = p.days.flatMap((d) => d.lines);
  // Restaurants have no booking partner: no link rather than a food-tour search (Dec 25, 2026).
  assert.ok(lines.filter((l) => l.step !== 'food').every((l) => l.link), lines.filter((l) => !l.link && l.step !== 'food').map((l) => l.title).join());
  assert.ok(lines.filter((l) => l.step === 'food').every((l) => !l.link || l.link.source !== 'viator'));
  for (const step of ['flights', 'arrival', 'stay', 'ground', 'activities', 'food']) assert.ok(lines.some((l) => l.step === step), step);
  assert.equal(p.fromPicks, false);
});

test('"Just build it": every open step gets a pick from the draft, decided ones stay, total = picks', () => {
  for (const x of ['Just build it.', 'just build it for me', 'skip choices', 'do everything', '5 days in Lisbon, just plan it']) assert.ok(wantsBuild(x), x);
  for (const x of ['Lisbon in May', 'build up slowly', 'is it just a plan?', 'Skip the stay step.']) assert.ok(!wantsBuild(x), x);
  assert.ok(isFlowTap('Just build it.', []));
  assert.equal(countedTurns(['Lisbon', 'Just build it.'], []), 1, 'the button is free');
  const t = trip(['Lisbon', 'Porto']);
  const all = settleFromDraft(t, [c('flights', 'My flight', 500)]);
  assert.equal(nextStep(all, t), null);
  assert.equal(all.find((x) => x.step === 'flights').label, 'My flight');
  assert.equal(all.filter((x) => x.step === 'stay').reduce((n, x) => n + x.usd, 0), 800, 'the plan’s own stay estimate, split over nights');
  assert.equal(all.find((x) => x.label === 'Lisbon sight 0').usd, 40, '$20 each for two');
  assert.ok(all.every((x) => x.priceKind !== 'live'));
  assert.equal(all.find((x) => x.step === 'arrival').usd, null, 'no estimate, so no price');
  const p = assemblePlan(t, all, CFG);
  assert.ok(p.days.flatMap((d) => d.lines).filter((l) => l.step !== 'food').every((l) => l.link));
  assert.ok(!JSON.stringify(all).includes('New York'), 'labels never carry the start city into a shared trip');
  assert.deepEqual(parseSettled({ picks: [{ step: 'stay', label: 'A', city: 'Lisbon', est_usd: 1 }, { step: 'stay', label: 'B', city: 'Lisbon' }, { step: 'activities', label: 'x', city: 'y' }, { step: 'stay', label: 'C', city: 'Porto' }] }).map((x) => x.option.label), ['A', 'C']);
  assert.ok(TOOLS.some((x) => x.name === 'settle_steps'));
  assert.equal(draftPick(t, act('Free view', 'Lisbon', 0), 1, 'Lisbon').usd, 0);
});

test('PDF: the same lines and links as the page, and no second list', () => {
  const t = { ...trip(['Lisbon']), chosen: [c('flights', 'TAP', 900), c('stay', 'Alfama', 300, { city: 'Lisbon', place: 'Alfama' }), c('activities', 'Lisbon sight 1', 40, { city: 'Lisbon' })] };
  const txt = Buffer.from(planToPdf(t, CFG)).toString('latin1');
  const want = assemblePlan(t, t.chosen, CFG).days.flatMap((d) => d.lines).map((l) => l.link.url);
  // The route map link (Dec 21) is not a booking line.
  const links = [...txt.matchAll(/\/URI \((https:[^)]*)\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('https://www.google.com/maps/'));
  assert.deepEqual(links.slice().sort(), want.slice().sort());
  assert.ok(/Fly home (to|from) \w+/.test(txt));
  assert.ok(!txt.includes('Book it'));
  assert.ok(!txt.includes('Lisbon lunch'), 'an idea nobody picked is not in the PDF');
});

// ---- words next to a price --------------------------------------------------------------------
test('Live, Cached, Estimate: by how old the price is; silence from the source is said', () => {
  const now = Date.parse('2026-12-19T12:00:00Z');
  const live = { usd: 10, priceKind: 'live', source: 'LetsFG live fares', checkedAt: '2026-12-19T11:50:00Z' };
  assert.equal(priceTag(live, now), 'Live');
  assert.equal(priceTag({ ...live, checkedAt: '2026-12-19T10:00:00Z' }, now), 'Cached');
  assert.equal(priceTag({ ...live, checkedAt: null }, now), 'Cached', 'no time, no claim of live');
  assert.equal(priceTag({ ...live, priceKind: 'estimate' }, now), 'Estimate');
  assert.equal(priceTag({ ...live, usd: null }, now), null);
  assert.match(sourceLine(live, now), /^Live price from LetsFG, checked/);
  assert.match(feesLine(live), /not stated by source/);
  const x = coverage([c('flights', 'A'), c('activities', 'B'), c('stay', 'S')], 3);
  assert.equal(x.covered, 'flights, 3 nights and 1 activity');
  assert.match(x.not, /^airport transfer, meals, .*travel insurance and visas$/);
});

test('a swap says what it did to the total; three cards at most; the pick keeps only photos we may keep', () => {
  const a = [c('flights', 'A', 1240), c('stay', 'S', 640)];
  const b = withChoice(a, c('flights', 'B', 880));
  assert.equal(pickNote(a, b, b[0], false), 'Changed your flights to B. $360 less. Everything else is kept.');
  const r = (label, estUsd, tier) => resolveOption({ label, detail: '', estUsd, tier }, null, {});
  assert.deepEqual(topThree(orderByTier([r('a', 1), r('b', 2), r('c', 3, 'best'), r('d', 4)])).map((x) => x.option.label), ['a', 'c', 'd']);
  assert.equal(keptPhoto({ url: 'https://lh3.googleusercontent.com/x', source: 'Google' }), undefined);
  assert.equal(keptPhoto({ url: 'https://evil.example/a.jpg', source: 'Wikimedia Commons' }), undefined);
  for (const url of ['https://upload.wikimedia.org/a.jpg', 'https://thumb.wikimedia.org/a.jpg']) assert.ok(keptPhoto({ url, source: 'Wikimedia Commons' }), url);
  for (const url of ['https://hare-media-cdn.tripadvisor.com/a.jpg', 'https://media-cdn.tripadvisor.com/a.jpg', 'https://dynamic-media.tacdn.com/a.jpg']) assert.ok(keptPhoto({ url, source: 'Viator' }), url);
  assert.equal(keptPhoto({ url: 'https://evil-wikimedia.org.example/a.jpg', source: 'Wikimedia Commons' }), undefined);
  assert.equal(chosenFrom('stay', r('a', 1), { city: 'Lisbon' }).city, 'Lisbon');
  assert.equal(centreDistance(trip(['Lisbon']), 'Lisbon', 38.72, -9.1), 'About 2.2 km from central Lisbon');
  assert.equal(centreDistance(trip(['Lisbon']), 'Lisbon', -38.7, 9.1), null, 'a coordinate slip is not a distance');
});

// ---- photos and Tripadvisor ----------------------------------------------------------------------
test('carousel: more licensed photos of the same place, maps and unlicensed files left out', async () => {
  assert.deepEqual(parseMediaList({ items: [{ title: 'File:B.jpg', type: 'image' }, { title: 'File:A.jpg', type: 'image', leadImage: true }, { title: 'File:x.svg', type: 'image' }, { title: 'File:v.webm', type: 'video' }] }), ['File:A.jpg', 'File:B.jpg']);
  const shot = (n) => ({ url: `https://upload.wikimedia.org/${n}.jpg`, author: 'A', license: 'CC0', licenseUrl: null, fileUrl: `https://commons.wikimedia.org/wiki/File:${n}.jpg` });
  const wiki = async () => ({ title: 'Belém Tower', photo: shot('one') });
  const card = await placeCard({ name: 'Belém Tower', city: 'Lisbon', kind: 'place' }, { wiki, gallery: async () => [shot('one'), shot('two'), shot('Locator_map')] });
  assert.deepEqual(card.photos.map((p) => p.url), ['https://upload.wikimedia.org/one.jpg', 'https://upload.wikimedia.org/two.jpg']);
  const img = (n, isCover) => ({ isCover, variants: [{ width: 720, url: `https://media.example/${n}.jpg` }] });
  assert.deepEqual(pickImages([img(1), img(2, true), img(2)]), ['https://media.example/2.jpg', 'https://media.example/1.jpg']);
});

test('Tripadvisor: "Belém Tower" finds "Torre de Belém"; a namesake is refused; one wider look at most', async () => {
  assert.ok(samePlaceName(['Torre de Belém'], 'Belém Tower'));
  assert.ok(samePlaceName(['Schiefer Turm', 'Leaning Tower of Pisa'], 'Leaning Tower of Pisa'));
  assert.ok(!samePlaceName(['Mosteiro dos Jerónimos'], 'Belém Tower'));
  assert.ok(!samePlaceName(['Tower'], 'Palace'), 'kind words alone are not a match');
  assert.deepEqual(locationNames({ names: [{ language: 'pt', value: 'Torre de Belém', primary: true }, { language: 'en', value: 'Belem Tower' }] }), ['Torre de Belém', 'Belem Tower']);
  const prev = { ...process.env };
  process.env.TRIPADVISOR_API_KEY = 'k';
  process.env.TRIPADVISOR_FOLDOUT = 'on';
  __resetTripadvisor();
  const row = (id, value) => ({ location: { id, names: [{ value, primary: true }], urls: { tripadvisor: { main: `https://www.tripadvisor.com/d${id}` } }, traveler_ratings: { overall: { rating: 4.6, count: 9 } } } });
  const used = {};
  const usage = { get: async (_s, p) => Object.fromEntries(p.map((k) => [k, used[k] ?? 0])), add: async (_s, p, n) => p.forEach((k) => (used[k] = (used[k] ?? 0) + n)) };
  const sizes = [];
  const fake = async (u) => {
    const url = new URL(String(u));
    if (!url.pathname.endsWith('/search')) return { ok: true, status: 200, json: async () => ({ data: [] }) };
    const size = Number(url.searchParams.get('size'));
    sizes.push(size);
    return { ok: true, status: 200, json: async () => ({ data: [row(1, 'Belém Tower Tuk Tuk Tours by Ana').location ? row(1, 'Sunset Cruises') : null, row(2, 'Torre de Belém'), row(3, 'x')].slice(0, size) }) };
  };
  try {
    const r = await tripadvisorPlace({ name: 'Belém Tower', city: 'Lisbon', category: 'ATTRACTION' }, { fetch: fake, usage });
    assert.equal(r.state, 'ok');
    assert.equal(r.place.locationId, '2');
    assert.deepEqual(sizes, [1, 3]);
    assert.equal(used.lifetime, 6, '1 + 3 rows, reviews and photos: all metered');
  } finally {
    process.env = prev;
    __resetTripadvisor();
  }
});

test('prompt: the chat never dumps a plan or links, and the page never shows the plan early', () => {
  for (const x of ['never write a day-by-day plan', 'they do not limit the list', 'settle_steps', 'one stop at a time']) assert.ok(SYSTEM_PROMPT.includes(x), x);
  assert.ok(!/under "Book it"/.test(SYSTEM_PROMPT));
  const page = src('components/planner/Planner.tsx');
  assert.match(page, /const planReady = !busy && !openOffer && !toGo && !extrasOpen && boardDay === null;/);
  assert.ok(!src('components/planner/TripCard.tsx').includes('BookIt'));
});
