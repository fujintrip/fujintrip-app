// Owner batch, Dec 16, 2026: auth never blank, Book it with tracked
// links only, PDF download behind sign-in, food with real ratings,
// consistent dates, sane map pins, Tripadvisor budget-capped, no
// internal text or sandbox prices shown to travelers, step-by-step flow.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clerkKeyDomain, clerkUsableOnHost } from '../lib/auth.ts';
import { planBookings } from '../lib/planBookings.ts';
import { aviasalesUrl, klookSearchUrl, linkCarriesTracking } from '../lib/bookLinks.ts';
import { affiliatesFromEnv } from '../lib/affiliateEnv.ts';
import { PdfDoc, toWinAnsi } from '../lib/pdf.ts';
import { planToPdf, downloadAccess } from '../lib/planDownload.ts';
import { sanitizeTrip, reconcileDates, tripNights, plausiblePin } from '../lib/tripPlan.ts';
import { parseOfferedOptions, toolResultText, SYSTEM_PROMPT, TOOLS } from '../lib/plannerAgent.ts';
import { __resetTripadvisor, parseDetails, pickLocation, pickReview, tripadvisorRestaurant, tripadvisorSpendToday } from '../lib/tripadvisor.ts';
import { publicReason } from '../lib/publicReason.ts';
import { sourceStatusRows } from '../lib/linkSources.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const b64 = (s) => Buffer.from(s).toString('base64');
const LIVE_PK = `pk_live_${b64('clerk.fujintrip.com$')}`;

// The live preview's public config (GET /api/sources-config, Dec 16, 2026).
const LIVE_CONFIG = {
  expediaId: '1100l6ANw6',
  expediaCreativeRef: '1100l68075',
  travelpayoutsMarker: '821524',
  travelpayoutsPrograms: { airalo: '8310', welcomepickups: '8919' },
  slots: { OMIO_AFFILIATE_LINK: 'https://omio.sjv.io/Agb55R' },
};

const raw = (over = {}) => ({
  title: '5 days in Saudi Arabia',
  summary: 'Riyadh and AlUla.',
  origin: 'New York',
  startDate: '2027-01-15',
  endDate: '2027-01-25', // a week too long: the days are the truth
  adults: 2,
  children: 0,
  budget: 'mid',
  pace: 'moderate',
  stops: [
    { city: 'Riyadh', country: 'Saudi Arabia', nights: 2, lat: 24.71, lng: 46.68, stayArea: 'Olaya' },
    { city: 'AlUla', country: 'Saudi Arabia', nights: 1, lat: 26.61, lng: 37.92, stayArea: 'Old Town' },
  ],
  days: [1, 2, 3, 4, 5].map((n) => ({
    date: null,
    city: n < 3 ? 'Riyadh' : 'AlUla',
    title: `Day ${n}`,
    summary: '',
    activities: [{ time: '10:00', title: 'Masmak Fort', kind: 'sight', place: 'Masmak Fortress', description: '', lat: n === 2 ? 46.68 : 24.63, lng: n === 2 ? 24.71 : 46.71, durationMin: 60, estCostUsd: 0 }],
  })),
  tiers: [{ name: 'Cheapest', totalUsd: 2400, note: '' }],
  tips: ['Dress modestly in public.'],
  food: [
    {
      city: 'Riyadh',
      dishes: [{ name: 'Kabsa', note: 'spiced rice with lamb' }, { name: 'Jareesh', note: 'cracked wheat' }],
      restaurants: [{ name: 'Najd Village', area: 'Al Malaz', dish: 'kabsa', priceLevel: '$$' }],
    },
  ],
  ...over,
});

