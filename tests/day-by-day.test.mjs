// A whole trip, day by day, and the PDF only when signed in (owner's Rome test, Dec 20, 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { register } from 'node:module';
import { countLine, dayBoard, isFiller, dayCounts, fitDayOptions, freeDay, openDays, perDayLine, slotsToFill, thinDays } from '../lib/dayPlan.ts';
import { isFlowTap, nextStep, offerProblem, wantsBuild } from '../lib/offerGuard.ts';
import { parseDayOptions, SYSTEM_PROMPT, TOOLS, chosenNote } from '../lib/plannerAgent.ts';
import { chosenTotal, sanitizeChosen, sanitizeTrip, withChoice } from '../lib/tripPlan.ts';
import { assemblePlan, settleFromDraft } from '../lib/planAssembly.ts';
import { chosenFrom, orderByTier, resolveOption } from '../lib/choices.ts';
import { DAY_FILTERS, STEP_FILTERS, applyFilter, usefulFilters } from '../lib/cardFilters.ts';
import { tripSteps } from '../lib/plannerUi.ts';
import { planToPdf } from '../lib/planDownload.ts';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';
register('./tsx-hooks.mjs', import.meta.url);
const { DayBoard } = await import('../components/planner/DayBoard.tsx');
const { AccountButton } = await import('../components/AccountGate.tsx');

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const at = [41.9, 12.49];
const act = (time, title, kind = 'sight', cost = 20) => ({ time, title, kind, place: title, city: 'Rome', description: `${title}.`, lat: at[0], lng: at[1], durationMin: 60, estCostUsd: cost });
const rome = (days = 5) =>
  sanitizeTrip({
    title: 'Rome', origin: 'New York', startDate: '2027-02-08', adults: 2, children: 0, pace: 'moderate',
    stops: [{ city: 'Rome', country: 'Italy', nights: days - 1, lat: at[0], lng: at[1] }],
    days: Array.from({ length: days }, (_, i) => ({ city: 'Rome', title: `D${i + 1}`, activities: i === 3 ? [] : [act('10:00', `Sight ${i + 1}`), act('20:00', `Trattoria ${i + 1}`, 'food', 30)] })),
    tiers: [], tips: [], food: [{ city: 'Rome', dishes: [], restaurants: ['Roscioli', 'Armando al Pantheon', 'Da Enzo', 'Felice a Testaccio'].map((name) => ({ name, area: 'Centro', dish: 'Carbonara', priceLevel: '$$' })) }],
  });
const opt = (slot, label, est_usd = 40, o = {}) => ({ slot, label, detail: 'd', place: label, est_usd, ...o });
const pick = (step, label, usd = 100, o = {}) => ({ step, label, usd, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city: 'Rome', place: null, own: false, ...o });
const base = [pick('arrival', 'Train'), pick('flights', 'Nonstop', 900), pick('stay', 'Monti', 600)];

test('the days are decided one by one: several picks a day, or the traveler’s word that it stays free', () => {
  const t = rome();
  assert.equal(nextStep(base, t), 'activities');
  let x = [...base, pick('activities', 'Colosseum', 50, { day: 1, slot: 'afternoon' }), pick('activities', 'Trevi', 0, { day: 1, slot: 'evening' }), pick('food', 'Roscioli', 60, { day: 1, slot: 'dinner' })];
  assert.deepEqual(openDays(t, x), [2, 3, 4, 5], 'one filled day never decides the others');
  assert.equal(nextStep(x, t), 'activities');
  for (const d of [2, 3, 4]) x = withChoice(x, freeDay(d));
  assert.deepEqual(openDays(t, x), [5]);
  x = withChoice(x, pick('food', 'Da Enzo', 50, { day: 3, slot: 'lunch' }));
  assert.deepEqual(openDays(t, x), [5], 'a pick ends the free day it lands on, and no other');
  assert.equal(x.filter((c) => c.own).length, 2);
  x = withChoice(x, freeDay(5));
  assert.equal(nextStep(x, t), null);
  x = withChoice(x, freeDay(1));
  assert.ok(!x.some((c) => c.day === 1 && !c.own), 'keeping day 1 free takes its picks out');
  assert.deepEqual(sanitizeChosen(JSON.parse(JSON.stringify(x))).filter((c) => c.own).map((c) => c.day), x.filter((c) => c.own).map((c) => c.day), 'free days survive a save');
  assert.deepEqual(tripSteps(t, x), ['arrival', 'flights', 'stay', 'activities']);
  assert.match(chosenNote(x), /on day 5: kept free/);
});

