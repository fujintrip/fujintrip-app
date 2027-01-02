// P0 correctness review (Jan 2 2027). One test group per item:
//   1. LetsFG wrong leg (a NY–Lisbon plan showed and booked ATH→JFK)
//   2. cached offers: honest label with date and time; no stale "Book it now"
//   3. Kiwitaxi / Welcome Pickups: name, aria-label, title and href agree
//   4. Tram 28 and Park Güell are never "free to enter"
//   5. LetsFG lookup capped at 10 seconds, never blocks the list
//   6. flights footers and per-fare badges use the same live/cached word
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  letsfgItineraryOnRoute,
  searchLetsfgFares,
  clearLetsfgCache,
  letsfgSourceTag,
  LETSFG_BUDGET_MS,
} from '../lib/letsfg.ts';
import { sameAirportArea } from '../lib/airportArea.ts';
import { flightsForTrip, flightsFitTrip } from '../lib/flightFit.ts';
import { resolveOption } from '../lib/choices.ts';
import { chosenBookLink, namedTransferProvider, isFreeSight, fareLinkStale } from '../lib/planBookings.ts';
import { sourceLine, priceTag } from '../lib/priceLabel.ts';
import { checkedAtLabel } from '../lib/checkedLabel.ts';
import { needsRecheck, matchRecheckedFare, recheckedPick, recheckRequest } from '../lib/fareRecheck.ts';
import { isKnownPaidSight } from '../lib/paidSights.ts';
import { freeNote } from '../lib/planAssembly.ts';
import { sanitizeChosen, sanitizeActivity } from '../lib/tripPlan.ts';
import { fareWord, fareFooter, fareSourceTag } from '../lib/fareFreshness.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// ---------- 1. wrong leg ----------

const leg = (from, to, dep) => ({ airline: 'X', price: 1, currency: 'USD', stops: 0, duration: '', segments: [{ from, to, departIso: dep }] });
const it = (legs, price = 500) => ({ letsfgId: 'x', price, currency: 'USD', bookingUrl: 'https://letsfg.co/book/x', legs });
const NY_LIS = { origin: 'JFK', destination: 'LIS', departDate: '2027-05-11', returnDate: '2027-05-18', tripType: 'roundtrip' };

test('P0-1: an ATH → JFK offer never passes for a JFK → LIS search', () => {
  assert.equal(letsfgItineraryOnRoute(it([leg('ATH', 'JFK', '2027-05-11T10:00:00'), leg('JFK', 'ATH', '2027-05-18T10:00:00')]), NY_LIS), false);
  assert.equal(letsfgItineraryOnRoute(it([leg('JFK', 'LIS', '2027-05-11T19:00:00'), leg('LIS', 'JFK', '2027-05-18T11:00:00')]), NY_LIS), true);
});

test('P0-1: the same city area counts (EWR for New York), other dates do not', () => {
  assert.ok(sameAirportArea('EWR', 'JFK'));
  assert.ok(!sameAirportArea('ATH', 'JFK'));
  assert.equal(letsfgItineraryOnRoute(it([leg('EWR', 'LIS', '2027-05-11T19:00:00'), leg('LIS', 'EWR', '2027-05-18T11:00:00')]), NY_LIS), true);
  assert.equal(letsfgItineraryOnRoute(it([leg('JFK', 'LIS', '2027-05-12T19:00:00'), leg('LIS', 'JFK', '2027-05-18T11:00:00')]), NY_LIS), false, 'wrong outbound date');
  assert.equal(letsfgItineraryOnRoute(it([leg('JFK', 'LIS', '2027-05-11T19:00:00')]), NY_LIS), false, 'a round trip needs the way home');
  assert.equal(letsfgItineraryOnRoute(it([leg('JFK', 'LIS', '2027-05-11T19:00:00'), leg('LIS', 'JFK', '2027-05-18T11:00:00')]), { ...NY_LIS, tripType: 'oneway', returnDate: null }), false, 'a one-way search takes one leg');
});

const seg = (from, to, dep) => ({ airline: 'TP', airline_name: 'TAP', flight_no: 'TP1', origin: from, destination: to, departure: dep, arrival: dep, duration_seconds: 25200, cabin_class: 'economy' });
const raw = (id, out, back) => ({ id, price: 600, currency: 'USD', outbound: { segments: [out], stopovers: 0 }, inbound: { segments: [back], stopovers: 0 }, booking_url: `https://letsfg.co/book/${id}` });

