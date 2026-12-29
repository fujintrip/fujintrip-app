// Local depth (Dec 16, 2026): sign-up slots, Wikipedia/Commons, Open-Meteo
// (commercial key), Ticketmaster, Foursquare, Overpass (own endpoint),
// Google place details, Reddit off by default, curated social embeds,
// day guide by day part.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/local-depth.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LINK_SOURCES, linkAllowed, linkSource, sourceStatusRows } from '../lib/linkSources.ts';
import { redditTipsEnabled } from '../lib/localVoices.ts';
import { landmarkInfo, nearbyLandmarks, parseCommonsImage, parseGeosearch, parseSummary, plainText, trimToSentence } from '../lib/wikipedia.ts';
import { daysAhead, parseForecast, tripWeather, weatherConfigured, weatherWord } from '../lib/weather.ts';
import { eventsNear, geohash, parseEvents } from '../lib/ticketmaster.ts';
import { foursquareFoodNear, parseFoursquare } from '../lib/foursquare.ts';
import { matchOsm, osmAround, overpassQuery, overpassUrl, parseOverpass } from '../lib/overpass.ts';
import { __resetGooglePlacesQuota, fetchPlaceDetails, parsePlaceDetails, priceLevelLabel } from '../lib/googlePlaces.ts';
import { SOCIAL_EMBEDS, embedsForCities, instagramPostUrl, tiktokVideoId } from '../lib/socialEmbeds.ts';
import { dayParts, partAnchor, partOf, travelEstimate } from '../lib/dayGuide.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const json = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
function withEnv(vars, fn) {
  const old = {};
  for (const [k, v] of Object.entries(vars)) {
    old[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve(fn()).finally(() => {
    for (const [k, v] of Object.entries(old)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

// ---- sign-up slots -----------------------------------------------------

// Dec 29, 2026: Aviasales, Kiwi.com, Trip.com, Agoda and Vrbo were already
// wired (Stay22, Trip.com, Travelpayouts) and are now live in the list; see
// the "status list matches the wired partners" test below.
const SIGNUPS = {
  hostelworld: 'HOSTELWORLD_AFFILIATE_LINK',
  thefork: 'THEFORK_AFFILIATE_LINK', opentable: 'OPENTABLE_AFFILIATE_LINK', eatwith: 'EATWITH_AFFILIATE_LINK',
  cookly: 'COOKLY_AFFILIATE_LINK', ferryhopper: 'FERRYHOPPER_AFFILIATE_LINK', '12go': 'TWELVEGO_AFFILIATE_LINK',
  safetywing: 'SAFETYWING_AFFILIATE_LINK', visitorscoverage: 'VISITORSCOVERAGE_AFFILIATE_LINK', ekta: 'EKTA_AFFILIATE_LINK',
  sherpa: 'SHERPA_AFFILIATE_LINK', // Bounce went live Dec 24, 2026 (built-in link)
};

test('sign-up checklist suppliers: all pending with a slot, no link until a real https link', () => {
  for (const [id, env] of Object.entries(SIGNUPS)) {
    const s = linkSource(id);
    assert.ok(s, id);
    assert.equal(s.status, 'pending', id);
    assert.equal(s.slotEnv, env, id);
    assert.equal(linkAllowed(id, {}), false, id);
    assert.equal(linkAllowed(id, { [env]: 'ABC123' }), false, `${id}: bare ID is not a link`);
  }
  assert.equal(linkSource('tripadvisor').status, 'live', 'wired Dec 16, 2026: on when its key is set');
  assert.equal(linkSource('tripadvisor').keyEnv, 'TRIPADVISOR_API_KEY');
  const doc = src('../docs/supplier-signups-checklist-2026-12-16.md');
  for (const env of [...Object.values(SIGNUPS), 'VRBO_AFFILIATE_LINK', 'TRIPADVISOR_API_KEY', 'REDDIT_TIPS_ENABLED', 'FOURSQUARE_API_KEY', 'TICKETMASTER_API_KEY', 'OPEN_METEO_API_KEY', 'OVERPASS_URL']) {
    assert.ok(doc.includes(env), `checklist names ${env}`);
  }
});

test('status list matches the wired partners (owner, Dec 29, 2026: "Fix the status list")', () => {
  for (const id of ['aviasales', 'kiwi', 'tripcom', 'agoda', 'vrbo', 'bookingcj', 'kiwitaxi', 'tppartners', 'cjpartners', 'stay22']) {
    assert.equal(linkSource(id)?.status, 'live', id);
    assert.equal(linkAllowed(id, {}), true, id);
  }
  for (const id of ['kiwi', 'tripcom', 'agoda', 'aviasales']) assert.equal(linkSource(id).slotEnv, undefined, `${id}: no slot needed`);
  // Vrbo keeps its slot for the planner's whole-home link, but is not off without it.
  assert.equal(linkSource('vrbo').slotEnv, 'VRBO_AFFILIATE_LINK');
  const rows = (env) => Object.fromEntries(sourceStatusRows(env).map((r) => [r.name, r]));
  const none = rows({});
  for (const n of ['Kiwi.com (Stay22)', 'Trip.com', 'Agoda (Stay22)', 'Vrbo', 'Booking.com (CJ)', 'Kiwitaxi / GetTransfer', 'Travelpayouts partners', 'CJ partners', 'Stay22 (other sites)']) {
    assert.equal(none[n].state, 'ok', n);
  }
  assert.match(none['Vrbo'].detail, /optional/);
  assert.equal(rows({ VRBO_AFFILIATE_LINK: 'https://example.com/v' })['Vrbo'].state, 'ok');
  assert.equal(none['Aviasales (Travelpayouts)'].state, 'missing', 'needs TRAVELPAYOUTS_MARKER');
  assert.equal(rows({ TRAVELPAYOUTS_MARKER: '1' })['Aviasales (Travelpayouts)'].state, 'ok');
  // The planner's own Booking.com link still waits on an affiliate ID.
  assert.equal(none['Booking.com'].state, 'pending');
});

test('status rows: keyed data sources off until their key / endpoint, Reddit off by default', () => {
  const rows = (env) => Object.fromEntries(sourceStatusRows(env).map((r) => [r.name, r]));
  const none = rows({});
  assert.equal(none['Ticketmaster Discovery'].state, 'missing');
  assert.equal(none['Foursquare Places'].state, 'missing');
  assert.equal(none['Open-Meteo'].state, 'missing');
  assert.equal(none['OpenStreetMap (Overpass)'].state, 'missing');
  assert.match(none['OpenStreetMap (Overpass)'].detail, /forbids commercial use/);
  assert.equal(none['Tripadvisor'].state, 'missing', 'off until TRIPADVISOR_API_KEY');
  assert.equal(none['Reddit Data API'].state, 'pending');
  assert.equal(none['Wikipedia / Wikimedia Commons'].state, 'ok');
  const on = rows({ TICKETMASTER_API_KEY: 'k', FOURSQUARE_API_KEY: 'k', OPEN_METEO_API_KEY: 'k', OVERPASS_URL: 'https://x', REDDIT_TIPS_ENABLED: 'true' });
  for (const n of ['Ticketmaster Discovery', 'Foursquare Places', 'Open-Meteo', 'OpenStreetMap (Overpass)']) assert.equal(on[n].state, 'ok', n);
  assert.equal(on['Reddit Data API'].state, 'test');
  assert.equal(new Set(LINK_SOURCES.map((s) => s.id)).size, LINK_SOURCES.length);
});

test('Reddit tips: off unless REDDIT_TIPS_ENABLED=true', () => {
  assert.equal(redditTipsEnabled({}), false);
  assert.equal(redditTipsEnabled({ REDDIT_TIPS_ENABLED: 'false' }), false);
  assert.equal(redditTipsEnabled({ REDDIT_TIPS_ENABLED: ' TRUE ' }), true);
  assert.match(src('../lib/localVoices.ts'), /redditTipsEnabled\(\) \? reddit\(destination\)/);
});

// ---- Wikipedia / Commons ----------------------------------------------

const SUMMARY = { type: 'standard', title: 'Belém Tower', extract: 'Belém Tower is a 16th-century fortification in Lisbon.', content_urls: { desktop: { page: 'https://en.wikipedia.org/wiki/Bel%C3%A9m_Tower' } } };
const COMMONS = {
  query: { pages: [{ imageinfo: [{ thumburl: 'https://upload.wikimedia.org/x/480px-T.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:T.jpg', extmetadata: { Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Alvesgaspar">Alvesgaspar</a>' }, LicenseShortName: { value: 'CC BY-SA 3.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by-sa/3.0' } } }] }] },
};

test('Wikipedia parsers: standard pages only; photos only with author + licence', () => {
  assert.deepEqual(parseSummary(SUMMARY), { title: 'Belém Tower', extract: SUMMARY.extract, url: SUMMARY.content_urls.desktop.page });
  assert.equal(parseSummary({ ...SUMMARY, type: 'disambiguation' }), null);
  assert.equal(parseSummary({ type: 'standard', title: 'x' }), null);
  const photo = parseCommonsImage(COMMONS);
  assert.equal(photo.author, 'Alvesgaspar', 'HTML stripped from Artist');
  assert.equal(photo.license, 'CC BY-SA 3.0');
  assert.equal(photo.fileUrl, 'https://commons.wikimedia.org/wiki/File:T.jpg');
  const noAuthor = structuredClone(COMMONS);
  delete noAuthor.query.pages[0].imageinfo[0].extmetadata.Artist;
  assert.equal(parseCommonsImage(noAuthor), null, 'no author → no photo');
  assert.equal(plainText('<b>A</b> &amp; B'), 'A & B');
  assert.equal(trimToSentence('A first sentence here. Second one runs long', 30), 'A first sentence here.');
  assert.equal(trimToSentence('short', 30), 'short');
  assert.match(trimToSentence('word '.repeat(200), 50), /^(word )*word…$/, 'no sentence end → cut at a word, with an ellipsis');
  assert.deepEqual(parseGeosearch({ query: { geosearch: [{ title: 'Belém Tower', lat: 38.69, lon: -9.21, dist: 12.2 }, { title: '' }] } }), [{ title: 'Belém Tower', lat: 38.69, lng: -9.21, distanceM: 12 }]);
});

test('landmarkInfo: summary → page image → Commons, with a descriptive User-Agent', async () => {
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, ua: init?.headers?.['User-Agent'] });
    if (url.includes('/page/summary/')) return json(SUMMARY);
    if (url.includes('prop=pageimages')) return json({ query: { pages: [{ pageimage: 'T.jpg' }] } });
    if (url.includes('commons.wikimedia.org')) return json(COMMONS);
    return json({}, 404);
  };
  const r = await landmarkInfo('Belém Tower (test)', fake);
  assert.equal(r.title, 'Belém Tower');
  assert.equal(r.photo.license, 'CC BY-SA 3.0');
  assert.ok(r.checkedAt);
  assert.equal(calls.length, 3);
  for (const c of calls) assert.match(c.ua, /^FujinTrip\/1\.0 \(https:\/\/fujintrip\.com\)$/);
  assert.equal(await landmarkInfo('', fake), null);
  assert.deepEqual(await nearbyLandmarks(NaN, 1, 500, fake), []);
});

// ---- Open-Meteo ---------------------------------------------------------

test('weather: commercial key required; forecast window 16 days; nothing invented', async () => {
  await withEnv({ OPEN_METEO_API_KEY: undefined, WEATHERAPI_API_KEY: undefined }, async () => {
    assert.equal(weatherConfigured(), false);
    assert.equal((await tripWeather({ lat: 1, lng: 1, startDate: '2026-12-20', endDate: '2026-12-21' })).state, 'not_configured');
  });
  const now = new Date('2026-12-16T12:00:00Z');
  assert.equal(daysAhead('2026-12-20', now), 4);
  let seen = '';
  const fake = async (url) => {
    seen = url;
    return json({ daily: { time: ['2026-12-20'], temperature_2m_max: [18.4], temperature_2m_min: [11.2], precipitation_probability_max: [40], weather_code: [61] } });
  };
  await withEnv({ OPEN_METEO_API_KEY: 'om-key', WEATHERAPI_API_KEY: undefined }, async () => {
    const far = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2027-02-01', endDate: '2027-02-03' }, fake, now);
    assert.equal(far.state, 'too_far');
    assert.match(far.reason, /16 days/);
    const past = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2026-12-01', endDate: '2026-12-02' }, fake, now);
    assert.equal(past.state, 'past');
    const ok = await tripWeather({ lat: 38.7, lng: -9.1, startDate: '2026-12-20', endDate: '2026-12-20' }, fake, now);
    assert.equal(ok.state, 'ok');
    assert.deepEqual(ok.days[0], { date: '2026-12-20', tempMaxC: 18, tempMinC: 11, rainChancePct: 40, code: 61, summary: 'Rain' });
    assert.ok(seen.startsWith('https://customer-api.open-meteo.com/v1/forecast?'), 'commercial host');
    assert.ok(seen.includes('apikey=om-key') && seen.includes('timezone=auto'));
  });
  assert.deepEqual(parseForecast({ daily: { time: ['2026-12-20'], temperature_2m_max: ['x'] } }), []);
  assert.equal(weatherWord(0), 'Clear');
  assert.equal(weatherWord(95), 'Thunderstorms');
});

// ---- Ticketmaster -------------------------------------------------------

test('Ticketmaster: geohash, parsing, key required, documented params', async () => {
  assert.equal(geohash(57.64911, 10.40744, 11), 'u4pruydqqvj', 'reference geohash example');
  const payload = { _embedded: { events: [
    { name: 'Fado night', url: 'http://www.ticketmaster.pt/event/1', dates: { start: { localDate: '2026-12-20', localTime: '21:30:00' } }, _embedded: { venues: [{ name: 'Casa' }] }, classifications: [{ segment: { name: 'Music' } }] },
    { name: 'No date', url: 'https://x', dates: { start: {} } },
  ] } };
  assert.deepEqual(parseEvents(payload), [{ name: 'Fado night', url: 'https://www.ticketmaster.pt/event/1', date: '2026-12-20', time: '21:30', venue: 'Casa', kind: 'Music' }]);
  await withEnv({ TICKETMASTER_API_KEY: undefined }, async () => {
    assert.equal((await eventsNear({ lat: 1, lng: 1, startDate: '2026-12-20', endDate: '2026-12-20' })).state, 'not_configured');
  });
  let seen = '';
  await withEnv({ TICKETMASTER_API_KEY: 'tm' }, async () => {
    const r = await eventsNear({ lat: 38.72, lng: -9.14, startDate: '2026-12-21', endDate: '2026-12-21' }, async (u) => ((seen = u), json(payload)));
    assert.equal(r.state, 'ok');
  });
  const u = new URL(seen);
  assert.equal(u.origin + u.pathname, 'https://app.ticketmaster.com/discovery/v2/events.json');
  assert.equal(u.searchParams.get('apikey'), 'tm');
  assert.ok(u.searchParams.get('geoPoint'), 'geoPoint, not the deprecated latlong');
  assert.equal(u.searchParams.get('latlong'), null);
  assert.equal(u.searchParams.get('unit'), 'km');
});

// ---- Foursquare -----------------------------------------------------------

test('Foursquare: new Places API host, Bearer + version header, no premium fields', async () => {
  const payload = { results: [{ fsq_place_id: 'f1', name: 'Tasca do Chico', location: { formatted_address: 'Rua 1' }, latitude: 38.7, longitude: -9.1, distance: 120, categories: [{ name: 'Portuguese Restaurant' }] }, { name: 'no id' }] };
  assert.deepEqual(parseFoursquare(payload), [{ id: 'f1', name: 'Tasca do Chico', category: 'Portuguese Restaurant', address: 'Rua 1', distanceM: 120, lat: 38.7, lng: -9.1 }]);
  await withEnv({ FOURSQUARE_API_KEY: undefined }, async () => assert.equal((await foursquareFoodNear(1, 1)).state, 'not_configured'));
  let seen;
  await withEnv({ FOURSQUARE_API_KEY: 'fsq' }, async () => {
    const r = await foursquareFoodNear(38.711, -9.131, async (url, init) => ((seen = { url, init }), json(payload)));
    assert.equal(r.state, 'ok');
    assert.equal(r.source, 'Foursquare');
  });
  assert.ok(seen.url.startsWith('https://places-api.foursquare.com/places/search?'));
  assert.equal(seen.init.headers.Authorization, 'Bearer fsq');
  assert.equal(seen.init.headers['X-Places-Api-Version'], '2025-06-17');
  assert.ok(!/fields=.*(rating|price)/.test(seen.url));
});

// ---- Overpass -------------------------------------------------------------

test('Overpass: off without an own endpoint; parses nodes and ways; careful name matching', async () => {
  assert.equal(overpassUrl({}), null, 'no default public endpoint');
  assert.equal(overpassUrl({ OVERPASS_URL: 'http://insecure/api' }), null);
  assert.equal(overpassUrl({ OVERPASS_URL: 'https://osm.example.com/api/interpreter' }), 'https://osm.example.com/api/interpreter');
  await withEnv({ OVERPASS_URL: undefined }, async () => {
    const r = await osmAround(38.7, -9.1, 600, async () => assert.fail('must not call'));
    assert.equal(r.configured, false);
  });
  assert.match(overpassQuery(38.7, -9.1, 99999), /around:2000,38\.7,-9\.1/);
  const places = parseOverpass({ elements: [
    { type: 'node', id: 1, lat: 38.7, lon: -9.1, tags: { name: 'Mosteiro dos Jerónimos', tourism: 'attraction', opening_hours: 'Tu-Su 09:30-18:00', website: 'https://www.mosteirojeronimos.gov.pt' } },
    { type: 'way', id: 2, center: { lat: 38.71, lon: -9.13 }, tags: { name: 'Mercado da Ribeira', amenity: 'marketplace' } },
    { type: 'node', id: 3, lat: 38.72, lon: -9.14, tags: { name: 'Café', amenity: 'cafe', cuisine: 'coffee_shop;cake' } },
    { type: 'node', id: 4, tags: { name: 'No coords' } },
  ] });
  assert.equal(places.length, 3);
  assert.equal(places[1].id, 'way/2');
  assert.equal(places[2].cuisine, 'coffee shop, cake');
  assert.equal(matchOsm('Mosteiro dos Jerónimos', places).openingHours, 'Tu-Su 09:30-18:00');
  assert.equal(matchOsm('Jerónimos Monastery', places), null, 'no fuzzy guess across languages');
  assert.equal(matchOsm('Café A Brasileira', places), null, 'short names never partial-match');
});

// ---- Google place details ---------------------------------------------------

const DETAILS = { places: [{
  id: 'p1', displayName: { text: 'Time Out Market' }, rating: 4.5, userRatingCount: 50000, googleMapsUri: 'https://maps.google.com/?cid=1',
  regularOpeningHours: { openNow: true, weekdayDescriptions: ['Monday: 10:00 AM – 12:00 AM'] }, priceLevel: 'PRICE_LEVEL_MODERATE',
  photos: [{ name: 'places/p1/photos/ph1', authorAttributions: [{ displayName: 'Ana', uri: 'https://maps.google.com/contrib/1' }] }],
  reviews: [
    { rating: 5, text: { text: 'Great food hall' }, authorAttribution: { displayName: 'Rui', uri: 'https://maps.google.com/contrib/2' }, relativePublishTimeDescription: 'a week ago' },
    { rating: 1, text: { text: 'No author' }, authorAttribution: {} },
  ],
}] };

test('Google details: hours, price level, photo + author, reviews only with authors', () => {
  const d = parsePlaceDetails(DETAILS);
  assert.equal(d.priceLevel, '$$');
  assert.deepEqual(d.hours, ['Monday: 10:00 AM – 12:00 AM']);
  assert.equal(d.openNow, true);
  assert.equal(d.photoName, 'places/p1/photos/ph1');
  assert.deepEqual(d.reviews.map((r) => r.author), ['Rui'], 'review without author dropped');
  assert.equal(priceLevelLabel('PRICE_LEVEL_FREE'), 'Free');
  assert.equal(priceLevelLabel('PRICE_LEVEL_UNSPECIFIED'), null);
  assert.equal(parsePlaceDetails({ places: [] }), null);
});

test('fetchPlaceDetails: one search + one photo media call (skipHttpRedirect), key never returned', async () => {
  __resetGooglePlacesQuota();
  await withEnv({ GOOGLE_PLACES_API_KEY: undefined }, async () => assert.equal((await fetchPlaceDetails({ name: 'x' })).configured, false));
  const calls = [];
  const fake = async (url, init) => {
    calls.push({ url, init });
    if (url.includes('/media?')) return json({ name: 'places/p1/photos/ph1/media', photoUri: 'https://lh3.googleusercontent.com/p/abc' });
    return json(DETAILS);
  };
  await withEnv({ GOOGLE_PLACES_API_KEY: 'g-secret' }, async () => {
    const r = await fetchPlaceDetails({ name: 'Time Out Market', city: 'Lisbon' }, fake);
    assert.equal(r.details.photo.url, 'https://lh3.googleusercontent.com/p/abc');
    assert.deepEqual(r.details.photo.authors, [{ name: 'Ana', url: 'https://maps.google.com/contrib/1' }]);
    assert.ok(!JSON.stringify(r).includes('g-secret'), 'key never in the result');
  });
  assert.equal(calls.length, 2);
  assert.match(calls[0].init.headers['X-Goog-FieldMask'], /places\.regularOpeningHours/);
  assert.match(calls[0].init.headers['X-Goog-FieldMask'], /places\.reviews/);
  assert.match(calls[1].url, /^https:\/\/places\.googleapis\.com\/v1\/places\/p1\/photos\/ph1\/media\?maxWidthPx=640&skipHttpRedirect=true/);
  const route = src('../app/api/place-details/route.ts');
  assert.match(route, /no-store/);
  assert.ok(!/cache\.set|writeJsonFile|saveTrip/.test(route + src('../lib/googlePlaces.ts')), 'details never stored');
});

// ---- social embeds ------------------------------------------------------------

test('social embeds: curated list (empty by default), URL-validated, no search', () => {
  assert.deepEqual(SOCIAL_EMBEDS, []);
  assert.equal(tiktokVideoId('https://www.tiktok.com/@lisbonfood/video/7301234567890123456'), '7301234567890123456');
  assert.equal(tiktokVideoId('https://evil.com/@x/video/7301234567890123456'), null);
  assert.equal(tiktokVideoId('http://www.tiktok.com/@x/video/7301234567890123456'), null);
  assert.equal(instagramPostUrl('https://www.instagram.com/reel/Cabc123/?igsh=x'), 'https://www.instagram.com/reel/Cabc123/');
  assert.equal(instagramPostUrl('https://www.instagram.com/explore/tags/lisbon/'), null, 'no hashtag pages');
  const list = [
    { city: 'Lisbon', platform: 'tiktok', url: 'https://www.tiktok.com/@lisbonfood/video/7301234567890123456', creator: '@lisbonfood' },
    { city: 'Lisbon', platform: 'instagram', url: 'https://www.instagram.com/p/Cxyz789/', creator: '@lx' },
    { city: 'Porto', platform: 'tiktok', url: 'https://www.tiktok.com/@p/video/7301234567890123499', creator: '@p' },
    { city: 'Lisbon', platform: 'tiktok', url: 'https://www.tiktok.com/@anon/video/7301234567890123000', creator: ' ' },
  ];
  const out = embedsForCities(['lisbon'], list);
  assert.equal(out.length, 2, 'city match + creator attribution required');
  assert.equal(out[0].embedUrl, 'https://www.tiktok.com/player/v1/7301234567890123456');
  assert.match(src('../lib/socialEmbeds.ts'), /TODO\(Muse\)/);
});

// ---- day guide -------------------------------------------------------------------

const act = (time, kind, place, lat = null, lng = null) => ({ time, title: place, kind, place, description: '', lat, lng, durationMin: null, estCostUsd: null });

test('day parts: times split morning/afternoon/evening; landmark + food per part', () => {
  assert.equal(partOf('09:00', 0, 3), 'morning');
  assert.equal(partOf('13:30', 0, 3), 'afternoon');
  assert.equal(partOf('7pm', 0, 3), 'evening');
  assert.equal(partOf('Lunch', 0, 3), 'afternoon');
  assert.equal(partOf('', 2, 3), 'evening', 'no time → by position');
  const day = { day: 1, date: '2026-12-20', city: 'Lisbon', title: '', summary: '', activities: [
    act('09:00', 'sight', 'Belém Tower', 38.6916, -9.2160),
    act('10:30', 'sight', 'Jerónimos Monastery', 38.6979, -9.2068),
    act('13:00', 'food', 'Pastéis de Belém', 38.6975, -9.2032),
    act('16:00', 'transport', 'Tram 15'),
    act('19:30', 'food', 'Tasca do Chico', 38.7116, -9.1436),
  ] };
  const parts = dayParts(day);
  assert.deepEqual(parts.map((p) => p.part), ['morning', 'afternoon', 'evening']);
  assert.equal(parts[0].landmark.place, 'Belém Tower');
  assert.equal(parts[1].food.place, 'Pastéis de Belém');
  assert.equal(parts[2].landmark, null);
  assert.equal(parts[2].food.place, 'Tasca do Chico');
  assert.deepEqual(partAnchor(parts[0]), { lat: 38.6916, lng: -9.216 });
  const walk = parts[0].legs[0];
  assert.equal(walk.mode, 'walk');
  assert.match(walk.label, /min walk \(estimate\)$/);
  const ride = parts[2].legs[0];
  assert.equal(ride.mode, 'transit');
  assert.match(ride.label, /by transit or taxi \(estimate\)$/);
  assert.equal(travelEstimate(act('', 'sight', 'A'), act('', 'sight', 'B')).minutes, null, 'no positions → no invented time');
});

test('day guide wiring: route + component + privacy', () => {
  const route = src('../app/api/day-guide/route.ts');
  for (const s of ['tripWeather(', 'eventsNear(', 'landmarkInfo(', 'osmAround(', 'foursquareFoodNear(', 'viatorSearchUrl(', 'OSM_ATTRIBUTION', 'OPEN_METEO_ATTRIBUTION', 'rateLimitOk(']) {
    assert.ok(route.includes(s), s);
  }
  const ui = src('../components/planner/DayGuide.tsx');
  for (const s of ['Wikimedia Commons', '(CC BY-SA)', 'Ticketmaster ·', 'not rated here', 'estimates from straight-line distance', 'Google Maps', 'checkedLabel(']) {
    assert.ok(ui.includes(s), s);
  }
  assert.match(src('../components/planner/TripCard.tsx'), /<DayGuide trip=\{onMap\} day=\{day\}/);
  const privacy = src('../app/privacy/page.tsx');
  assert.match(privacy, /Open-Meteo, Ticketmaster, Foursquare and OpenStreetMap/);
});
