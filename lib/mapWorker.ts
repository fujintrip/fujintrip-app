// MapLibre's web worker, served from our own /public folder.
//
// MapLibre finds its worker file next to its own script
// (import.meta.url + "./maplibre-gl-worker.mjs"). After webpack bundles
// the library into a /_next/static chunk that file is not there, so every
// map logged "Worker failed to load" and fell back to Leaflet after the
// style timeout. We ship a copy of the worker under /public/vendor (named
// with the installed version, so a new deploy never serves an old copy
// from cache) and point MapLibre at it before any map is made.
// tests/map-worker-2026-12-29.test.mjs checks that the copy matches the
// installed maplibre-gl, so an upgrade without a new copy fails the tests.
export const MAPLIBRE_WORKER_VERSION = '6.18.0';
export const MAPLIBRE_WORKER_URL = `/vendor/maplibre-gl-worker-${MAPLIBRE_WORKER_VERSION}.js`;

type WorkerUrlApi = { setWorkerUrl: (url: string) => void; getWorkerUrl?: () => string };

/** Point MapLibre at our hosted worker. Safe to call before every map. */
export function pointAtHostedMapWorker(ml: WorkerUrlApi): void {
  if (typeof window === 'undefined') return;
  if (ml.getWorkerUrl && ml.getWorkerUrl() === MAPLIBRE_WORKER_URL) return;
  ml.setWorkerUrl(MAPLIBRE_WORKER_URL);
}
