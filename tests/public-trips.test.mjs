// Hybrid public trips + SEO plan pages (owner, Dec 20, 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/public-trips.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sanitizeTrip } from '../lib/tripPlan.ts';
import { personalLeft, scrubPlan, scrubText } from '../lib/privacy.ts';
import {
  communityEvidence,
  decideSharing,
  filterCards,
  idFromSlug,
  libraryCard,
  planComplete,
  publicPlan,
  reusePlan,
  tripPath,
  tripSlug,
} from '../lib/tripLibrary.ts';
import { planToPdf } from '../lib/planDownload.ts';
import { TOURRADAR_SHARE_LINKS, tourRadarLinksFor } from '../lib/tourRadarLinks.ts';
import { TP_PARTNERS, TP_PARTNER_IDS, isTpShortLink } from '../lib/partnerLinks.ts';
import { linkCarriesTracking, BOOK_SOURCE_NAMES } from '../lib/bookLinks.ts';
import { otherLinks, tripExtras } from '../lib/planBookings.ts';

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const pick = (over) => ({ usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: 'Rome', place: null, own: false, ...over });

// What a traveler might say in chat, and the model might copy into the plan.
const PERSONAL = {
  title: "Tom's birthday in Rome",
  summary: 'My son Tom is allergic to nuts. Email me at jane.doe@example.com or call +1 (212) 555-0199. Five slow days around the Colosseum and Trastevere.',
  origin: 'Brooklyn, New York (JFK)',
  dietary: 'nut-free for Tom',
  budgetUsd: 4200,
  tips: [
    'Booking ref ABC123 is for the hotel.',
    'My passport no. X1234567 expires in May.',
    'We live at 12 Elm Street, Apt 4B, so leave from New York early.',
    'Buy Colosseum tickets ahead: entry slots sell out.',
  ],
};
const MUST_NOT_APPEAR = ['Tom', 'jane.doe', 'example.com', '555-0199', '555 0199', 'Brooklyn', 'New York', 'JFK', 'ABC123', 'X1234567', '12 Elm', 'Apt 4B', 'Anna', 'user_2abcDEF123', 'allergic', 'nut-free', '4111', '4200', 'cus_Q8x7'];

function completePlan(extra = {}) {
  const days = [1, 2, 3, 4, 5].map((day) => ({
    day,
    city: 'Rome',
    title: day === 1 ? 'Arrive in Rome' : `Rome day ${day}`,
    summary: day === 2 ? 'Ancient Rome with my wife Anna (account user_2abcDEF123).' : 'Walk the centre.',
    activities: [{ time: '10:00', title: day === 2 ? 'Colosseum' : 'Pantheon', description: 'Tickets ahead.', kind: 'sight', place: day === 2 ? 'Colosseum' : 'Pantheon', estCostUsd: 20 }],
  }));
  return sanitizeTrip({
    ...PERSONAL,
    startDate: '2027-05-03',
    endDate: '2027-05-07',
    adults: 2,
    children: 1,
    childAges: [9],
    budget: 'mid',
    pace: 'relaxed',
    stops: [{ city: 'Rome', country: 'Italy', lat: 41.9, lng: 12.5, nights: 4, stayArea: 'Monti, near our friend Lucia' }],
    days,
    tiers: [
      { name: 'Cheapest', totalUsd: 2500, note: 'estimate' },
      { name: 'Best value', totalUsd: 3400, note: 'Paid with card ending 4111 1111 1111 1111' },
      { name: 'Premium', totalUsd: 5200, note: 'estimate' },
    ],
    food: [],
    chosen: [
      pick({ step: 'arrival', label: "I'll arrange my own way in", own: true }),
      pick({ step: 'flights', label: 'ITA Airways JFK → FCO', usd: 1840, priceKind: 'live', source: 'ignav', checkedAt: '2026-12-20T10:00:00Z', bookUrl: 'https://example.org/fare?from=JFK', city: null, why: 'Leaves New York at 18:40' }),
      pick({ step: 'stay', label: 'Hotel Artemide', usd: 1400, priceKind: 'live', source: 'booking', checkedAt: '2026-12-20T10:00:00Z', why: "Quiet rooms for Tom's birthday", place: 'Via Nazionale 22' }),
      ...[1, 2, 3, 4, 5].map((day) => pick({ step: 'activities', label: day === 2 ? 'Colosseum guided tour' : `Pantheon visit ${day}`, usd: 30, priceKind: 'estimate', day, why: day === 3 ? 'Customer cus_Q8x7abc payment ref PAY99887 done' : 'A classic' })),
    ],
    ...extra,
  });
}

