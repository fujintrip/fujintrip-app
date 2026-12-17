// Fujin AI behaviour checks (Dec 16, 2026): the checks used by the
// real-model run (scripts/planner-eval/run.mjs) are tested on known good
// and bad replies, then re-applied to every saved real-model transcript
// in tests/fixtures/real-model/ — a regression test from real output.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/planner-behaviour.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { optionsProblem, pricesNamedProblem, questionSentences, reaskedSlots } from '../scripts/planner-eval/checks.mjs';

const ALL = ['origin', 'dates', 'party', 'budget', 'length'];

test('re-ask check: catches questions for answered slots, ignores statements and other questions', () => {
  assert.deepEqual(reaskedSlots('Lovely! Where are you flying from? And what dates work for you?', ALL), ['origin', 'dates']);
  assert.deepEqual(reaskedSlots('How many people are going?', ALL), ['party']);
  assert.deepEqual(reaskedSlots("What's your budget?", ALL), ['budget']);
  assert.deepEqual(reaskedSlots("You're flying from Boston on March 10, so I planned 4 days. Want a cooking class on day 3?", ALL), []);
  assert.deepEqual(reaskedSlots('Where are you flying from?', ['dates']), [], 'only answered slots count');
  assert.deepEqual(questionSentences('Done. Want more food? Great.'), ['Want more food?']);
});

test('prices check: live results must be named with their source', () => {
  const turn = {
    text: 'Cheapest nonstop is TAP at **$612** total (LetsFG, live).',
    flights: { source: 'LetsFG (live)', offers: [{ price: 612 }, { price: 700 }] },
    stays: {},
  };
  assert.equal(pricesNamedProblem(turn), null);
  assert.match(pricesNamedProblem({ ...turn, text: 'Flights look good!' }), /no price named/);
  assert.match(pricesNamedProblem({ ...turn, text: 'Flights from $450.' }), /match no live result/);
  assert.match(pricesNamedProblem({ ...turn, text: 'TAP is $612 total.' }), /no source named/);
  assert.equal(pricesNamedProblem({ text: 'No live fares right now.', flights: { source: 'x', offers: [] }, stays: {} }), null, 'nothing live → nothing to name');
  assert.equal(
    pricesNamedProblem({ text: 'Hotel Roma from $1,240 for 5 nights (LiteAPI, live).', stays: { Rome: { source: 'LiteAPI (live)', stays: [{ total: 1240 }] } } }),
    null,
    'thousands separator handled'
  );
});

test('options check: cards required, no plan in the same turn', () => {
  const opts = { question: 'Which?', options: [{ label: 'A', detail: '' }, { label: 'B', detail: '' }] };
  assert.equal(optionsProblem({ events: ['options'], options: opts }), null);
  assert.match(optionsProblem({ events: [], options: null }), /no offer_options/);
  assert.match(optionsProblem({ events: ['options', 'trip'], options: opts }), /before the traveler picked/);
});

test('planner errors carry a safe diagnostic code (status, type, API message) — never the key', () => {
  const route = readFileSync(new URL('../app/api/planner/route.ts', import.meta.url), 'utf8');
  assert.match(route, /send\(\{ type: 'error', message: f\.message, category: f\.category, retry: f\.retry, detail: f\.detail, model: PLANNER_MODEL \}\)/);
  const errs = readFileSync(new URL('../lib/plannerErrors.ts', import.meta.url), 'utf8');
  assert.match(errs, /const KEY = \/sk-ant-\[\\w-\]\+\/g;/);
  assert.match(errs, /model \$\{model\} isn't available/);
  const run = readFileSync(new URL('../scripts/planner-eval/run.mjs', import.meta.url), 'utf8');
  assert.match(run, /if \(save && !problems\.length\)/, 'only passing conversations become fixtures');
});

// ---- regression: saved real-model transcripts --------------------------

const dir = new URL('./fixtures/real-model/', import.meta.url);
const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')) : [];

test('real-model transcripts are recorded (scripts/planner-eval/run.mjs --save)', { skip: files.length ? false : 'no transcripts recorded yet' }, () => {
  assert.ok(files.length >= 3);
});

for (const f of files) {
  const rec = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  test(`real-model transcript ${rec.scenario}: ${rec.about}`, () => {
    for (const t of rec.turns) assert.deepEqual(t.errors ?? [], [], 'no server errors');
    if (rec.scenario === 'no-reask') {
      rec.turns.forEach((t, i) => assert.deepEqual(reaskedSlots(t.text, ALL), [], `turn ${i + 1}: ${t.text}`));
      assert.ok(rec.turns.some((t) => t.trip), 'a plan was built');
    }
    if (rec.scenario === 'options') assert.equal(optionsProblem(rec.turns[0]), null, rec.turns[0].text);
    if (rec.scenario === 'prices') {
      const t = rec.turns[rec.turns.length - 1];
      assert.equal(pricesNamedProblem(t), null, t.text);
      assert.deepEqual(reaskedSlots(t.text, ['origin', 'dates', 'party', 'length']), []);
    }
  });
}