test('the covered line says what each day holds; the final plan never has an unexplained empty day', () => {
  const t = rome();
  const x = [...base, pick('activities', 'Colosseum', 50, { day: 1 }), pick('food', 'Roscioli', 60, { day: 1 }), pick('food', 'Da Enzo', 50, { day: 2 }), freeDay(3)];
  assert.equal(perDayLine(t, x), 'Day 1: 1 activity, 1 meal · Day 2: 1 meal · Day 3: free day, your choice · Day 4: not chosen yet · Day 5: not chosen yet');
  const p = assemblePlan(t, x, {});
  assert.deepEqual(p.days.map((d) => [d.free, d.open]), [[false, false], [false, false], [true, false], [false, true], [false, true]]);
  assert.ok(p.open.includes('activities'));
  assert.ok(!p.own.length, 'a free day is not "sorting out yourself"');
  assert.equal(countLine({ activities: 0, meals: 0 }), '');
});

test('Fujin’s cards: every day, real restaurants, nothing twice, nothing from another city', () => {
  const t = rome();
  const raw = parseDayOptions({ days: [
    { day: 1, options: [opt('afternoon', 'Trevi Fountain', 0), opt('dinner', 'Roscioli', 90), opt('dinner', 'Dinner in the old town', 50), opt('nonsense', 'X')] },
    { day: 2, options: [opt('morning', 'Colosseum', 60), opt('afternoon', 'Trevi Fountain', 0), opt('afternoon', 'Duomo', 20, { lat: 45.46, lng: 9.19 }), opt('lunch', 'Da Enzo', 50)] },
    { day: 99, options: [opt('morning', 'Nowhere')] },
  ] });
  const got = fitDayOptions(t, raw);
  assert.deepEqual(got[1].map((o) => [o.slot, o.label, o.estUsd]), [['afternoon', 'Trevi Fountain', 0], ['dinner', 'Roscioli', 90]]);
  assert.deepEqual(got[2].map((o) => o.label).slice(0, 1), ['Colosseum']);
  assert.ok(!got[2].some((o) => o.label === 'Trevi Fountain') && !got[99]);
  assert.deepEqual(thinDays(t, got, [1, 2, 3]), [2, 3]);
  assert.ok(TOOLS.some((x) => x.name === 'offer_days') && SYSTEM_PROMPT.includes('for EVERY day of the trip'));
  const check = { chosen: base, lastUser: 'Monti', shownSteps: new Set(), pricedRetries: 0, trip: t };
  for (const step of ['activities', 'food']) assert.match(offerProblem({ step, question: 'q', options: [] }, check), /offer_days/);
});

test('a card without coordinates for a place the draft has in another stop is left out', () => {
  const t = sanitizeTrip({ title: 'Two', origin: 'New York', startDate: '2027-02-08', adults: 2, children: 0, pace: 'moderate', stops: [{ city: 'Jeddah', country: 'Saudi Arabia', nights: 1, lat: 21.5, lng: 39.2 }, { city: 'AlUla', country: 'Saudi Arabia', nights: 1, lat: 26.6, lng: 37.9 }], days: [['Jeddah', 'Al-Balad'], ['AlUla', 'Elephant Rock'], ['AlUla', 'Hegra']].map(([city, x]) => ({ city, title: city, activities: [{ time: '10:00', title: x, kind: 'sight', place: x, description: '', lat: null, lng: null, durationMin: 60, estCostUsd: 0 }] })), tiers: [], tips: [], food: [] });
  const o = (label) => ({ label, place: label, detail: '', slot: 'afternoon', estUsd: 10 });
  const got = fitDayOptions(t, { 1: [o('Elephant Rock'), o('Al-Balad')], 2: [o('Elephant Rock')] });
  assert.deepEqual(got[1].map((x) => x.label), ['Al-Balad']);
  assert.deepEqual(got[2].map((x) => x.label), ['Elephant Rock']);
});

