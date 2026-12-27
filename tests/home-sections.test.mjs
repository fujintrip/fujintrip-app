// Home page sections in the owner's order (Dec 26, 2026): each renders only
// with real content, personal parts disclose their source and can be cleared,
// partner buttons read "Book it now" / "Search deals" with the partner small,
// in a new tab, hrefs untouched.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/home-sections.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register('./tsx-hooks.mjs', import.meta.url);
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const html = (C, props) => renderToStaticMarkup(React.createElement(C, props));

test('home: the eleven sections in the owner order, no mascot, no old shelves', () => {
  const home = read('components/home/Home.tsx');
  const order = ['<HeroSearch />', '<AiPlanner />', '<RecentActivity />', '<StillLooking />', 'NEXT_PUBLIC_ADSENSE_SLOT_HOME_MID', 'id="deals-h"', '<LiveHotelDeals />', 'NEXT_PUBLIC_ADSENSE_SLOT_HOME_FOOTER', '<RecentPlans ', '<ExploreWorld ', '<PeopleExperience '];
  const at = order.map((x) => home.indexOf(x));
  at.forEach((i, n) => assert.ok(i > 0, `${order[n]} present`));
  for (let n = 1; n < at.length; n++) assert.ok(at[n] > at[n - 1], `${order[n]} after ${order[n - 1]}`);
  assert.doesNotMatch(home, /BrandScene|BrandEmblem|K[oō]rin|fujin-wind-god/, 'no mascot or Kōrin on home');
  assert.doesNotMatch(home, /<PartnerStrip|promos|Trending destinations|aiStrip/, 'old shelves gone');
  assert.match(home, /hotelsLive && \(\s*<Suspense fallback=\{<HotelSkeleton \/>\}>/, 'hotel deals stream behind a skeleton, only when live');
  assert.doesNotMatch(read('components/home/Home.tsx').slice(home.indexOf('function HotelSkeleton'), home.indexOf('export default')), /<h2|<h3/, 'no title on a skeleton');
});

test('BookCta: Book it now / Search deals, partner small, new tab, href exact', async () => {
  const { default: BookCta } = await import('../components/home/BookCta.tsx');
  const href = 'https://travelagents.tourradar.com/t/123?utm_source=partner-traveller-1478799&x=1';
  const a = html(BookCta, { href, partner: 'TourRadar', bookable: true });
  assert.match(a, />Book it now</);
  assert.match(a, /on TourRadar · you book and pay there/);
  assert.match(a, /target="_blank"/);
  assert.match(a, /rel="sponsored noopener noreferrer"/);
  assert.ok(a.includes(`href="${href.replace(/&/g, '&amp;')}"`), 'href passed through exactly');
  assert.doesNotMatch(a, /commission|may earn/i);
  assert.match(html(BookCta, { href: 'https://www.expedia.com/', partner: 'Expedia', bookable: false }), />Search deals<.*on Expedia · you book and pay there/s);
});

test('activity log: device only, safe links, newest first, deduped, capped; Clear forgets the last search too', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = globalThis.window ?? { dispatchEvent() {} };
  if (!globalThis.window.dispatchEvent) globalThis.window.dispatchEvent = () => {};
  const A = await import('../lib/activity.ts');
  assert.deepEqual(A.parseActivity('[{"kind":"clicked","title":"x","href":"javascript:alert(1)","at":"2026-12-26T00:00:00Z"}]'), [], 'no script links');
  assert.deepEqual(A.parseActivity('not json'), []);
  for (let i = 0; i < 15; i++) A.recordActivity({ kind: 'viewed', title: `Plan ${i}`, href: `/trips/p-${i}` });
  A.recordActivity({ kind: 'viewed', title: 'Plan 3 again', href: '/trips/p-3' });
  const list = A.loadActivity();
  assert.equal(list.length, A.ACTIVITY_MAX);
  assert.equal(list[0].title, 'Plan 3 again');
  assert.equal(list.filter((x) => x.href === '/trips/p-3').length, 1);
  store.set(A.LAST_SEARCH_KEY, '{"tab":"flights"}');
  A.clearActivity();
  assert.equal(store.has(A.ACTIVITY_KEY), false);
  assert.equal(store.has(A.LAST_SEARCH_KEY), false);
  assert.equal(A.activityWhen(new Date(Date.now() - 5 * 60000).toISOString()), '5 min ago');
});