test('P0-1: the search drops off-route offers, and says so when none are left', async () => {
  const key = process.env.LETSFG_API_KEY;
  const realFetch = globalThis.fetch;
  process.env.LETSFG_API_KEY = 'test-key';
  const input = { tripType: 'roundtrip', origin: 'JFK', destination: 'LIS', departDate: '2027-05-11', returnDate: '2027-05-18', travelers: 1 };
  try {
    clearLetsfgCache();
    globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('/search/async') ? { search_id: 's1', status: 'pending' } : { status: 'complete', offers: [raw('ath', seg('ATH', 'JFK', '2027-05-11T10:00:00'), seg('JFK', 'ATH', '2027-05-18T10:00:00')), raw('lis', seg('JFK', 'LIS', '2027-05-11T19:00:00'), seg('LIS', 'JFK', '2027-05-18T11:00:00'))] }) });
    const mixed = await searchLetsfgFares(input, { pollIntervalMs: 1, maxPolls: 3 });
    assert.equal(mixed.live, true);
    assert.deepEqual(mixed.itineraries.map((i) => i.letsfgId), ['lis'], 'only the JFK → LIS offer is kept');

    clearLetsfgCache();
    globalThis.fetch = async (url) => ({ ok: true, status: 200, json: async () => (String(url).includes('/search/async') ? { search_id: 's2', status: 'pending' } : { status: 'complete', offers: [raw('ath', seg('ATH', 'JFK', '2027-05-11T10:00:00'), seg('JFK', 'ATH', '2027-05-18T10:00:00'))] }) });
    const none = await searchLetsfgFares(input, { pollIntervalMs: 1, maxPolls: 3 });
    assert.equal(none.live, false);
    assert.equal(none.reason, 'off_route');
    assert.equal(none.itineraries.length, 0);
  } finally {
    globalThis.fetch = realFetch;
    if (key === undefined) delete process.env.LETSFG_API_KEY;
    else process.env.LETSFG_API_KEY = key;
    clearLetsfgCache();
  }
});

const plan = { origin: 'New York', startDate: '2027-05-11', endDate: '2027-05-18', stops: [{ city: 'Lisbon' }] };
const athens = { kind: 'flights', from: 'Athens', to: 'New York', departDate: '2027-05-11', returnDate: '2027-05-18', adults: 1, source: 'LetsFG (live)', live: true, bookUrl: '', checkedAt: new Date().toISOString(), offers: [{ id: 'f1', airline: 'Delta', price: 700, currency: 'USD', stops: 0, duration: '10h', bookUrl: 'https://letsfg.co/book/ath' }] };

test('P0-1: the planner never prices or books a Lisbon plan from an Athens fare', () => {
  assert.equal(flightsFitTrip(athens, plan), false);
  assert.equal(flightsForTrip(athens, plan), null);
  const r = resolveOption({ label: 'Delta nonstop', detail: '', ref: 'f1' }, flightsForTrip(athens, plan), {});
  assert.equal(r.usd, null, 'no price from the wrong leg');
  assert.equal(r.flight, null, 'no booking link from the wrong leg');
  const right = { ...athens, from: 'New York', to: 'Lisbon' };
  assert.equal(flightsForTrip(right, plan), right);
  assert.equal(flightsForTrip({ ...right, departDate: '2027-05-12' }, plan), null, 'other dates do not fit');
  assert.ok(flightsForTrip({ ...right, from: 'Newark', originIata: 'EWR' }, { ...plan, airports: { from: 'JFK', to: 'LIS' } }), 'EWR counts for a JFK plan');
});

