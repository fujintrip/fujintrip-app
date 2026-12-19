// Connect planning sources, tier-aware (Dec 9, 2026): LiteAPI
// hotels, Google Places rating chips, Expedia/FareHarbor/Civitatis/
// Walks-Devour affiliate links, Travelpayouts extras, tier ranking.
// All supplier HTTP is mocked — no live calls, no real keys.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/connect-sources.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rankForTier, pickForTier, tierPicks, tierKeyForChoice } from '../lib/tierRank.ts';
import {
  commissionDisclosure,
  earnsCommission,
  expediaSearchUrl,
  fareHarborUrl,
  civitatisUrl,
  klookUrl,
  getyourguideUrl,
  getyourguideTrack,
  walksDevourUrl,
  travelpayoutsUrl,
} from '../lib/bookLinks.ts';
import {
  liteApiConfigured,
  liteApiEnv,
  liteApiMarginPercent,
  parseLiteApiRates,
  searchLiteApiStays,
  __clearLiteApiCache,
} from '../lib/liteapi.ts';
import {
  googlePlacesConfigured,
  fetchPlaceRating,
  parsePlaceRating,
  googlePlacesQuotaState,
  __resetGooglePlacesQuota,
} from '../lib/googlePlaces.ts';
import { buildPlan } from '../lib/planner.ts';
import { buildTripCard } from '../lib/tripCard.ts';
import { displayTotals } from '../lib/displayTotals.ts';
import { buildResources, buildTripExtras } from '../lib/resources.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

function withEnv(vars, fn) {
  const saved = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  const out = fn();
  if (out && typeof out.then === 'function') return out.finally(restore);
  restore();
  return out;
}

// --- tier ranking ------------------------------------------------------

const STAYS = [
  { hotelId: 'budget', price: 300, rating: 4.2, starClass: 3 },
  { hotelId: 'value', price: 450, rating: 4.8, starClass: 4 },
  { hotelId: 'lux', price: 1200, rating: 4.9, starClass: 5 },
  { hotelId: 'unrated', price: 380, rating: null, starClass: null },
];

test('tierRank: cheapest is price, premium is class then rating', () => {
  assert.deepEqual(rankForTier(STAYS, 'cheapest').map((s) => s.hotelId), ['budget', 'unrated', 'value', 'lux']);
  assert.equal(pickForTier(STAYS, 'premium').hotelId, 'lux');
  assert.deepEqual(rankForTier(STAYS, 'premium').map((s) => s.hotelId), ['lux', 'value', 'budget', 'unrated']);
});

test('tierRank: best value is rating-per-dollar; missing rating takes the field median', () => {
  // median rating = 4.8 → unrated scores 4.8/380, beating budget 4.2/300?
  // 4.8/380=0.01263 < 4.2/300=0.014 → budget first, unrated second.
  assert.deepEqual(rankForTier(STAYS, 'best_value').map((s) => s.hotelId), ['budget', 'unrated', 'value', 'lux']);
  // Nothing rated: neutral 3.5 for all → pure price order.
  const bare = [
    { hotelId: 'b', price: 200 },
    { hotelId: 'a', price: 100 },
  ];
  assert.deepEqual(rankForTier(bare, 'best_value').map((s) => s.hotelId), ['a', 'b']);
  // Non-positive prices never rank as free.
  assert.deepEqual(rankForTier([{ hotelId: 'x', price: 0 }, ...bare], 'cheapest').map((s) => s.hotelId), ['a', 'b']);
});

test('tierPicks + tierKeyForChoice cover the three plan tiers', () => {
  const picks = tierPicks(STAYS);
  assert.equal(picks.cheapest.hotelId, 'budget');
  assert.equal(picks.best_value.hotelId, 'budget');
  assert.equal(picks.premium.hotelId, 'lux');
  assert.equal(tierKeyForChoice(0), 'cheapest');
  assert.equal(tierKeyForChoice(1), 'best_value');
  assert.equal(tierKeyForChoice(2), 'premium');
});

// --- book links + disclosure switching ---------------------------------