test('a day the model forgot still has cards: the draft, then the plan’s own restaurants', () => {
  const t = rome();
  const b = dayBoard(t, 2, {}, []);
  assert.deepEqual(b.morning.map((o) => [o.label, o.estUsd]), [['Sight 2', 40]]);
  assert.equal(b.dinner[0].label, 'Trattoria 2');
  const empty = dayBoard(t, 4, {}, []);
  assert.ok(empty.lunch.length && empty.dinner.length);
  assert.ok([...empty.lunch, ...empty.dinner].every((o) => o.estUsd === undefined), 'no price is made up');
  const taken = dayBoard(t, 4, {}, [pick('food', empty.dinner[0].label, null, { day: 2, slot: 'dinner' })]);
  assert.ok(!taken.dinner.some((o) => o.label === empty.dinner[0].label), 'not offered again on another day');
  assert.deepEqual(slotsToFill(t, b, []), ['morning', 'lunch', 'dinner']);
  assert.deepEqual(slotsToFill(t, b, ['dinner']), ['morning', 'lunch']);
});

test('"Just build it" fills every day, and the total is the sum of the picks', () => {
  const t = rome();
  const all = settleFromDraft(t, []);
  assert.deepEqual(openDays(t, all), []);
  assert.ok(dayCounts(t, all).every((d) => d.activities + d.meals > 0 && !d.free));
  const lines = assemblePlan(t, all, {}).days.flatMap((d) => d.lines);
  assert.equal(lines.reduce((n, l) => n + (l.item?.usd ?? 0), 0), chosenTotal(all).totalUsd);
  const mine = [...base, freeDay(2), pick('activities', 'My own idea', 10, { day: 3 })];
  const rest = settleFromDraft(t, mine);
  assert.ok(mine.every((c) => rest.includes(c)), 'what the traveler decided stays');
  assert.ok(!rest.some((c) => !c.own && c.day === 2));
  assert.ok(wantsBuild('Just build it.') && isFlowTap('Show me other day 3 options: something different.', []));
});

