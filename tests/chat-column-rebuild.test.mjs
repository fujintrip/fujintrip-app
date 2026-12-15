// Chat column rebuild (Dec 9, 2026): single column, clickable
// resources, Book opens a booking sheet, one all-in total, and the
// live-test fixes (chat converses, parsing honors 5-day / best
// value / mid-March, landing not crowded, confirmation in place).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/chat-column-rebuild.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  askFujin,
  buildPlan,
  ensureAcknowledgingReply,
  parseDuration,
  parseMonthDayHint,
  parseTierPreference,
  serviceFee,
} from '../lib/planner.ts';
import { buildTripCard, suggestedStart } from '../lib/tripCard.ts';
import { displayPerPerson, displayTotals } from '../lib/displayTotals.ts';
import {
  bookingSearchUrl,
  commissionDisclosure,
  discoverCarsUrl,
  earnsCommission,
  viatorSearchUrl,
} from '../lib/bookLinks.ts';
import { buildResources } from '../lib/resources.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// --- Finding 3: parsing honors what the traveler said. ---

test('parseDuration: "5-day" counts (the hyphen used to eat the length)', () => {
  assert.equal(parseDuration('Plan a 5-day trip to Paris'), 5);
  assert.equal(parseDuration('5 days in Paris'), 5);
  assert.equal(parseDuration('five days in Paris'), 5);
  assert.equal(parseDuration('a 7-night trip'), 7);
  assert.equal(parseDuration('2 weeks in Japan'), 14);
  assert.equal(parseDuration('two weeks in Japan'), 14);
  assert.equal(parseDuration('a week in Lisbon'), 7);
  assert.equal(parseDuration('Paris in March'), 0);
});

test('parseTierPreference: tier names are picks; flight-style and revisions are not', () => {
  assert.equal(parseTierPreference('best value please'), 1);
  assert.equal(parseTierPreference('good value'), 1);
  assert.equal(parseTierPreference('the cheapest option'), 0);
  assert.equal(parseTierPreference('premium'), 2);
  assert.equal(parseTierPreference('luxury trip'), 2);
  assert.equal(parseTierPreference('cheapest flights please'), null);
  assert.equal(parseTierPreference('make it cheaper'), null);
  assert.equal(parseTierPreference('Paris in March for 2'), null);
});

test('parseMonthDayHint + suggestedStart: "mid-March" lands mid-March, not Mar 1', () => {
  assert.deepEqual(parseMonthDayHint('mid-March'), { month: 3, hint: 'mid' });
  assert.deepEqual(parseMonthDayHint('early June'), { month: 6, hint: 'early' });
  assert.deepEqual(parseMonthDayHint('end of October'), { month: 10, hint: 'late' });
  assert.deepEqual(parseMonthDayHint('beginning of May'), { month: 5, hint: 'early' });
  assert.equal(parseMonthDayHint('in March'), null);
  const today = new Date(2026, 11, 9); // Dec 9, 2026
  assert.equal(iso(suggestedStart(3, today, 'mid')), '2027-03-15');
  assert.equal(iso(suggestedStart(3, today, 'early')), '2027-03-05');
  assert.equal(iso(suggestedStart(3, today, 'late')), '2027-03-25');
  // No hint keeps the first-Monday rule exactly as before.
  const noHint = suggestedStart(3, today);
  assert.equal(noHint.getDay(), 1);
  assert.equal(noHint.getMonth(), 2);
});

// --- Finding 1: the chat converses. ---

test('askFujin: a greeting followed by a trip request is planned, not greeted back', () => {
  const msg = 'Hi, plan a 5-day trip to Paris from New York in March for 2 people, best value';
  const out = askFujin(msg, 2, '', msg, 'New York');
  assert.ok(out.destination, 'destination parsed');
  assert.ok(!/dreaming of going next/.test(out.reply), 'not the bare greeting');
  assert.ok(out.reply.toLowerCase().includes('paris'), 'reply acknowledges Paris');
});

test('askFujin: a bare greeting still gets the warm greeting', () => {
  const out = askFujin('hello', 2, '', 'hello', '');
  assert.equal(out.destination, '');
  assert.match(out.reply, /dreaming of going next/);
});

