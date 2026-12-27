// Geoapify + WeatherAPI + Omio (Dec 16, 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/geo-weather-omio.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  __resetGeoapifyQuota,
  categoryLabel,
  geoapifyPlacesNear,
  geoapifyRoute,
  lastGeoapifyRouteIssue,
  parsePlaces,
  parseRoute,
  placesUrl,
  routingUrl,
} from '../lib/geoapify.ts';
import { WEATHERAPI_ATTRIBUTION, WEATHERAPI_DISCLAIMER, clipToTrip, parseWeatherApi, tripWeather, weatherConfigured } from '../lib/weather.ts';
import { linkAllowed, linkSource, slotLink, sourceStatusRows } from '../lib/linkSources.ts';
import { commissionDisclosure, earnsCommission } from '../lib/bookLinks.ts';
import { routedLabel, travelEstimate } from '../lib/dayGuide.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
async function withEnv(vars, fn) {
  const old = {};
  for (const [k, v] of Object.entries(vars)) {
    old[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    return await fn();
  } finally {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

// ---- Geoapify ---------------------------------------------------------------

test('geoapify URLs: documented shapes — places filter is lon,lat; routing waypoints are lat,lon', () => {
  const p = new URL(placesUrl(38.71, -9.14, 'catering.restaurant,catering.cafe', 700, 12, 'K'));
  assert.equal(p.origin + p.pathname, 'https://api.geoapify.com/v2/places');
  assert.equal(p.searchParams.get('filter'), 'circle:-9.14,38.71,700');
  assert.equal(p.searchParams.get('bias'), 'proximity:-9.14,38.71');
  assert.equal(p.searchParams.get('categories'), 'catering.restaurant,catering.cafe');
  assert.equal(p.searchParams.get('apiKey'), 'K');
  const r = new URL(routingUrl({ lat: 38.71, lng: -9.14 }, { lat: 38.69, lng: -9.2 }, 'walk', 'K'));
  assert.equal(r.origin + r.pathname, 'https://api.geoapify.com/v1/routing');
  assert.equal(r.searchParams.get('waypoints'), '38.71,-9.14|38.69,-9.2');
  assert.equal(r.searchParams.get('mode'), 'walk');
});

test('geoapify places: named places only, deduped, readable categories, metres rounded', () => {
  const places = parsePlaces({
    type: 'FeatureCollection',
    features: [
      { properties: { name: 'Taberna da Rua', place_id: 'a', lat: 38.71, lon: -9.13, distance: 120.6, address_line2: 'Rua X, Lisbon', categories: ['catering', 'catering.restaurant', 'catering.restaurant.portuguese'] } },
      { properties: { name: 'taberna da rua', place_id: 'dup' } },
      { properties: { place_id: 'noname', categories: ['catering.cafe'] } },
      { properties: { name: 'Café Linha', place_id: 'c', categories: ['catering.cafe.coffee_shop'] } },
    ],
  });
  assert.deepEqual(places.map((p) => [p.name, p.category, p.distanceM]), [
    ['Taberna da Rua', 'Portuguese restaurant', 121],
    ['Café Linha', 'Café', null],
  ]);
  assert.equal(categoryLabel(['tourism.sights.castle']), 'Castle');
  assert.deepEqual(parsePlaces(null), []);
});

test('geoapify route: seconds/metres from the GeoJSON or json shape; junk → null (estimate stays)', () => {
  assert.deepEqual(parseRoute({ features: [{ properties: { distance: 1830, time: 1352.4 } }] }), { seconds: 1352.4, meters: 1830 });
  assert.deepEqual(parseRoute({ results: [{ distance: 500, time: 400 }] }), { seconds: 400, meters: 500 });
  assert.equal(parseRoute({ features: [{ properties: { distance: 'far', time: 10 } }] }), null);
  assert.equal(parseRoute({ features: [] }), null);
  assert.equal(routedLabel({ minutes: 23, mode: 'walk' }), '23 min walk');
  assert.match(routedLabel({ minutes: 31, mode: 'approximated_transit' }), /approximate/);
});

test('geoapify: no key → nothing; with key → live places + route; daily cap holds', async () => {
  __resetGeoapifyQuota();
  await withEnv({ GEOAPIFY_API_KEY: undefined }, async () => {
    assert.equal((await geoapifyPlacesNear(38.7, -9.1)).state, 'not_configured');
    assert.equal(await geoapifyRoute({ lat: 1, lng: 1 }, { lat: 1.01, lng: 1 }, 'walk'), null);
  });
  let calls = 0;
  const fake = async (url) => {
    calls++;
    return String(url).includes('/routing')
      ? json({ features: [{ properties: { distance: 2400, time: 1800 } }] })
      : json({ features: [{ properties: { name: 'Mercado', place_id: 'm', categories: ['catering.restaurant'] } }] });
  };
  await withEnv({ GEOAPIFY_API_KEY: 'k', GEOAPIFY_DAILY_CAP: '2' }, async () => {
    const pl = await geoapifyPlacesNear(38.7, -9.1, undefined, fake);
    assert.equal(pl.state, 'ok');
    assert.equal(pl.source, 'Geoapify');
    const leg = await geoapifyRoute({ lat: 38.7, lng: -9.1 }, { lat: 38.71, lng: -9.12 }, 'walk', fake);
    assert.deepEqual([leg.minutes, leg.km, leg.source], [30, 2.4, 'Geoapify']);
    await geoapifyPlacesNear(38.7, -9.1, undefined, fake); // cached: no extra call
    assert.equal(calls, 2);
    const capped = await geoapifyPlacesNear(40, -3, undefined, fake); // cap reached → no call
    assert.equal(capped.state, 'unavailable');
    assert.equal(calls, 2);
  });
  __resetGeoapifyQuota();
});

test('day guide legs carry map positions so they can be routed; estimates stay labelled', () => {
  const a = { time: '09:00', title: 'A', kind: 'sight', place: 'A', description: '', lat: 38.71, lng: -9.13, durationMin: null, estCostUsd: null };
  const b = { ...a, title: 'B', place: 'B', lat: 38.712, lng: -9.131 };
  const leg = travelEstimate(a, b);
  assert.deepEqual(leg.fromPt, { lat: 38.71, lng: -9.13 });
  assert.match(leg.label, /estimate/);
  const route = src('../app/api/day-guide/route.ts');
  assert.match(route, /geoapifyRoute\(l\.from, l\.to, l\.mode\)/);
  assert.match(route, /geoapifyPlacesNear\(anchor\.lat, anchor\.lng\)/);
  assert.match(route, /geoapify: GEOAPIFY_ATTRIBUTION/);
  const ui = src('../components/planner/DayGuide.tsx');
  assert.match(ui, /Powered by Geoapify/);
  assert.match(ui, /routedLabel\(routed\)/);
});

// ---- WeatherAPI ---------------------------------------------------------------

const WA = {
  forecast: {
    forecastday: [
      { date: '2026-12-16', day: { maxtemp_c: 15.4, mintemp_c: 9.6, daily_chance_of_rain: 80, condition: { text: 'Patchy rain nearby', code: 1063 } } },
      { date: '2026-12-17', day: { maxtemp_c: 14, mintemp_c: 8, daily_chance_of_rain: 10, condition: { text: 'Sunny', code: 1000 } } },
      { date: '2026-12-18', day: { maxtemp_c: 13, mintemp_c: 7, condition: { text: 'Cloudy', code: 1006 } } },
    ],
  },
};

test('weatherapi parse: documented fields; clip keeps only trip dates inside the returned range', () => {
  const days = parseWeatherApi(WA);
  assert.deepEqual(days.map((d) => [d.date, d.tempMinC, d.tempMaxC, d.rainChancePct, d.summary]), [
    ['2026-12-16', 10, 15, 80, 'Patchy rain nearby'],
    ['2026-12-17', 8, 14, 10, 'Sunny'],
    ['2026-12-18', 7, 13, null, 'Cloudy'],
  ]);
  const c = clipToTrip(days, '2026-12-17', '2026-12-25');
  assert.deepEqual(c.days.map((d) => d.date), ['2026-12-17', '2026-12-18']);
  assert.equal(c.coversUntil, '2026-12-18');
  assert.deepEqual(parseWeatherApi({ error: { code: 2006 } }), []);
});

test('weatherapi: used first when set, honest range (free plan = 3 days), attribution + disclaimer', async () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const seen = [];
  const fake = async (url) => {
    seen.push(new URL(url));
    return json(WA);
  };
  await withEnv({ WEATHERAPI_API_KEY: 'wa-key', OPEN_METEO_API_KEY: 'om' }, async () => {
    assert.equal(weatherConfigured(), true);
    const ok = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2026-12-17', endDate: '2026-12-20' }, fake, now);
    assert.equal(ok.state, 'ok');
    assert.equal(ok.source, 'WeatherAPI.com forecast');
    assert.deepEqual(ok.days.map((d) => d.date), ['2026-12-17', '2026-12-18'], 'no days invented past the returned range');
    assert.equal(ok.coversUntil, '2026-12-18');
    assert.deepEqual(ok.attribution, WEATHERAPI_ATTRIBUTION);
    assert.equal(ok.disclaimer, WEATHERAPI_DISCLAIMER);
    const u = seen[0];
    assert.equal(u.origin + u.pathname, 'https://api.weatherapi.com/v1/forecast.json');
    assert.equal(u.searchParams.get('q'), '38.7,-9.1');
    assert.equal(u.searchParams.get('days'), '3', 'free plan: never more than 3 days asked for');
    const later = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2026-12-20', endDate: '2026-12-20' }, fake, now);
    assert.equal(later.state, 'too_far');
    assert.match(later.reason, /only the next 3 days/, '4 days out: past the free plan, told when it opens');
    const far = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2027-02-01', endDate: '2027-02-03' }, fake, now);
    assert.equal(far.state, 'too_far');
    assert.match(far.reason, /only the next 3 days/);
    assert.ok(!/14|16/.test(far.reason), 'no longer range promised');
    const bad = await tripWeather({ lat: 1, lng: 2, startDate: '2026-12-17', endDate: '2026-12-17' }, async () => json({ error: { code: 2006 } }, 401), now);
    assert.equal(bad.state, 'unavailable');
  });
  assert.match(src('../app/api/day-guide/route.ts'), /weather && weather\.state === 'ok' \? weather\.attribution : OPEN_METEO_ATTRIBUTION/);
  assert.match(src('../components/planner/DayGuide.tsx'), /guide\.weather\.disclaimer/);
});

// ---- /status + Omio ---------------------------------------------------------

test('/status: Geoapify and WeatherAPI rows go live when their keys are set, keys never printed', () => {
  const off = sourceStatusRows({});
  const on = sourceStatusRows({ GEOAPIFY_API_KEY: 'geo-secret', WEATHERAPI_API_KEY: 'wa-secret' });
  for (const n of ['Geoapify', 'WeatherAPI.com']) {
    assert.equal(off.find((r) => r.name === n).state, 'missing', n);
    assert.equal(on.find((r) => r.name === n).state, 'ok', n);
  }
  assert.equal(JSON.stringify(on).includes('secret'), false);
  assert.match(on.find((r) => r.name === 'Geoapify').detail, /Powered by Geoapify/);
});

test('Omio: built-in tracked link, a slot link wins — shows in Between cities, disclosed; pending sources still hidden', () => {
  assert.equal(linkSource('omio').status, 'live');
// Superseded Dec 26, 2026: the owner gave Omio's tracked link (https://omio.sjv.io/Agb55R); it is built in, so Omio is linked and disclosed as earning even with no slot.
  assert.equal(linkAllowed('omio', {}), true, 'built-in link');
  assert.equal(slotLink('omio', {}), 'https://omio.sjv.io/Agb55R');
  const slots = { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/abc' };
  assert.equal(linkAllowed('omio', slots), true);
  assert.match(commissionDisclosure('omio', { slots }), /may earn a commission/);
  assert.equal(earnsCommission('omio', {}), true);
  assert.match(commissionDisclosure('omio'), /may earn a commission/);
  const ui = src('../lib/planBookings.ts') + src('../components/planner/BookAndEat.tsx');
  assert.match(ui, /const omio = slotLink\('omio', config\.slots \?\? \{\}\)/);
  assert.match(ui, /Train and bus booking isn’t available yet/);
  assert.equal(linkAllowed('cruisebound', {}), true, 'Cruisebound: built-in tracked link (Dec 25, 2026)');
  for (const id of ['mozio', 'raileurope', 'civitatis', 'etraveli', 'ferryhopper', 'thefork']) {
    assert.equal(linkAllowed(id, {}), false, id);
  }
  for (const s of ['mozioUrl', 'raileuropeUrl', 'civitatisUrl', 'tiqetsUrl']) assert.ok(!ui.includes(s), `no ${s}`);
});

test('Geoapify routing: an empty leg says why (key rejected, no route), and the day guide passes it on', async () => {
  __resetGeoapifyQuota();
  await withEnv({ GEOAPIFY_API_KEY: 'k', GEOAPIFY_DAILY_CAP: '50' }, async () => {
    assert.equal(await geoapifyRoute({ lat: 10, lng: 10 }, { lat: 10.01, lng: 10 }, 'walk', async () => json({ error: 'Unauthorized' }, 401)), null);
    assert.deepEqual(lastGeoapifyRouteIssue(), { state: 'unavailable', reason: 'Geoapify answered 401' });
    assert.equal(await geoapifyRoute({ lat: 11, lng: 10 }, { lat: 11.01, lng: 10 }, 'walk', async () => json({ features: [] })), null);
    assert.equal(lastGeoapifyRouteIssue().reason, 'Geoapify returned no route for these points');
    const ok = await geoapifyRoute({ lat: 12, lng: 10 }, { lat: 12.01, lng: 10 }, 'walk', async () => json({ features: [{ properties: { distance: 900, time: 660 } }] }));
    assert.equal(ok.minutes, 11);
    assert.equal(lastGeoapifyRouteIssue(), null);
  });
  __resetGeoapifyQuota();
  const route = src('../app/api/day-guide/route.ts');
  assert.match(route, /routed\.some\(\(l\) => l === null\) && lastGeoapifyRouteIssue\(\)/);
  assert.match(route, /reason: publicReason\(lastGeoapifyRouteIssue\(\)!\.reason\), detail: lastGeoapifyRouteIssue\(\)!\.reason/, 'traveler words on the page, raw reason in detail');
});
