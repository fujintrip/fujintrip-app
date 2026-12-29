// The hosted MapLibre worker copy must match the installed library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { MAPLIBRE_WORKER_URL, MAPLIBRE_WORKER_VERSION, pointAtHostedMapWorker } from '../lib/mapWorker.ts';

const pkg = JSON.parse(readFileSync('node_modules/maplibre-gl/package.json', 'utf8'));
const strip = (s) => s.replace(/\/\/# sourceMappingURL=\S+/g, '').trimEnd();

test('worker copy is named for the installed maplibre-gl version', () => {
  assert.equal(MAPLIBRE_WORKER_VERSION, pkg.version);
});

test('worker copy in public matches the installed worker', () => {
  const path = 'public' + MAPLIBRE_WORKER_URL;
  assert.ok(existsSync(path), `${path} missing; copy node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs there`);
  const ours = strip(readFileSync(path, 'utf8'));
  const theirs = strip(readFileSync('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', 'utf8'));
  assert.equal(ours.length, theirs.length);
  assert.ok(ours === theirs, 'worker copy differs from the installed one');
});

test('both maps point MapLibre at the hosted worker before making a map', () => {
  for (const f of ['components/DiscoveryMap.tsx', 'components/TripMap.tsx']) {
    const src = readFileSync(f, 'utf8');
    const call = src.indexOf('pointAtHostedMapWorker(maplibregl)');
    const make = src.indexOf('new maplibregl.Map(');
    assert.ok(call > 0 && call < make, f);
  }
});

test('pointAtHostedMapWorker sets the url once', () => {
  let url = 'x';
  const calls = [];
  globalThis.window = globalThis.window || {};
  const api = { setWorkerUrl: (u) => { calls.push(u); url = u; }, getWorkerUrl: () => url };
  pointAtHostedMapWorker(api);
  pointAtHostedMapWorker(api);
  assert.deepEqual(calls, [MAPLIBRE_WORKER_URL]);
});