test('last search: remembered with a readable label and a resume link; foreign values dropped', async () => {
  const R = await import('../lib/rememberSearch.ts');
  const q = { tab: 'flights', from: 'New York', to: 'Cairo', dest: '', depart: '2027-03-04', ret: '2027-03-14', travelers: 2, cabin: 'economy', guests: 2, rooms: 1 };
  assert.equal(R.searchPlace(q), 'New York → Cairo');
  assert.equal(R.searchDates(q), 'Mar 4 – Mar 14');
  assert.match(R.searchHref(q), /^\/search\?.*tab=flights/);
  assert.equal(R.parseLastSearch('{"tab":"evil"}'), null);
  assert.equal(R.parseLastSearch('{'), null);
  const app = read('components/FujinApp.tsx');
  assert.match(app, /rememberSearch\(q\);/, 'widget submits are remembered');
  assert.match(app, /if \(initialSearch\) rememberSearch\(initialSearch\);/, 'searches arriving by link are remembered');
  assert.match(read('app/trips/[id]/page.tsx'), /<ActivityPing\s+item=\{\{\s+kind: 'viewed'/, 'public plan views are noted');
});

test('sections 3, 4, 9, 11 and 7 are absent with no content (fresh profile, empty library, no live rates)', async () => {
  const { default: RecentActivity } = await import('../components/home/RecentActivity.tsx');
  const { default: StillLooking } = await import('../components/home/StillLooking.tsx');
  const { default: RecentPlans } = await import('../components/home/RecentPlans.tsx');
  const { default: PeopleExperience } = await import('../components/home/PeopleExperience.tsx');
  const { default: HotelDeals } = await import('../components/home/HotelDeals.tsx');
  assert.equal(html(RecentActivity, {}), '');
  assert.equal(html(StillLooking, {}), '');
  assert.equal(html(RecentPlans, { plans: [] }), '');
  assert.equal(html(PeopleExperience, { reviews: [] }), '');
  assert.equal(html(HotelDeals, { deals: [] }), '');
  const { loadHotelDeals } = await import('../lib/hotelDeals.ts');
  const prev = process.env.LITEAPI_API_KEY;
  delete process.env.LITEAPI_API_KEY;
  assert.deepEqual(await loadHotelDeals({}), [], 'no key → no section');
  if (prev !== undefined) process.env.LITEAPI_API_KEY = prev;
});

test('section 9: public plans with Use / Remix / PDF (no AI call), nights, dated estimate', async () => {
  const { default: RecentPlans } = await import('../components/home/RecentPlans.tsx');
  const plan = { id: 'abc123XYZ_1', path: '/trips/rome-5-days-abc123XYZ_1', title: 'Rome in 5 days', summary: '', cities: ['Rome'], countries: ['Italy'], days: 5, budget: 'mid', pace: 'moderate', travelers: '2 adults', bestValueUsd: 2400, authorName: 'x', reuseCount: 0, reviewCount: 0, avgOverall: null, avgAsPlanned: null, createdAt: '2026-12-20T10:00:00Z', nights: 4, photo: null };
  const out = html(RecentPlans, { plans: [plan] });
  assert.match(out, /href="\/\?reuse=abc123XYZ_1"/);
  assert.match(out, /href="\/\?reuse=abc123XYZ_1&amp;remix=1"/);
  assert.match(out, /href="\/\?pdf=abc123XYZ_1"/, 'PDF through the sign-in gate');
  assert.match(out, /4 nights · Rome/);
  assert.match(out, /estimate as planned, Dec 20, 2026/);
  assert.match(out, /uses no AI/);
  assert.doesNotMatch(read('app/page.tsx'), /SAMPLE_|demoPlans|seedPlans|fakePlan/, 'nothing seeded');
});

test('section 7: well-rated named hotels, live production only, Expedia search through the tracked builder', async () => {
  const H = await import('../lib/hotelDeals.ts');
  const d = H.dealDates(new Date('2026-12-26T12:00:00Z'));
  assert.equal(new Date(`${d.checkin}T12:00:00Z`).getUTCDay(), 5, 'a Friday');
  const city = H.HOTEL_DEAL_CITIES[0];
  const stays = [
    { hotelId: 'a', name: 'Hotel A', starClass: 4, rating: 8.7, reviewCount: 900, price: 410, nightlyPrice: 205, currency: 'USD', refundable: true },
    { hotelId: 'b', name: 'Hotel B', starClass: 3, rating: 6.9, reviewCount: 50, price: 150, nightlyPrice: 75, currency: 'USD', refundable: false },
  ];
  const deals = H.pickDeals(city, stays, d, '2026-12-26T12:00:00Z', { expediaId: 'CAMREF' });
  assert.deepEqual(deals.map((x) => x.name), ['Hotel A'], 'under 8/10 left out');
  assert.match(deals[0].href, /^https:\/\/www\.expedia\.com\/affiliate\?.*camref=CAMREF/);
  assert.match(read('lib/hotelDeals.ts'), /liteApiEnv\(\) !== 'production'\) return \[\]/, 'sandbox rates never shown');
  const { default: HotelDeals } = await import('../components/home/HotelDeals.tsx');
  const out = html(HotelDeals, { deals });
  assert.match(out, /Hotel A/);
  assert.match(out, /\$410/);
  assert.match(out, /live/);
  assert.match(out, /Free cancellation on this rate/);
  assert.match(out, />Search deals<.*on Expedia · you book and pay there/s);
  assert.match(out, /Live rates from LiteAPI, checked/);
});

test('section 10: approximate country disclosed, changeable, never guessed', async () => {
  const E = await import('../lib/exploreLinks.ts');
  assert.equal(E.countryFromHeaders((n) => ({ 'cf-ipcountry': 'eg' })[n] ?? null), 'EG');
  assert.equal(E.countryFromHeaders((n) => ({ 'cf-ipcountry': 'XX' })[n] ?? null), null);
  assert.equal(E.countryFromHeaders(() => null), null);
  const eg = E.countryByCode('EG');
  assert.ok(!E.flightRoutes(eg).some((r) => r.to === 'Cairo'), 'no flight to the hub itself');
  const { default: ExploreWorld } = await import('../components/home/ExploreWorld.tsx');
  const none = html(ExploreWorld, { detected: null });
  assert.match(none, /Choose your country/);
  assert.doesNotMatch(none, /Hotels in Egypt|Hotels in United States/);
  const withEg = html(ExploreWorld, { detected: 'EG' });
  assert.match(withEg, /Hotels in Egypt/);
  assert.match(withEg, /approximate, from your connection/);
  assert.match(withEg, /Change location/);
  assert.match(withEg, /does not store it/);
  assert.doesNotMatch(withEg, /\$\d/, 'links only, no prices');
});

test('section 11: only published, unhidden reviews; author anonymised', () => {
  const page = read('app/page.tsx');
  assert.match(page, /isPublicReview\(r\) && r\.highlight\.trim\(\)\.length >= 20/);
  assert.match(page, /author: shownAuthor\(r\.authorName\)/);
});

test('section 4: similar days are cached fares labelled with source and date', async () => {
  const { similarDays } = await import('../components/home/StillLooking.tsx');
  const cal = { available: true, configured: true, originIata: 'JFK', destIata: 'CAI', month: '2027-03', checkedAt: '2026-12-26', label: '', days: [
    { date: '2027-03-02', price: 610, currency: 'USD', source: 'aviasales', checkedAt: '2026-12-25' },
    { date: '2027-03-09', price: 540, currency: 'USD', source: 'aviasales', checkedAt: '2026-12-24' },
    { date: '2026-12-01', price: 100, currency: 'USD', source: 'aviasales', checkedAt: '2026-11-01' },
  ] };
  assert.deepEqual(similarDays(cal, '2027-03-02', '2026-12-26').map((d) => d.date), ['2027-03-09', '2027-03-02'], 'past days dropped, cheapest first');
  assert.deepEqual(similarDays({ ...cal, available: false }, '', '2026-12-26'), []);
  const src = read('components/home/StillLooking.tsx');
  assert.match(src, /cached · \$\{SOURCE\[d\.source\]\}, checked/);
  assert.match(src, /Refresh/);
});

test('trust wording: footer, AI box, privacy notes', async () => {
  assert.match(read('components/site/SiteFooter.tsx'), /Fujin may earn a commission on some partner links; it costs you nothing extra\./);
  assert.match(read('components/home/RecentActivity.tsx'), /Only on this device/);
  assert.match(read('components/home/RecentActivity.tsx'), /Clear history/);
  const { default: AiPlanner, AI_EXAMPLES } = await import('../components/home/AiPlanner.tsx');
  const out = html(AiPlanner, {});
  assert.match(out, /action="\/planner"/);
  assert.match(out, />.*Plan<\/button>/s);
  assert.equal((out.match(/<button type="button"/g) ?? []).length, AI_EXAMPLES.length);
});