test('disclosures: earns-nothing until the ID/template/marker is configured', () => {
  for (const source of ['expedia', 'fareharbor', 'civitatis', 'walksdevour', 'airalo', 'welcomepickups', 'prioritypass']) {
    assert.match(commissionDisclosure(source), /earns nothing/, `${source} plain by default`);
    assert.equal(earnsCommission(source), false, source);
  }
  const config = {
    expediaId: '1011l999',
    civitatisId: '12345',
    fareHarborLink: 'https://fareharbor.com/embeds/book/x/?ref=abc&city={city}',
    walksDevourLink: 'not-a-url',
    travelpayoutsMarker: '654321',
  };
  assert.match(commissionDisclosure('expedia', config), /may earn a commission/);
  assert.match(commissionDisclosure('civitatis', config), /may earn a commission/);
  assert.match(commissionDisclosure('fareharbor', config), /may earn a commission/);
  // A bare non-URL value cannot carry tracking — no claim.
  assert.match(commissionDisclosure('walksdevour', config), /earns nothing/);
  assert.match(commissionDisclosure('airalo', config), /may earn a commission/);
  // Untouched sources keep their verified disclosures.
  assert.match(commissionDisclosure('ignav', config), /earns nothing/);
  assert.match(commissionDisclosure('viator', config), /may earn a commission/);
  // Klook account active Dec 14, 2026 — AID built in, may-earn by default.
  assert.match(commissionDisclosure('klook'), /may earn a commission/);
  assert.equal(earnsCommission('klook'), true);
  // GetYourGuide partner account active Dec 14, 2026 — ID built in, may-earn by default.
  assert.match(commissionDisclosure('getyourguide'), /may earn a commission/);
  assert.equal(earnsCommission('getyourguide'), true);
});

test('expediaSearchUrl: plain Hotel-Search; Creator wrapper only with camref', () => {
  const plain = expediaSearchUrl({ city: 'Paris', checkin: '2027-03-10', checkout: '2027-03-13' });
  assert.ok(plain.startsWith('https://www.expedia.com/Hotel-Search?'));
  assert.match(plain, /destination=Paris/);
  assert.match(plain, /startDate=2027-03-10/);
  assert.match(plain, /endDate=2027-03-13/);
  assert.doesNotMatch(plain, /camref/);
  // Structure verified in Creator Toolbox Dec 12, 2026.
  const tracked = expediaSearchUrl(
    { city: 'Paris', checkin: '2027-03-10', checkout: '2027-03-13' },
    { expediaId: '1100l6ANw6', expediaCreativeRef: '1100l68075' }
  );
  const url = new URL(tracked);
  assert.equal(url.origin + url.pathname, 'https://www.expedia.com/affiliate');
  assert.equal(url.searchParams.get('siteid'), '1');
  assert.equal(url.searchParams.get('camref'), '1100l6ANw6');
  assert.equal(url.searchParams.get('creativeref'), '1100l68075');
  const landing = new URL(url.searchParams.get('landingPage'));
  assert.equal(landing.pathname, '/Hotel-Search');
  assert.equal(landing.searchParams.get('destination'), 'Paris');
  assert.equal(landing.searchParams.get('startDate'), '2027-03-10');
});

test('template links substitute {city}; plain links stay plain without one', () => {
  assert.equal(fareHarborUrl('Paris'), 'https://fareharbor.com/');
  assert.equal(
    fareHarborUrl('New York', { fareHarborLink: 'https://fareharbor.com/x/?city={city}' }),
    'https://fareharbor.com/x/?city=New%20York'
  );
  assert.equal(walksDevourUrl('Rome'), 'https://www.walksdevour.com/');
  assert.equal(civitatisUrl('Rome'), 'https://www.civitatis.com/en/');
  assert.equal(civitatisUrl('Rome', { civitatisId: '12345' }), 'https://www.civitatis.com/en/?aid=12345');
  // Klook: verified aid= pattern, built-in AID 148236, env override wins.
  assert.equal(klookUrl(), 'https://www.klook.com/?aid=148236');
  assert.equal(klookUrl({ klookId: '999' }), 'https://www.klook.com/?aid=999');
  // GetYourGuide: verified partner_id + utm_medium pattern, built-in OAG9JIZ; nothing can override it (Dec 18, 2026).
  assert.equal(getyourguideUrl('Rome'), 'https://www.getyourguide.com/?partner_id=OAG9JIZ&utm_medium=online_publisher');
  assert.equal(getyourguideUrl(undefined, { getyourguideId: 'ZZZ1' }), 'https://www.getyourguide.com/?partner_id=OAG9JIZ&utm_medium=online_publisher');
  assert.equal(
    getyourguideTrack('https://www.getyourguide.com/new-york-l59/'),
    'https://www.getyourguide.com/new-york-l59/?partner_id=OAG9JIZ&utm_medium=online_publisher',
    'matches the portal link-builder example'
  );
  assert.equal(getyourguideTrack('https://evil.example.com/x'), 'https://www.getyourguide.com/?partner_id=OAG9JIZ&utm_medium=online_publisher', 'only getyourguide.com is tracked');
});

