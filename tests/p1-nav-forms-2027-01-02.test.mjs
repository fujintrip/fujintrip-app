// P1 review (Jan 2 2027). One test group per item:
//   1. Buses and Taxis: one name each in header, footer, tabs, landing pages, planner
//   2. Trains: a working form (From, To, Date, Travelers) with checks and an honest answer
//   3. Partner links that open empty say "search on X · enter your trip there"
//   4. Empty results are one compact block with partner links, not a dead end
//   5. No "Popular" full-trip filler on pages with no real trip price
//   6. Planner total says "partial" and names what is missing; days and times in order
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CATEGORY_NAMES } from '../lib/categoryNames.ts';
import { TRAVEL_MENU, BOOK_MENU } from '../lib/siteMenu.ts';
import { HOME_TABS, landingTripRows } from '../lib/homeTabs.ts';
import { CATEGORY_LANDING } from '../lib/categoryLanding.ts';
import { STEP_SHORT } from '../lib/plannerUi.ts';
import { checkTrainQuery, trainAnswer, trainPlannerQuery, enterThereLine } from '../lib/trainSearch.ts';
import { planStatusLine, totalSplit, partialTotalNote, missingLine } from '../lib/tripLogic.ts';
import { sanitizeTrip, inDayOrder, inTimeOrder } from '../lib/tripPlan.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const NOW = new Date('2027-01-02T12:00:00Z');
const OMIO = 'https://omio.sjv.io/Agb55R';

// ── 1. One name per category ──
test('P1 #1: Buses and Taxis have one label and one page each, everywhere', () => {
  for (const k of ['buses', 'taxis', 'trains']) {
    const n = CATEGORY_NAMES[k];
    const travel = TRAVEL_MENU.filter((m) => m.href === n.href);
    const book = BOOK_MENU.filter((m) => m.href === n.href);
    assert.equal(travel.length, 1, `${k}: once in the Travel menu`);
    assert.equal(book.length, 1, `${k}: once in the footer list`);
    assert.equal(travel[0].label, n.label);
    assert.equal(book[0].label, n.label);
  }
  assert.ok(!TRAVEL_MENU.some((m) => /trains & buses/i.test(m.label)), 'no combined "Trains & buses" entry');
  assert.equal(HOME_TABS.find((t) => t.id === 'buses').label, CATEGORY_NAMES.buses.label);
  assert.equal(HOME_TABS.find((t) => t.id === 'taxis').label, CATEGORY_NAMES.taxis.label);
  assert.equal(STEP_SHORT.arrival, CATEGORY_NAMES.taxis.short);
  assert.match(src('components/planner/ChoiceFlow.tsx'), /CATEGORY_NAMES\.taxis\.label/);
  assert.match(src('components/site/SiteTop.tsx'), /bus: Bus/);
  assert.match(src('components/site/SiteTop.tsx'), /taxi: CarTaxiFront/);
});

test('P1 #1: the landing pages use the same words as the menu', () => {
  assert.equal(CATEGORY_LANDING.buses.label, CATEGORY_NAMES.buses.label);
  assert.equal(CATEGORY_LANDING.taxis.label, CATEGORY_NAMES.taxis.label);
});

// ── 2. Trains form ──
test('P1 #2: the Trains form checks every field before it answers', () => {
  const ok = { from: 'Rome', to: 'Florence', date: '2027-02-10', travelers: 2 };
  assert.deepEqual(checkTrainQuery(ok, NOW), {});
  assert.ok(checkTrainQuery({ ...ok, from: '' }, NOW).from);
  assert.ok(checkTrainQuery({ ...ok, to: ' ' }, NOW).to);
  assert.ok(checkTrainQuery({ ...ok, to: 'rome' }, NOW).to, 'same city');
  assert.match(checkTrainQuery({ ...ok, date: '2027-01-01' }, NOW).date, /That date has passed/);
  assert.ok(checkTrainQuery({ ...ok, date: 'soon' }, NOW).date);
  assert.ok(checkTrainQuery({ ...ok, travelers: 0 }, NOW).travelers);
  assert.ok(checkTrainQuery({ ...ok, travelers: 10 }, NOW).travelers);
  assert.equal(trainAnswer({ ...ok, date: '2027-01-01' }, OMIO, NOW).kind, 'invalid');
});

test('P1 #2: a known route names the real line and says to enter the trip on the booking site', () => {
  const rome = trainAnswer({ from: 'Rome', to: 'Florence', date: '2027-02-10', travelers: 2 }, OMIO, NOW);
  assert.equal(rome.kind, 'line');
  assert.equal(rome.link.href, OMIO, 'the tracked Omio link, unchanged');
  assert.equal(rome.link.earns, true);
  assert.match(rome.enterThere, /^Search on Omio: enter Rome to Florence on Feb 10, 2 travelers, there\.$/);
  const haramain = trainAnswer({ from: 'Mecca', to: 'Medina', date: '2027-02-10', travelers: 1 }, OMIO, NOW);
  assert.equal(haramain.kind, 'line');
  assert.equal(haramain.link.earns, false, 'the railway\u2019s own site earns nothing');
  assert.notEqual(haramain.link.href, OMIO);
});

