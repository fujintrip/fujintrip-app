// Owner batch, Dec 18, 2026: step-by-step planner with visual choice
// cards, change-an-earlier-choice without restarting, a running all-in
// total, reconciled tiers, Tripadvisor Terra with a hard entity cap,
// a PDF with the traveler's choices, photos and an all-in total, the
// shared trip page with Book it + download, an honest library, and no
// setup text, phantom counts or endless spinners for travelers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nightsBetween, parseOfferedOptions, chosenNote, runSearchFlights, SYSTEM_PROMPT, TOOLS } from '../lib/plannerAgent.ts';
import { chosenTotal, reconcileTiers, sanitizeChosen, sanitizeTrip, tripNights } from '../lib/tripPlan.ts';
import { resolveOption } from '../lib/choices.ts';
import { chosenBookLink, planBookings } from '../lib/planBookings.ts';
import { linkCarriesTracking } from '../lib/bookLinks.ts';
import { priceLadder } from '../lib/priceLadder.ts';
import { placeCard } from '../lib/placeCards.ts';
import { __resetTripadvisor, tripadvisorPaidCap, tripadvisorPlace, tripadvisorUsage } from '../lib/tripadvisor.ts';
import { jpegInfo, PdfDoc } from '../lib/pdf.ts';
import { downloadAccess, planToPdf } from '../lib/planDownload.ts';
import { fetchJpeg, pdfPhotos } from '../lib/pdfPhotos.ts';
import { publicReason } from '../lib/publicReason.ts';
import { letsfgEmptyMessage } from '../lib/letsfg.ts';
import { hotelbedsEmptyMessage } from '../lib/hotelbeds.ts';
import { isClerkConfigured, clerkUsableOnHost } from '../lib/auth.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const LIVE_CONFIG = {
  expediaId: '1100l6ANw6',
  expediaCreativeRef: '1100l68075',
  travelpayoutsMarker: '821524',
  travelpayoutsPrograms: { airalo: '8310', welcomepickups: '8919' },
  slots: { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/Agb55R' },
};

const lisbon = () =>
  sanitizeTrip({
    title: '4 days in Lisbon',
    summary: 'Food and viewpoints.',
    origin: 'Boston',
    startDate: '2027-03-10',
    endDate: '2027-03-14',
    adults: 2,
    children: 0,
    budget: 'mid',
    pace: 'moderate',
    stops: [{ city: 'Lisbon', country: 'Portugal', nights: 4, lat: 38.72, lng: -9.14, stayArea: 'Alfama' }],
    days: [1, 2, 3, 4, 5].map((n) => ({ date: null, city: 'Lisbon', title: `Day ${n}`, summary: '', activities: [] })),
    tiers: [
      { name: 'Cheapest', totalUsd: 1500, flightsUsd: 900, staysUsd: 800, note: 'hostel' },
      { name: 'Best value', totalUsd: 1400, note: '3-star in Alfama' },
      { name: 'Premium', totalUsd: 4200, note: '5-star' },
    ],
    tips: [],
    food: [],
  });

// ---- choice cards: data from the model, prices from sources -----------------
test('offer_options carries card fields; ratings never come from the model; refs only for live offers', () => {
  const o = parseOfferedOptions({
    question: 'Where to stay?',
    step: 'stay',
    options: [
      { label: 'Memmo Alfama', detail: 'rooftop pool', kind: 'stay', place: 'Memmo Alfama Hotel', city: 'Lisbon', est_usd: 1120, tier: 'best', facts: ['5 min to Sé', '4.7 stars on Google', '1,200 reviews', 'Free cancellation'] },
      { label: 'TAP nonstop', detail: '', kind: 'flight', offer_ref: 'f2', est_usd: 900 },
      { label: 'Bad', detail: '', offer_ref: 'javascript:1', kind: 'rocket' },
    ],
  });
  assert.deepEqual(o.options[0], { label: 'Memmo Alfama', detail: 'rooftop pool', kind: 'stay', place: 'Memmo Alfama Hotel', city: 'Lisbon', estUsd: 1120, tier: 'best', facts: ['5 min to Sé', 'Free cancellation'] });
  assert.deepEqual(o.options[1], { label: 'TAP nonstop', detail: '', kind: 'flight', ref: 'f2' }, 'a live ref never carries an estimate');
  assert.deepEqual(o.options[2], { label: 'Bad', detail: '' });
  const schema = TOOLS.find((t) => t.name === 'offer_options').input_schema.properties.options.items.properties;
  for (const k of ['kind', 'place', 'city', 'offer_ref', 'est_usd', 'tier', 'facts']) assert.ok(schema[k], k);
  for (const s of ['offer_ref', 'Never a rating', 'Each card already has Choose and its own booking button', 'never restart the flow']) assert.ok(SYSTEM_PROMPT.includes(s), s);
});