test('travelpayoutsUrl: plain brand link without marker, tp.media wrap with one', () => {
  assert.equal(travelpayoutsUrl('airalo'), 'https://www.airalo.com/');
  const wrapped = travelpayoutsUrl('airalo', {
    travelpayoutsMarker: '654321',
    travelpayoutsPrograms: { airalo: '8310' },
  });
  assert.ok(wrapped.startsWith('https://tp.media/r?'));
  assert.match(wrapped, /marker=654321/);
  assert.match(wrapped, /p=8310/);
  assert.match(wrapped, /u=https%3A%2F%2Fwww\.airalo\.com%2F/);
});

// --- LiteAPI ------------------------------------------------------------

const LITE_PAYLOAD = {
  data: {
    data: [
      {
        hotelId: 'h1',
        roomTypes: [
          { rates: [{ retailRate: { total: [{ amount: 450.4, currency: 'USD' }] }, cancellationPolicies: [{ refundableTag: 'RFN' }] }] },
        ],
      },
      {
        hotelId: 'h2',
        roomTypes: [{ rates: [{ retailRate: { total: [{ amount: 1199, currency: 'USD' }] } }] }],
      },
      { hotelId: 'h3', roomTypes: [{ rates: [{ retailRate: { total: [{ amount: 300, currency: 'EUR' }] } }] }] },
      { hotelId: 'h4', roomTypes: [{ rates: [{ retailRate: { total: [{ amount: 200, currency: 'USD' }] } }] }] },
    ],
    hotels: [
      { id: 'h1', name: 'Hotel Value', stars: 4, rating: 4.8, reviewCount: 1200 },
      { id: 'h2', name: 'Hotel Lux', stars: 5, rating: 4.9, reviewCount: 800 },
      { id: 'h3', name: 'Euro Only', stars: 3, rating: 4.0 },
      // h4 has no name anywhere — must not render.
    ],
  },
};

test('parseLiteApiRates: tolerant nesting, unnamed and non-USD dropped', () => {
  const stays = parseLiteApiRates(LITE_PAYLOAD, 3);
  assert.deepEqual(stays.map((s) => s.hotelId), ['h1', 'h2']);
  assert.equal(stays[0].name, 'Hotel Value');
  assert.equal(stays[0].price, 450);
  assert.equal(stays[0].nightlyPrice, 150);
  assert.equal(stays[0].refundable, true);
  assert.equal(stays[1].refundable, null);
  // Flat { data: [...] } nesting with inline hotel data also parses.
  const flat = parseLiteApiRates(
    { data: [{ hotelId: 'x', hotel: { name: 'Inline', stars: 3 }, roomTypes: [{ rates: [{ retailRate: { total: [{ amount: 99, currency: 'USD' }] } }] }] }] },
    1
  );
  assert.equal(flat[0].name, 'Inline');
});

test('liteApiEnv: sandbox key can never be production; doubt resolves to sandbox', () =>
  withEnv({ LITEAPI_API_KEY: undefined, LITEAPI_ENV: undefined }, () => {
    assert.equal(liteApiConfigured(), false);
    assert.equal(liteApiEnv(), null);
    return withEnv({ LITEAPI_API_KEY: 'sand_abc', LITEAPI_ENV: 'production' }, () => {
      assert.equal(liteApiEnv(), 'sandbox');
      return withEnv({ LITEAPI_API_KEY: 'prod_abc', LITEAPI_ENV: undefined }, () => {
        assert.equal(liteApiEnv(), 'production');
        return withEnv({ LITEAPI_API_KEY: 'mystery', LITEAPI_ENV: undefined }, () => {
          assert.equal(liteApiEnv(), 'sandbox');
        });
      });
    });
  }));