test('ensureAcknowledgingReply: generic reply + known destination becomes an acknowledgement', () => {
  const generic = "Hi there! I'm Fujin AI, your travel planner. Where are you dreaming of going next?";
  const fixed = ensureAcknowledgingReply(
    { destination: 'Paris', travelers: 2, reply: generic, missing: [] },
    { days: 5 }
  );
  assert.ok(fixed.includes('Paris'), 'names the destination');
  assert.ok(!/dreaming of going next/.test(fixed), 'generic greeting gone');
  const asking = ensureAcknowledgingReply({
    destination: 'Paris',
    travelers: 2,
    reply: generic,
    missing: ['Departure city'],
  });
  assert.ok(asking.includes('Paris') && asking.includes('departure city'), 'asks the next question');
  const live = ensureAcknowledgingReply(
    { destination: 'Paris', travelers: 2, reply: generic, missing: [] },
    { days: 5, liveFarePresent: true }
  );
  assert.ok(live.includes('live fares'), 'live-fare acknowledgement points at the plan card');
  // A real reply is never touched; no destination, no rewrite.
  const real = 'Paris in mid-March is lovely — shall I build the 5-day plan?';
  assert.equal(ensureAcknowledgingReply({ destination: 'Paris', travelers: 2, reply: real, missing: [] }), real);
  assert.equal(ensureAcknowledgingReply({ destination: '', travelers: 2, reply: generic, missing: ['Destination'] }), generic);
});

// --- Finding 2: one all-in total everywhere. ---

function parisCard(priceAnchor = null) {
  return buildTripCard({
    destination: 'Paris',
    travelers: 2,
    days: 5,
    month: 3,
    origin: 'New York',
    tier: 1,
    startDayHint: 'mid',
    priceAnchor,
  });
}

test('displayTotals (estimate): chosen total is the option total plus its fee, legs sum exactly', () => {
  const plan = buildPlan('Paris', 2, 5);
  const card = parisCard();
  const totals = displayTotals(plan, card, 1);
  const chosen = plan.options[1];
  assert.equal(totals.chosenTotal, chosen.total + serviceFee(chosen.flight));
  for (const tier of totals.tiers) {
    assert.equal(tier.total, tier.flight + tier.serviceFee + tier.hotel + tier.car + tier.activities);
  }
  const split = displayPerPerson(totals.chosen, 2, []);
  assert.equal(split.people.reduce((s, p) => s + p.total, 0), totals.chosenTotal);
});

test('displayTotals (live Ignav fare): the live fare is inside every tier, one total', () => {
  const plan = buildPlan('Paris', 2, 5);
  const base = parisCard();
  const firstCity = base.stops[0].city;
  const leg = (airline, price) => ({ airline, price, currency: 'USD', stops: 0, durationMinutes: 420, segments: [] });
  const anchor = {
    checkedAt: '2026-12-09T12:00:00.000Z',
    origin: 'New York',
    destCity: firstCity,
    departDate: iso(base.startDate),
    returnDate: iso(base.endDate),
    travelers: 2,
    attempted: true,
    recheckFailed: false,
    sources: [
      {
        source: 'ignav',
        status: 'live',
        observedAt: '2026-12-09T12:00:00.000Z',
        out: [leg('Air France', 1402)],
        back: [leg('Air France', 1402)],
        itinerary: { ignavId: 'it-paris', price: 1402, currency: 'USD', priceStatus: 'live', legs: [leg('Air France', 1402), leg('Air France', 1402)] },
      },
      { source: 'letsfg', status: 'unavailable', observedAt: null, out: [], back: [] },
      { source: 'duffel', status: 'unavailable', observedAt: null, out: [], back: [] },
    ],
  };
  const card = parisCard(anchor);
  assert.equal(card.flight.live, true, 'live fare anchored');
  const totals = displayTotals(plan, card, 1);
  // Every tier carries the SAME flight number (fare + intercity).
  for (const tier of totals.tiers) assert.equal(tier.flight, totals.flightTotal);
  assert.equal(totals.serviceFee, 0, 'referral fare, $0 fee');
  const chosen = plan.options[1];
  assert.equal(totals.chosenTotal, totals.flightTotal + chosen.hotel + chosen.car + chosen.activities);
  // And it equals the approval-gate arithmetic (card total + fee).
  assert.equal(totals.chosenTotal, card.total + card.flight.serviceFee);
  // The planner estimate total is NOT what any tier shows now.
  assert.notEqual(totals.chosenTotal, chosen.total);
});

