// The Dec 19, 2026 interface rebuild: calm first screen, one new thing per
// turn, photo-first cards, trip bar and trip card, undo, contrast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contrastRatio } from '../lib/interface.ts';
import { atAGlance, bestPick, changeNote, dateLine, partyLine, providerOf, routeLine, termsOf, tripAction, tripSteps } from '../lib/plannerUi.ts';
import { orderByTier, resolveOption } from '../lib/choices.ts';
import { FREE_TAPS, countedTurns, isFlowTap } from '../lib/offerGuard.ts';
import { sanitizeChosen, sanitizeTrip } from '../lib/tripPlan.ts';
import { SYSTEM_PROMPT, TOOLS, parseOfferedOptions } from '../lib/plannerAgent.ts';
import { expediaSearchUrl, viatorSearchUrl, klookSearchUrl, getyourguideUrl, tiqetsSearchUrl } from '../lib/bookLinks.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const css = src('components/planner/Planner.module.css');
const planner = src('components/planner/Planner.tsx');
const cards = src('components/planner/ChoiceFlow.tsx');
const welcome = src('components/planner/Welcome.tsx');

const trip = (over = {}) =>
  sanitizeTrip({
    title: 'Lisbon', summary: '', origin: 'New York', startDate: '2027-05-10', adults: 2, children: 2, child_ages: [7, 10],
    stops: [{ city: 'Lisbon', country: 'Portugal', nights: 4, lat: 38.7, lng: -9.1, stayArea: '' }],
    days: [1, 2, 3, 4, 5].map((n) => ({ city: 'Lisbon', title: `D${n}`, activities: [] })), tiers: [], tips: [], ...over,
  });
const pick = (step, usd, extra = {}) => ({ step, label: step, usd, priceKind: 'estimate', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: false, ...extra });

test('party line: kids by age once the ages are known, by number until then', () => {
  assert.equal(partyLine({ adults: 2, children: 2, childAges: [7, 10] }), '2 adults + kids 7 & 10');
  assert.equal(partyLine({ adults: 1, children: 1, childAges: [4] }), '1 adult + kid 4');
  assert.equal(partyLine({ adults: 2, children: 3, childAges: [4, 6, 9] }), '2 adults + kids 4, 6 & 9');
  assert.equal(partyLine({ adults: 2, children: 2, childAges: [7] }), '2 adults + 2 kids', 'a missing age is never papered over');
  assert.equal(partyLine({ adults: 2, children: 0 }), '2 adults');
  assert.match(cards, /trip \? `for \$\{partyLine\(trip\)\}`/, 'every card price says who it is for');
});

test('route, dates and the four facts', () => {
  const t = trip();
  assert.equal(routeLine(t), 'New York → Lisbon');
  assert.equal(dateLine(t), 'May 10–14, 2027', 'always with the year (Dec 25)');
  assert.equal(dateLine({ startDate: '2027-05-30', endDate: '2027-06-03' }), 'May 30 – Jun 3, 2027');
  assert.equal(dateLine({ startDate: '2027-12-30', endDate: '2028-01-03' }), 'Dec 30, 2027 – Jan 3, 2028');
  assert.equal(dateLine({ startDate: null, endDate: null }), 'Dates flexible');
  const g = atAGlance(t, [pick('arrival', 50), pick('flights', 1000)]);
  assert.equal(g.length, 4, 'four facts only');
  assert.deepEqual(g.map((x) => x.value), ['5 days · 4 nights', '1', '2/4', '$1,050']);
});

test('steps: ground only with two stops, cruise only once offered; the dots never promise a step that will not come', () => {
  assert.deepEqual(tripSteps(trip(), []), ['arrival', 'flights', 'stay', 'activities']);
  const two = trip({ stops: [{ city: 'Lisbon', country: 'P', nights: 2, lat: 38, lng: -9 }, { city: 'Porto', country: 'P', nights: 2, lat: 41, lng: -8 }] });
  assert.equal(tripSteps(two, []).at(-1), 'ground');
  assert.ok(tripSteps(trip(), [], 'cruise').includes('cruise'));
});

test('trip bar action: See plan → Book it once every step is decided → Download PDF after booking was opened', () => {
  const t = trip();
  const all = [...['arrival', 'flights', 'stay'].map((x) => pick(x, 10)), ...[1, 2, 3, 4, 5].map((day) => pick('activities', 10, { label: `A${day}`, day }))];
  assert.equal(tripAction(t, all.slice(0, -1), false, true), 'plan', 'one day is still open');
  assert.equal(tripAction(t, all.slice(0, 2), false, true), 'plan');
  assert.equal(tripAction(t, all, false, true), 'book');
  assert.equal(tripAction(t, all, true, true), 'pdf');
  assert.equal(tripAction(t, all, true, false), 'book', 'no saved plan, no PDF promise');
  assert.equal(tripAction(t, [], true, true), 'plan');
});

const opts = (rows) => orderByTier(rows.map(([label, estUsd, tier]) => resolveOption({ label, detail: '', estUsd, tier }, null, {})));