test('privacy: personal details never reach the public copy of a plan', () => {
  const plan = completePlan();
  const pub = publicPlan(plan);
  const json = JSON.stringify(pub);
  for (const s of MUST_NOT_APPEAR) assert.ok(!json.includes(s), `public plan leaks “${s}”`);
  assert.deepEqual(personalLeft(json), []);
  // Superseded Dec 27, 2026 (maskPlanForPublic): the departure city and exact
  // dates are left out entirely (origin was null); month + length stay.
  assert.ok(!('origin' in pub), 'no departure city');
  assert.ok(!('startDate' in pub) && !('endDate' in pub), 'no exact dates');
  assert.ok(pub.days.every((d) => !('date' in d)), 'no exact day dates');
  if (plan.startDate) assert.match(pub.travelMonth, /^[A-Z][a-z]+ \d{4}$/, 'month + year instead');
  assert.equal(pub.dietary, undefined);
  assert.equal(pub.budgetUsd, undefined);
  // The itinerary itself survives.
  assert.match(json, /Colosseum/);
  assert.match(json, /Hotel Artemide/);
  assert.match(json, /Buy Colosseum tickets ahead/);
  assert.equal(pub.children, 1, 'party size is not personal');
  assert.equal(pub.chosen.find((c) => c.step === 'flights').bookUrl, null, 'a fare link carries their airports');
});

test('privacy: the library card, model evidence, reuse copy and PDF of a public plan carry none of it', () => {
  const plan = completePlan();
  const stored = { id: 'AbCdEfGhIjK', ownerId: 'user_2abcDEF123', plan, visibility: 'public', authorName: 'Jane Doe', forkedFrom: null, reuseCount: 0, hidden: false, createdAt: '2026-12-20', updatedAt: '2026-12-20' };
  const outputs = {
    card: JSON.stringify(libraryCard(stored, [])),
    evidence: JSON.stringify(communityEvidence(stored, [])),
    reuse: JSON.stringify(reusePlan(plan)),
    pdf: Buffer.from(planToPdf(publicPlan(plan), {}, { generatedAt: new Date('2026-12-20T00:00:00Z'), pageUrl: 'https://fujintrip.com/trips/rome-5-days-AbCdEfGhIjK' })).toString('latin1'),
  };
  for (const [where, text] of Object.entries(outputs)) {
    for (const s of [...MUST_NOT_APPEAR, 'Jane Doe']) assert.ok(!text.includes(s), `${where} leaks “${s}”`);
  }
  assert.match(outputs.card, /"path":"\/trips\/rome-5-days-AbCdEfGhIjK"/);
  assert.match(outputs.pdf, /Colosseum/);
  // Reuse keeps the picks, minus their flights, live prices as dated estimates.
  const r = reusePlan(plan);
  assert.ok(!r.chosen.some((c) => c.step === 'flights'));
  assert.ok(r.chosen.every((c) => c.priceKind !== 'live'));
  assert.equal(r.chosen.find((c) => c.step === 'stay').checkedAt, '2026-12-20T10:00:00Z');
});

test('privacy: scrubText keeps travel facts and drops people', () => {
  const ctx = { home: ['Boston'] };
  assert.equal(scrubText('Open 09.00-19.00, last entry 18:00.', ctx), 'Open 09.00-19.00, last entry 18:00.');
  assert.equal(scrubText('Visa on arrival for most passports. Halal food is everywhere.', ctx), 'Visa on arrival for most passports. Halal food is everywhere.');
  assert.equal(scrubText('My daughter Lily is vegetarian. The market opens at 8.', ctx), 'The market opens at 8.');
  assert.equal(scrubText('Fly home to Boston on day 5.', ctx), 'Fly home on day 5.');
  assert.equal(scrubText('Flights from Boston (BOS).', { home: ['Boston', 'BOS'] }), 'Flights from home.');
  assert.equal(scrubText('Call me Sarah, I love museums.', ctx).includes('Sarah'), false);
});

