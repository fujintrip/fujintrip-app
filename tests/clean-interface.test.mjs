// Clean interface (Dec 16, 2026): one chat-first column, progressive
// reveal, ranked prices, options kept until a plan exists, fold-out
// depth panels, Kōrin artwork credited, link honesty unchanged.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/clean-interface.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { TIER_ORDER, liveSoFar, priceLadder } from '../lib/priceLadder.ts';
import { SYSTEM_PROMPT, TOOLS, parseOfferedOptions } from '../lib/plannerAgent.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
// Dec 19, 2026: the planner page is split by part; the trip card holds the plan.
const planner = ['Planner', 'TripCard', 'Welcome'].map((f) => src(`../components/planner/${f}.tsx`)).join('\n');
const css = src('../components/planner/Planner.module.css');

// ---- price ladder ---------------------------------------------------------

test('price ladder: always 1 Cheapest, 2 Best value, 3 Premium, whatever order the AI sent', () => {
  const ladder = priceLadder({
    adults: 2,
    children: 0,
    tiers: [
      { name: 'Premium', totalUsd: 4200, note: 'boutique hotels' },
      { name: 'Cheapest', totalUsd: 1500, note: 'hostels' },
      { name: 'Best value', totalUsd: 2300, note: 'mid hotels' },
    ],
  });
  assert.deepEqual(ladder.map((t) => [t.rank, t.name]), [[1, 'Cheapest'], [2, 'Best value'], [3, 'Premium']]);
  assert.deepEqual(TIER_ORDER, ['Cheapest', 'Best value', 'Premium']);
  assert.equal(ladder[0].overCheapestUsd, null, 'cheapest has no delta');
  assert.equal(ladder[1].overCheapestUsd, 800);
  assert.equal(ladder[2].overCheapestUsd, 2700);
  assert.equal(ladder[1].perPersonUsd, 1150);
  assert.deepEqual(ladder.map((t) => t.pick), [false, true, false], 'only Best value is our pick');
});

test('price ladder: unknown totals stay unknown — no invented delta or per-person price', () => {
  const ladder = priceLadder({ adults: 1, children: 0, tiers: [{ name: 'Best value', totalUsd: 1800, note: '' }, { name: 'Cheapest', totalUsd: null, note: '' }] });
  assert.equal(ladder.length, 2);
  assert.equal(ladder[0].totalUsd, null);
  assert.equal(ladder[1].overCheapestUsd, null);
  assert.equal(ladder[1].perPersonUsd, null, 'solo traveler: no per-person line');
  assert.match(planner, /Not priced yet/);
});

test('live so far: only live, USD results — sandbox rates and other currencies are left out', () => {
  const flights = { kind: 'flights', from: 'NYC', to: 'LIS', departDate: '2027-04-10', returnDate: null, adults: 2, source: 'LetsFG (live)', live: true, bookUrl: 'https://www.google.com/travel/flights', offers: [
    { airline: 'TAP', price: 712, currency: 'USD', stops: 0, duration: '7h' },
    { airline: 'Azores', price: 640, currency: 'USD', stops: 1, duration: '10h' },
    { airline: 'Cheap EUR', price: 300, currency: 'EUR', stops: 1, duration: '12h' },
  ] };
  const sandbox = { kind: 'stays', city: 'Lisbon', checkin: '', checkout: '', adults: 2, source: 'LiteAPI SANDBOX (test rates, not real)', live: false, bookUrl: 'https://www.booking.com/', stays: [{ name: 'Test', total: 99, nightly: 50, currency: 'USD', stars: 3, rating: null, reviewCount: null, refundable: null }] };
  const porto = { ...sandbox, city: 'Porto', source: 'Hotels (live)', live: true, stays: [{ ...sandbox.stays[0], total: 380 }, { ...sandbox.stays[0], total: 310 }] };
  const parts = liveSoFar(flights, { Lisbon: sandbox, Porto: porto });
  assert.deepEqual(parts.map((p) => [p.label, p.usd]), [['Flights NYC → LIS', 640], ['Stay in Porto', 310]]);
  assert.deepEqual(liveSoFar({ ...flights, live: false }, {}), [], 'test fares never count as live');
});

// ---- smart agent: memory + options -----------------------------------------

test('agent prompt: remembers the trip, never re-asks answered slots, names real prices in the reply', () => {
  assert.match(SYSTEM_PROMPT, /Never ask again for something the traveler already told you/);
  assert.match(SYSTEM_PROMPT, /name the best two or three options in your reply with their price and source/);
  assert.match(SYSTEM_PROMPT, /put together by the page from what the traveler picked/);
  assert.doesNotMatch(SYSTEM_PROMPT, /trip panel beside the chat/, 'no split-screen language left');
  assert.match(src('../app/api/planner/route.ts'), /already settled unless the conversation shows they were only your defaults/);
});

