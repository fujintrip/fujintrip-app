// Preview review, Dec 27 2026, P1 #4–#6 (planner trust):
//  4. the plan card said "Every required part is priced" next to "1 not
//     priced" and "Excluded: nothing" when the airport transfer had no price;
//  5. an unpriced transfer said "Fujin picked it at Best value";
//  6. the home page's Plan button opened /planner with the text but sent nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { planStatusLine, totalSplit } from '../lib/tripLogic.ts';
import { settleFromDraft, settledWhy } from '../lib/planAssembly.ts';

register('./tsx-hooks.mjs', import.meta.url);
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

function lisbon(over = {}) {
  const days = [1, 2, 3, 4, 5].map((d) => ({ day: d, date: `2027-05-1${d - 1}`, city: 'Lisbon', title: '', summary: '', activities: [] }));
  return {
    title: 'Lisbon in 4 days',
    summary: '',
    origin: 'New York',
    startDate: '2027-05-10',
    endDate: '2027-05-14',
    adults: 2,
    children: 0,
    childAges: [],
    budget: 'mid',
    pace: 'moderate',
    stops: [{ city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14, nights: 4, stayArea: '' }],
    days,
    tiers: [{ name: 'Best value', totalUsd: 3200, note: '', flightsUsd: 1400, staysUsd: 1200 }],
    tips: [],
    food: [],
    ...over,
  };
}
const item = (o) => ({ step: 'activities', label: 'x', usd: null, priceKind: 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, city: 'Lisbon', place: null, own: false, ...o });
const flights = item({ step: 'flights', label: 'New York ⇄ Lisbon', usd: 1400, priceKind: 'live', source: 'LetsFG live fares', bookUrl: 'https://example.test/f' });
const stay = item({ step: 'stay', label: 'Hotel in Baixa', usd: 1200, priceKind: 'estimate' });
const taxi = item({ step: 'arrival', label: 'Taxi from the airport', usd: null, priceKind: 'none', kind: 'transfer' });
const dinner = item({ step: 'food', label: 'Dinner at a tasca', usd: null, priceKind: 'none', day: 2 });

test('P1 #4: an unpriced airport transfer is excluded and named, never "every part is priced"', () => {
  const t = lisbon();
  const split = totalSplit(t, [flights, stay, taxi]);
  assert.equal(split.totalUsd, 2600);
  assert.equal(split.excluded.length, 1);
  assert.match(split.excluded[0], /Taxi from the airport.*airport transfer.*no price yet/);
  const line = planStatusLine(t, [flights, stay, taxi]);
  assert.doesNotMatch(line.text, /Every required part is priced/);
  assert.match(line.text, /^Partial total: airport transfer not priced yet, so it is not in the total\. So far \$2,600/);
});

test('P1 #4: a meal with no price is counted apart, not as a required part', () => {
  const split = totalSplit(lisbon(), [flights, stay, dinner]);
  assert.deepEqual(split.excluded, []);
  assert.equal(split.unpricedOptional, 1);
  assert.match(planStatusLine(lisbon(), [flights, stay, dinner]).text, /^Every required part is priced: \$2,600/);
});

test('P1 #4: own arrangements are neither priced nor excluded', () => {
  const own = item({ step: 'arrival', label: 'Own arrangement', own: true, priceKind: 'none' });
  assert.deepEqual(totalSplit(lisbon(), [flights, stay, own]).excluded, []);
});

test('P1 #4: the plan check shows the count and the part, and the total split agrees', async () => {
  const { PlanCheck, TotalSplit } = await import('../components/planner/TripLegs.tsx');
  const check = renderToStaticMarkup(React.createElement(PlanCheck, { trip: lisbon(), chosen: [flights, stay, taxi] }));
  assert.doesNotMatch(check, /Every required part is priced/);
  assert.match(check, /1 required part not priced yet/);
  assert.match(check, /data-code="unpriced-pick"/);
  const split = renderToStaticMarkup(React.createElement(TotalSplit, { trip: lisbon(), chosen: [flights, stay, taxi] }));
  assert.match(split, /Excluded<\/dt><dd>1 not priced/);
  // Fully priced: nothing to say, the card shows no check.
  const ok = renderToStaticMarkup(React.createElement(PlanCheck, { trip: lisbon(), chosen: [flights, stay] }));
  assert.equal(ok, '');
});

test('P1 #5: "at Best value" only for a pick with a price', () => {
  assert.equal(settledWhy(80), 'it at Best value');
  assert.equal(settledWhy(null), 'it; it has no price yet');
  assert.equal(settledWhy(0, ' from the draft'), 'it from the draft, at Best value');
  assert.equal(settledWhy(null, ' from the draft'), 'it from the draft; it has no price yet');
  const out = settleFromDraft(lisbon(), []);
  const arrival = out.find((c) => c.step === 'arrival');
  assert.equal(arrival.usd, null);
  assert.doesNotMatch(arrival.why, /Best value/);
  const fly = out.find((c) => c.step === 'flights');
  assert.equal(fly.usd, 1400);
  assert.match(fly.why, /at Best value/);
  assert.match(read('app/api/planner/route.ts'), /why: settledWhy\(r\.usd\)/);
});

test('P1 #6: the home Plan button sends once; examples and category links only fill the box', () => {
  const ai = read('components/home/AiPlanner.tsx');
  assert.match(ai, /<input type="hidden" name="go" value="1" \/>/);
  const planner = read('components/planner/Planner.tsx');
  // The address is cleaned before anything is sent, so a refresh can't send it again.
  const at = planner.indexOf("window.history.replaceState(null, '', '/planner');\n      setInput(q);");
  assert.ok(at > 0);
  assert.ok(planner.indexOf("if (params.get('go') === '1' && !hadChat) setAutoAsk(q);") > at);
  assert.match(planner, /if \(!autoAsk \|\| busy \|\| !loaded\.current\) return;\n    const text = autoAsk;\n    setAutoAsk\(null\);\n    void send\(text\);/);
  // Category pages and the package tab still only fill the box.
  assert.doesNotMatch(read('components/home/HeroSearch.tsx'), /go=1/);
});