test('live offers get ids the cards point at; hotel nights × nightly = total', async () => {
  const prev = { ...process.env };
  for (const k of ['LETSFG_API_KEY', 'IGNAV_API_KEY', 'DUFFEL_API_KEY']) delete process.env[k];
  try {
    const r = await runSearchFlights({ origin_city: 'Boston', destination_city: 'Lisbon', depart_date: '2099-03-10', adults: 2 });
    assert.deepEqual(r.offers, [], 'no source, no offers — never invented');
  } finally {
    process.env = prev;
  }
  assert.equal(nightsBetween('2027-03-10', '2027-03-14'), 4);
  assert.equal(nightsBetween('2027-03-10', '2027-03-10'), 1);
  assert.match(src('../lib/plannerAgent.ts'), /nightly: Math\.round\(h\.price \/ nightsBetween\(checkin, checkout\)\)/);
  assert.match(src('../lib/plannerAgent.ts'), /offers: r\.offers\.map\(\(o, i\) => \(\{ \.\.\.o, id: `f\$\{i \+ 1\}` \}\)\)/);
});

test('resolveOption: live fare by id, sandbox hotel rates never price a card, else the labelled estimate', () => {
  const flights = { kind: 'flights', live: true, source: 'LetsFG live fares', checkedAt: '2026-12-18T10:00:00Z', offers: [{ id: 'f1', airline: 'TAP', price: 612, currency: 'USD', stops: 0, duration: '6h 40m', bookUrl: 'https://letsfg.co/b/1' }] };
  const sandbox = { Lisbon: { kind: 'stays', city: 'Lisbon', live: false, source: 'LiteAPI SANDBOX', stays: [{ id: 'h1', name: 'Test', total: 99, nightly: 25, currency: 'USD' }] } };
  const live = resolveOption({ label: 'TAP', detail: '', ref: 'f1' }, flights, {});
  assert.equal(live.usd, 612);
  assert.equal(live.priceKind, 'live');
  assert.equal(live.source, 'LetsFG live fares');
  const test1 = resolveOption({ label: 'Test', detail: '', ref: 'h1', city: 'Lisbon' }, null, sandbox);
  assert.equal(test1.usd, null, 'sandbox price never shown as a choice price');
  assert.equal(test1.priceKind, 'none');
  const est = resolveOption({ label: 'Alfama', detail: '', estUsd: 800 }, null, {});
  assert.deepEqual([est.usd, est.priceKind, est.source], [800, 'estimate', 'Fujin AI estimate']);
  const gbp = resolveOption({ label: 'x', detail: '', ref: 'f1' }, { ...flights, offers: [{ ...flights.offers[0], currency: 'GBP' }] }, {});
  assert.equal(gbp.usd, null, 'never a non-USD amount shown as dollars');
});