test('offer_options: a real tool; parsed safely; the step cards stay with the plan (Dec 16 step flow)', () => {
  const tool = TOOLS.find((t) => t.name === 'offer_options');
  assert.ok(tool, 'offer_options tool exists');
  assert.deepEqual(tool.input_schema.required, ['question', 'options']);
  const ok = parseOfferedOptions({ question: '  Which coast?  ', options: [{ label: 'Algarve', detail: 'mild' }, { label: 'algarve', detail: 'dup' }, { label: 'Oaxaca', detail: 'dry season' }, { label: '', detail: 'no label' }] });
  assert.deepEqual(ok, { question: 'Which coast?', options: [{ label: 'Algarve', detail: 'mild' }, { label: 'Oaxaca', detail: 'dry season' }] });
  assert.equal(parseOfferedOptions({ question: 'x', options: [{ label: 'only one', detail: '' }] }), null, 'one option is not a choice');
  assert.equal(parseOfferedOptions(null), null);
  assert.equal(parseOfferedOptions({ options: Array.from({ length: 12 }, (_, i) => ({ label: `P${i}`, detail: '' })) }).options.length, 10, 'up to ten cards (Dec 21: every option, not three)');
  const route = src('../app/api/planner/route.ts');
  assert.match(route, /send\(\{ type: 'options', result: shown \}\)/);
  assert.match(planner, /case 'options':/);
  assert.doesNotMatch(planner, /case 'trip':[\s\S]{0,120}setOffer\(null\)/, 'a plan no longer hides the next step\'s options');
  assert.match(planner, /setOffer\(\(o\) => \(o && !o\.picked && !o\.options\.some\(\(x\) => x\.label === text\) \? null : o\)\)/, 'typing instead of tapping answers the cards');
  assert.match(planner, /offer\?: Offer \| null/, 'options survive a reload (saved with the chat)');
});

// ---- layout: single column, progressive reveal, folds ----------------------

// Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
test('layout: chat 38% / plan 62% on desktop, Chat | Plan on phones, the dock stays sticky', () => {
  for (const gone of ['tripWrap', 'mapSide', 'mobileSwitch', 'tripPane', 'setMobileView']) {
    assert.ok(!planner.includes(gone), `no ${gone}`);
  }
  assert.match(planner, /role="tablist" aria-label="Chat or plan"/);
  assert.match(css, /grid-template-columns: minmax\(0, 38fr\) minmax\(0, 62fr\)/);
  assert.match(css, /\.column \{[^}]*max-width: 760px/);
  assert.match(css, /\.dock \{ position: sticky; bottom: 0/);
});

test('progressive reveal: blocks render only when their data exists, and fade in', () => {
  assert.match(planner, /ladder\.some\(\(t\) => t\.totalUsd !== null\) &&/);
  assert.match(planner, /\{hasMap && \(/);
  assert.match(planner, /plan\.fromPicks && plan\.open\.length > 0 && \(/);
  assert.match(planner, /\{hasExperience && \(/);
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.match(planner, /trip && m\.id === planAnchor && !wide && \(/, 'on phones the reply that built the plan offers See your plan');
  assert.match(planner, /\{trip \? \(\s*tripView\(false\)/, 'the plan pane shows the one plan view');
  assert.match(css, /@keyframes rise/);
  assert.match(css, /prefers-reduced-motion: reduce/);
});

test('depth panels are fold-outs, closed until opened: local guide, traveler experience, reviews', () => {
  // Superseded Dec 26, 2026 (owner: modern redesign in the logo palette, Inter only, no emoji, split planner).
  assert.match(planner, /<Fold icon=\{<Users size=\{18\} \/>\} title="Traveler experience"/);
  assert.match(planner, /<Fold\s+icon="★"\s+title="Reviews"/);
  assert.match(planner, /<LocalGuide trip=\{trip\}/);
  assert.match(src('../components/planner/TripExtras.tsx'), /<details className=\{s\.guide\}/);
  assert.ok(!/title="(Traveler experience|Reviews)"[^>]*\bopen\b/.test(planner), 'depth folds have no open prop');
  assert.match(planner, /No Fujin traveler has reviewed a trip like this yet/, 'honest empty state, no invented reviews');
});

// ---- artwork ------------------------------------------------------------------

// Superseded Dec 26, 2026 (owner: "remove planner Korin"): the planner opens on a field photo instead.
test('planner artwork: a credited field photo, no Kōrin painting', () => {
  assert.doesNotMatch(planner, /fujin-wind-god|Ogata K/);
  assert.match(planner, /<FieldPhoto id="packages"/);
});

// ---- honesty kept -------------------------------------------------------------

test('book buttons: real links or an honest unavailable line', () => {
  const cards = src('../components/planner/ChoiceFlow.tsx');
  assert.match(cards, /\{link \? <BookButton link=\{link\}/);
  assert.match(cards, /PAID_LATER\[step\]/, 'a card with nothing to book says so');
  assert.ok(!planner.includes('href="#"'), 'no dead links');
});