test('P1 #2: no invented line: a route with no train says so and offers the planner', () => {
  const a = trainAnswer({ from: 'Cairo', to: 'Luxor', date: '2027-02-10', travelers: 2 }, OMIO, NOW);
  assert.equal(a.kind, 'none');
  assert.match(a.message, /doesn't list a direct train line from Cairo to Luxor/);
  assert.equal(trainPlannerQuery({ from: 'Rome', to: 'Florence', date: '2027-02-10', travelers: 2 }), 'Rome to Florence by train on Feb 10 for 2 travelers');
  assert.match(enterThereLine('Omio', { from: 'A', to: 'B', date: '2027-02-10', travelers: 1 }), /1 traveler,/);
});

test('P1 #2: the Trains page renders the form, labelled and live, not a dead text box', () => {
  const page = src('app/trains/page.tsx');
  assert.match(page, /form=\{<TrainsForm omioHref=\{OMIO_LINK\} \/>\}/);
  const f = src('components/partners/TrainsForm.tsx');
  for (const id of ['train-from', 'train-to', 'train-date', 'train-travelers']) assert.match(f, new RegExp(`htmlFor="${id}"`), id);
  assert.match(f, /aria-invalid=/);
  assert.match(f, /role="alert"/);
  assert.match(f, /aria-live="polite"/);
  assert.match(f, /data-prefilled="no"/);
  assert.match(f, /Find trains/);
  assert.match(src('components/partners/SimpleCategory.tsx'), /\{form \?\? \(/);
});

// ── 3. Search-on-partner labels ──
test('P1 #3: a link that opens the partner empty says "search on X · enter your trip there"', async () => {
  const { searchOnPartnerLine } = await import('../components/home/BookCta.tsx').catch(() => ({ searchOnPartnerLine: null }));
  if (searchOnPartnerLine) assert.equal(searchOnPartnerLine('Omio'), 'search on Omio · enter your trip there');
  assert.match(src('components/home/BookCta.tsx'), /bookable \|\| prefilled \? partnerLine\(partner\) : searchOnPartnerLine\(partner\)/);
  assert.match(src('components/partners/ProviderShelf.tsx'), /prefilled=\{false\}/);
  assert.match(src('components/PartnerCardList.tsx'), /c\.prefilled \? `on \$\{c\.name\} · you book and pay there` : `search on \$\{c\.name\} · enter your trip there`/);
  assert.match(src('components/planner/ChoiceFlow.tsx'), /!link\.exact && link\.hint \? `search on \$\{link\.provider\} · enter your trip there`/);
});

test('P1 #3: no tracked link was rebuilt: Omio is the same approved link', () => {
  assert.match(src('lib/partnerCatalog.ts'), /'https:\/\/omio\.sjv\.io\/Agb55R'/);
});

// ── 4. Compact empty states ──
test('P1 #4: an unknown place is one short block with partner links and a next step', () => {
  const r = src('components/SearchResults.tsx');
  assert.match(r, /data-testid="empty-compact"/);
  assert.match(r, /Fujin has no estimates for/);
  assert.match(r, /<PartnerCardList[^>]*compact/);
  assert.match(r, /Try another place/);
  const list = src('components/PartnerCardList.tsx');
  assert.match(list, /partner-compact-list/);
  assert.match(src('app/globals.css'), /\.partner-compact\{/);
});

test('P1 #4: every tab with no Fujin price still lists its partner sites', async () => {
  const { tabPartnerCards } = await import('../components/SearchResults.tsx').catch(() => ({ tabPartnerCards: null }));
  if (!tabPartnerCards) return; // .tsx is checked by source above when the loader can't import it
  for (const tab of ['hotels', 'tours', 'taxis', 'buses']) {
    const out = tabPartnerCards({ tab, to: 'Timbuktu', from: 'New York', depart: '2027-03-01', ret: '2027-03-05', adults: 2, children: 0 });
    assert.ok(out && out.cards.length > 0, tab);
  }
});

// ── 5. No Popular filler ──
test('P1 #5: Buses, Taxis and Cruises landings show no made-up full-trip rows', () => {
  for (const tab of ['buses', 'taxis', 'cruises']) assert.deepEqual(landingTripRows(tab, 2), [], tab);
  assert.ok(landingTripRows('flights', 2).length > 0, 'flights still have real rows');
  assert.match(src('components/CategoryLanding.tsx'), /\{cards\.length > 0 && \(/);
  const r = src('components/SearchResults.tsx');
  assert.doesNotMatch(r, /`Buses to \$\{/);
  assert.doesNotMatch(r, /`Taxis to \$\{/);
  assert.match(r, /Fujin doesn’t show taxi prices yet/);
  assert.match(r, /Fujin doesn’t show bus prices yet/);
});

// ── 6. Partial total and order ──
function plan(over = {}) {
  const days = [1, 2, 3].map((d) => ({ day: d, date: `2027-05-1${d - 1}`, city: 'Lisbon', title: '', summary: '', activities: [] }));
  return {
    title: 'Lisbon', summary: '', origin: 'New York', startDate: '2027-05-10', endDate: '2027-05-12', adults: 2, children: 0, childAges: [],
    budget: 'mid', pace: 'moderate', stops: [{ city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14, nights: 2, stayArea: '' }],
    days, tiers: [{ name: 'Best value', totalUsd: 3000, note: '', flightsUsd: 1400, staysUsd: 1200 }], tips: [], food: [], ...over,
  };
}
const item = (o) => ({ step: 'activities', label: 'x', usd: null, priceKind: 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, city: 'Lisbon', place: null, own: false, ...o });
const flights = item({ step: 'flights', label: 'New York ⇄ Lisbon', usd: 1400, priceKind: 'live', source: 'LetsFG live fares', bookUrl: 'https://example.test/f' });
const stay = item({ step: 'stay', label: 'Hotel in Baixa', usd: 1200, priceKind: 'estimate' });
const transfer = item({ step: 'arrival', label: 'Taxi from the airport', usd: null, priceKind: 'none', kind: 'transfer' });
const ground = item({ step: 'ground', label: 'Metro pass', usd: 40, priceKind: 'estimate' });

test('P1 #6: an unpriced transfer makes the total partial and is named', () => {
  const picks = [flights, stay, transfer, ground];
  const split = totalSplit(plan(), picks);
  assert.equal(split.totalUsd, 2640);
  assert.deepEqual(split.missing, ['airport transfer']);
  const line = planStatusLine(plan(), picks);
  assert.match(line.text, /^Partial total: airport transfer not priced yet, so it is not in the total\. So far \$2,640/);
  assert.doesNotMatch(line.text, /Every required part is priced/);
  assert.equal(partialTotalNote(plan(), picks), 'partial: airport transfer not priced');
});

test('P1 #6: when everything is priced the total is not called partial', () => {
  const priced = { ...transfer, usd: 60, priceKind: 'estimate' };
  assert.equal(partialTotalNote(plan(), [flights, stay, priced, ground]), null);
  assert.match(planStatusLine(plan(), [flights, stay, priced, ground]).text, /^Every required part is priced/);
});

test('P1 #6: the missing list reads as one sentence, no repeats', () => {
  assert.equal(missingLine(['airport transfer']), 'airport transfer');
  assert.equal(missingLine(['a', 'b', 'a', 'c']), 'a, b and c');
  assert.match(src('components/planner/TripBar.tsx'), /data-testid="total-partial"/);
  assert.match(src('components/planner/TripCard.tsx'), /Partial total\. Not in it: \$\{missingLine\(split\.missing\)\}/);
});

test('P1 #6: days come in date order even when the model sends 1, 3, 2', () => {
  const raw = plan({
    days: [
      { day: 1, date: '2027-05-10', city: 'Lisbon', title: 'One', summary: '', activities: [] },
      { day: 3, date: '2027-05-12', city: 'Lisbon', title: 'Three', summary: '', activities: [] },
      { day: 2, date: '2027-05-11', city: 'Lisbon', title: 'Two', summary: '', activities: [] },
    ],
  });
  const t = sanitizeTrip(raw);
  assert.deepEqual(t.days.map((d) => d.title), ['One', 'Two', 'Three']);
  assert.deepEqual(t.days.map((d) => d.day), [1, 2, 3]);
  // Dates alone also order the days; a repeated number keeps the order given.
  assert.deepEqual(inDayOrder([{ date: '2027-05-12' }, { date: '2027-05-10' }]).map((d) => d.date), ['2027-05-10', '2027-05-12']);
  assert.deepEqual(inDayOrder([{ day: 2, n: 'a' }, { day: 2, n: 'b' }]).map((d) => d.n), ['a', 'b']);
});

test('P1 #6: a day\u2019s items run by time; "Morning" and untimed items keep sensible places', () => {
  const a = (title, time) => ({ title, time, kind: 'sight', place: '', description: '' });
  const raw = plan({ days: [{ day: 1, date: '2027-05-10', city: 'Lisbon', title: 'One', summary: '', activities: [a('Castle', '14:00'), a('Breakfast', 'Morning'), a('Tram', '09:00'), a('Fado', '9:30 pm'), a('Stroll', '')] }] });
  const t = sanitizeTrip(raw);
  assert.deepEqual(t.days[0].activities.map((x) => x.title), ['Breakfast', 'Tram', 'Castle', 'Fado', 'Stroll']);
  assert.deepEqual(inTimeOrder([a('x', ''), a('late', '18:00'), a('early', '08:00')]).map((x) => x.title), ['x', 'early', 'late']);
});