test('searchLiteApiStays: unconfigured fallback, margin sent, picks, cache', async () => {
  __clearLiteApiCache();
  await withEnv({ LITEAPI_API_KEY: undefined }, async () => {
    const r = await searchLiteApiStays(
      { city: 'Paris', lat: 48.85, lng: 2.35, checkin: '2027-03-10', checkout: '2027-03-13', adults: 2 },
      async () => { throw new Error('must not fetch unconfigured'); }
    );
    assert.equal(r.configured, false);
    assert.equal(r.available, false);
    assert.equal(r.reason, 'not_configured');
  });

  let calls = 0;
  let sentBody = null;
  let sentKey = null;
  const mockFetch = async (url, init) => {
    calls += 1;
    sentBody = JSON.parse(init.body);
    sentKey = init.headers['X-API-Key'];
    assert.equal(url, 'https://api.liteapi.travel/v3.0/hotels/rates');
    return { ok: true, status: 200, json: async () => LITE_PAYLOAD };
  };
  await withEnv({ LITEAPI_API_KEY: 'sand_test', LITEAPI_ENV: 'sandbox', LITEAPI_MARGIN_PERCENT: undefined }, async () => {
    assert.equal(liteApiMarginPercent(), 5, 'modest default margin');
    const input = { city: 'Paris', lat: 48.85, lng: 2.35, checkin: '2027-03-10', checkout: '2027-03-13', adults: 2, childrenAges: [7] };
    const r = await searchLiteApiStays(input, mockFetch);
    assert.equal(r.available, true);
    assert.equal(r.env, 'sandbox', 'sandbox labeled, never live');
    assert.equal(sentKey, 'sand_test');
    assert.equal(sentBody.margin, 5);
    assert.deepEqual(sentBody.occupancies, [{ adults: 2, children: [7] }]);
    assert.equal(sentBody.latitude, 48.85);
    assert.equal(r.picks.cheapest, 'h1');
    assert.equal(r.picks.premium, 'h2');
    const again = await searchLiteApiStays(input, mockFetch);
    assert.equal(calls, 1, 'second identical search served from cache');
    assert.equal(again.available, true);
  });
});

// --- Google Places ------------------------------------------------------

test('googlePlaces: unconfigured fallback and rating-only field mask', async () => {
  __resetGooglePlacesQuota();
  await withEnv({ GOOGLE_PLACES_API_KEY: undefined }, async () => {
    assert.equal(googlePlacesConfigured(), false);
    const r = await fetchPlaceRating({ name: 'Le Baratin', city: 'Paris' }, async () => {
      throw new Error('must not fetch unconfigured');
    });
    assert.equal(r.configured, false);
    assert.equal(r.rating, null);
  });
  const code = src('../lib/googlePlaces.ts');
  assert.match(code, /places\.rating,places\.userRatingCount/);
  // The rating chip mask never asks for reviews; review text is only in
  // the on-tap details call (Dec 16, 2026, owner-approved), fetched fresh.
  const chipMask = code.match(/const FIELD_MASK = '([^']+)'/)[1];
  assert.doesNotMatch(chipMask, /reviews/, 'rating chips never request review text');
});

test('googlePlaces: parse requires rating + count; quota guard stops at cap', async () => {
  assert.equal(parsePlaceRating({ places: [{ id: 'x', displayName: { text: 'A' } }] }), null);
  const parsed = parsePlaceRating({
    places: [{ id: 'x', displayName: { text: 'A' }, rating: 4.6, userRatingCount: 2300, googleMapsUri: 'https://maps.google.com/?cid=1' }],
  });
  assert.equal(parsed.rating, 4.6);
  assert.equal(parsed.reviewCount, 2300);

  __resetGooglePlacesQuota();
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    return {
      ok: true,
      status: 200,
      json: async () => ({
        places: [{ id: 'x', displayName: { text: 'A' }, rating: 4.6, userRatingCount: 2300 }],
      }),
    };
  };
  await withEnv(
    { GOOGLE_PLACES_API_KEY: 'test-key', GOOGLE_PLACES_MONTHLY_CAP: '2', GOOGLE_PLACES_DAILY_CAP: '100' },
    async () => {
      assert.ok((await fetchPlaceRating({ name: 'A' }, mockFetch)).rating);
      assert.ok((await fetchPlaceRating({ name: 'B' }, mockFetch)).rating);
      const blocked = await fetchPlaceRating({ name: 'C' }, mockFetch);
      assert.equal(blocked.rating, null);
      assert.equal(blocked.reason, 'quota');
      assert.equal(calls, 2, 'quota guard stops spending at the free cap');
      assert.equal(googlePlacesQuotaState().monthCount, 2);
    }
  );
  __resetGooglePlacesQuota();
});