test('You pick takes Best value and says why; with no middle option it takes the cheapest', () => {
  const three = bestPick(opts([['C', 900, 'premium'], ['A', 300, 'cheapest'], ['B', 500, 'best']]));
  assert.equal(three.pick.option.label, 'B');
  assert.equal(three.why, 'the middle option, $200 more than the cheapest');
  assert.equal(bestPick(opts([['only', 300, 'best']])).pick.option.label, 'only');
  assert.equal(bestPick([]), null);
});

test('card order is Cheapest, Best value, Premium whatever order the model used', () => {
  assert.deepEqual(opts([['P', 900, 'cheapest'], ['C', 300, 'premium'], ['B', 500, 'best']]).map((r) => r.option.tier), ['cheapest', 'best', 'premium']);
});

test('terms: only what the source says, and silence is said as silence', () => {
  const base = opts([['x', 1, 'best']])[0];
  assert.equal(termsOf({ ...base, stay: { refundable: true } }), 'Free cancellation');
  assert.equal(termsOf({ ...base, stay: { refundable: null } }), 'Cancellation: not provided by source');
  assert.equal(termsOf({ ...base, flight: {} }), 'Bags and changes: not provided by source');
  assert.equal(termsOf(base), '');
});

test('change note: names what may re-price and what is kept; quiet when nothing picked is affected', () => {
  const chosen = [pick('flights', 900), pick('stay', 500), pick('activities', 80)];
  const n = changeNote(trip(), trip({ startDate: '2027-06-01' }), chosen);
  assert.equal(n.text, 'New dates. Flights & stay may cost more or less now. Activities kept.');
  assert.deepEqual(n.reprice, ['flights', 'stay']);
  assert.equal(changeNote(trip(), trip({ title: 'Slower Lisbon' }), chosen), null);
  assert.equal(changeNote(trip(), trip({ startDate: '2027-06-01' }), []), null);
  assert.equal(changeNote(null, trip(), chosen), null);
  assert.deepEqual(changeNote(trip(), trip({ origin: 'Boston' }), chosen).reprice, ['flights']);
});

test('book buttons name the partner the link really opens', () => {
  assert.equal(providerOf(viatorSearchUrl('Lisbon')), 'Viator');
  assert.equal(providerOf(klookSearchUrl('Lisbon', {})), 'Klook');
  assert.equal(providerOf(getyourguideUrl('Lisbon', {})), 'GetYourGuide');
  assert.equal(providerOf(tiqetsSearchUrl('Lisbon', { tiqetsLink: 'https://www.tiqets.com/?partner=car_source_llc-192442' })), 'Tiqets');
  assert.equal(providerOf(expediaSearchUrl({ city: 'Lisbon', checkin: '', checkout: '' }, { expediaId: 'x', expediaCreativeRef: 'y' })), 'Expedia');
  assert.equal(providerOf('https://tp.media/r?p=1&u=https%3A%2F%2Fwww.aviasales.com'), 'Aviasales');
  assert.equal(providerOf('https://example.com'), null, 'unknown stays unnamed');
});

test('no sign-up wall before the first plan: taps through the steps are free, typed messages count, and taps are bounded', () => {
  const chosen = [pick('arrival', 30, { label: 'Taxi' }), pick('flights', 900, { label: 'TAP nonstop' })];
  assert.equal(countedTurns(['5 days in Lisbon', 'Taxi', 'TAP nonstop', 'Skip the stay step.', "I'll arrange my own airport transfer.", 'Next: show me food options.', "Kids' ages: 7, 10"], chosen), 1);
  assert.equal(countedTurns(['hello', 'make it cheaper', 'add a day'], chosen), 3);
  assert.equal(countedTurns(Array.from({ length: FREE_TAPS + 5 }, () => 'Taxi'), chosen), 5, 'a pretend card label is not endless free chat');
  assert.ok(isFlowTap('Show me other stay options: quiet.', []));
  assert.ok(!isFlowTap(`Travelers: ${'x'.repeat(200)}`, []), 'quick answers are short');
  const route = src('app/api/planner/route.ts');
  assert.match(route, /countedTurns\(userTexts, chosenIn\)/);
  assert.match(route, /planner-tap:\$\{ip\}/, 'taps have their own daily limit per address');
});

test('one question at a time, with quick answers on the page', () => {
  assert.equal(parseOfferedOptions({ question: 'q', ask: 'dates', options: [{ label: 'a' }, { label: 'b' }] }).ask, 'dates');
  assert.equal(parseOfferedOptions({ question: 'q', ask: 'password', options: [{ label: 'a' }, { label: 'b' }] }).ask, undefined);
  assert.ok(TOOLS.find((t) => t.name === 'offer_options').input_schema.properties.ask);
  assert.match(SYSTEM_PROMPT, /One question at most/);
  assert.match(SYSTEM_PROMPT, /Tight budget: say in one line what fits/);
});