// ---- auth -------------------------------------------------------------------
test('auth: a production key works only on its domain; dev keys anywhere; never a blank page', () => {
  assert.equal(clerkKeyDomain(LIVE_PK), 'fujintrip.com');
  assert.equal(clerkUsableOnHost(LIVE_PK, 'fujintrip.com'), true);
  assert.equal(clerkUsableOnHost(LIVE_PK, 'www.fujintrip.com'), true);
  assert.equal(clerkUsableOnHost(LIVE_PK, 'fujintrip-preview-t3awp.ondigitalocean.app'), false, 'the blank preview page');
  assert.equal(clerkUsableOnHost(LIVE_PK, 'evilfujintrip.com'), false);
  assert.equal(clerkUsableOnHost(`pk_test_${b64('neat-cat-12.clerk.accounts.dev$')}`, 'localhost:3000'), true);
  assert.equal(clerkUsableOnHost('', 'fujintrip.com'), false);
  const page = src('../components/auth/AuthPage.tsx');
  assert.match(page, /if \(!clerkUsableOnHost\(pk, requestHost\(\)\)\)/);
  assert.match(page, /works on \{domain\}/);
  const box = src('../components/auth/ClerkAuthBox.tsx');
  for (const s of ['<ClerkLoading>', '<ClerkFailed>', "didn&apos;t load", '12_000']) assert.ok(box.includes(s), s);
  assert.match(src('../app/sign-in/[[...sign-in]]/page.tsx'), /<AuthPage mode="sign-in" \/>/);
  assert.match(src('../app/sign-up/[[...sign-up]]/page.tsx'), /<AuthPage mode="sign-up" \/>/);
});

