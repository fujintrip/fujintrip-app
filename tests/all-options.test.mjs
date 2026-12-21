// Every option, not three (owner, Dec 21, 2026), and the PDF map + costs.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/all-options.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { liveOptions, orderByTier, resolveOption } from '../lib/choices.ts';
import { sharedFilters, sortCards, usefulFilters } from '../lib/cardFilters.ts';
import { parseOfferedOptions, TOOLS, MAX_FARES, MAX_STAYS } from '../lib/plannerAgent.ts';
import { costRows, planToPdf } from '../lib/planDownload.ts';
import { sanitizeTrip } from '../lib/tripPlan.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const flights = {
  kind: 'flights', from: 'JFK', to: 'FCO', departDate: '2027-05-03', returnDate: '2027-05-08', adults: 2, source: 'Ignav live fares', live: true, bookUrl: 'https://x', checkedAt: '2026-12-21T10:00:00Z',
  offers: Array.from({ length: 9 }, (_, i) => ({ id: `f${i + 1}`, airline: ['ITA', 'Delta', 'TAP', 'Iberia', 'KLM', 'Lufthansa', 'Swiss', 'United', 'Air France'][i], price: 600 + i * 90, currency: 'USD', stops: i % 3 === 0 ? 0 : 1, duration: `${8 + i}h`, departTime: '18:40', arriveTime: '09:10' })),
};
const stays = {
  Rome: { kind: 'stays', city: 'Rome', checkin: '2027-05-03', checkout: '2027-05-08', adults: 2, source: 'LiteAPI live rates', live: true, bookUrl: 'https://b', checkedAt: '2026-12-21T10:00:00Z',
    stays: Array.from({ length: 12 }, (_, i) => ({ id: `h${i + 1}`, name: `Hotel ${String.fromCharCode(65 + i)}`, stars: 3 + (i % 3), rating: null, reviewCount: null, total: 700 + i * 120, nightly: 140 + i * 24, currency: 'USD', refundable: i % 2 === 0 })) },
};

test('flights: every live fare becomes a card, the three model cards keep their badges', () => {
  const offered = [
    { label: 'ITA nonstop · $600', detail: '', ref: 'f1', tier: 'cheapest' },
    { label: 'KLM one stop', detail: '', ref: 'f5', tier: 'best' },
    { label: 'Air France one stop', detail: '', ref: 'f9', tier: 'premium' },
  ];
  const extra = liveOptions('flights', offered, flights, {}, {});
  assert.equal(extra.length, 6, 'the six fares no card used');
  assert.ok(extra.every((o) => /^f\d$/.test(o.ref)));
  assert.equal(new Set([...offered, ...extra].map((o) => o.label)).size, 9, 'labels are unique (what a tap sends)');
  const all = orderByTier([...offered, ...extra].map((o) => resolveOption(o, flights, {}, {})));
  assert.equal(all.length, 9, 'no three-card limit');
  assert.deepEqual(all.filter((r) => r.option.tier).map((r) => r.option.tier), ['cheapest', 'best', 'premium'], 'exactly three badges');
  assert.ok(all.every((r) => r.priceKind === 'live'));
});

test('stays: all live hotels; test rates never become cards', () => {
  const offered = [{ label: 'Hotel A', detail: '', ref: 'h1', city: 'Rome', place: 'Hotel A' }];
  assert.equal(liveOptions('stay', offered, null, stays, {}).length, 11);
  assert.equal(liveOptions('stay', offered, null, { Rome: { ...stays.Rome, live: false } }, {}).length, 0);
  assert.equal(liveOptions('activities', offered, null, stays, {}).length, 0, 'only the step’s own search');
});

