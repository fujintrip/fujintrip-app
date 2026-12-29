// A planner trip whose saved copy is gone is saved again, privately.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recheckSavedTrip } from '../lib/savedTripCheck.ts';

const save = { id: 'iS1r2zXUh0g', visibility: 'public', forkedFrom: null };
const res = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('a copy that is still there is kept', async () => {
  const calls = [];
  const out = await recheckSavedTrip(save, { title: 'Lisbon' }, async (u, i) => { calls.push([u, i?.method]); return res(200, {}); });
  assert.equal(out, null);
  assert.deepEqual(calls, [['/api/trips/iS1r2zXUh0g', undefined]]);
});

test('a missing copy is saved again as a new private trip', async () => {
  const calls = [];
  const out = await recheckSavedTrip(save, { title: 'Lisbon' }, async (u, i) => {
    calls.push([u, i?.method, i?.body]);
    return u === '/api/trips' ? res(200, { trip: { id: 'NEWid123456', visibility: 'private' } }) : res(404, { error: 'not found' });
  });
  assert.deepEqual(out, { id: 'NEWid123456', visibility: 'private', forkedFrom: null, ownerPrivate: false });
  const body = JSON.parse(calls[1][2]);
  assert.equal(body.share, 'private');
  assert.equal(body.id, undefined, 'no old id is sent');
});

test('a missing copy that cannot be saved again drops the dead id', async () => {
  const out = await recheckSavedTrip(save, { title: 'Lisbon' }, async (u) => (u === '/api/trips' ? res(401, {}) : res(404, {})));
  assert.deepEqual(out, { id: null, visibility: 'private', forkedFrom: null });
});

test('offline or a server error changes nothing', async () => {
  assert.equal(await recheckSavedTrip(save, {}, async () => { throw new Error('offline'); }), null);
  assert.equal(await recheckSavedTrip(save, {}, async () => res(500, {})), null);
  assert.equal(await recheckSavedTrip({ ...save, id: null }, {}, async () => res(404, {})), null);
});

test('the planner rechecks the saved copy when it loads', () => {
  const src = readFileSync('components/planner/Planner.tsx', 'utf8');
  assert.ok(src.includes('recheckSavedTrip(was, { ...plan, chosen: kept }, fetch)'));
});