const noop = () => {};
test('the board: day and progress, parts of the day, picks marked, filters that only filter', () => {
  const t = rome();
  const offered = fitDayOptions(t, parseDayOptions({ days: [{ day: 2, options: [opt('morning', 'Colosseum', 60), opt('morning', 'Villa Borghese park', 0), opt('lunch', 'Da Enzo', 50), opt('lunch', 'Armando al Pantheon', 80), opt('dinner', 'Roscioli', 120)] }] }));
  const r = resolveOption(offered[2][0], null, {}, {});
  const chosen = [...base, chosenFrom('activities', r)];
  const html = renderToString(h(DayBoard, { trip: t, day: 2, offered, chosen, activities: {}, affiliates: affiliatesFromEnv({}), busy: false, planKey: 'k', saved: new Set(['Colosseum|Rome']), onSave: noop, onDay: noop, onToggle: noop, onRemove: noop, onFree: noop, onFillDay: noop, onFillAll: noop, onMore: noop, onDone: noop, onBooked: noop }));
  for (const x of ['Day 2 of 5 · 1 of 5 days set', 'aria-label="Morning, day 2"', 'aria-label="Lunch, day 2"', 'aria-label="Dinner, day 2"', 'aria-label="Remove Colosseum"', 'Keep day 2 free', 'You pick the other 4 days', 'Next: day 3', 'Day 2: 1 activity · $60']) assert.ok(html.includes(x), x);
  // What the old cards had stays: save for later, Tripadvisor, the other partners.
  for (const x of ['aria-label="Save Colosseum for later"', 'Compare on other sites', 'data-source="getyourguide"', 'data-source="klook"']) assert.ok(html.includes(x), x);
  assert.match(src('components/planner/DayBoard.tsx'), /<TripadvisorFoldout name=/); // drawn in the browser only
  assert.ok(!/<!-- -->/.test(html.replace(/>[^<]*<!-- -->\s*</g, '')), 'no split sentences');
  const cards = orderByTier(offered[2].map((o) => resolveOption(o, null, {}, {})));
  assert.deepEqual(usefulFilters(DAY_FILTERS, cards).map((f) => f.label), ['Things to do', 'Food', 'Outdoors', 'Free']);
  assert.equal(applyFilter(DAY_FILTERS[1], cards).length, 3);
  assert.ok(STEP_FILTERS.flights.length && STEP_FILTERS.stay.length);
  for (const f of ['components/planner/ChoiceFlow.tsx', 'components/planner/DayBoard.tsx']) assert.doesNotMatch(src(f), /onFilter|send\(/);
});

test('a day without ideas asks Fujin for some instead of a button that does nothing', () => {
  const t = { ...rome(), food: [] };
  const html = renderToString(h(DayBoard, { trip: t, day: 4, offered: {}, chosen: base, activities: {}, affiliates: affiliatesFromEnv({}), busy: false, planKey: 'k', saved: new Set(), onSave: noop, onDay: noop, onToggle: noop, onRemove: noop, onFree: noop, onFillDay: noop, onFillAll: noop, onMore: noop, onDone: noop, onBooked: noop }));
  assert.ok(html.includes('Find ideas for day 4') && html.includes('Keep day 4 free'));
  assert.ok(!html.includes('You pick day 4') && !html.includes('More options for day 4'));
  assert.ok(isFlowTap('Show me other day options: for every open day.', []) && isFlowTap('Show me other day 12 options: something different.', []), 'these taps are free');
  // A place another day already shows as a card is not shown twice.
  const b = dayBoard(rome(), 2, { 3: [{ label: 'Sight 2', place: 'Sight 2', detail: '', slot: 'morning' }] }, []);
  assert.ok(!Object.values(b).flat().some((o) => o.label === 'Sight 2'));
});

test('PDF: the same days, counts and tracked links as the page; nobody gets one signed out', () => {
  const t = rome();
  const cfg = affiliatesFromEnv({ EXPEDIA_AFFILIATE_ID: '1100l6ANw6' });
  const all = withChoice(settleFromDraft(t, base), freeDay(3));
  const pdf = Buffer.from(planToPdf({ ...t, chosen: all }, cfg)).toString('latin1');
  const links = [...pdf.matchAll(/\/URI \((https:[^)]*)\)/g)].map((m) => m[1]).filter((u) => !u.startsWith('https://www.google.com/maps/')).sort();
  assert.deepEqual(links, assemblePlan(t, all, cfg).days.flatMap((d) => d.lines).flatMap((l) => (l.link ? [l.link.url] : [])).sort());
  assert.ok(pdf.includes('A free day, as you chose.'));
  const route = src('app/api/trips/[id]/download/route.ts');
  assert.match(route, /const signedIn = auth && Boolean\(await signedInUserId\(\)\);/);
  const page = src('components/planner/Planner.tsx');
  assert.match(page, /if \(account\.signedIn\) window\.location\.assign\(`\/api\/trips\/\$\{at\}\/download`\);\s*else authUi\.open\(\{ mode: 'sign-in', context: 'pdf', returnTo: `\/\?pdf=\$\{at\}` \}\);/);
});

