// Flight price calendar (Dec 21, 2026): cheapest cached fare per day,
// green / yellow / red, from the Aviasales cache plus Ignav searches
// already in this server's cache. No live calls: fetch is stubbed.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/fareCalendar.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bandDays, mergeDays, fetchFareCalendar, __clearFareCalendarCache, fareCalendarLabel } from '../lib/fareCalendar.ts';
import { clearIgnavCache, searchIgnavFares, cachedIgnavOneWayDays } from '../lib/ignav.ts';
import { monthCells, shiftMonth } from '../lib/fareCalendarGrid.ts';

function seg({
  code,
  num,
  name,
  from,
  to,
  depLocal,
  depUtc,
  arrLocal,
  arrUtc,
  mins,
  aircraft = 'Boeing 777-300ER',
}) {
  return {
    marketing_carrier_code: code,
    flight_number: num,
    operating_carrier_name: name,
    departure_airport: from,
    departure_time_local: depLocal,
    departure_timezone: 'UTC',
    departure_time_utc: depUtc,
    arrival_airport: to,
    arrival_time_local: arrLocal,
    arrival_timezone: 'UTC',
    arrival_time_utc: arrUtc,
    duration_minutes: mins,
    aircraft,
  };
}


// One-way JFK → LHR, Jan 15 2027: a BA nonstop and a TAP 1-stop.
const ONEWAY_SAMPLE = {
  origin: 'JFK',
  destination: 'LHR',
  departure_date: '2027-01-15',
  return_date: null,
  observed_at: '2026-11-15T18:00:00Z',
  itineraries: [
    {
      price: { amount: 412, currency: 'USD', status: 'verified' },
      outbound: {
        carrier: 'British Airways',
        duration_minutes: 435,
        segments: [
          seg({
            code: 'BA',
            num: '178',
            name: 'British Airways',
            from: 'JFK',
            to: 'LHR',
            depLocal: '2027-01-15T08:30:00',
            depUtc: '2027-01-15T13:30:00Z',
            arrLocal: '2027-01-15T20:45:00',
            arrUtc: '2027-01-15T20:45:00Z',
            mins: 435,
          }),
        ],
      },
      inbound: null,
      cabin_class: 'economy',
      bags: { carry_on: 1, checked: 1 },
      baggage_pricing: null,
      has_mixed_carriers: false,
      ignav_id: 'ig_abc123',
    },
    {
      price: { amount: 380, currency: 'USD', status: 'unverified' },
      outbound: {
        carrier: 'TAP Air Portugal',
        duration_minutes: 705,
        segments: [
          seg({
            code: 'TP',
            num: '211',
            name: 'TAP Air Portugal',
            from: 'JFK',
            to: 'LIS',
            depLocal: '2027-01-15T17:40:00',
            depUtc: '2027-01-15T22:40:00Z',
            arrLocal: '2027-01-16T06:05:00',
            arrUtc: '2027-01-16T06:05:00Z',
            mins: 385,
            aircraft: 'Airbus A330-900neo',
          }),
          seg({
            code: 'TP',
            num: '352',
            name: 'TAP Air Portugal',
            from: 'LIS',
            to: 'LHR',
            depLocal: '2027-01-16T08:00:00',
            depUtc: '2027-01-16T08:00:00Z',
            arrLocal: '2027-01-16T10:35:00',
            arrUtc: '2027-01-16T10:35:00Z',
            mins: 155,
            aircraft: 'Airbus A320neo',
          }),
        ],
      },
      inbound: null,
      cabin_class: 'economy',
      bags: { carry_on: 1, checked: 0 },
      baggage_pricing: null,
      has_mixed_carriers: false,
      ignav_id: 'ig_def456',
    },
  ],
};

// Round-trip JFK → LHR → JFK: one itinerary, outbound + return.

const realFetch = globalThis.fetch;
const realTp = process.env.TRAVELPAYOUTS_TOKEN;
const realIg = process.env.IGNAV_API_KEY;
function restore() {
  globalThis.fetch = realFetch;
  if (realTp === undefined) delete process.env.TRAVELPAYOUTS_TOKEN; else process.env.TRAVELPAYOUTS_TOKEN = realTp;
  if (realIg === undefined) delete process.env.IGNAV_API_KEY; else process.env.IGNAV_API_KEY = realIg;
  __clearFareCalendarCache();
  clearIgnavCache();
}
const okJson = (json) => ({ ok: true, status: 200, json: async () => json });
const day = (date, price, source = 'aviasales') => ({ date, price, currency: 'USD', source, checkedAt: '2026-12-21' });

test('bands: terciles of the month, ties go to the cheaper band', () => {
  const out = bandDays([day('2027-03-01', 100), day('2027-03-02', 200), day('2027-03-03', 300), day('2027-03-04', 400), day('2027-03-05', 500), day('2027-03-06', 600)]);
  assert.deepEqual(out.map((d) => d.band), ['low', 'low', 'typical', 'typical', 'high', 'high']);
});