// --- Book links + per-source disclosure. ---

test('bookLinks: search URLs carry the traveler inputs and the Viator PID', () => {
  const viator = viatorSearchUrl('Paris');
  assert.ok(viator.startsWith('https://www.viator.com/searchResults/all?'));
  assert.ok(viator.includes('text=Paris'));
  assert.ok(viator.includes('pid=P00333805'));
  const booking = bookingSearchUrl({
    city: 'Paris',
    checkin: '2027-03-15',
    checkout: '2027-03-20',
    adults: 2,
    childrenAges: [7],
  });
  assert.ok(booking.startsWith('https://www.booking.com/searchresults.html?'));
  assert.ok(booking.includes('ss=Paris'));
  assert.ok(booking.includes('checkin=2027-03-15'));
  assert.ok(booking.includes('checkout=2027-03-20'));
  assert.ok(booking.includes('group_adults=2'));
  assert.ok(booking.includes('group_children=1'));
  assert.ok(booking.includes('age=7'));
  assert.equal(discoverCarsUrl(), 'https://www.discovercars.com/?a_aid=fujintrip');
});

test('commission disclosure is per-source accurate — never a blanket claim', () => {
  assert.match(commissionDisclosure('ignav'), /earns nothing/);
  assert.match(commissionDisclosure('booking'), /earns nothing/);
  assert.match(commissionDisclosure('discovercars'), /may earn a commission/);
  assert.match(commissionDisclosure('viator'), /may earn a commission/);
  assert.ok(!/commission/.test(commissionDisclosure('letsfg')), 'LetsFG: no claim either way');
  assert.equal(earnsCommission('ignav'), false);
  assert.equal(earnsCommission('letsfg'), false);
  assert.equal(earnsCommission('booking'), false);
  assert.equal(earnsCommission('discovercars'), true);
  assert.equal(earnsCommission('viator'), true);
});

// --- Resources: every card clickable or honestly not. ---

function resourcesFor(flightBooking, flightChip) {
  const plan = buildPlan('Paris', 2, 5);
  const card = parisCard();
  const totals = displayTotals(plan, card, 1);
  const resources = buildResources({
    plan,
    tripCard: card,
    totals,
    kids: [],
    flightBooking,
    flightChip,
    photoForCity: () => null,
    destinationPhoto: null,
  });
  return { plan, card, totals, resources };
}

test('resources: Flights / Stay / Activities / Car, every card has a book action, prices sum to the total', () => {
  const { totals, resources } = resourcesFor(
    { provider: 'ignav', hasRequest: true },
    { source: 'Ignav · live fare', kind: 'live', checkedAt: '2026-12-09T12:00:00.000Z' }
  );
  const kinds = resources.map((r) => r.kind);
  assert.ok(kinds.includes('flights') && kinds.includes('stay') && kinds.includes('activities') && kinds.includes('car'));
  for (const r of resources) assert.ok(r.actions.length >= 1, `${r.title} has a book action`);
  const flights = resources.find((r) => r.kind === 'flights');
  assert.equal(flights.actions[0].type, 'ignav-fetch');
  const stay = resources.find((r) => r.kind === 'stay');
  assert.equal(stay.actions[0].type, 'link');
  assert.ok(stay.actions[0].url.includes('booking.com'));
  assert.ok(stay.actions[0].url.includes('checkin=2027-03-15'), 'stay search opens on the suggested dates');
  const activities = resources.find((r) => r.kind === 'activities');
  // Primary activity links are Viator with the Affiliate PID;
  // secondary "more ways to book" links (connect-sources, Dec 9,
  // 2026) sit behind them.
  assert.ok(
    activities.actions
      .filter((a) => !a.secondary)
      .every((a) => a.type === 'link' && a.url.includes('viator.com') && a.url.includes('pid=P00333805'))
  );
  const car = resources.find((r) => r.kind === 'car');
  assert.ok(car.actions[0].url.includes('discovercars.com'));
  assert.ok(car.actions[0].url.includes('a_aid=fujintrip'));
  // Resource prices sum to the one all-in total.
  assert.equal(resources.reduce((s, r) => s + r.price, 0), totals.chosenTotal);
});

