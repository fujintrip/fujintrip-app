// Review #18 (Dec 27, 2026): the planner's elapsed-time counter froze
// between server updates. It now ticks every second from when the reply
// was sent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync('components/planner/Planner.tsx', 'utf8');

test('a new reply records when it was sent', () => {
  assert.match(src, /status: 'Thinking…', since: Date\.now\(\) \}/);
});

test('the stage timer ticks every second on its own', () => {
  const fn = src.slice(src.indexOf('function StageTime'), src.indexOf('function RichText'));
  assert.match(fn, /setInterval\(\(\) => setNow\(Date\.now\(\)\), 1000\)/);
  assert.match(fn, /clearInterval\(t\)/);
  assert.match(fn, /Math\.max\(/);
});

test('the reply status uses the ticking timer', () => {
  assert.match(src, /<StageTime since=\{m\.since\} elapsed=\{m\.elapsed\} firstPlanS=\{m\.firstPlanS\} \/>/);
});

// Review #18: the first plan no longer waits for a research round trip.
test('the first draft goes out in the same turn as the research', async () => {
  const { SYSTEM_PROMPT } = await import('../lib/plannerAgent.ts');
  assert.doesNotMatch(SYSTEM_PROMPT, /before the first update_trip, call find_community_trips/);
  assert.match(SYSTEM_PROMPT, /in your first turn, call update_trip with the draft and, in that same turn, find_community_trips and get_local_tips/);
});