test('bands: fewer than 3 prices → no colours; one price everywhere → all typical', () => {
  assert.equal(bandDays([day('2027-03-01', 100), day('2027-03-02', 900)]).some((d) => d.band), false);
  assert.deepEqual(bandDays([day('2027-03-01', 99), day('2027-03-02', 99), day('2027-03-03', 99)]).map((d) => d.band), ['typical', 'typical', 'typical']);
});

test('merge: cheapest per day; Ignav wins a tie; sorted by date', () => {
  const out = mergeDays([day('2027-03-02', 300), day('2027-03-02', 250), day('2027-03-01', 200)], [day('2027-03-01', 200, 'ignav'), day('2027-03-02', 400, 'ignav')]);
  assert.deepEqual(out.map((d) => [d.date, d.price, d.source]), [['2027-03-01', 200, 'ignav'], ['2027-03-02', 250, 'aviasales']]);
});

test('no token → honest empty state, no fetch, no prices', async () => {
  delete process.env.TRAVELPAYOUTS_TOKEN;
  delete process.env.IGNAV_API_KEY;
  let called = false;
  globalThis.fetch = async () => { called = true; return okJson({}); };
  try {
    const r = await fetchFareCalendar({ originIata: 'JFK', destIata: 'FCO', month: '2027-03' });
    assert.equal(r.available, false);
    assert.equal(r.reason, 'not-configured');
    assert.deepEqual(r.days, []);
    assert.equal(called, false);
  } finally { restore(); }
});

test('bad input never calls out', async () => {
  process.env.TRAVELPAYOUTS_TOKEN = 'tp-test';
  let called = false;
  globalThis.fetch = async () => { called = true; return okJson({}); };
  try {
    for (const bad of [{ originIata: 'JFK', destIata: 'JFK', month: '2027-03' }, { originIata: 'JF', destIata: 'FCO', month: '2027-03' }, { originIata: 'JFK', destIata: 'FCO', month: '2027-13' }]) {
      const r = await fetchFareCalendar(bad);
      assert.equal(r.reason, 'bad-input');
    }
    assert.equal(called, false);
  } finally { restore(); }
});

test('Aviasales month: one-way, whole month, cheapest per day, other months dropped, token in header only', async () => {
  process.env.TRAVELPAYOUTS_TOKEN = 'tp-test';
  delete process.env.IGNAV_API_KEY;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return okJson({ success: true, data: [
      { price: 310, currency: 'usd', airline: 'AZ', departure_at: '2027-03-04T10:00:00+00:00', transfers: 0 },
      { price: 280, currency: 'usd', airline: 'TP', departure_at: '2027-03-04T18:00:00+00:00', transfers: 1 },
      { price: 450, currency: 'usd', airline: 'DL', departure_at: '2027-03-09T10:00:00+00:00', transfers: 0 },
      { price: 520, currency: 'usd', airline: 'UA', departure_at: '2027-03-20T10:00:00+00:00', transfers: 0 },
      { price: 99, currency: 'usd', airline: 'XX', departure_at: '2027-04-01T10:00:00+00:00', transfers: 0 },
    ] });
  };
  try {
    const r = await fetchFareCalendar({ originIata: 'jfk', destIata: 'fco', month: '2027-03' });
    assert.equal(calls.length, 1);
    const u = new URL(calls[0].url);
    assert.equal(u.pathname, '/aviasales/v3/prices_for_dates');
    assert.equal(u.searchParams.get('departure_at'), '2027-03');
    assert.equal(u.searchParams.get('one_way'), 'true');
    assert.equal(u.searchParams.get('limit'), '1000');
    assert.equal(u.searchParams.has('return_at'), false);
    assert.equal(u.searchParams.has('token'), false);
    assert.equal(calls[0].headers['X-Access-Token'], 'tp-test');
    assert.equal(r.available, true);
    assert.deepEqual(r.days.map((d) => [d.date, d.price, d.airline, d.band]), [
      ['2027-03-04', 280, 'TP', 'low'],
      ['2027-03-09', 450, 'DL', 'typical'],
      ['2027-03-20', 520, 'UA', 'high'],
    ]);
    assert.ok(r.days.every((d) => d.source === 'aviasales' && /^\d{4}-\d{2}-\d{2}$/.test(d.checkedAt)));
    assert.match(r.label, /^Cached prices, checked \d{4}-\d{2}-\d{2}/);
    assert.match(r.label, /Not live quotes/);
    assert.doesNotMatch(JSON.stringify(r), /tp-test/);
    // Cached for the month: a second open makes no call.
    await fetchFareCalendar({ originIata: 'JFK', destIata: 'FCO', month: '2027-03' });
    assert.equal(calls.length, 1);
  } finally { restore(); }
});