// --- resources integration ----------------------------------------------

function italyResources(affiliates) {
  const plan = buildPlan('Italy', 2, 9);
  const card = buildTripCard({ destination: 'Italy', travelers: 2, days: 9, month: 5, origin: 'New York', tier: 1 });
  const totals = displayTotals(plan, card, 1);
  const resources = buildResources({
    plan,
    tripCard: card,
    totals,
    kids: [],
    flightBooking: null,
    flightChip: { source: 'Planning estimate', kind: 'estimate', checkedAt: null },
    photoForCity: () => null,
    destinationPhoto: null,
    affiliates,
  });
  return { plan, card, totals, resources };
}

test('resources: new links present, totals untouched, disclosures honest by default', () => {
  const { totals, resources } = italyResources(undefined);
  assert.equal(resources.reduce((s, r) => s + r.price, 0), totals.chosenTotal, 'one all-in total intact');
  const stay = resources.find((r) => r.kind === 'stay');
  assert.deepEqual(stay.actions.map((a) => a.source), ['booking', 'expedia']);
  assert.match(stay.actions[1].disclosure, /earns nothing/);
  const activities = resources.find((r) => r.kind === 'activities');
  const secondary = activities.actions.filter((a) => a.secondary).map((a) => a.source);
  // Pending sources (FareHarbor, Civitatis, Walks & Devour — Dec 15,
  // 2026) are not shown at all until approved; only live ones remain.
  assert.deepEqual(secondary, ['klook', 'getyourguide']);
  const klook = activities.actions.find((x) => x.source === 'klook');
  assert.equal(klook.url, 'https://www.klook.com/?aid=148236');
  assert.match(klook.disclosure, /may earn a commission/);
  const gyg = activities.actions.find((x) => x.source === 'getyourguide');
  assert.equal(gyg.url, 'https://www.getyourguide.com/?partner_id=OAG9JIZ&utm_medium=online_publisher');
  assert.equal(gyg.label, 'Activities on GetYourGuide ↗');
  assert.match(gyg.disclosure, /may earn a commission/);
});

test('resources: configured affiliates flip disclosures, never the total', () => {
  const { totals, resources } = italyResources({
    expediaId: '1011l999',
    civitatisId: '12345',
    travelpayoutsMarker: '654321',
  });
  assert.equal(resources.reduce((s, r) => s + r.price, 0), totals.chosenTotal);
  const stay = resources.find((r) => r.kind === 'stay');
  assert.match(stay.actions.find((a) => a.source === 'expedia').disclosure, /may earn/);
  const extras = buildTripExtras({ firstCity: 'Rome', affiliates: { travelpayoutsMarker: '654321' } });
  assert.deepEqual(extras.map((e) => e.source), ['airalo', 'welcomepickups', 'prioritypass']);
  for (const e of extras) {
    assert.ok(e.url.startsWith('https://tp.media/r?'), e.source);
    assert.match(e.disclosure, /may earn/, e.source);
  }
  const plainExtras = buildTripExtras({ firstCity: 'Rome' });
  for (const e of plainExtras) assert.match(e.disclosure, /earns nothing/, e.source);
});

// --- source pins ---------------------------------------------------------

test('source pins: no LiteAPI SDK/MCP, no backdrop-filter in new UI', () => {
  const lite = src('../lib/liteapi.ts');
  assert.doesNotMatch(lite, /from 'liteapi|require\(|mcp\.liteapi/, 'plain REST only');
  assert.match(lite, /api\.liteapi\.travel\/v3\.0/);
  for (const rel of ['../components/fujin2/StayOptions.tsx', '../components/fujin2/RatingChip.tsx']) {
    assert.doesNotMatch(src(rel), /backdrop-filter/, rel);
  }
  const css = src('../app/globals.css');
  const additions = css.slice(css.indexOf('Connect-sources (Dec 9, 2026)'));
  assert.doesNotMatch(additions.slice(0, 2000), /backdrop-filter/);
});