// Superseded Dec 27, 2026 (owner): plans are PRIVATE by default. The Dec 20
// hybrid rule (public automatically once finished) is gone: only the owner's
// explicit choice shares a finished plan, a copy of someone else's plan never
// goes public, and auto-saves keep what is stored (decideVisibility).
test('private by default: auto-saves never share; only the owner shares a finished plan', () => {
  const done = completePlan();
  assert.equal(planComplete(done), true, 'every step and day decided');
  const building = completePlan({ chosen: done.chosen.filter((c) => c.step !== 'stay') });
  assert.equal(planComplete(building), false);

  assert.equal(decideSharing('auto', building, null).visibility, 'private', 'private while it is built');
  assert.equal(decideSharing('auto', done, null).visibility, 'private', 'still private once finished');
  assert.equal(decideSharing('auto', done, null).setBy, 'auto');
  assert.equal(decideSharing('public', building, null).visibility, 'private', 'never public before it is finished');
  const shared = decideSharing('public', done, { plan: done, visibility: 'private' });
  assert.equal(shared.visibility, 'public', 'the owner shares a finished plan');
  assert.equal(shared.setBy, 'owner');
  // Auto-saves keep the owner's choice, either way.
  assert.equal(decideSharing('auto', done, { plan: shared.plan, visibility: 'public', visibilitySetBy: 'owner' }).visibility, 'public');
  assert.equal(decideSharing('auto', done, { plan: shared.plan, visibility: 'public', visibilitySetBy: 'owner' }).setBy, 'owner');
  const priv = decideSharing('private', done, { plan: shared.plan, visibility: 'public' });
  assert.equal(priv.visibility, 'private');
  assert.equal(priv.plan.ownerPrivate, true);
  assert.equal(decideSharing('auto', done, { plan: priv.plan, visibility: 'private' }).visibility, 'private');
  // A copy of someone else's plan never goes public.
  assert.equal(decideSharing('auto', done, null, true).visibility, 'private');
  assert.equal(decideSharing('public', done, null, true).visibility, 'private');
  // The public copy never says who chose what.
  assert.equal(publicPlan(priv.plan).ownerPrivate, undefined);
});