test('a failed lookup is labelled and not cached', async () => {
  process.env.TRAVELPAYOUTS_TOKEN = 'tp-test';
  let n = 0;
  globalThis.fetch = async () => { n++; return { ok: false, status: 500, json: async () => ({}) }; };
  try {
    const r = await fetchFareCalendar({ originIata: 'JFK', destIata: 'FCO', month: '2027-03' });
    assert.equal(r.available, false);
    assert.equal(r.reason, 'lookup-failed');
    assert.deepEqual(r.days, []);
    await fetchFareCalendar({ originIata: 'JFK', destIata: 'FCO', month: '2027-03' });
    assert.equal(n, 2);
  } finally { restore(); }
});

test('empty cache → "no cached fares", nothing invented', async () => {
  process.env.TRAVELPAYOUTS_TOKEN = 'tp-test';
  globalThis.fetch = async () => okJson({ success: true, data: [] });
  try {
    const r = await fetchFareCalendar({ originIata: 'JFK', destIata: 'FCO', month: '2027-03' });
    assert.equal(r.reason, 'no-cached-fare');
    assert.match(r.label, /No cached fares for JFK → FCO/);
  } finally { restore(); }
});

test('Ignav: only an already-cached one-way search shows, per traveler, never a new Ignav call', async () => {
  process.env.IGNAV_API_KEY = 'ig-test';
  delete process.env.TRAVELPAYOUTS_TOKEN;
  const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return okJson(ONEWAY_SAMPLE); };
  try {
    // A traveler searched Jan 15 for 2 people (cheapest itinerary $380 party total).
    await searchIgnavFares({ tripType: 'oneway', origin: 'JFK', destination: 'LHR', departDate: '2027-01-15', travelers: 2, cabin: 'economy' });
    // A business search on another day must not colour the calendar.
    await searchIgnavFares({ tripType: 'oneway', origin: 'JFK', destination: 'LHR', departDate: '2027-01-20', travelers: 1, cabin: 'business' });
    assert.equal(urls.length, 2);
    assert.deepEqual(cachedIgnavOneWayDays('JFK', 'LHR', '2027-01').map((d) => d.date), ['2027-01-15']);
    const r = await fetchFareCalendar({ originIata: 'JFK', destIata: 'LHR', month: '2027-01' });
    assert.equal(urls.length, 2, 'the calendar never starts an Ignav search');
    assert.equal(r.available, true);
    assert.deepEqual(r.days.map((d) => [d.date, d.price, d.source, d.checkedAt]), [['2027-01-15', 190, 'ignav', '2026-11-15T18:00:00Z']]);
    assert.equal(r.days[0].band, undefined, 'one price is not a ranking');
    assert.match(r.label, /Ignav fares searched on this site/);
    assert.deepEqual(cachedIgnavOneWayDays('JFK', 'LHR', '2027-02'), []);
    assert.deepEqual(cachedIgnavOneWayDays('LHR', 'JFK', '2027-01'), []);
  } finally { restore(); }
});

test('label names the source and the check date', () => {
  assert.match(fareCalendarLabel('2026-12-21', false), /checked 2026-12-21.*Aviasales.*last 48 hours/);
  assert.doesNotMatch(fareCalendarLabel('2026-12-21', false), /Ignav/);
});

test('grid helpers: Monday-first cells, month shifting across years', () => {
  const cells = monthCells('2027-03'); // Mar 1 2027 is a Monday
  assert.equal(cells[0], '2027-03-01');
  assert.equal(cells.length, 31);
  const feb = monthCells('2026-02'); // Feb 1 2026 is a Sunday → 6 blanks
  assert.equal(feb.filter((c) => c === null).length, 6);
  assert.equal(feb.length, 6 + 28);
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});

test('wiring: route resolves codes server-side; the flight date fields open the calendar and a pick fills the field (Dec 25 2026)', () => {
  const route = readFileSync(new URL('../app/api/fare-calendar/route.ts', import.meta.url), 'utf8');
  assert.match(route, /resolveAirportCode/);
  assert.match(route, /fetchFareCalendar/);
  assert.doesNotMatch(route, /X-Access-Token|IGNAV_API_KEY/);
  const w = readFileSync(new URL('../components/SearchWidget.tsx', import.meta.url), 'utf8');
  assert.match(w, /tab === 'flights' && tripType !== 'multicity' && fareCal\.open && \(\s*<FareCalendar/);
  assert.match(w, /onOpen=\{\(via\) => openFareCal\('out', via\)\}/, 'Depart field opens the calendar');
  assert.match(w, /onOpen=\{\(via\) => openFareCal\('back', via\)\}/, 'Return field opens the calendar');
  assert.match(w, /setDepart\(date\);/);
  assert.match(w, /setFareCal\(\{ open: true, leg: 'back'/, 'round trip advances to the return date');
  assert.doesNotMatch(w, /Price calendar: cheapest days/, 'no separate hidden link any more');
  const c = readFileSync(new URL('../components/FareCalendar.tsx', import.meta.url), 'utf8');
  assert.match(c, /No cached price/);
  assert.match(c, /\/api\/fare-calendar\?/);
  assert.doesNotMatch(c, /TRAVELPAYOUTS|IGNAV_API_KEY/);
});