// ---- running total, tiers, change an earlier choice ------------------------------
test('choices: sanitized, one per step (several activities, a stay per stop), live and estimate kept apart in the all-in total', () => {
  const chosen = sanitizeChosen([
    { step: 'flights', label: 'TAP nonstop', usd: 612, priceKind: 'live', source: 'LetsFG live fares', bookUrl: 'https://letsfg.co/b/1' },
    { step: 'stay', label: 'Alfama 3-star', usd: 800, priceKind: 'estimate', bookUrl: 'http://not-https.example' },
    { step: 'stay', label: 'duplicate step', usd: 1, priceKind: 'estimate' },
    { step: 'arrival', label: 'Own arrangement', own: true, usd: 50, priceKind: 'estimate' },
    { step: 'food', label: 'Food tour', priceKind: 'live' },
    { step: '', label: 'x' },
  ]);
  assert.deepEqual(chosen.map((c) => c.step), ['flights', 'stay', 'arrival', 'food']);
  assert.equal(chosen[1].bookUrl, null, 'only https links');
  assert.equal(chosen[3].priceKind, 'none', 'no price → no price kind');
  assert.deepEqual(chosenTotal(chosen), { totalUsd: 1412, liveUsd: 612, estimateUsd: 800, unpriced: 1 });
  const note = chosenNote(chosen);
  assert.match(note, /flights: TAP nonstop \(\$612 live, LetsFG live fares\)/);
  assert.match(note, /arrival: arranging their own/);
  assert.ok(!note.includes('https://'), 'links stay out of the model context');
  const trip = sanitizeTrip({ ...lisbon(), chosen });
  assert.equal(trip.chosen.length, 4, 'picks ride along with the saved plan');
});

test('tiers reconcile: never below their own flights + stays, always Cheapest ≤ Best value ≤ Premium', () => {
  const t = lisbon().tiers;
  assert.equal(t[0].name, 'Cheapest');
  assert.equal(t[0].totalUsd, 1400, 'the cheaper total ranks first');
  assert.equal(t[1].name, 'Best value');
  assert.equal(t[1].totalUsd, 1700, 'raised to its own flights + stays (900 + 800)');
  assert.match(t[1].note, /hostel.*raised to cover its own flights \+ stays/);
  assert.equal(t[2].totalUsd, 4200);
  assert.deepEqual(reconcileTiers([{ name: 'Cheapest', totalUsd: null, note: '' }]), [{ name: 'Cheapest', totalUsd: null, note: '' }]);
  const ladder = priceLadder({ tiers: t, adults: 2, children: 0 }, 1500);
  assert.deepEqual(ladder.map((l) => l.belowLive), [true, false, false], 'a tier below today’s live prices is flagged');
  assert.match(src('../components/planner/TripCard.tsx'), /Below today&apos;s live flight \+ hotel prices/);
  assert.equal(tripNights(lisbon()), 4, '5 days = 4 nights, everywhere');
});

test('every pick books through a tracked link: the live fare, the named place, else the step', () => {
  const trip = lisbon();
  const fare = chosenBookLink({ step: 'flights', liveUrl: 'https://letsfg.co/b/1' }, trip, LIVE_CONFIG);
  assert.deepEqual([fare.source, fare.url], ['letsfg', 'https://letsfg.co/b/1']);
  const tour = chosenBookLink({ step: 'activities', place: 'Belém Tower tour', city: 'Lisbon' }, trip, LIVE_CONFIG);
  assert.equal(tour.url, 'https://www.viator.com/searchResults/all?text=Bel%C3%A9m+Tower+tour+Lisbon&pid=P00333805&medium=link');
  const hotel = chosenBookLink({ step: 'stay', place: 'Memmo Alfama Hotel', city: 'Lisbon' }, trip, LIVE_CONFIG);
  assert.match(hotel.url, /^https:\/\/www\.expedia\.com\/affiliate\?siteid=1&landingPage=.*Memmo%2BAlfama%2BHotel%252C%2BLisbon.*startDate%3D2027-03-10.*&camref=1100l6ANw6/);
  const transfer = chosenBookLink({ step: 'arrival', city: 'Lisbon' }, trip, LIVE_CONFIG);
  assert.match(transfer.url, /^https:\/\/tp\.media\/r\?marker=821524&p=8919/);
  for (const l of [fare, tour, hotel, transfer]) assert.ok(l.source === 'letsfg' || linkCarriesTracking(l.source, LIVE_CONFIG), l.label);
  assert.equal(chosenBookLink({ step: 'stay', place: 'Memmo', city: 'Lisbon' }, trip, {})?.source, 'bookingcj', 'Dec 31, 2026: with no other hotel partner set, the tracked Booking.com CJ link, never a plain one');
  assert.equal(chosenBookLink({ step: 'plan' }, trip, LIVE_CONFIG), null);
  assert.ok(!planBookings(trip, {}).missing.some((m) => /connected/.test(m.reason)), 'gap reasons carry no setup wording');
});