test('sorting and filters: recommended keeps the tiers first; price and rating sorts; filters narrow', () => {
  const offered = [{ label: 'Hotel D', detail: '', ref: 'h4', city: 'Rome', place: 'Hotel D', tier: 'best' }];
  const list = orderByTier([...offered, ...liveOptions('stay', offered, null, stays, {})].map((o) => resolveOption(o, null, stays, {})));
  const rating = (r) => ({ 'Hotel C': 4.8, 'Hotel J': 4.6, 'Hotel B': 3.9 })[r.option.label] ?? null;
  const fromFujin = (r) => r.option.label === 'Hotel D';
  const rec = sortCards(list, 'recommended', rating, fromFujin);
  assert.deepEqual(rec.slice(0, 3).map((r) => r.option.tier), ['cheapest', 'best', 'premium']);
  assert.deepEqual(sortCards(list, 'price', rating).map((r) => r.usd), [...list.map((r) => r.usd)].sort((a, b) => a - b));
  assert.equal(sortCards(list, 'price-desc', rating)[0].usd, 700 + 11 * 120);
  assert.deepEqual(sortCards(list, 'rating', rating).slice(0, 3).map((r) => r.option.label), ['Hotel C', 'Hotel J', 'Hotel B']);
  const tabs = usefulFilters(sharedFilters(rating), list).map((f) => f.label);
  assert.deepEqual(tabs, ['Rated 4.5+', 'Free cancellation'], 'all live: that filter would show everything, so it is not drawn');
  assert.equal(sharedFilters(rating)[2].ok(list.find((r) => r.option.label === 'Hotel A')), true);
});

