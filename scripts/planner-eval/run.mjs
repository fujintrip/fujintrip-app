// Real-model behaviour test for Fujin AI (Dec 16, 2026).
//
//   node scripts/planner-eval/run.mjs https://<preview-app>.ondigitalocean.app [--save]
//
// Plays scripted conversations against /api/planner on a real deployment
// (so the real model, tools and keys there are used — none are needed
// here), applies scripts/planner-eval/checks.mjs, prints a report and
// exits 1 on any failure. --save writes each transcript to
// tests/fixtures/real-model/<scenario>.json for the regression tests.
// Each scenario costs a few model calls (Haiku on the preview).
import { writeFileSync, mkdirSync } from 'node:fs';
import { optionsProblem, pricesNamedProblem, reaskedSlots } from './checks.mjs';

const base = (process.argv[2] || '').replace(/\/+$/, '');
const save = process.argv.includes('--save');
if (!/^https?:\/\//.test(base)) {
  console.error('Usage: node scripts/planner-eval/run.mjs <base-url> [--save]');
  process.exit(2);
}

async function turn(history, trip, userText) {
  const messages = [...history, { role: 'user', content: userText }];
  const res = await fetch(`${base}/api/planner`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, trip, save: { id: null, visibility: 'private', forkedFrom: null } }),
  });
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
  const out = { user: userText, text: '', events: [], options: null, trip: null, flights: null, stays: {}, errors: [] };
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop() ?? '';
    for (const part of parts) {
      const line = part.split('\n').find((l) => l.startsWith('data: '));
      if (!line) continue;
      let ev;
      try {
        ev = JSON.parse(line.slice(6));
      } catch {
        continue;
      }
      if (ev.type !== 'text' && ev.type !== 'status') out.events.push(ev.type);
      if (ev.type === 'text') out.text += ev.delta ?? '';
      if (ev.type === 'options') out.options = ev.result;
      if (ev.type === 'trip') out.trip = ev.trip;
      if (ev.type === 'flights') out.flights = ev.result;
      if (ev.type === 'stays') out.stays[ev.result.city] = ev.result;
      if (ev.type === 'error') out.errors.push(`${ev.category ? `(${ev.category}) ` : ''}${ev.message}${ev.detail ? ` [${ev.detail}${ev.model ? ` · model ${ev.model}` : ''}]` : ''}`);
      if (ev.type === 'gate') out.errors.push('sign-up gate hit');
    }
  }
  out.text = out.text.trim();
  return out;
}

async function conversation(userTurns) {
  const history = [];
  let trip = null;
  const turns = [];
  for (const u of userTurns) {
    const t = await turn(history, trip, u);
    turns.push(t);
    history.push({ role: 'user', content: u }, { role: 'assistant', content: t.text || '…' });
    if (t.trip) trip = t.trip;
  }
  return turns;
}

const SCENARIOS = [
  {
    id: 'saudi',
    about: "The owner's exact message (Dec 16, 2026), which failed on the preview: a real reply, no error.",
    user: ['five days in saudi arabia in january from nyc'],
    check(turns) {
      const t = turns[0];
      const problems = [];
      if (!t.text.trim()) problems.push('no reply text');
      const again = reaskedSlots(t.text, ['origin', 'length']);
      if (again.length) problems.push(`re-asked: ${again.join(', ')}`);
      return problems;
    },
  },
  {
    id: 'no-reask',
    about: 'Every slot given up front, then a change request: nothing answered is asked again.',
    user: [
      'Plan 4 days in Lisbon for 2 adults flying from Boston, March 10 to 14 2027, mid-range budget. We love food and viewpoints.',
      'Make day 2 more relaxed please.',
    ],
    check(turns) {
      const answered = ['origin', 'dates', 'party', 'budget', 'length'];
      const problems = [];
      turns.forEach((t, i) => {
        const again = reaskedSlots(t.text, answered);
        if (again.length) problems.push(`turn ${i + 1} re-asked: ${again.join(', ')}`);
      });
      if (!turns.some((t) => t.trip)) problems.push('no plan was built');
      return problems;
    },
  },
  {
    id: 'options',
    about: 'No destination yet: choices come as option cards, no plan until one is picked.',
    user: ['Somewhere warm in February for beaches and great food, about $2,500 for two of us from New York. Not sure where — ideas?'],
    check(turns) {
      const p = optionsProblem(turns[0]);
      return p ? [p] : [];
    },
  },
  {
    id: 'prices',
    about: 'Live flights and hotels requested: the reply names real prices with their source.',
    user: ['Plan 5 days in Rome for 2 adults from New York, April 12 to 17 2027, and check live flight and hotel prices.'],
    check(turns) {
      const t = turns[turns.length - 1];
      const problems = [];
      const p = pricesNamedProblem(t);
      if (p) problems.push(p);
      if (!t.flights && !Object.keys(t.stays).length) problems.push('no flight or hotel search ran');
      const again = reaskedSlots(t.text, ['origin', 'dates', 'party', 'length']);
      if (again.length) problems.push(`re-asked: ${again.join(', ')}`);
      return problems;
    },
  },
];

let failed = 0;
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
for (const sc of SCENARIOS.filter((s) => !only || s.id === only)) {
  process.stdout.write(`\n▶ ${sc.id}: ${sc.about}\n`);
  let turns;
  try {
    turns = await conversation(sc.user);
  } catch (e) {
    failed++;
    console.log(`  ✖ request failed: ${e.message}`);
    continue;
  }
  const errs = turns.flatMap((t) => t.errors);
  const problems = [...errs.map((e) => `server said: ${e}`), ...sc.check(turns)];
  turns.forEach((t, i) => {
    console.log(`  turn ${i + 1} events: ${t.events.join(', ') || '—'}`);
    console.log(`  turn ${i + 1} reply: ${t.text.replace(/\s+/g, ' ').slice(0, 400)}`);
    if (t.options) console.log(`  options: ${t.options.options.map((o) => o.label).join(' | ')}`);
    if (t.flights) console.log(`  flights: ${t.flights.source} · ${t.flights.offers.length} offers${t.flights.reason ? ` · ${t.flights.reason}` : ''}`);
    for (const r of Object.values(t.stays)) console.log(`  stays ${r.city}: ${r.source} · ${r.stays.length}${r.reason ? ` · ${r.reason}` : ''}`);
  });
  if (problems.length) {
    failed++;
    for (const p of problems) console.log(`  ✖ ${p}`);
  } else console.log('  ✔ pass');
  // Only passing conversations become regression fixtures.
  if (save && !problems.length) {
    mkdirSync(new URL('../../tests/fixtures/real-model/', import.meta.url), { recursive: true });
    // Transcripts are anonymous test conversations; the plan is kept small.
    const slim = turns.map((t) => ({ ...t, trip: t.trip ? { title: t.trip.title, stops: t.trip.stops?.map((s) => s.city) } : null }));
    writeFileSync(
      new URL(`../../tests/fixtures/real-model/${sc.id}.json`, import.meta.url),
      JSON.stringify({ scenario: sc.id, about: sc.about, base: 'preview', recordedAt: new Date().toISOString(), turns: slim }, null, 2) + '\n'
    );
  }
}
console.log(`\n${failed ? `✖ ${failed} scenario(s) failed` : '✔ all scenarios passed'}`);
process.exit(failed ? 1 : 0);