test('resources: no live fare is an honest state, never a fake link; test fares never bookable', () => {
  const estimate = resourcesFor(null, { source: 'Planning estimate', kind: 'estimate', checkedAt: null });
  const flights = estimate.resources.find((r) => r.kind === 'flights');
  assert.equal(flights.actions[0].type, 'none');
  assert.match(flights.actions[0].reason, /No live fare/);
  const testFare = resourcesFor(null, { source: 'Duffel · test fare', kind: 'test', checkedAt: null });
  const testFlights = testFare.resources.find((r) => r.kind === 'flights');
  assert.equal(testFlights.actions[0].type, 'none');
  assert.match(testFlights.actions[0].reason, /test fare/);
});

// --- Wiring pins: column, resources, sheet, sticky bar, expanders. ---

test('wiring: single column, no split screen, resources + booking sheet + sticky Book bar', () => {
  const chat = src('../components/FujinChat2.tsx');
  assert.match(chat, /f2-column/);
  assert.ok(!chat.includes('f2-split'), 'no split layout in the chat');
  assert.ok(!chat.includes('f2-canvas'), 'no side canvas in the chat');
  assert.match(chat, /<ResourcesList/);
  assert.match(chat, /<BookingSheet/);
  assert.match(chat, /f2-book-bar/);
  assert.match(chat, /setSheetOpen\(true\)/);
  assert.match(chat, /Opened \$\{providerName\} in a new tab — your plan stays here\./);
  assert.match(chat, /parseTierPreference\(text\)/);
  assert.match(chat, /parseMonthDayHint\(contextText\)/);
  assert.match(chat, /pendingRestore/);
  const resources = src('../components/fujin2/ResourcesList.tsx');
  assert.match(resources, /Your trip resources/);
  assert.match(resources, /Check live fares again/);
  const sheet = src('../components/fujin2/BookingSheet.tsx');
  assert.match(sheet, /Ask the FujinTrip team to book it for me/);
  assert.match(sheet, /ApprovalGate/);
  const expander = src('../components/fujin2/Expander.tsx');
  assert.match(expander, /defaultOpen = false/);
  assert.match(expander, /aria-expanded=\{open\}/);
  const css = src('../app/globals.css');
  for (const sel of ['.f2-column', '.f2-resources', '.f2-resource-card', '.f2-booking-sheet', '.f2-book-bar', '.f2-expander', '.f2-sticky-stack', '.f2-day-food-headline']) {
    assert.ok(css.includes(sel), `${sel} styled`);
  }
  assert.ok(!css.includes('.f2-split{'), 'split CSS removed');
  assert.ok(!/backdrop-filter/.test(css.slice(css.indexOf('Fujin AI 2.0'))), 'no backdrop-filter in the chat styles');
});

test('wiring: no invented savings, no blanket commission, food headline in day cards', () => {
  const compare = src('../components/fujin2/ComparisonTable.tsx');
  assert.ok(!/saves you/.test(compare), 'the ÷0.87 savings claim is gone');
  assert.match(compare, /DisplayTier/);
  const gate = src('../components/fujin2/ApprovalGate.tsx');
  assert.ok(!/earns a commission if you book/.test(gate), 'no blanket commission in the gate');
  assert.match(gate, /allInLine\(total, tripCard\.forgotten\)/);
  const dayStrip = src('../components/fujin2/DayStrip.tsx');
  assert.match(dayStrip, /f2-day-food-headline/);
  assert.match(dayStrip, /Eat in \{selectedCity\}/);
  const route = src('../app/api/fujin/route.ts');
  assert.match(route, /ensureAcknowledgingReply\(parsed/);
  assert.match(route, /startDayHint/);
});