test('store: a new plan is private; the owner shares it, makes it private again, deletes it', async () => {
  const prevCwd = process.cwd();
  const prevDb = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  process.chdir(mkdtempSync(path.join(tmpdir(), 'fj-public-')));
  try {
    const store = await import('../lib/tripStore.ts?public-trips');
    const lib = await import('../lib/tripLibrary.ts');
    const done = completePlan();
    const half = completePlan({ chosen: done.chosen.filter((c) => c.step !== 'stay') });
    const t = await store.saveShared({ id: null, ownerId: 'anon:A', plan: half, share: 'auto', authorName: '', forkedFrom: null });
    assert.equal(t.visibility, 'private');
    assert.equal(t.visibilitySetBy, 'auto');
    // Finished by auto-save: still private, not listed, 404 for others.
    const t2 = await store.saveShared({ id: t.id, ownerId: 'anon:A', plan: done, share: 'auto', authorName: '', forkedFrom: null });
    assert.equal(t2.id, t.id);
    assert.equal(t2.visibility, 'private', 'a finished plan is not shared automatically');
    assert.equal((await store.listPublicIds()).length, 0);
    assert.equal((await store.listPublicTrips('rome')).length, 0, 'not in the library');
    assert.equal(lib.viewTrip(t2, 'anon:B'), null, 'others get a 404');
    assert.equal(lib.viewTrip(t2, 'anon:A').isOwner, true, 'the owner sees it');
    // The owner shares it.
    const pub = await store.saveShared({ id: t.id, ownerId: 'anon:A', plan: done, share: 'public', authorName: '', forkedFrom: null });
    assert.equal(pub.visibility, 'public');
    assert.equal(pub.visibilitySetBy, 'owner');
    assert.deepEqual((await store.listPublicIds()).map((x) => x.id), [t.id]);
    assert.equal((await store.listPublicTrips('rome')).length, 1);
    const seen = lib.viewTrip(pub, null);
    assert.equal(seen.isOwner, false);
    assert.equal(seen.authorName, 'A Fujin traveller');
    assert.ok(!('startDate' in seen.plan) && !('origin' in seen.plan), 'masked copy for others');
    // Someone else can't change it: their save makes a trip of their own.
    const other = await store.saveShared({ id: t.id, ownerId: 'anon:B', plan: done, share: 'private', authorName: '', forkedFrom: null });
    assert.notEqual(other.id, t.id);
    assert.equal((await store.getTrip(t.id)).visibility, 'public');
    // The next autosave keeps it public.
    assert.equal((await store.saveShared({ id: t.id, ownerId: 'anon:A', plan: done, share: 'auto', authorName: '', forkedFrom: null })).visibility, 'public');
    // Make private.
    const p = await store.saveShared({ id: t.id, ownerId: 'anon:A', plan: done, share: 'private', authorName: '', forkedFrom: null });
    assert.equal(p.visibility, 'private');
    assert.equal((await store.listPublicIds()).length, 0, 'out of the sitemap');
    assert.equal((await store.listPublicTrips('rome')).length, 0, 'out of the library');
    assert.equal(lib.viewTrip(p, 'anon:B'), null, '404 again for others');
    // The next autosave keeps it private.
    assert.equal((await store.saveShared({ id: t.id, ownerId: 'anon:A', plan: done, share: 'auto', authorName: '', forkedFrom: null })).visibility, 'private');
    assert.equal(await store.deleteTrip(t.id, 'anon:A'), true);
    assert.equal(await store.getTrip(t.id), null);
  } finally {
    process.chdir(prevCwd);
    if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
  }
});