test('the planner may offer up to eight cards; searches keep more results; no topThree on screen', () => {
  const tool = TOOLS.find((t) => t.name === 'offer_options');
  assert.equal(tool.input_schema.properties.options.maxItems, 8);
  const parsed = parseOfferedOptions({ question: 'Which hotel?', step: 'stay', options: Array.from({ length: 12 }, (_, i) => ({ label: `Hotel ${i}`, detail: 'x', est_usd: 100 + i })) });
  assert.equal(parsed.options.length, 10);
  assert.ok(MAX_FARES >= 15 && MAX_STAYS >= 20);
  const flow = src('../components/planner/ChoiceFlow.tsx');
  assert.ok(!/topThree\(/.test(flow), 'the three-card cut is gone');
  assert.match(flow, /liveOptions\(offer\.step/);
  assert.match(flow, /aria-label="Sort these cards"/);
  assert.match(flow, /data-scroll=\{visible\.size > 3/);
  assert.match(src('../lib/dayPlan.ts'), /const PER_SLOT = 8;/);
  assert.match(src('../lib/plannerAgent.ts'), /they do not limit the list/);
  assert.ok(!/Never more than three cards/.test(src('../lib/plannerAgent.ts')));
});

test('PDF: a drawn route map, costs by kind, a link on every booked line', () => {
  const pick = (o) => ({ usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: 'Rome', place: null, own: false, ...o });
  const plan = sanitizeTrip({
    title: 'Rome and Florence', summary: 'Two cities by train.', origin: 'Boston', startDate: '2027-05-03', endDate: '2027-05-07', adults: 2, children: 0, budget: 'mid', pace: 'moderate',
    stops: [{ city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, nights: 2, stayArea: 'Monti' }, { city: 'Florence', country: 'Italy', lat: 43.77, lng: 11.25, nights: 2, stayArea: 'Oltrarno' }],
    days: [1, 2, 3, 4, 5].map((day) => ({ day, city: day < 3 ? 'Rome' : 'Florence', title: `Day ${day}`, summary: '', activities: [{ time: '10:00', title: day < 3 ? 'Pantheon' : 'Uffizi', description: '', kind: 'sight', place: day < 3 ? 'Pantheon' : 'Uffizi', estCostUsd: 20, lat: day < 3 ? 41.899 : 43.768, lng: day < 3 ? 12.477 : 11.255 }] })),
    tiers: [], food: [], tips: ['Book the Uffizi ahead.'],
    chosen: [pick({ step: 'flights', label: 'ITA nonstop', usd: 1200, priceKind: 'live', source: 'ignav', checkedAt: '2026-12-21T10:00:00Z', city: null }), pick({ step: 'stay', label: 'Hotel Monti', usd: 500, priceKind: 'live', source: 'booking' }), pick({ step: 'stay', label: 'Hotel Arno', usd: 450, priceKind: 'estimate', city: 'Florence' }), pick({ step: 'activities', label: 'Uffizi', usd: 60, priceKind: 'estimate', city: 'Florence', day: 3 })],
  });
  assert.deepEqual(costRows(plan.chosen).map((r) => [r.name, r.usd, r.live, r.estimate]), [['Flights', 1200, true, false], ['Stays', 950, true, true], ['Things to do', 60, false, true]]);
  const txt = Buffer.from(planToPdf(plan, {}, { generatedAt: new Date('2026-12-21T00:00:00Z') })).toString('latin1');
  assert.match(txt, /\(Route and map\)/);
  assert.match(txt, /re f/, 'the map panel is drawn');
  assert.match(txt, /\(Florence\) Tj/, 'stops are labelled on the map');
  assert.match(txt, /\/URI \(https:\/\/www\.google\.com\/maps\/dir\/Rome\/Florence\)/);
  assert.match(txt, /\(Budget breakdown\)/);
  assert.match(txt, /\(Stays \\\(2\\\)\) Tj[\s\S]{0,200}\(\$950\) Tj/, 'stays have their own row in the budget table');
  assert.match(txt, /\(Good to know\)/);
});

test('PDF features: verdict, timeline, tables, bags, smart moves, transport, budget, warnings', () => {
  const pick = (o) => ({ usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: 'Rome', place: null, own: false, ...o });
  const make = (flight) => sanitizeTrip({
    title: 'Rome and Florence', summary: 'Two cities by train.', origin: 'Boston', startDate: '2027-05-03', endDate: '2027-05-07', adults: 2, children: 0, budget: 'mid', pace: 'moderate', budgetUsd: 1500,
    stops: [{ city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, nights: 2, stayArea: 'Monti' }, { city: 'Florence', country: 'Italy', lat: 43.77, lng: 11.25, nights: 2, stayArea: 'Oltrarno' }],
    days: [1, 2, 3, 4, 5].map((day) => ({ day, city: day < 3 ? 'Rome' : 'Florence', title: `Day ${day}`, summary: '', activities: [] })),
    tiers: [], food: [], tips: [],
    chosen: [pick({ step: 'flights', label: flight, usd: 1200, priceKind: 'live', source: 'ignav', checkedAt: '2026-12-20T10:00:00Z', city: null, terms: 'Includes 1 checked bag.' }), pick({ step: 'stay', label: 'Hotel Monti', usd: 500, priceKind: 'live', source: 'booking', checkedAt: '2026-12-20T10:00:00Z' })],
  });
  const pdf = (plan) => Buffer.from(planToPdf(plan, {}, { generatedAt: new Date('2026-12-21T00:00:00Z') })).toString('latin1');
  const txt = pdf(make('ITA nonstop'));
  for (const h of ['Nothing is booked yet.', 'The verdict', 'Step by step', 'Flights', 'Stays', 'Budget breakdown', 'Smart moves', 'Before you go']) assert.ok(txt.includes(`(${h}) Tj`), h);
  assert.match(txt, /\(\$1,700 all-in for 2 adults/);
  assert.match(txt, /Within your budget of \$1,500|over your budget of \$1,500/i);
  assert.match(txt, /\(live, 2026-12-20\)/, 'price checked date in the tables');
  assert.match(txt, /Bags: Includes 1 checked bag\./);
  assert.match(txt, /Points vs cash/);
  assert.match(txt, /Flexible dates/);
  assert.match(txt, /Refresh every price before you pay/);
  assert.ok(!/Free stopover hotel/.test(txt), 'no stopover claim for a nonstop on an airline without a program');
  const tk = pdf(make('Turkish Airlines 1 stop BOS-FCO'));
  assert.match(tk, /Free stopover hotel: Turkish Airlines/);
  assert.match(tk, /check the airline's current terms|Check the airline's current terms/);
  assert.ok(!/Fly  Fly home/.test(txt) && !/\(Fly Fly /.test(txt), 'the return leg does not say Fly twice');
});