test('planner UI: choice cards, skip / you pick, reopen an earlier step, running total, reset clears all', () => {
  const p = src('../components/planner/Planner.tsx');
  const flow = src('../components/planner/ChoiceFlow.tsx');
  for (const s of ['<ChoiceCards', 'onSkip={skip}', 'onPick={pick}', 'onReopen={reopen}', 'onPrevious=', 'onBuild={build}', '<TripBar', '<ChosenLine']) assert.ok(p.includes(s), s);
  assert.match(p, /if \(offer\.mode\) return applyHere\(/, 'a changed pick is applied on the page: no reply needed, nothing after it restarts');
  assert.match(p, /choices: choicesRef\.current/, 'the picks go to the server with every message');
  assert.match(p, /setChoices\(\[\]\);\n    setHistory\(\{\}\);\n    choicesRef\.current = \[\];/, '+ New trip clears the picks and step history too');
  for (const s of ['aspect-ratio: 16 / 10', '.skeleton', '.cardFallback']) assert.ok(src('../components/planner/Planner.module.css').includes(s), s);
  for (const s of ['AbortSignal.timeout(15_000)', 'referrerPolicy="no-referrer"', "onError={() => setState('failed')}", 'vs cheapest', 'sourceLine(r)', 'feesLine(r)', 'priceTag(r)', "I'll do my own transfer", 'Skip this step', 'You pick', 'Change previous step', 'Just build it', 'rel="sponsored noopener noreferrer"']) {
    assert.ok(flow.includes(s), s);
  }
});

test('no duplicated user messages; the whole plan shows (no locked days that the chat already describes)', () => {
  const p = src('../components/planner/Planner.tsx');
  assert.match(p, /lastTwo\[0\]\.content\.trim\(\) === text && \(Boolean\(lastTwo\[1\]\.error\) \|\| !lastTwo\[1\]\.content\.trim\(\)\)/);
  assert.ok(!p.includes('isDayLocked'), 'no day locking');
  assert.ok(!p.includes('Unlock day'), 'no unlock card');
  assert.match(p, /const NEW_SAVE: SaveInfo = \{ id: null, visibility: 'private', forkedFrom: null \};/, 'a plan is private while it is built (hybrid, Dec 20)');
});

// ---- photos and ratings for cards -------------------------------------------------
test('card media: Commons photo with credit for a sight; a namesake article is rejected; nothing for an idea', async () => {
  const prev = { ...process.env };
  delete process.env.TRIPADVISOR_API_KEY;
  delete process.env.GOOGLE_PLACES_API_KEY;
  try {
    const wiki = async (name) =>
      name === 'Belém Tower'
        ? { title: 'Belém Tower', extract: '', url: '', photo: { url: 'https://upload.wikimedia.org/a.jpg', author: 'Alvesgaspar', license: 'CC BY-SA 4.0', licenseUrl: null, fileUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' }, checkedAt: '' }
        : { title: 'Something Else Entirely', extract: '', url: '', photo: { url: 'https://upload.wikimedia.org/b.jpg', author: 'x', license: 'y', licenseUrl: null, fileUrl: 'z' }, checkedAt: '' };
    const a = await placeCard({ name: 'Belém Tower', city: 'Lisbon', kind: 'activity' }, { wiki });
    assert.deepEqual(a.photo, { url: 'https://upload.wikimedia.org/a.jpg', source: 'Wikimedia Commons', credit: 'Alvesgaspar', creditUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg', license: 'CC BY-SA 4.0' });
    assert.equal(a.rating, null, 'no rating source → no rating, never invented');
    const b = await placeCard({ name: 'Tram 28', city: 'Lisbon', kind: 'activity' }, { wiki });
    assert.equal(b.photo, null, 'an article about another place is not used');
    const c = await placeCard({ name: 'Street food', city: 'Lisbon', kind: 'idea' }, { wiki });
    assert.deepEqual([c.photo, c.rating], [null, null]);
  } finally {
    process.env = prev;
  }
  const route = src('../app/api/place-cards/route.ts');
  assert.match(route, /'Cache-Control': 'no-store'/);
  assert.match(route, /y\.kind !== 'place'\)\.length < 4/, 'at most four lookups that can cost money');
});

test('Tripadvisor Terra fold-out: free, paid, daily and per-plan caps stop before any call; every entity counted', async () => {
  const prev = { ...process.env };
  process.env.TRIPADVISOR_API_KEY = 'k';
  process.env.TRIPADVISOR_FOLDOUT = 'on';
  delete process.env.TRIPADVISOR_PAID_MONTHLY_ENTITIES;
  __resetTripadvisor();
  // Metered before the lifetime counter existed: the month's count carries over.
  const used = { '2026-12': 995 };
  const usage = {
    get: async (_s, periods) => Object.fromEntries(periods.map((p) => [p, used[p] ?? 0])),
    add: async (_s, periods, n) => periods.forEach((p) => (used[p] = (used[p] ?? 0) + n)),
  };
  let calls = 0;
  const loc = { id: '9', names: 'Pastéis de Belém', urls: { tripadvisor: { main: 'https://www.tripadvisor.com/Restaurant_Review-d9' } }, traveler_ratings: { overall: { rating: 4.5, count: 50000 } } };
  const fake = async (url) => {
    calls++;
    const u = String(url);
    return { ok: true, status: 200, json: async () => (u.includes('/search') ? { data: [loc] } : u.includes('/photos') || u.includes('/reviews') ? { data: [] } : loc) };
  };
  const now = new Date('2026-12-18T00:00:00Z');
  try {
    const ok = await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p1' }, { fetch: fake, usage, now });
    assert.equal(ok.state, 'ok');
    assert.equal(used['2026-12'], 998, 'search + reviews + photos = 3 entities, all counted');
    assert.equal(used.lifetime, 998);
    const stop = await tripadvisorPlace({ name: 'Time Out Market', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p2' }, { fetch: fake, usage, now });
    assert.equal(stop.state, 'cap', '998 + 3 > the 1,000 free lookups: stopped by default');
    assert.equal(calls, 3, 'no request past the cap');
    // January doesn't reopen it: the 1,000 are once per account, not monthly.
    assert.equal((await tripadvisorPlace({ name: 'Time Out Market', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p2' }, { fetch: fake, usage, now: new Date('2027-01-05T00:00:00Z') })).state, 'cap');
    // Paid use only when the owner sets a number, and only up to it.
    process.env.TRIPADVISOR_PAID_MONTHLY_ENTITIES = '3';
    assert.equal((await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p2' }, { fetch: fake, usage, now })).state, 'ok');
    assert.equal(used['paid-2026-12'], 1, '998 → 1001: one entity past the free ones');
    assert.equal((await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p2' }, { fetch: fake, usage, now })).state, 'cap');
    delete process.env.TRIPADVISOR_PAID_MONTHLY_ENTITIES;
    for (const k of Object.keys(used)) used[k] = 0;
    // The daily guard.
    process.env.TRIPADVISOR_DAILY_ENTITY_CAP = '2';
    assert.equal((await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p2' }, { fetch: fake, usage, now })).state, 'cap');
    delete process.env.TRIPADVISOR_DAILY_ENTITY_CAP;
    // Opened at the same moment: both can't take the last free entities.
    used.lifetime = 996;
    const race = await Promise.all(['r1', 'r2'].map((planKey) => tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey }, { fetch: fake, usage, now })));
    assert.ok(used.lifetime <= 1000, `never past 1,000 (${race.map((r) => r.state)})`);
    for (const k of Object.keys(used)) used[k] = 0;
    process.env.TRIPADVISOR_PLAN_ENTITY_CAP = '6';
    const a = await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p3' }, { fetch: fake, usage, now });
    const b = await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p3' }, { fetch: fake, usage, now });
    const c = await tripadvisorPlace({ name: 'Pastéis de Belém', city: 'Lisbon', category: 'RESTAURANT', planKey: 'p3' }, { fetch: fake, usage, now });
    assert.deepEqual([a.state, b.state, c.state], ['ok', 'ok', 'cap'], 'per-plan cap');
    assert.equal(tripadvisorPaidCap({}), 0, 'no paid use by default');
    assert.equal(tripadvisorPaidCap({ TRIPADVISOR_PAID_MONTHLY_ENTITIES: '99999' }), 4000, 'an env value can never lift the cap past 4,000');
    const meter = await tripadvisorUsage({ usage, now });
    assert.equal(meter.entities, 6);
  } finally {
    process.env = prev;
    __resetTripadvisor();
  }
  const status = src('../app/status/page.tsx');
  assert.match(status, /' · present'/);
  assert.match(status, /' · absent'/);
  assert.doesNotMatch(status, /free entities used/, '/status shows present/absent only');
  assert.match(src('../lib/tripStore.ts'), /CREATE TABLE IF NOT EXISTS fj_api_usage/);
  assert.match(src('../lib/tripadvisor.ts'), /'X-API-Key': key/);
});

// ---- PDF: choices, photos, all-in total ----------------------------------------------
// A real 2×1 baseline JPEG (SOF0 at width 2, height 1, 3 channels).
const JPEG = Uint8Array.from(
  Buffer.from(
    'ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000201011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffda0008010100003f00d2cf20ffd9',
    'hex'
  )
);

test('PDF: the traveler’s choices with prices and Book links, the all-in total, a credited photo; valid file', () => {
  assert.deepEqual(jpegInfo(JPEG), { width: 2, height: 1, components: 1 });
  assert.equal(jpegInfo(Uint8Array.from([0x89, 0x50, 0x4e, 0x47])), null, 'not a JPEG → not embedded');
  const trip = {
    ...lisbon(),
    chosen: sanitizeChosen([
      { step: 'flights', label: 'TAP nonstop', usd: 612, priceKind: 'live', source: 'LetsFG live fares', checkedAt: '2026-12-18T10:00:00Z', bookUrl: 'https://letsfg.co/b/1' },
      { step: 'activities', label: 'Belém Tower', usd: 40, priceKind: 'estimate', place: 'Belém Tower', bookUrl: 'https://www.viator.com/searchResults/all?text=Bel%C3%A9m&pid=P00333805&medium=link' },
      { step: 'arrival', label: 'Own arrangement', own: true },
    ]),
  };
  const photo = { jpeg: JPEG, caption: 'Lisbon', credit: 'Someone · CC BY-SA 4.0 · Wikimedia Commons', creditUrl: 'https://commons.wikimedia.org/wiki/File:L.jpg' };
  const bytes = planToPdf(trip, LIVE_CONFIG, { cover: photo, photos: { 'Belém Tower': photo } });
  const txt = Buffer.from(bytes).toString('latin1');
  for (const s of ['(The verdict)', '($652 all-in for', 'cached partner prices \\($612, may have changed\\), the rest Fujin estimates \\($40\\)', '(Budget breakdown)', 'TAP nonstop', '$612', 'Cached price from LetsFG, checked Dec 18', 'arranging yourself: transfer', 'Photo: Lisbon']) {
    assert.ok(txt.includes(s), s);
  }
  // P0 (Jan 2 2027): a fare checked Dec 18 is no longer bookable as that fare:
  // the PDF links a flight search, never the old LetsFG ticket.
  assert.ok(!txt.includes('Book on LetsFG'), 'a cached fare is not offered as that exact ticket');
  assert.doesNotMatch(txt, /\/URI \(https:\/\/letsfg\.co\/b\/1\)/);
  const fresh = planToPdf({ ...trip, chosen: trip.chosen.map((c) => (c.step === 'flights' ? { ...c, checkedAt: new Date().toISOString() } : c)) }, LIVE_CONFIG, {});
  assert.match(Buffer.from(fresh).toString('latin1'), /\/URI \(https:\/\/letsfg\.co\/b\/1\)/, 'a live fare is clickable in the PDF');
  assert.match(txt, /\/Subtype \/Image \/Width 2 \/Height 1 \/ColorSpace \/DeviceGray \/BitsPerComponent 8 \/Filter \/DCTDecode \/Length \d+ >>/);
  assert.match(txt, /\/XObject << \/Im0 \d+ 0 R/);
  const xref = Number(txt.match(/startxref\n(\d+)\n/)[1]);
  assert.equal(txt.slice(xref, xref + 4), 'xref', 'offsets stay byte-exact with binary image data');
  for (const m of txt.matchAll(/(\d{10}) 00000 n /g)) assert.match(txt.slice(Number(m[1]), Number(m[1]) + 12), /^\d+ 0 obj/);
  const d = new PdfDoc();
  assert.equal(d.image(Uint8Array.from([1, 2, 3])), false);
});

test('PDF photos: Wikimedia only (Google/Tripadvisor photos are never stored in a file)', async () => {
  assert.equal(await fetchJpeg('https://lh3.googleusercontent.com/p/x.jpg', async () => assert.fail('never fetched')), null);
  const got = await fetchJpeg('https://upload.wikimedia.org/x.jpg', async () => ({ ok: true, arrayBuffer: async () => JPEG.buffer.slice(0) }));
  assert.equal(got.length, JPEG.length);
  const wiki = async () => ({ title: 'Lisbon', photo: { url: 'https://upload.wikimedia.org/l.jpg', author: 'A', license: 'CC0', fileUrl: 'https://commons.wikimedia.org/wiki/File:L.jpg' } });
  const media = await pdfPhotos(lisbon(), { wiki, fetch: async () => ({ ok: true, arrayBuffer: async () => JPEG.buffer.slice(0) }) });
  assert.equal(media.cover.credit, 'A · CC0 · Wikimedia Commons');
  assert.match(src('../app/api/trips/[id]/download/route.ts'), /await pdfPhotos\(plan\)/);
});

// ---- shared trip page, library, download access ----------------------------------------
test('shared trip page: the same bookable lines + food + PDF download; public plans downloadable after sign-in', () => {
  const page = src('../app/trips/[id]/page.tsx');
  assert.match(page, /assemblePlan\(plan, picks, affiliatesFromEnv\(\)\)/);
  assert.match(page, /<PlanRow key=\{l\.key\} line=\{l\} \/>/);
  assert.match(page, /<EatLikeALocal trip=\{plan\} \/>/);
  assert.match(page, /Download PDF \(sign in\)/);
  assert.deepEqual(downloadAccess({ isOwner: false, isPublic: true, authConfigured: true, signedIn: false }), { kind: 'sign_in' });
  assert.deepEqual(downloadAccess({ isOwner: false, isPublic: true, authConfigured: true, signedIn: true }), { kind: 'free' });
  assert.equal(downloadAccess({ isOwner: false, isPublic: false, authConfigured: true, signedIn: true }).kind, 'not_available');
  const route = src('../app/api/trips/[id]/download/route.ts');
  // Superseded Dec 27, 2026: one viewer check (viewTrip → planForViewer) gives the
  // owner the whole plan, others the masked copy, and a private trip 404s.
  assert.match(route, /const view = viewTrip\(trip, ownerId\);\n\s+if \(!view\) return NextResponse\.json\(\{ error: 'not found' \}, \{ status: 404 \}\);/);
  assert.match(route, /const plan = view\.plan;/, 'others get the public version');
});

// Superseded Dec 27, 2026: private by default. The planner's auto-save never asks for
// 'public' (only 'private' or 'auto'); only the owner's switch shares a plan.
test('library: honest hero when empty (no "real trips" claim); auto-save never shares a plan', () => {
  const page = src('../app/trips/page.tsx');
  assert.match(page, /tab === 'library' && destinations\.length === 0 \?/);
  assert.match(page, /<h1>Trip library<\/h1>/);
  assert.match(src('../app/api/planner/route.ts'), /share: saveIn\.share === 'private' \? \('private' as const\) : \('auto' as const\)/);
  assert.doesNotMatch(src('../app/api/planner/route.ts'), /share: 'public'/);
  assert.match(src('../app/api/planner/route.ts'), /await saveShared\(/);
});

// ---- no setup text, phantom counts or endless spinners -------------------------------------
test('travelers never see keys, env names, "not connected" or "sandbox is connected"', () => {
  assert.equal(letsfgEmptyMessage('no_key'), "Live fares from LetsFG aren't available right now.");
  assert.equal(hotelbedsEmptyMessage('no_key'), "Hotelbeds isn't available right now.");
  assert.equal(publicReason('Hotelbeds rejected the API key — check HOTELBEDS_API_KEY in DigitalOcean.'), "Hotelbeds isn't available right now.");
  assert.equal(publicReason('No fares for these dates.'), 'No fares for these dates.');
  const ui = ['../components/SearchResults.tsx', '../components/CheckoutFlow.tsx', '../components/auth/AuthPage.tsx', '../components/planner/DayGuide.tsx', '../components/SearchWidget.tsx', '../lib/categoryLanding.ts']
    .map(src)
    .join('\n')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join('\n');
  for (const bad of ['not connected yet', 'sandbox is connected', 'suppliers connect', 'needs its test key', 'evaluation account']) assert.ok(!ui.includes(bad), bad);
});

test('search page: no endless "Checking live fares…", no phantom price counts with zero live fares', () => {
  const s = src('../components/SearchResults.tsx');
  assert.match(s, /const LIVE_FARES_TIMEOUT_MS = 60_000;/);
  assert.equal((s.match(/signal: AbortSignal\.timeout\(LIVE_FARES_TIMEOUT_MS\)/g) ?? []).length >= 4, true, 'every live-fare request has a timeout');
  assert.match(s, /liveSettled\n\s+\? 'No live fares for this search right now'\n\s+: 'Checking live fares…'/);
  assert.match(s, /query\.tab === 'flights'\n\s+\? liveOptions\n\s+\? liveOptions\.counts\.prices\[max\] \?\? 0\n\s+: null/);
  assert.match(src('../components/CategoryLanding.tsx'), /signal: AbortSignal\.timeout\(60_000\)/);
});

// ---- auth stays fixed (regression) --------------------------------------------------------------
test('auth regression: blank sign-in pages stay fixed; a dev (test) Clerk key works on the preview host', () => {
  const b64 = (x) => Buffer.from(x).toString('base64');
  const devPk = `pk_test_${b64('neat-cat-12.clerk.accounts.dev$')}`;
  assert.equal(isClerkConfigured(devPk), true);
  assert.equal(clerkUsableOnHost(devPk, 'fujintrip-preview-t3awp.ondigitalocean.app'), true, 'a development instance key renders on the preview');
  assert.equal(clerkUsableOnHost(`pk_live_${b64('clerk.fujintrip.com$')}`, 'fujintrip-preview-t3awp.ondigitalocean.app'), false);
  // Dec 25 2026: the honest "not available" state lives in the shared panel.
  assert.match(src('../components/auth/AuthPage.tsx'), /!isClerkConfigured\(pk\) \? 'off'/);
  assert.match(src('../lib/authPanel.ts'), /Sign-in isn’t available yet/);
  assert.match(src('../components/auth/AuthPanel.tsx'), /unavailableCopy\(status\)/);
});