test('chosen items keep tier, terms and the reason through a save; junk is dropped', () => {
  const [c] = sanitizeChosen([{ ...pick('stay', 500), tier: 'best', terms: 'Free cancellation', why: 'the middle option' }]);
  assert.equal(c.tier, 'best');
  assert.equal(c.terms, 'Free cancellation');
  assert.equal(c.why, 'the middle option');
  assert.ok(!('tier' in sanitizeChosen([{ ...pick('stay', 500), tier: 'gold' }])[0]));
});

test('state gates: the first screen has no trip bar, map, total or plan; the trip card waits for open cards', () => {
  for (const x of ['TripBar', 'PlannerMap', 'TripCard', 'ChoiceFlow']) assert.ok(!welcome.includes(x), x);
  assert.match(planner, /\{trip && <TripBar/);
  assert.match(planner, /const planReady = !busy && !openOffer/);
  assert.ok(!planner.includes('overflow-x: scroll'));
});

test('card anatomy: photo or designed picture, tier, price label, one main action, save, details; never an invented rating', () => {
  for (const x of ['<FlightVisual', '<Photo', 's.tierBadge', 's.estTag', 's.liveTag', "'Chosen' : 'Choose'", 's.heart', 's.cardMore', 'fallbackInitial']) assert.ok(cards.includes(x), x);
  assert.match(cards, /if \(!rating\) return null;/);
  assert.match(css, /\.cardMedia \{[^}]*aspect-ratio: 16 \/ 10/, 'space is reserved, so nothing shifts');
});

test('undo puts everything back, including the saved copy behind the PDF', () => {
  const u = planner.slice(planner.indexOf('const undoLast'), planner.indexOf('// Scrolling down'));
  for (const x of ['setMessages(b.messages)', 'setTrip(b.trip)', 'setChoices(b.choices ?? [])', 'setHistory(b.history ?? {})', 'setOffer(b.offer ?? null)', 'setPlanShown(b.planShown === true)']) assert.ok(u.includes(x), x);
  assert.match(planner, /plan: \{ \.\.\.trip, chosen: choices \}[\s\S]{0,420}fetch\('\/api\/trips'/, 'the saved copy follows every pick and every undo');
  assert.match(planner, /const UNDO_MS = 8000/);
});

// ---- colour: every small-text pair, both themes ------------------------------
const block = (sel) => Object.fromEntries([...css.slice(css.indexOf(sel), css.indexOf('}', css.indexOf(sel))).matchAll(/--([a-z-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = block('\n.app {');
const dark = { ...light, ...block("[data-theme='dark'] .app {") };
export const PAIRS = [['ink', 'surface'], ['ink', 'card'], ['muted', 'surface'], ['muted', 'card'], ['link', 'surface'], ['link', 'card'], ['ink', 'line-soft'], ['ink', 'accent-soft'], ['accent-text', 'accent-soft'], ['success', 'success-soft'], ['est', 'est-soft'], ['danger', 'danger-soft'], ['surface', 'ink']];
for (const [name, t] of [['light', light], ['dark', dark]]) {
  test(`contrast, ${name}: every small-text pair is 4.5:1 or better`, (ctx) => {
    for (const [fg, bg] of PAIRS) {
      assert.ok(t[fg] && t[bg], `${fg}/${bg} defined`);
      const r = contrastRatio(t[fg], t[bg]);
      ctx.diagnostic(`${name} ${fg} on ${bg}: ${r.toFixed(2)}`);
      assert.ok(r >= 4.5, `${fg} on ${bg}: ${r.toFixed(2)}`);
    }
    for (const bg of ['brand', 'brand-hover']) ctx.diagnostic(`${name} white on ${bg}: ${contrastRatio('#ffffff', t[bg]).toFixed(2)}`);
    assert.ok(contrastRatio('#ffffff', t.brand) >= 4.5);
    assert.ok(contrastRatio('#ffffff', t['brand-hover']) >= 4.5, `hover ${contrastRatio('#ffffff', t['brand-hover']).toFixed(2)}`);
  });
}

test('motion: short, and off when the traveler asks for less', () => {
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.app \*/);
  assert.match(css, /animation-delay: calc\(var\(--i, 0\) \* 60ms\)/);
});

test('the map never moves before it has a size (opening it full screen crashed the page)', () => {
  const map = readFileSync(new URL('../components/planner/PlannerMap.tsx', import.meta.url), 'utf8');
  assert.match(map, /if \(!sized \|\| points\.length === 0\) return;/);
  assert.match(map, /if \(!sized \|\| focus === seen\.current\) return;/);
  assert.match(readFileSync(new URL('../components/planner/Dialog.tsx', import.meta.url), 'utf8'), /useLayoutEffect\(\(\) => \{\s+const el = ref\.current/);
});

test('an unchanged pin keeps its icon, so hovering does not replay every pin', () => {
  const map = readFileSync(new URL('../components/planner/PlannerMap.tsx', import.meta.url), 'utf8');
  assert.match(map, /const had = icons\.get\(key\);\s+if \(had\) return had;/);
});