test('P0-1: every place that prices flight cards checks the leg first', () => {
  assert.match(src('components/planner/ChoiceFlow.tsx'), /flightsForTrip\(flightsAny, trip\)/);
  assert.match(src('app/api/planner/route.ts'), /resolveOption\(option, flightsForTrip\(found\.flights, plan\)/);
});

// ---------- 2. cached offers ----------

const NOW = Date.parse('2027-01-02T15:00:00Z');
const pick = (over = {}) => ({ step: 'flights', label: 'TAP nonstop · 7:05 PM', usd: 612, priceKind: 'live', source: 'LetsFG', checkedAt: '2026-12-27T20:00:00Z', bookUrl: 'https://letsfg.co/book/abc', city: 'Lisbon', place: null, own: false, ...over });

test('P0-2: a cached price says the date and the time it was checked', () => {
  const p = pick();
  assert.equal(priceTag(p, NOW), 'Cached');
  const line = sourceLine(p, NOW);
  assert.match(line, /^Cached price from LetsFG, checked Dec 27, 2026, \d{1,2}:\d{2} [AP]M\. It may have changed$/);
  assert.match(checkedAtLabel('2027-01-02T14:30:00Z', new Date(NOW)), /^checked today \d{1,2}:\d{2} [AP]M$/);
  assert.equal(checkedAtLabel(null), '');
});

test('P0-2: a stale exact fare is never "Book it now"; a fresh one still is', () => {
  const trip = { origin: 'New York', startDate: '2027-05-11', endDate: '2027-05-18', adults: 1, children: 0, childAges: [], stops: [{ city: 'Lisbon', nights: 7 }] };
  const cfg = { travelpayoutsMarker: '12345' };
  const stale = chosenBookLink({ step: 'flights', label: 'TAP', liveUrl: 'https://letsfg.co/book/abc', checkedAt: new Date(Date.now() - 2 * 3_600_000).toISOString() }, trip, cfg);
  assert.ok(!stale?.exact, 'two hours old: a flight search, not the old fare');
  assert.ok(!stale || !stale.url.includes('letsfg.co/book/abc'));
  const fresh = chosenBookLink({ step: 'flights', label: 'TAP', liveUrl: 'https://letsfg.co/book/abc', checkedAt: new Date().toISOString() }, trip, cfg);
  assert.equal(fresh?.exact, true);
  assert.equal(fresh?.url, 'https://letsfg.co/book/abc');
  assert.equal(fareLinkStale(null), true, 'no check time: not bookable as that fare');
  assert.equal(fareLinkStale(undefined), false, 'a caller that does not know the time keeps the old rule');
});

test('P0-2: "Check price again" matches the same flight and updates the pick, or says it is gone', () => {
  assert.equal(needsRecheck(pick(), NOW), true);
  assert.equal(needsRecheck(pick({ checkedAt: new Date(NOW - 60_000).toISOString() }), NOW), false, 'a live price needs no recheck');
  assert.equal(needsRecheck(pick({ priceKind: 'estimate', bookUrl: null }), NOW), false);
  const fare = (airline, departTime, price, id) => ({ letsfgId: id, price, currency: 'USD', bookingUrl: `https://letsfg.co/book/${id}`, legs: [{ airline, departTime, price, currency: 'USD', stops: 0, duration: '' }] });
  const found = matchRecheckedFare(pick(), [fare('Delta', '7:05 PM', 400, 'd'), fare('TAP', '9:00 AM', 500, 't1'), fare('TAP', '7:05 PM', 650, 't2'), fare('TAP', '7:05 PM', 640, 't3')]);
  assert.equal(found?.letsfgId, 't3', 'same airline and time, cheapest');
  const next = recheckedPick(pick(), found, '2027-01-02T15:00:00Z');
  assert.equal(next.usd, 640);
  assert.equal(next.bookUrl, 'https://letsfg.co/book/t3');
  assert.equal(next.checkedAt, '2027-01-02T15:00:00Z');
  assert.equal(recheckedPick(pick(), matchRecheckedFare(pick(), [fare('Delta', '7:05 PM', 400, 'd')]), 'x'), null, 'gone when the flight is no longer offered');
  assert.deepEqual(recheckRequest({ origin: 'New York', startDate: '2027-05-11', endDate: '2027-05-18', adults: 2, childAges: [1, 8], stops: [{ city: 'Lisbon' }], airports: { from: 'JFK', to: 'LIS' } }), { tripType: 'roundtrip', origin: 'New York', destination: 'Lisbon', originIata: 'JFK', destinationIata: 'LIS', depart: '2027-05-11', return: '2027-05-18', travelers: 3 });
});

test('P0-2: the chosen line shows the recheck button, wired to one search', () => {
  const flow = src('components/planner/ChoiceFlow.tsx');
  assert.ok(flow.includes('Check price again') && flow.includes('needsRecheck(item)'));
  assert.ok(flow.includes('This fare is no longer offered'));
  assert.ok(flow.includes('checkedAt: item.checkedAt'), 'the chosen line passes the check time to the book link');
  const planner = src('components/planner/Planner.tsx');
  assert.ok(planner.includes("fetch('/api/letsfg-fares'") && planner.includes('onRecheck={recheck}'));
});

// ---------- 3. transfer provider ----------

test('P0-3: a pick named Kiwitaxi opens Kiwitaxi, never Welcome Pickups', () => {
  const cfg = { travelpayoutsMarker: '821524', travelpayoutsPrograms: { welcomepickups: '8919' } };
  const trip = { origin: 'New York', startDate: '2027-05-11', endDate: '2027-05-18', adults: 1, children: 0, childAges: [], stops: [{ city: 'Lisbon', nights: 7 }] };
  for (const [label, id, host] of [
    ['Kiwitaxi private transfer to your hotel', 'kiwitaxi', 'kiwitaxi.tp.st'],
    ['GetTransfer: drivers send offers', 'gettransfer', 'gettransfer.tp.st'],
    ['Welcome Pickups meet and greet', 'welcomepickups', 'tp.media'],
  ]) {
    assert.equal(namedTransferProvider(label), id);
    const l = chosenBookLink({ step: 'arrival', label, city: 'Lisbon' }, trip, cfg);
    assert.equal(l.source, id, label);
    assert.ok(new URL(l.url).host === host, `${label} → ${l.url}`);
    const name = l.provider.toLowerCase().replace(/\s/g, '');
    assert.ok(label.toLowerCase().replace(/\s/g, '').includes(name), `the visible name and the provider agree: ${l.provider}`);
    // What BookButton renders: aria-label and title carry the provider and the label, href the same provider.
    const aria = `Book it now on ${l.provider}: ${label}. ${l.label}`;
    assert.ok(aria.includes(l.provider) && !/(kiwitaxi|welcome pickups|gettransfer)/i.test(aria.replaceAll(l.provider, '').replace(label, '')), aria);
  }
  assert.equal(chosenBookLink({ step: 'arrival', label: 'Welcome Pickups meet and greet', city: 'Lisbon' }, trip, {}), null, 'a named provider that is not tracked gives no link, never another provider');
  const plain = chosenBookLink({ step: 'arrival', label: 'Private transfer', city: 'Lisbon' }, trip, cfg);
  assert.equal(plain.source, 'welcomepickups', 'an unnamed transfer keeps the default');
});

test('P0-3: the book button takes name, aria-label, title and href from one link', () => {
  const flow = src('components/planner/ChoiceFlow.tsx');
  assert.ok(flow.includes('href={link.url}') && flow.includes('aria-label={`${main} on ${link.provider}') && flow.includes('on ${link.provider} · you book and pay there'));
});

// ---------- 4. free-entry claims ----------

test('P0-4: Park Güell and Tram 28 are never free to visit', () => {
  for (const t of ['Park Güell', 'Park Guell and Gràcia', 'Tram 28 through Alfama', 'Ride tram 28', 'Eléctrico 28', 'Sagrada Família', 'Boboli Gardens', 'Kew Gardens', 'Pena Palace gardens']) {
    assert.ok(isKnownPaidSight(t), t);
    assert.equal(isFreeSight(t, 0), false, `${t} at $0 is still not free`);
    assert.deepEqual(freeNote({ step: 'activities', label: t, place: null, usd: 0, priceKind: 'estimate' }), {}, `${t}: no "Free to visit" note`);
  }
  for (const t of ['Retiro Park', 'Miradouro da Senhora do Monte', 'Praça do Comércio']) assert.equal(isFreeSight(t, null), true, t);
});

test('P0-4: a $0 estimate for a ticketed sight becomes no price, everywhere it enters', () => {
  const r = resolveOption({ label: 'Park Güell', detail: '', estUsd: 0 }, null, {});
  assert.equal(r.usd, null);
  assert.equal(r.priceKind, 'none');
  assert.equal(resolveOption({ label: 'Retiro Park', detail: '', estUsd: 0 }, null, {}).usd, 0, 'a real free park stays free');
  const [c] = sanitizeChosen([{ step: 'activities', label: 'Tram 28', usd: 0, priceKind: 'estimate' }]);
  assert.equal(c.usd, null);
  assert.equal(c.priceKind, 'none');
  assert.equal(sanitizeActivity({ title: 'Park Güell', estCostUsd: 0 }).estCostUsd, null);
  assert.equal(sanitizeActivity({ title: 'Retiro Park', estCostUsd: 0 }).estCostUsd, 0);
  assert.match(src('lib/plannerAgent.ts'), /Park Güell, Tram 28 and Sintra's palaces charge/);
});

// ---------- 5. 10-second cap ----------

test('P0-5: LetsFG stops at its budget, returns a fallback, and resumes without a new search', async () => {
  assert.equal(LETSFG_BUDGET_MS, 10_000);
  const key = process.env.LETSFG_API_KEY;
  const realFetch = globalThis.fetch;
  process.env.LETSFG_API_KEY = 'test-key';
  let starts = 0;
  let polls = 0;
  const input = { tripType: 'roundtrip', origin: 'JFK', destination: 'LIS', departDate: '2027-05-11', returnDate: '2027-05-18', travelers: 1 };
  try {
    clearLetsfgCache();
    globalThis.fetch = async (url) => {
      if (String(url).includes('/search/async')) {
        starts++;
        return { ok: true, status: 200, json: async () => ({ search_id: 'slow', status: 'pending' }) };
      }
      polls++;
      return { ok: true, status: 200, json: async () => ({ status: 'pending', offers: [] }) };
    };
    const t0 = Date.now();
    const first = await searchLetsfgFares(input, { pollIntervalMs: 20, maxPolls: 1000, budgetMs: 150 });
    assert.ok(Date.now() - t0 < 1500, 'returns at the budget');
    assert.equal(first.live, false);
    assert.equal(first.reason, 'timeout');
    assert.equal(starts, 1);
    globalThis.fetch = async (url) => {
      if (String(url).includes('/search/async')) {
        starts++;
        return { ok: true, status: 200, json: async () => ({ search_id: 'again', status: 'pending' }) };
      }
      return { ok: true, status: 200, json: async () => ({ status: 'complete', offers: [raw('lis', seg('JFK', 'LIS', '2027-05-11T19:00:00'), seg('LIS', 'JFK', '2027-05-18T11:00:00'))] }) };
    };
    const next = await searchLetsfgFares(input, { pollIntervalMs: 1, maxPolls: 5, budgetMs: 2000 });
    assert.equal(next.live, true);
    assert.equal(starts, 1, 'the second call resumed the first search');
  } finally {
    globalThis.fetch = realFetch;
    if (key === undefined) delete process.env.LETSFG_API_KEY;
    else process.env.LETSFG_API_KEY = key;
    clearLetsfgCache();
  }
});

test('P0-5: the flights list loads LetsFG in its own request, so it never blocks the other fares', () => {
  const results = src('components/SearchResults.tsx');
  assert.ok(results.includes("'/api/letsfg-fares'"), 'a separate request');
  assert.ok(!src('lib/plannerAgent.ts').includes('maxPolls: 9'), 'the planner keeps the 10s budget');
});

// ---------- 6. live wording agrees ----------

test('P0-6: tags, labels and footers use one word from one timestamp', () => {
  const at = '2027-01-02T14:50:00Z';
  const t = Date.parse(at);
  assert.equal(fareWord(at, t + 60_000), 'live');
  assert.equal(fareWord(at, t + 31 * 60_000), 'cached');
  assert.equal(fareWord(null), null);
  assert.match(fareFooter('LetsFG', at, 'booking opens on letsfg.co.', t + 60_000), /^Live fares from LetsFG, checked .+\. Prices can change; booking opens on letsfg\.co\.$/);
  assert.match(fareFooter('LetsFG', at, 'booking opens on letsfg.co.', t + 5 * 3_600_000), /^Cached fares from LetsFG, checked .+\. They may have changed; /);
  assert.match(letsfgSourceTag(at, t + 5 * 3_600_000), /^LetsFG · cached, checked /);
  assert.equal(fareSourceTag('Ignav', null), 'Ignav fare');
});

test('P0-6: the flights page never says "live" or "just now" without the fare age behind it', () => {
  const results = src('components/SearchResults.tsx');
  assert.ok(!results.includes('Live fares from LetsFG — prices are live'));
  assert.ok(!results.includes('Live fares from Ignav — prices are approximate'));
  assert.ok(results.includes("fareFooter('LetsFG', letsfg.data.observedAt") && results.includes("fareFooter('Ignav', ignav.data.observedAt"));
  const landing = src('components/CategoryLanding.tsx');
  assert.ok(!landing.includes('Live right now') && landing.includes('fareWord(s.observedAt)'));
  assert.ok(!src('lib/categoryLanding.ts').includes('checked just now'));
  assert.ok(src('components/SearchWidget.tsx').includes("tab === 'flights' ? 'Fares are labelled live or cached"), 'no "planning estimates" line over live fares');
});