test('one Sign in pill is in every header, whatever the host (Dec 25 2026: no separate Sign up link)', () => {
  const html = renderToString(h(AccountButton));
  assert.match(html, /<a href="\/sign-in"[^>]*data-testid="header-sign-in"[^>]*>Sign in<\/a>/);
  assert.ok(!/Sign up|href="\/sign-up"/.test(html), 'no Sign up link in the header');
  for (const f of ['components/SiteHeader.tsx', 'components/library/LibraryHeader.tsx', 'components/FujinApp.tsx', 'app/about/page.tsx', 'app/faq/page.tsx', 'app/contact/page.tsx', 'app/privacy/page.tsx', 'app/routes/page.tsx', 'app/routes/[slug]/page.tsx', 'app/hotels/[code]/page.tsx', 'app/activities/[code]/page.tsx', 'app/community/page.tsx', 'app/reels/page.tsx', 'app/reels/[id]/page.tsx', 'app/plan/[id]/SharedPlanClient.tsx', 'app/poll/[id]/PollVoteClient.tsx', 'components/planner/Planner.tsx']) assert.match(src(f), /<AccountButton \/>|<SiteTop[\s/>]|<SiteHeader[\s/>]/, f);
  // The one site header renders the account links unless a page passes its own (the planner's, which come back to /planner).
  assert.match(src('components/site/SiteTop.tsx'), /\{account \?\? <AccountButton \/>\}/);
  assert.match(src('components/planner/Planner.tsx'), /<AccountButton \/>/);
  assert.match(src('components/planner/Planner.tsx'), /account=\{<AccountButton \/>\}/);
  assert.match(src('components/planner/Planner.tsx'), /redirect_url=\$\{encodeURIComponent\('\/planner'\)\}/);
});

test('the owner is settled before the trip is read: right after sign-in the trip is already theirs', () => {
  for (const f of ['app/api/trips/[id]/download/route.ts', 'app/api/trips/[id]/reuse/route.ts', 'app/api/trips/[id]/route.ts', 'app/trips/[id]/page.tsx']) {
    const s = src(f).replace(/^import .*$/gm, '');
    assert.ok(s.indexOf('currentOwner(') > 0 && s.indexOf('currentOwner(') < s.indexOf('getTrip('), f);
  }
});

test('one PDF route, labelled Download PDF; My trips follows the address', async () => {
  const files = ['components/planner/TripExtras.tsx', 'components/library/TripLibrary.tsx', 'app/trips/[id]/page.tsx'];
  for (const f of files) {
    assert.match(src(f), /Download PDF/, f);
    assert.doesNotMatch(src(f), /PDF \(free\)/, f);
  }
  const { createRequire } = await import('node:module');
  const [r] = await createRequire(import.meta.url)('../next.config.js').redirects();
  assert.deepEqual([r.source, r.destination], ['/api/trips/:id/pdf', '/api/trips/:id/download']);
  assert.match(src('components/library/TripLibrary.tsx'), /useSearchParams\(\)\?\.get\('tab'\)/);
});

test('resting, bag drop and the ride to the next city are not things to do (real model, Dec 20)', () => {
  const t = sanitizeTrip({ title: 'Florida', origin: 'New York (JFK)', startDate: '2027-02-12', adults: 2, children: 0, pace: 'moderate', stops: [{ city: 'Miami', country: 'USA', nights: 1, lat: 25.8, lng: -80.2 }, { city: 'Orlando', country: 'USA', nights: 1, lat: 28.5, lng: -81.4 }], days: ['Miami', 'Orlando', 'Orlando'].map((city) => ({ city, title: city, activities: [] })), tiers: [], tips: [], food: [] });
  for (const x of ['Brightline Orlando to Miami', 'Morning arrival and bag drop', 'Hotel rest and pool time', 'Hotel breakfast and rest', 'Pool and rest at Lake Buena Vista', 'Quiet evening']) assert.ok(isFiller(t, x, 'Orlando'), x);
  for (const x of ['Morning prayers at Masjid al-Haram', 'Train to Winter Park', 'Orlando boat tour', 'Last walk around Piazza Navona', 'Hotel del Coronado tour', 'Swimming at Venetian Pool', 'Quiet evening in Trastevere', 'Universal Studios Florida', 'Jeddah Corniche walk']) assert.ok(!isFiller(t, x, 'Orlando'), x);
  const got = fitDayOptions(t, { 3: [{ label: 'Brightline Orlando to Miami', place: 'Brightline Orlando', detail: '', slot: 'morning', estUsd: 60 }, { label: 'Lake Eola Park', place: 'Lake Eola Park', detail: '', slot: 'morning', estUsd: 0 }] });
  assert.deepEqual(got[3].map((o) => o.label), ['Lake Eola Park']);
});