test('free limit only where sign-up works: host-aware gate, provider and Clerk failure', () => {
  assert.match(src('../lib/owner.ts'), /clerkUsableOnHost\(pk, host\)/);
  assert.match(src('../app/api/planner/route.ts'), /clerkReady\(\(req\.headers\.get\('x-forwarded-host'\)/);
  const gate = src('../components/AccountGate.tsx');
  assert.match(gate, /clerkUsableOnHost\(pk, window\.location\.hostname\)/);
  assert.match(gate, /<ClerkFailed>\s*<MarkFailed/);
  assert.match(gate, /configured: !failed/);
});

// ---- Book it ------------------------------------------------------------------
test('Book it: every step tracked, in trip order; no Google Flights, no untracked Booking.com', () => {
  const trip = sanitizeTrip(raw());
  const { items, missing } = planBookings(trip, LIVE_CONFIG);
  const steps = [...new Set(items.map((i) => i.step))];
  assert.deepEqual(steps, ['transfer', 'flights', 'stays', 'activities', 'food', 'ground', 'extras']);
  for (const i of items) {
    assert.ok(/^https:\/\//.test(i.url), i.label);
    assert.ok(i.source === 'letsfg' || linkCarriesTracking(i.source, LIVE_CONFIG), `${i.label} is tracked`);
    assert.ok(!/google\./.test(i.url), 'no Google link labelled book');
    assert.match(i.disclosure, /may earn a commission|LetsFG/);
  }
  assert.ok(!items.some((i) => i.source === 'booking'), 'no Booking.com without an aid');
  const t = items.find((i) => i.step === 'transfer');
  assert.match(t.url, /^https:\/\/tp\.media\/r\?marker=821524&p=8919&u=https%3A%2F%2Fwww\.welcomepickups\.com%2F$/);
  const f = items.find((i) => i.source === 'aviasales');
  assert.match(f.url, /^https:\/\/tp\.media\/r\?marker=821524&u=https%3A%2F%2Fwww\.aviasales\.com%2F$/);
  assert.match(f.hint, /New York → Riyadh/);
  const stay = items.find((i) => i.step === 'stays' && i.city === 'Riyadh');
  assert.match(stay.url, /expedia\.com\/affiliate\?siteid=1&landingPage=.*startDate%3D2027-01-15.*&camref=1100l6ANw6&creativeref=1100l68075/);
  assert.ok(items.some((i) => i.source === 'klook' && i.url === 'https://www.klook.com/search/result/?query=AlUla&aid=148236'));
  assert.ok(items.some((i) => i.source === 'omio' && i.url === 'https://omio.sjv.io/Agb55R'));
  assert.deepEqual(missing, []);
  // With nothing configured: honest gaps, never plain links.
  const bare = planBookings(trip, {});
  assert.ok(!bare.items.some((i) => ['expedia', 'booking', 'welcomepickups', 'aviasales', 'omio'].includes(i.source)));
  assert.ok(bare.missing.some((m) => m.step === 'stays') && bare.missing.some((m) => m.step === 'flights'));
  // A Booking.com aid makes Booking.com a tracked stay link.
  assert.ok(planBookings(trip, { ...LIVE_CONFIG, bookingAid: '123' }).items.some((i) => i.source === 'booking' && /aid=123/.test(i.url)));
});

test('Aviasales: a dashboard template makes a real search link; without it the tracked homepage, never a guessed URL', () => {
  const cfg = { travelpayoutsMarker: '821524', aviasalesTemplate: 'https://tp.media/r?marker=821524&p=4114&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2F{origin}{depart_ddmm}{destination}{return_ddmm}{adults}' };
  assert.deepEqual(aviasalesUrl({ origin: 'JFK', destination: 'RUH', depart: '2027-01-15', ret: '2027-01-19', adults: 2 }, cfg), {
    url: 'https://tp.media/r?marker=821524&p=4114&u=https%3A%2F%2Fwww.aviasales.com%2Fsearch%2FJFK1501RUH19012',
    deep: true,
  });
  assert.equal(aviasalesUrl({ origin: null, destination: 'RUH', depart: '2027-01-15', ret: null, adults: 1 }, cfg).deep, false);
  assert.equal(klookSearchUrl('São Paulo'), 'https://www.klook.com/search/result/?query=S%C3%A3o+Paulo&aid=148236');
  assert.equal(affiliatesFromEnv({ AVIASALES_LINK_TEMPLATE: ' https://x.example/{origin} ', TRAVELPAYOUTS_PROGRAM_AVIASALES: '4114' }).aviasalesTemplate, 'https://x.example/{origin}');
});

test('Book it UI: open by default (no fold), live prices only, gaps said plainly', () => {
  const ui = src('../components/planner/BookAndEat.tsx');
  assert.ok(!ui.includes('<details'), 'nothing folded away');
  assert.match(ui, /flights\?\.live \?/);
  assert.match(ui, /r\?\.live \?/);
  assert.match(src('../components/planner/Planner.tsx'), /<BookIt trip=\{trip\}/);
});

// ---- dates, nights, pins --------------------------------------------------------
test('dates, nights and days agree; day dates follow the start; implausible pins dropped', () => {
  const t = sanitizeTrip(raw());
  assert.equal(tripNights(t), 4, '5 days = 4 nights');
  assert.equal(t.endDate, '2027-01-19');
  assert.deepEqual(t.days.map((d) => d.date), ['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18', '2027-01-19']);
  assert.deepEqual(t.stops.map((s) => s.nights), [2, 2], 'stops topped up to 4 nights');
  const long = reconcileDates({ ...t, stops: [{ ...t.stops[0], nights: 6 }, { ...t.stops[1], nights: 3 }] });
  assert.deepEqual(long.stops.map((s) => s.nights), [4, 0], 'trimmed from the end');
  assert.equal(reconcileDates({ ...t, startDate: null }).endDate, null);
  assert.equal(plausiblePin(t, { lat: 24.63, lng: 46.71 }), true);
  assert.equal(plausiblePin(t, { lat: 46.68, lng: 24.71 }), false, 'swapped lat/lng is not a place');
  assert.match(src('../components/planner/PlannerMap.tsx'), /if \(!plausiblePin\(trip, \{ lat: a\.lat, lng: a\.lng \}\)\) continue;/);
});

// ---- PDF -------------------------------------------------------------------------
test('PDF: a real PDF with the plan, food and clickable tracked links', () => {
  const trip = sanitizeTrip(raw());
  const bytes = planToPdf(trip, LIVE_CONFIG, { generatedAt: new Date('2026-12-16T00:00:00Z'), pageUrl: 'https://fujintrip.com/trips/abc' });
  const txt = Buffer.from(bytes).toString('latin1');
  assert.ok(txt.startsWith('%PDF-1.4'));
  assert.ok(txt.trimEnd().endsWith('%%EOF'));
  const xref = Number(txt.match(/startxref\n(\d+)\n/)[1]);
  assert.equal(txt.slice(xref, xref + 4), 'xref', 'startxref points at the xref table');
  for (const m of txt.matchAll(/(\d{10}) 00000 n /g)) {
    assert.match(txt.slice(Number(m[1]), Number(m[1]) + 12), /^\d+ 0 obj/, 'every xref offset is an object');
  }
  for (const s of ['(5 days in Saudi Arabia)', 'Kabsa', 'Najd Village', 'Book it', 'Dress modestly']) assert.ok(txt.includes(s), s);
  assert.match(txt, /\/Subtype \/Link [^>]*\/A << \/S \/URI \/URI \(https:\/\/tp\.media\/r\?marker=821524&p=8919/);
  assert.match(txt, /\/URI \(https:\/\/www\.expedia\.com\/affiliate\?siteid=1/);
  assert.match(txt, /may earn a commission/);
  assert.ok(!/google\.com\/travel/.test(txt));
  assert.deepEqual(toWinAnsi('São → Café ≈ 5★ 🐪'), [...Buffer.from('S'), 0xe3, ...Buffer.from('o -> Caf'), 0xe9, ...Buffer.from(' ~ 5* ')]);
  const d = new PdfDoc();
  for (let i = 0; i < 200; i++) d.text(`Line ${i}`);
  assert.match(Buffer.from(d.bytes()).toString('latin1'), /\/Count [3-9]/, 'long plans break onto more pages');
});

test('PDF download: PDF content type, sign-in wherever sign-in works, button says so', () => {
  const route = src('../app/api/trips/[id]/download/route.ts');
  assert.match(route, /'Content-Type': 'application\/pdf'/);
  assert.match(route, /planToPdf\(trip\.plan, affiliatesFromEnv\(\)/);
  assert.deepEqual(downloadAccess({ isOwner: true, authConfigured: true, signedIn: false }), { kind: 'sign_in' });
  const bar = src('../components/planner/TripExtras.tsx');
  assert.match(bar, /Sign in to download the PDF \(free\)/);
  assert.match(bar, /⬇ Download PDF \(free\)/);
});

// ---- food + Tripadvisor ------------------------------------------------------------
test('food: dishes + named restaurants sanitized; prompt and schema ask for them, never ratings', () => {
  const t = sanitizeTrip(raw({ food: [{ city: 'Riyadh', dishes: [{ name: 'Kabsa', note: 'rice' }, { name: '' }], restaurants: [{ name: 'X', area: 'Y', dish: 'Z', priceLevel: '$$', rating: 4.9 }] }, { city: '', dishes: [{ name: 'a' }] }] }));
  assert.deepEqual(t.food, [{ city: 'Riyadh', dishes: [{ name: 'Kabsa', note: 'rice' }], restaurants: [{ name: 'X', area: 'Y', dish: 'Z', priceLevel: '$$' }] }]);
  assert.ok(!('rating' in t.food[0].restaurants[0]), 'a model rating is dropped');
  const tool = TOOLS.find((x) => x.name === 'update_trip');
  assert.ok(tool.input_schema.required.includes('food'));
  assert.match(SYSTEM_PROMPT, /never invent ratings, reviews or awards/);
  const eat = src('../components/planner/BookAndEat.tsx');
  assert.match(eat, /Reviewed by a Tripadvisor traveler, \{r\.review\.date\}/);
  assert.match(eat, /No rating from a connected source yet/);
});

test('Tripadvisor: name-matched search, details + one quotable review, budget cap, cache, attribution data', async () => {
  const prev = { ...process.env };
  process.env.TRIPADVISOR_API_KEY = 'k';
  process.env.TRIPADVISOR_DAILY_BUDGET_USD = '0.045'; // 3 calls
  __resetTripadvisor();
  const calls = [];
  const fake = async (url) => {
    calls.push(String(url));
    const u = String(url);
    const body = u.includes('/search')
      ? { data: [{ location_id: '99', name: 'Other Place' }, { location_id: '123', name: 'Najd Village Restaurant' }] }
      : u.includes('/details')
        ? { location_id: '123', name: 'Najd Village', web_url: 'https://www.tripadvisor.com/Restaurant_Review-g293995-d123', rating: '4.5', num_reviews: '1,234', rating_image_url: 'https://static.tacdn.com/img2/ratings/traveler/4.5.svg', price_level: '$$', cuisine: [{ name: 'saudi', localized_name: 'Saudi' }], ranking_data: { ranking_string: '#12 of 4,000 restaurants in Riyadh' } }
        : { data: [{ rating: 3, published_date: '2026-11-01T00:00:00Z', text: 'meh' }, { rating: 5, published_date: '2026-10-02T10:00:00Z', text: 'Best kabsa in town.', title: 'Great', user: { username: 'traveler1' } }] };
    return { ok: true, status: 200, json: async () => body };
  };
  try {
    const r = await tripadvisorRestaurant({ name: 'Najd Village', city: 'Riyadh' }, fake);
    assert.equal(r.state, 'ok');
    assert.equal(r.place.locationId, '123', 'the name match, not the first row');
    assert.equal(r.place.reviewCount, 1234);
    assert.equal(r.place.review.text, 'Best kabsa in town.', 'only a 4+ review is quoted');
    assert.equal(r.place.review.date, '2026-10-02');
    assert.ok(r.place.rankingAsOf, 'a ranking carries its month and year');
    assert.match(calls[0], /^https:\/\/api\.content\.tripadvisor\.com\/api\/v1\/location\/search\?key=k&searchQuery=Najd\+Village\+Riyadh&category=restaurants/);
    assert.equal(tripadvisorSpendToday().calls, 3);
    assert.equal((await tripadvisorRestaurant({ name: 'Najd Village', city: 'Riyadh' }, fake)).state, 'ok', 'cached');
    assert.equal(calls.length, 3, 'no call for a cached place');
    const over = await tripadvisorRestaurant({ name: 'Another', city: 'Riyadh' }, fake);
    assert.equal(over.state, 'budget', 'past the daily budget: no call');
    assert.equal(calls.length, 3);
    assert.equal(pickLocation({ data: [{ location_id: 1, name: 'Unrelated' }] }, 'Najd Village'), null);
    assert.equal(parseDetails({ location_id: 1, name: 'x', web_url: 'https://evil.example/' }), null, 'links only to tripadvisor');
    assert.equal(pickReview({ data: [{ rating: 5, text: 'no date' }] }), null);
  } finally {
    process.env = prev;
    __resetTripadvisor();
  }
  const rows = Object.fromEntries(sourceStatusRows({}).map((r) => [r.name, r]));
  assert.equal(rows.Tripadvisor.state, 'missing');
  assert.equal(Object.fromEntries(sourceStatusRows({ TRIPADVISOR_API_KEY: 'k' }).map((r) => [r.name, r])).Tripadvisor.state, 'ok');
});

// ---- traveler-facing honesty ---------------------------------------------------------
test('no internal text or sandbox prices reach travelers', () => {
  assert.equal(publicReason('WeatherAPI.com answered 401'), "WeatherAPI.com isn't available right now.");
  assert.equal(publicReason('Off until GEOAPIFY_API_KEY is set'), "This isn't available right now.");
  assert.equal(publicReason('The forecast opens 14 days before your trip.'), 'The forecast opens 14 days before your trip.');
  assert.doesNotMatch(src('../app/api/planner/route.ts'), /message: '[^']*ANTHROPIC_API_KEY/);
  const sandbox = JSON.parse(toolResultText({ kind: 'stays', city: 'Riyadh', checkin: '', checkout: '', adults: 2, source: 'LiteAPI SANDBOX', live: false, stays: [{ name: 'Test Hotel', total: 99 }], bookUrl: 'x' }));
  assert.deepEqual(sandbox.offers, []);
  assert.ok(!JSON.stringify(sandbox).includes('99') && !JSON.stringify(sandbox).includes('Test Hotel'), 'the model never sees a sandbox price');
  assert.match(sandbox.note, /Do not quote any price/);
});

test('spinner never spins forever: 90 s silence or 5 min total → Retry', () => {
  const p = src('../components/planner/Planner.tsx');
  assert.match(p, /Date\.now\(\) - lastData > 90_000 \|\| Date\.now\(\) - startedAt > 300_000/);
  assert.match(p, /Fujin AI stopped answering\. Your message is kept\. Tap Retry\./);
  assert.match(p, /clearInterval\(watchdog\)/);
});

// ---- step-by-step flow ------------------------------------------------------------------
test('step flow: one step per reply with options + own choice, in the owner\'s order', () => {
  for (const s of ['1. arrival', '2. flights', '3. stay', '4. activities', '5. food', '6. ground', '7. plan', 'call update_trip before offer_options', 'never re-ask it']) {
    assert.ok(SYSTEM_PROMPT.includes(s), s);
  }
  assert.deepEqual(parseOfferedOptions({ question: 'Flights?', step: 'flights', options: [{ label: 'TAP · $612', detail: 'nonstop' }, { label: 'Myself', detail: '' }] }).step, 'flights');
  assert.equal(parseOfferedOptions({ question: 'x', step: 'rocket', options: [{ label: 'a', detail: '' }, { label: 'b', detail: '' }] }).step, undefined);
  const p = src('../components/planner/Planner.tsx');
  assert.match(p, /<b>Something else<\/b>/);
  assert.match(p, /onOwn=\{\(\) => inputRef\.current\?\.focus\(\)\}/);
  assert.match(p, /aria-label="Planning steps"/);
});