test('SEO: a clean, stable /trips/ address from cities and days; old addresses redirect', () => {
  const plan = completePlan();
  assert.equal(tripSlug(plan), 'rome-5-days');
  assert.equal(tripPath('AbCdEfGhIjK', plan), '/trips/rome-5-days-AbCdEfGhIjK');
  assert.equal(idFromSlug('rome-5-days-AbCdEfGhIjK'), 'AbCdEfGhIjK');
  assert.equal(idFromSlug('AbCdEfGhIjK'), 'AbCdEfGhIjK');
  assert.equal(idFromSlug('a-b_c-d-e-f'), 'a-b_c-d-e-f', 'an id with dashes is still an id');
  assert.equal(idFromSlug('lisbon-and-porto-7-days-x-y_z-1-2-3'), 'x-y_z-1-2-3');
  assert.equal(idFromSlug('../etc'), null);
  assert.equal(tripSlug({ stops: [{ city: 'São Paulo' }, { city: 'Rio de Janeiro' }], days: [1, 2, 3] }), 'sao-paulo-rio-de-janeiro-3-days');
  // The title the traveler wrote is never in the address.
  assert.ok(!tripPath('AbCdEfGhIjK', plan).toLowerCase().includes('tom'));

  const page = src('../app/trips/[id]/page.tsx');
  assert.match(page, /permanentRedirect\(path\)/, 'plain ids and old slugs go to the one address');
  assert.match(page, /const plan = publicPlan\(trip\.plan\);\n  const title/, 'metadata comes from the public copy');
  assert.match(page, /alternates: \{ canonical: url \}/);
  assert.match(page, /openGraph: \{ title, description, url, type: 'article'/);
  assert.match(page, /'@type': 'TouristTrip'/);
  assert.match(page, /'@type': 'ItemList'/);
  assert.match(page, /robots: indexable \? undefined : \{ index: false, follow: true \}/);
  assert.match(page, /Prices as planned on \$\{pricedOn\}/);
  assert.match(page, /Remix in chat/);
  assert.match(page, /Use this trip/);
  assert.match(page, /openstreetmap\.org\/export\/embed\.html/);
  assert.match(page, /<OwnerActions /);
  assert.match(page, /<PackageTours /);
  assert.match(src('../app/sitemap.ts'), /\$\{SITE_URL\}\$\{tripPath\(t\.id, t\.plan\)\}/);
  for (const p of ['/trains', '/food', '/packages']) assert.match(src('../app/sitemap.ts'), new RegExp(`'${p}'`));
});

test('reuse: opening a public plan makes no AI call and brings its picks', () => {
  const route = src('../app/api/trips/[id]/reuse/route.ts');
  assert.match(route, /plan: reusePlan\(trip\.plan\)/);
  assert.ok(!/anthropic|runPlanner|messages\.create/i.test(route));
  const planner = src('../components/planner/Planner.tsx');
  assert.match(planner, /const mine = plan\.chosen \?\? \[\];/);
  assert.match(planner, /No AI needed — saved plan/);
  assert.match(planner, /Prices are estimates from/);
  assert.match(planner, /share: 'auto'/);
  assert.ok(!/consent/.test(planner), 'no leftover private-by-default consent');
});

test('library: filters by length and budget', () => {
  const card = (days, budget) => ({ id: `${days}${budget}`, days, budget });
  const cards = [card(3, 'budget'), card(5, 'mid'), card(10, 'luxury'), card(20, 'mid')];
  assert.deepEqual(filterCards(cards, { days: 'week' }).map((c) => c.days), [5]);
  assert.deepEqual(filterCards(cards, { budget: 'mid' }).map((c) => c.days), [5, 20]);
  assert.deepEqual(filterCards(cards, { days: 'long', budget: 'mid' }).map((c) => c.days), [20]);
  assert.equal(filterCards(cards, {}).length, 4);
});

test('TourRadar: the eight curated Share links, tracked, matched by country', () => {
  assert.equal(TOURRADAR_SHARE_LINKS.length, 8);
  for (const l of TOURRADAR_SHARE_LINKS) {
    const u = new URL(l.url);
    assert.equal(u.hostname, 'travelagents.tourradar.com');
    assert.equal(u.searchParams.get('utm_source'), 'partner-traveller-1478799');
    assert.equal(u.searchParams.get('utm_campaign'), 'share_tdp');
  }
  assert.deepEqual(tourRadarLinksFor(['Rome', 'Italy']).map((l) => l.title), ['Italian Discovery']);
  assert.deepEqual(tourRadarLinksFor(['Lisbon', 'Portugal']), []);
  assert.equal(linkCarriesTracking('tourradar'), true);
});

test('Travelpayouts: the active short links, each "Search on X", pending programs absent', () => {
  assert.equal(TP_PARTNER_IDS.length, 15);
  for (const id of TP_PARTNER_IDS) {
    assert.ok(isTpShortLink(TP_PARTNERS[id].url), id);
    assert.equal(linkCarriesTracking(id), true);
    assert.equal(BOOK_SOURCE_NAMES[id], TP_PARTNERS[id].name);
  }
  for (const pending of ['headout', 'raileurope', 'hostelworld', 'eatwith', 'thefork', 'agoda', 'kiwi']) assert.equal(TP_PARTNERS[pending], undefined, pending);
  assert.equal(isTpShortLink('https://kiwitaxi.com/'), false);
  const trip = completePlan();
  const arrival = otherLinks('arrival', 'Rome', trip, {}, null);
  assert.deepEqual(arrival.map((l) => l.label), ['Search on Kiwitaxi ↗', 'Search on GetTransfer ↗', 'Search airport taxis on Booking.com ↗']);
  assert.ok(arrival.every((l) => /may earn a commission/.test(l.disclosure)));
  const acts = otherLinks('activities', 'Rome', trip, {}, null).map((l) => l.label);
  for (const l of ['Search on KKday ↗', 'Search on WeGoTrip ↗', 'Search on Go City ↗']) assert.ok(acts.includes(l), l);
  const extras = tripExtras({}).map((x) => x.link.label);
  // Bounce is live (Dec 24, 2026) and takes the one luggage card from Radical Storage.
  for (const l of ['Search on Bounce ↗', 'Search on Go City ↗', 'Search on Yesim ↗', 'Search on AirHelp ↗']) assert.ok(extras.includes(l), l);
});
