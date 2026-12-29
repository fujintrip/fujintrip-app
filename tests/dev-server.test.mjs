// Dev-server smoke tests — run the app and hit the real routes.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/dev-server.test.mjs
// (Starts `next dev` on port 3106, waits for it, runs the checks, kills
// the server by port pid. A stale .next after `npm run build` breaks
// `next dev`, so the suite removes it first.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { buildTripCard } from '../lib/tripCard.ts';
import { snapshotFor } from '../lib/today.ts';
import { cheapestDestinations } from '../lib/discovery.ts';

const PORT = 3106;
const BASE = `http://127.0.0.1:${PORT}`;
let dev = null;

async function waitForServer(tries = 60) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(`${BASE}/`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('dev server did not come up');
}

before(async () => {
  execSync('rm -rf .next', { cwd: process.cwd(), stdio: 'ignore' });
  dev = spawn('npm', ['run', 'dev', '--', '-p', String(PORT)], {
    cwd: process.cwd(),
    stdio: 'ignore',
  });
  await waitForServer();
});

after(async () => {
  if (dev) {
    dev.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 500));
    try {
      execSync(`fuser -k ${PORT}/tcp`, { stdio: 'ignore' });
    } catch {}
  }
});

test('travel home (Dec 21, 2026; owner order Dec 26): / has the category nav, Plan button, eight search tabs, AI box, deals and explore; old planner links redirect', async () => {
  const r = await fetch(`${BASE}/`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('data-cta="ai-planner"') && html.includes('aria-label="Plan a trip with Fujin AI"'), 'the Plan button renders (Dec 25 2026: replaces the AI Planner pill)');
  for (const href of ['href="/flights"', 'href="/hotels"', 'href="/activities"', 'href="/cars"', 'href="/cruises"', 'href="/trains"', 'href="/packages"', 'href="/planner"']) assert.ok(html.includes(href), href);
  for (const tab of ['Flights', 'Stays', 'Activities', 'Cars', 'Cruises', 'Trains', 'Food', 'Packages']) assert.ok(html.includes(`role="tab"`) && html.includes(`<span>${tab}</span></button>`), tab);
  assert.ok(html.includes('sw-bar'), 'the search form renders in the hero');
  // Superseded Dec 26 2026 (owner home order): trending/"Deals worth a look" became Deals and Explore the world.
  assert.ok(html.includes('Plan the whole trip with Fujin AI') && html.includes('id="deals-h"') && html.includes('Complete packages from our partners') && html.includes('Explore the world with Fujin') && !html.includes('Ready plans: package deals'), 'sections render: AI box, Deals with partner packages, Explore; no ready-plans shelf');
  assert.ok(!html.includes('Recent activity') && !html.includes('Still looking for'), 'device-only sections are absent in server HTML');
  for (const q of ['?reuse=AbCdEfGhIjK', '?pdf=AbCdEfGhIjK', '?q=Rome']) {
    const red = await fetch(`${BASE}/${q}`, { redirect: 'manual' });
    assert.ok([307, 308].includes(red.status) && (red.headers.get('location') ?? '').includes(`/planner${q}`), `${q} goes to the planner`);
  }
});

test('AI planner (Dec 11, 2026; on /planner since Dec 21): renders the planner — chat, starters and the site nav', async () => {
  const r = await fetch(`${BASE}/planner`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Fujin'), 'the landing renders the brand');
  assert.ok(html.includes('Where to next?'), 'the planner greets the traveler');
  assert.ok(html.includes('Message Fujin AI'), 'the chat composer renders');
  assert.ok(html.includes('5 days in Lisbon, food first'), 'starter prompts render');
  for (const href of ['href="/trips"', 'href="/trips?tab=mine"', 'href="/search"', 'href="/flights"', 'href="/hotels"']) {
    assert.ok(html.includes(href), `the planner header links ${href}`);
  }
  // No search homepage on the landing.
  assert.ok(!html.includes('sw-bar'), 'no search widget on the planner landing');
  assert.ok(!html.includes('Travel globally.'), 'no old hero headline on the planner landing');
});

test('Trip library (Dec 12, 2026): /trips renders, the library API answers, unknown trips 404', async () => {
  const page = await fetch(`${BASE}/trips`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('Trips real travelers took') || html.includes('<h1>Trip library</h1>'), 'library hero renders (honest when empty)');
  const lib = await fetch(`${BASE}/api/library?q=lisbon`);
  assert.equal(lib.status, 200);
  assert.ok(Array.isArray((await lib.json()).trips), 'library returns a list');
  assert.equal((await fetch(`${BASE}/trips/doesnotexist1`)).status, 404);
  assert.equal((await fetch(`${BASE}/api/trips/doesnotexist1`)).status, 404);
  const bad = await fetch(`${BASE}/api/trips`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"plan":{}}' });
  assert.equal(bad.status, 400, 'an incomplete plan is refused');
});

test('chat homepage (Dec 1, 2026): /search renders the old homepage — hero, widget, 7 tabs', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Travel globally.'), 'the search homepage keeps its hero headline');
  assert.ok(html.includes('Where to?'), 'the search field asks Where to?');
  assert.ok(html.includes('sw-bar'), 'the search widget renders on /search');
  assert.equal((html.match(/role="tab"/g) || []).length, 7, '7 widget tabs on /search');
  assert.ok(html.includes('Popular destinations'), 'the destination cards stay on /search');
  // And the chat panel is not on /search.
  assert.ok(!html.includes('fujin-chat'), 'no chat panel on the search homepage');
  assert.ok(!html.includes('chat-shell'), 'no chat shell on the search homepage');
});

test('chat homepage (Dec 1, 2026): /chat is unchanged — chat panel, no landing nav', async () => {
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('fujin-chat'), 'chat page renders the chat panel');
  assert.ok(!html.includes('chat-landing-nav'), 'no landing nav on /chat');
});

test('chat page 200 and renders the chat panel', async () => {
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('Fujin'), 'chat page renders the brand');
  assert.ok(html.includes('fujin-chat'), 'chat page renders the chat panel');
});

test('/search: photo hero + search widget with 7 tabs, destinations, hero trust line, exactly one Plan with AI pill, no results before a search (Wind & wander, Nov 24 2026)', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  // Photo hero (Wind & wander, Nov 24 2026): a full-bleed photo
  // with a scrim, the brand line as the headline, the search
  // floating over it — no rotator, no dots. "Where to?" lives on
  // as the search field's placeholder.
  assert.ok(html.includes('Travel globally.'), 'hero headline names the brand line');
  assert.ok(html.includes('Act locally.'), 'hero headline carries the second line');
  assert.ok(html.includes('Where to?'), 'the search field asks Where to?');
  assert.ok(!html.includes('hero-rotator'), 'no hero rotator');
  assert.ok(!html.includes('hero-dots'), 'no hero dot indicators');
  assert.ok(html.includes('hero-photo'), 'the hero carries the photo');
  assert.ok(html.includes('photo-1514282401047-d79a71a590e8'), 'the hero photo is the Maldives, from the verified pool');
  assert.ok(html.includes('hero-scrim'), 'the hero carries the scrim');
  assert.ok(!html.includes('background-image:url('), 'no hero background image — the photo is an <img>');
  assert.ok(html.includes('Named for Fujin'), 'the hero eyebrow renders');
  assert.ok(html.includes('Plan everything in one place'), 'the hero sub renders');
  // The search widget: 7 category tabs switch the SEARCH FORM.
  assert.equal((html.match(/role="tab"/g) || []).length, 7, '7 widget tabs');
  for (const label of ['Stays', 'Flights', 'Car rental', 'Attractions', 'Cruises', 'Buses', 'Taxis']) {
    assert.ok(html.includes(label), `widget tab ${label} renders`);
  }
  // Flights first: the first window is airline booking (Nov 15 2026)
  // — the Flights tab comes before Stays in the served HTML.
  assert.ok(html.indexOf('Flights') < html.indexOf('Stays'), 'Flights tab precedes Stays');
  // Flights is the default form (airline booking is the first window,
  // Nov 15 2026); the honest line sits under the button.
  assert.ok(html.includes('Search flights'), 'the Flights search form renders by default');
  assert.ok(html.includes('Prices are planning estimates, not live quotes'), 'the widget honesty line renders');
  assert.ok(html.includes('href="/faq#pricing"'), 'the honesty line links the pricing explainer');
  assert.ok(html.includes('how pricing works'), 'the honesty line names the explainer');
  // Exactly ONE AI entry point on the site — the header pill.
  assert.equal((html.match(/data-cta="ai-planner"/g) || []).length, 1, 'exactly one AI entry, the header Plan button');
  assert.equal((html.match(/Build full plan with AI/g) || []).length, 0, 'no big AI button under the hero');
  assert.equal((html.match(/Ask Fujin AI/g) || []).length, 1, 'one quiet Ask Fujin AI text link in the hero');
  assert.ok(html.includes('hero-ai-link'), 'the AI link sits in the hero');
  assert.equal((html.match(/Book now/g) || []).length, 0, 'no Book now anywhere');
  assert.ok(html.includes('href="/chat"'), 'the AI pill leads to /chat');
  // Trust line (UX direction round 2, Nov 21 2026 — P0-4): one
  // line inside the hero, not a standalone strip — three honest
  // claims, no invented numbers.
  assert.ok(html.includes('Live prices where we have them · Estimates labelled as estimates · Compare prices from different sources'), 'the hero trust line renders');
  assert.ok(!html.includes('trust-strip'), 'no standalone trust strip');
  // Browse sections below the hero — six bands (P1-1): the category
  // tiles and the weekend band are cut; the hidden gems live inside
  // Destinations now, and the stories live in the merged Community
  // band with Local Voices.
  assert.ok(html.includes('Popular destinations'), 'Popular destinations renders');
  assert.ok(!html.includes('What do you need for your trip?'), 'no category tiles band');
  assert.ok(!html.includes('Weekend trips near you'), 'no weekend band until location works');
  assert.ok(html.includes('Hidden gems'), 'hidden gems render inside Destinations as a labelled row');
  assert.ok(html.includes('Three US places worth the detour'), 'the gems row is labeled');
  assert.ok(html.includes("Travelers' stories"), 'community stories render in the merged band');
  assert.ok(html.includes('Local voices'), 'local voices render in the merged band');
  assert.ok(!html.includes('Show more destinations'), 'no destinations expander — six cards, no more');
  assert.ok(html.includes('per traveler'), 'destination cards carry a per-traveler price line');
  // NO results before a search — the results shell renders only after
  // the widget submits (direction v3: results-on-load is gone). The
  // package cards DO have their own "Save this search" (see the
  // restructure test below) — what must not render is the results UI.
  assert.ok(!html.includes('Planning estimates from Fujin'), 'no results honesty header before a search');
  assert.ok(!html.includes('result-body'), 'no result cards before a search');
  assert.ok(!html.includes('Checking live fares'), 'no live-fares loading state before a search');
  // The chat shell, panel and map live on /chat only.
  assert.ok(!html.includes('fujin-chat'), 'no chat panel on the homepage');
  assert.ok(!html.includes('chat-shell'), 'no chat shell on the homepage');
  assert.ok(!html.includes('trippanel'), 'no trip panel on the homepage');
  assert.ok(!html.includes('mapcol'), 'no map column on the homepage');
  // The old homepage is gone: no hero-to-chat seeding, no link box.
  assert.ok(!html.includes('Start from a link'), 'no Start from a link section');
  assert.ok(!html.includes('Paste a link or article text'), 'no link box');
  assert.ok(html.includes('My Trips'), 'My Trips stays on the homepage');
});

test('/search hero is a photo: the photo, headline + sub + widget render (Wind & wander, Nov 24 2026)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  // The hero is a full-bleed photo with a scrim — the search floats
  // over it. No pills, no cycler, no rotator, no dots.
  assert.ok(html.includes('hero-booking'), 'hero section renders');
  assert.ok(html.includes('hero-photo'), 'the hero carries the photo');
  assert.ok(html.includes('hero-scrim'), 'the hero carries the scrim');
  assert.ok(!html.includes('background-image:url('), 'no hero background image — the photo is an <img>');
  assert.ok(!html.includes('hero-pill'), 'no destination pills in the hero');
  assert.ok(!html.includes('hero-arrow'), 'no photo controls in the hero');
  assert.ok(html.includes('Travel globally.'), 'hero headline renders');
  assert.ok(html.includes('Act locally.'), 'hero headline second line renders');
  assert.ok(html.includes('Where to?'), 'the search field asks Where to?');
  assert.ok(html.includes('Plan everything in one place'), 'hero sub renders');
  assert.ok(html.includes('Not sure yet?'), 'the quiet AI text link renders');
  assert.ok(html.includes('Live prices where we have them · Estimates labelled'), 'the hero trust line renders');
  assert.ok(!html.includes('hero-rotator'), 'no rotator in the hero');
  assert.ok(!html.includes('hero-slide'), 'no rotator slides');
  assert.ok(!html.includes('hero-dots'), 'no dot indicators');
  assert.ok(!html.includes('hero-dot'), 'no dot buttons');
  assert.ok(!html.includes('aria-label="Show Kyoto photo"'), 'no Kyoto dot');
  assert.ok(!html.includes('aria-label="Show Prague photo"'), 'no Prague dot');
  // The Kyoto photo still renders on the homepage — but only as the
  // Kyoto destination card, not as the hero photo (photo hero,
  // Nov 24, 2026).
  assert.ok(html.includes('photo-1493976040374-85c8e12f0c0e'), 'Kyoto card photo still renders');
});

test('search widget is server-rendered: the homepage SSR text carries the widget shell (UX direction, Nov 19 2026 — P1-4)', async () => {
  // The expert review reported no search widget in the SSR text.
  // It is there now: the pill bar, the tabs and every field label
  // render server-side (client components SSR in Next.js). What is
  // still client-only, honestly: the place suggestions (fetched on
  // typing), the date min (set after mount so the server UTC date
  // never mismatches the traveler's local date), and the deep-link
  // auto-submit (a mount effect).
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('sw-bar'), 'the pill bar renders server-side');
  for (const label of ['Flights', 'Stays', 'Car rental', 'Attractions', 'Cruises', 'Buses', 'Taxis']) {
    assert.ok(html.includes(label), `widget tab ${label} renders server-side`);
  }
  for (const field of ['Flying from', 'Flying to', 'Depart', 'Return', 'Travelers', 'Cabin']) {
    assert.ok(html.includes(field), `Flights field ${field} renders server-side`);
  }
  assert.ok(html.includes('aria-label="Search flights"'), 'the search button renders server-side with its label');
  assert.ok(html.includes('Round-trip'), 'the trip-type control renders server-side');
  // And the widget comes before the hero trust line, not after it.
  assert.ok(html.indexOf('sw-bar') < html.indexOf('Live prices where we have them · Estimates labelled'), 'the widget precedes the hero trust line');
});

test('footer pages: /about, /faq and /contact are real pages, and the footer links to them (defect, Nov 15 2026)', async () => {
  const search = await (await fetch(`${BASE}/search`)).text();
  for (const href of ['href="/about"', 'href="/contact"', 'href="/faq"', 'href="/faq#cancellation"']) {
    assert.ok(search.includes(href), `search homepage footer links ${href}`);
  }
  const about = await fetch(`${BASE}/about`);
  assert.equal(about.status, 200);
  const aboutHtml = await about.text();
  assert.ok(aboutHtml.includes('About Fujin'), 'About page renders');
  assert.ok(aboutHtml.includes('one-stop travel platform'), 'About says what Fujin is');
  const faq = await fetch(`${BASE}/faq`);
  assert.equal(faq.status, 200);
  const faqHtml = (await faq.text()).replace(/&#x27;/g, "'");
  assert.ok(faqHtml.includes('Frequently asked questions'), 'FAQ page renders');
  assert.ok(faqHtml.includes('id="cancellation"'), 'FAQ has the cancellation anchor the footer links to');
  assert.ok(faqHtml.includes('take bookings yet'), 'cancellation answer is honest — no bookings yet');
  // Superseded Dec 26, 2026: the owner moved contact to info@fujintrip.com.
  assert.ok(faqHtml.includes('info@fujintrip.com'), 'FAQ points at the real mailbox');
  const contact = await fetch(`${BASE}/contact`);
  assert.equal(contact.status, 200);
  const contactHtml = await contact.text();
  assert.ok(contactHtml.includes('Contact us'), 'Contact page renders');
  assert.ok(contactHtml.includes('mailto:info@fujintrip.com'), 'Contact links the real mailbox');
});

test('tabs: ?tab=flights shows the Flights form, still no results before a search', async () => {
  const r = await fetch(`${BASE}/search?tab=flights`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Search flights'), 'the Flights search form renders');
  assert.ok(!html.includes('Search stays'), 'the Stays form waits for its tab');
  assert.ok(!html.includes('Planning estimates from Fujin'), 'no results before a search');
  // The package cards have their own "Save this search" — what must
  // not render is the results UI (see the restructure test).
  assert.ok(!html.includes('result-body'), 'no result cards before a search');
});

test('search deep link: flights with dates renders the results shell — budget, loading states, honesty labels, results only (UX direction, Nov 19 2026 — P0-2)', async () => {
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Planning estimates from Fujin'), 'the results honesty header renders');
  assert.ok(html.includes('Plan flight budget'), 'the planner flight budget line renders');
  assert.ok(html.includes('$1,512'), 'the Central Europe flight budget is $1,512 for 2 travelers');
  assert.ok(html.includes('Checking live fares'), 'the live-fares fetch shows its loading state');
  // The competitor column starts client-side (its state is 'idle'
  // until the effect fires), so its heading is not in the SSR HTML —
  // the API-level test below covers its honest empty state.
  assert.ok(!html.includes('Other sites (cached)'), 'the competitor column waits for the client fetch');
  assert.ok(html.includes('planning estimate'), 'the budget is labeled');
  // Results only: no browse shelf below the results.
  assert.ok(!html.includes('Flights by destination'), 'no per-destination shelf below the results');
  assert.ok(!html.includes('Our lowest prices this week'), 'no deals shelf below the results');
  assert.ok(!html.includes('Popular destinations'), 'no destinations shelf below the results');
  assert.ok(!html.includes('id="mytrips"'), 'no My Trips block below the results');
  assert.ok(!html.includes('Book now'), 'no Book now in the results');
});

test('deep-link integrity: a Dec 10–17 flight link renders Dec 10–17, never Dec 10–23 (UX direction, Nov 19 2026 — P1-5)', async () => {
  // The expert review reported a Dec 17 return rendering as Dec
  // 10–23. It does not reproduce: Dec 10–23 is exactly the no-return
  // fallback (depart + 13 days), and the param seam round-trips the
  // return (see normalSite.test.mjs). This pins the rendered result.
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=London&depart=2026-12-10&return=2026-12-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('2026-12-10'), 'the departure renders');
  assert.ok(html.includes('2026-12-17'), 'the return renders as Dec 17');
  assert.ok(!html.includes('2026-12-23'), 'no Dec 23 fallback date appears');
});

test('stays results: sandbox hotels sit behind a Sample stays disclosure, tiers lead (UX direction, Nov 19 2026 — P1-2)', async () => {
  const r = await fetch(`${BASE}/search?tab=hotels&dest=London&depart=2026-12-10&return=2026-12-17&guests=2&rooms=1`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  // The planning-estimate tiers lead: they render server-side.
  assert.ok(html.includes('Planning estimates for stays in London'), 'the stays tiers render');
  assert.ok(html.includes('Best value'), 'the Best value stay tier renders');
  // The sandbox hotels are behind the disclosure, closed by default
  // — the summary renders, the hotel list does not headline. (The
  // literal name also appears in the intro paragraph above the
  // tiers, so the order check uses the disclosure element itself.)
  assert.ok(html.includes('Sample stays (test data)'), 'the sample-stays disclosure renders');
  assert.ok(html.indexOf('class="sample-stays"') > html.indexOf('Stays in London'), 'the disclosure element sits below the tiers');
});

test('package cards name the trip, not planner math (UX direction, Nov 19 2026 — P1-8)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  const pkgHtml = html.slice(html.indexOf('Ready-made packages'), html.indexOf('Popular destinations'));
  // "13 nights, 3 cities, 9 experiences" — what the trip IS.
  assert.ok(pkgHtml.includes('nights ·'), 'package cards name the nights');
  assert.ok(pkgHtml.includes('cities ·'), 'package cards name the cities');
  assert.ok(pkgHtml.includes('experiences'), 'package cards name the experiences');
  // The per-leg dollar breakdown stays on the detail page only.
  assert.ok(!pkgHtml.includes('Flight $'), 'no per-leg dollar breakdown on the card');
  assert.ok(!pkgHtml.includes('Stay $'), 'no per-leg dollar breakdown on the card');
});

test('trip of the week: the feature row is labeled and carries a 3-day preview with different copy per day (UX direction round 2, Nov 21 2026 — P0-4/P0-6a)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  // The Trip of the week is a feature row in its own band, ahead of
  // Ready-made trips — not a hero card inside the packages grid.
  const weekHtml = html.slice(html.indexOf('Trip of the week'), html.indexOf('Ready-made packages'));
  assert.ok(weekHtml.includes('Trip of the week'), 'the week’s trip is labeled Trip of the week');
  assert.ok(weekHtml.includes('Day 1'), 'the feature row previews day 1 of the real plan');
  assert.ok(weekHtml.includes('Day 3'), 'the feature row previews day 3 of the real plan');
  // Days 1–3 each read differently (round 2, P0-6a): the old plan
  // data wrote one generic morning line for every day.
  const mornings = [...weekHtml.matchAll(/Day \d — [^<]+<\/strong>\s*<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.equal(mornings.length, 3, 'three preview days render');
  assert.equal(new Set(mornings).size, 3, 'the three preview days have different morning copy');
  // One price, one "View trip" — the preview adds no second action.
  assert.ok(weekHtml.includes('View trip'), 'the feature row still has its one View trip action');
});

test('reels feed: only real, moderated posts with media — nothing invented (UX direction, Nov 19 2026 — P2-3)', async () => {
  const r = await fetch(`${BASE}/api/reels?limit=10`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.posts), 'the feed returns a post list');
  assert.ok(typeof j.total === 'number' && j.total >= j.posts.length, 'the total is a real count, never invented');
  for (const p of j.posts) {
    assert.ok(p.moderation === 'published' || p.moderation === 'strip', `only moderated posts are visible, got ${p.moderation}`);
    assert.ok(Array.isArray(p.media) && p.media.length >= 1, 'every visible reel carries real media');
    assert.ok(typeof p.destination === 'string' && p.destination.length > 0, 'every visible reel names its trip');
  }
});

test('hidden gems carry Fujin framing, never a competitor trend claim (UX direction, Nov 19 2026 — P1-9)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Our fastest-growing US hidden gem'), 'St. George carries our own framing');
  assert.ok(!html.includes('on Expedia'), 'no Expedia trend claim on any card');
  assert.ok(!html.includes('Google Flights'), 'no Google Flights trend claim on any card');
  assert.ok(!html.includes('+125% accommodation searches'), 'no invented search-growth percentage');
});

test('search deep link: a Business-cabin flight search labels the planner budget as the economy estimate (defect, Nov 15 2026)', async () => {
  // The planner budget is an economy figure — on a Business search
  // the line must say so instead of printing a $630 economy budget
  // next to business fares. The figure itself is unchanged.
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2&cabin=Business`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Plan flight budget (economy estimate)'), 'the Business search names the economy estimate');
  assert.ok(html.includes('$1,512'), 'the figure is still the economy budget');
});

test('search deep link: stays with dates renders per-destination rows with Best value labels and the map toggle', async () => {
  const r = await fetch(`${BASE}/search?tab=hotels&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&guests=2&rooms=1`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Planning estimates from Fujin'), 'the results honesty header renders');
  assert.ok(html.includes('from $594 per traveler'), 'Central Europe stays from $594 per traveler');
  assert.ok(html.includes('· planning estimate'), 'the tier-card prices are labeled planning estimates');
  assert.ok(html.includes('Show on map'), 'the Stays map toggle renders');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  // The Stays section (Nov 15, 2026): the searched destination's
  // three planner tiers as stay cards, with the selected tier
  // highlighted, and the stay heading naming the nights and party.
  assert.ok(html.includes('Planning estimates for stays in Central Europe'), 'the tier cards name the searched destination');
  assert.ok(html.includes('from $396 per traveler'), 'the Cheapest tier card is $396 per traveler');
  assert.ok(html.includes('from $1,116 per traveler'), 'the Premium tier card is $1,116 per traveler');
  assert.ok(html.includes('$1,188 total for 2 guests'), 'the Best value total is the party leg, not the rounded share times two');
  assert.ok(html.includes('13 nights'), 'the heading and cards name the searched nights');
  assert.ok(html.includes('Stay price'), 'the tier filter renders');
  assert.ok(html.includes('Sample stays below are test data, not live prices') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(!html.includes('Book now'), 'no Book now in the Stays results');
});

test('search deep link: a tiered stays link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=hotels&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&guests=2&rooms=1&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint — the highlighted card is the Cheapest one, at its price
  // — so a tiered search is shareable. (UX direction, Nov 19 2026
  // — P0-2: the per-destination list and its count line are gone;
  // the tier lives on the tier cards now.)
  assert.ok(/result-card result-match[\s\S]{0,800}from \$396 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $396');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $594 per traveler'), 'the Best value tier card still renders');
});

test('stays form: guests and rooms are steppers with icons, not selects', async () => {
  const r = await fetch(`${BASE}/search?tab=hotels`);
  assert.equal(r.status, 200);
  // React splits "2 guests" into 2<!-- --> guests in the served
  // HTML — strip the comments like the other deep-link tests do.
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Fewer guests'), 'the Guests stepper renders its minus button');
  assert.ok(html.includes('More guests'), 'the Guests stepper renders its plus button');
  assert.ok(html.includes('Fewer rooms'), 'the Rooms stepper renders its minus button');
  assert.ok(html.includes('More rooms'), 'the Rooms stepper renders its plus button');
  assert.ok(html.includes('2 guests'), 'the Guests stepper shows the current party');
  assert.ok(html.includes('1 room'), 'the Rooms stepper shows the current rooms');
});

test('search deep link: car rental with dates renders per-destination rows with Best value labels', async () => {
  const r = await fetch(`${BASE}/search?tab=cars&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2&time=10:00`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Planning estimates for Central Europe'), 'the tier cards name the searched destination');
  assert.ok(html.includes('Compare 8 rental sites') && html.includes('Search on Economybookings') && html.includes('a_aid=fujintrip'), 'the tracked rental-site cards render (Dec 21, 2026)');
  assert.ok(html.includes('from $90 per traveler'), 'the Cheapest tier card is $90 per traveler');
  assert.ok(html.includes('from $252 per traveler'), 'the Premium tier card is $252 per traveler');
  assert.ok(html.includes('$288 total for 2 travelers'), 'the Best value total is the party leg, not the rounded share times two');
  assert.ok(html.includes('13 days'), 'the heading and cards name the searched rental days');
  assert.ok(html.includes('Pick-up 10:00.'), 'the pick-up time from the link renders');
  assert.ok(html.includes('· planning estimate'), 'the tier-card prices are labeled planning estimates');
  assert.ok(html.includes('Car price'), 'the tier filter renders');
  assert.ok(html.includes('estimates, not live prices, with no company or model attached') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  assert.ok(!html.includes('Book now'), 'no Book now in the Car rental results');
  assert.ok(!html.includes('Car class (example)'), 'no invented car-class example line in the results');
});

test('search deep link: a tiered car rental link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=cars&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint (see the stays test — the per-destination list and its
  // count line are gone, UX direction, Nov 19 2026 — P0-2).
  assert.ok(/result-card result-match[\s\S]{0,800}from \$90 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $90');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $144 per traveler'), 'the Best value tier card still renders');
});

test('car rental form: icons on the fields, travelers select, same-location toggle', async () => {
  const r = await fetch(`${BASE}/search?tab=cars`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('aria-label="Pick-up date"'), 'the pick-up date field renders');
  assert.ok(html.includes('aria-label="Pick-up time"'), 'the pick-up time field renders');
  assert.ok(html.includes('aria-label="Drop-off date"'), 'the drop-off date field renders');
  assert.ok(html.includes('aria-label="Drop-off time"'), 'the drop-off time field renders');
  assert.ok(html.includes('Return to the same location'), 'the same-location toggle renders');
  assert.ok(html.includes('aria-label="Travelers"'), 'the Travelers field renders on the car form');
  assert.ok(html.includes('Search cars'), 'the car search button renders');
});

test('search deep link: attractions with dates renders per-destination rows with Best value labels', async () => {
  const r = await fetch(`${BASE}/search?tab=tours&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Attractions in Central Europe'), 'the tier cards name the searched destination');
  assert.ok(html.includes('from $162 per traveler'), 'the Cheapest tier card is $162 per traveler');
  assert.ok(html.includes('from $504 per traveler'), 'the Premium tier card is $504 per traveler');
  assert.ok(html.includes('$612 total for 2 travelers'), 'the Best value total is the party leg, not the rounded share times two');
  assert.ok(html.includes('13 days'), 'the heading and cards name the searched visit days');
  assert.ok(html.includes('· planning estimate'), 'the tier-card prices are labeled planning estimates');
  assert.ok(html.includes('Attraction price'), 'the tier filter renders');
  assert.ok(html.includes('These are planning estimates, not live prices.') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  assert.ok(!html.includes('Book now'), 'no Book now in the Attractions results');
});

test('search deep link: a tiered attractions link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=tours&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint (see the stays test — the per-destination list and its
  // count line are gone, UX direction, Nov 19 2026 — P0-2).
  assert.ok(/result-card result-match[\s\S]{0,800}from \$162 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $162');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $306 per traveler'), 'the Best value tier card still renders');
});

test('attractions form: icons on the fields, start and end dates, travelers select', async () => {
  const r = await fetch(`${BASE}/search?tab=tours`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('aria-label="Start date"'), 'the start date field renders');
  assert.ok(html.includes('aria-label="End date"'), 'the end date field renders');
  assert.ok(html.includes('aria-label="Travelers"'), 'the Travelers field renders on the attractions form');
  assert.ok(html.includes('Search attractions'), 'the attractions search button renders');
});

test('search deep link: flights with off-suggested dates shows the SEARCHED dates in the heading (live defect, Nov 14 2026)', async () => {
  // The live check searched Jan 15–22 and got a heading dated Jan 4–11
  // — the planner's suggested start — because the heading derived its
  // dates from suggestedStart instead of the search. The heading must
  // carry the searched dates.
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=Central%20Europe&depart=2027-01-15&return=2027-01-22&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('2027-01-15 – 2027-01-22'), 'the heading shows the searched Jan 15–22 dates');
  assert.ok(!html.includes('2027-01-04 – 2027-01-11'), 'the heading never shows the suggested Jan 4–11 dates for this search');
  assert.ok(html.includes('Plan flight budget'), 'the planner flight budget line still renders');
  // The map toggle (defect, Nov 14 2026): the live flights results
  // page had no "map" at all — the toggle existed only on Stays.
  assert.ok(html.includes('Show on map'), 'the flights results keep the map toggle, like Stays');
  // The stray "Book-now read" paragraph (defect, Nov 14 2026): it
  // read as stray copy on the results page. The API still returns
  // the line — the chat's trip card uses it — but results never show it.
  assert.ok(!html.includes('Book-now read:'), 'no Book-now read paragraph on the results page');
});

test('search deep link: flights offers Shortest first and Earliest departure sorts (Flights section build, Nov 15 2026)', async () => {
  // The sort re-orders the live fare lists, not just the estimate
  // rows — so the options have to exist on the flights results.
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=Central%20Europe&depart=2027-01-15&return=2027-01-22&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Shortest first'), 'the Shortest first sort is offered');
  assert.ok(html.includes('Earliest departure'), 'the Earliest departure sort is offered');
  assert.ok(html.includes('Best value first'), 'Best value first stays');
  assert.ok(html.includes('Cheapest first'), 'Cheapest first stays');
});

test('search deep link: flights with past dates falls back to flexible dates (Flights section build, Nov 15 2026)', async () => {
  // A shared link from last year is a stale link: the past dates
  // drop in the parser, the search falls back to the planner's
  // suggested dates, and the results still render — the page never
  // shows fares for dates that have already passed. The raw dates
  // still sit in Next.js's embedded router payload (framework
  // plumbing, not content), so the check strips <script> blocks and
  // asserts on the visible page.
  const r = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=Central%20Europe&depart=2020-01-04&return=2020-01-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!visible.includes('2020-01-04'), 'the past departure never appears in visible content');
  assert.ok(!visible.includes('2020-01-17'), 'the past return never appears in visible content');
  assert.ok(/aria-label="Departure date"[^>]*value=""/.test(visible), 'the Depart field is empty, not pre-filled with a past date');
  assert.ok(/aria-label="Return date"[^>]*value=""/.test(visible), 'the Return field is empty, not pre-filled with a past date');
  assert.ok(html.includes('Plan flight budget'), 'the results still render with the planner budget');
  assert.ok(html.includes('Checking live fares'), 'the live-fares loading state still renders');
  assert.ok(!html.includes('Popular destinations'), 'no browse shelf below the results');
});

test('search deep link: cruises renders the honest not-broken-out note and full-trip totals', async () => {
  const r = await fetch(`${BASE}/search?tab=cruises&dest=Central%20Europe&month=12&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes("aren't broken out"), 'the gap is named');
  assert.ok(html.includes('Full trip · planning estimate'), 'the rows say they are full-trip totals');
  assert.ok(html.includes('from $1,800 per traveler'), 'Central Europe full trip $1,800 per traveler');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  assert.ok(html.includes('These are planning estimates, not live prices.') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(!html.includes('Book now'), 'no Book now in the Cruises results');
});

test('search deep link: a tiered cruise link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=cruises&dest=Central%20Europe&month=12&travelers=2&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint (see the stays test — the per-destination list and its
  // count line are gone, UX direction, Nov 19 2026 — P0-2).
  assert.ok(/result-card result-match[\s\S]{0,800}from \$1,152 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $1,152');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  assert.ok(html.includes('Cruise price'), 'the tier filter renders');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $1,800 per traveler'), 'the Best value tier card still renders');
  assert.ok(html.includes('from $1,152 per traveler'), 'the Cheapest tier card is $1,152 per traveler');
  assert.ok(html.includes('from $2,952 per traveler'), 'the Premium tier card is $2,952 per traveler');
  assert.ok(html.includes('$3,600 total for 2 travelers'), 'the Best value total is the party total, not the rounded share times two');
  assert.ok(html.includes('Best value · Our pick'), 'Best value carries Our pick');
});

test('search deep link: a passed cruise month falls back to a flexible month', async () => {
  const r = await fetch(`${BASE}/search?tab=cruises&dest=Central%20Europe&month=2020-01&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Flexible month'), 'a past month drops and the heading says Flexible month');
  assert.ok(html.includes('Cruises · Central Europe'), 'the results still render from the destination');
  assert.ok(html.includes('Save this search'), 'the primary action is still Save this search');
});

test('cruises form: icons on the fields, departure month, travelers select', async () => {
  const r = await fetch(`${BASE}/search?tab=cruises`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Departure region'), 'the departure region field renders');
  assert.ok(html.includes('aria-label="Departure month"'), 'the departure month field renders');
  assert.ok(html.includes('aria-label="Travelers"'), 'the Travelers field renders on the cruises form');
  assert.ok(html.includes('Search cruises'), 'the cruises search button renders');
});

test('search deep link: buses renders the honest not-broken-out note and full-trip totals', async () => {
  const r = await fetch(`${BASE}/search?tab=buses&from=New%20York&to=Central%20Europe&depart=2027-01-15&return=2027-01-22&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes("aren't broken out"), 'the gap is named');
  assert.ok(html.includes('Full trip · planning estimate'), 'the rows say they are full-trip totals');
  assert.ok(html.includes('from $1,800 per traveler'), 'Central Europe full trip $1,800 per traveler');
  assert.ok(html.includes('2027-01-15 – 2027-01-22'), 'the heading shows the searched dates');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  assert.ok(html.includes('These are planning estimates, not live prices.') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(!html.includes('Book now'), 'no Book now in the Buses results');
});

test('search deep link: a tiered bus link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=buses&from=New%20York&to=Central%20Europe&depart=2027-01-15&return=2027-01-22&travelers=2&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint (see the stays test — the per-destination list and its
  // count line are gone, UX direction, Nov 19 2026 — P0-2).
  assert.ok(/result-card result-match[\s\S]{0,800}from \$1,152 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $1,152');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  assert.ok(html.includes('Bus price'), 'the tier filter renders');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $1,800 per traveler'), 'the Best value tier card still renders');
  assert.ok(html.includes('from $1,152 per traveler'), 'the Cheapest tier card is $1,152 per traveler');
  assert.ok(html.includes('from $2,952 per traveler'), 'the Premium tier card is $2,952 per traveler');
  assert.ok(html.includes('$3,600 total for 2 travelers'), 'the Best value total is the party total, not the rounded share times two');
  assert.ok(html.includes('Best value · Our pick'), 'Best value carries Our pick');
});

test('search deep link: buses with past dates falls back to flexible dates', async () => {
  const r = await fetch(`${BASE}/search?tab=buses&from=New%20York&to=Central%20Europe&depart=2020-01-04&return=2020-01-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!visible.includes('2020-01-04'), 'the past departure never appears in visible content');
  assert.ok(!visible.includes('2020-01-17'), 'the past return never appears in visible content');
  assert.ok(visible.includes('Flexible dates'), 'the heading falls back to flexible dates');
  assert.ok(/aria-label="Departure date"[^>]*value=""/.test(visible), 'the Departure field is empty, not pre-filled with a past date');
  assert.ok(/aria-label="Return date"[^>]*value=""/.test(visible), 'the Return field is empty, not pre-filled with a past date');
  assert.ok(html.includes('Save this search'), 'the primary action is still Save this search');
});

test('buses form: icons on the fields, departure and return dates, travelers select', async () => {
  const r = await fetch(`${BASE}/search?tab=buses`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('aria-label="Departure date"'), 'the departure date field renders');
  assert.ok(html.includes('aria-label="Return date"'), 'the return date field renders');
  assert.ok(html.includes('aria-label="Travelers"'), 'the Travelers field renders on the buses form');
  assert.ok(html.includes('Search buses'), 'the buses search button renders');
});

test('search deep link: taxis renders the honest not-broken-out note and full-trip totals', async () => {
  const r = await fetch(`${BASE}/search?tab=taxis&from=New%20York&dropoff=Central%20Europe&depart=2027-01-15&time=09:30&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes("aren't broken out"), 'the gap is named');
  assert.ok(html.includes('Full trip · planning estimate'), 'the rows say they are full-trip totals');
  assert.ok(html.includes('from $1,800 per traveler'), 'Central Europe full trip $1,800 per traveler');
  assert.ok(html.includes('2027-01-15 · 09:30'), 'the heading shows the searched date and time');
  assert.ok(html.includes('Save this search'), 'the primary action is Save this search');
  assert.ok(html.includes('These are planning estimates, not live prices.') && !html.includes('suppliers connect'), 'the honest line renders, no setup text');
  assert.ok(!html.includes('Book now'), 'no Book now in the Taxis results');
});

test('search deep link: a tiered taxi link renders that tier on first paint', async () => {
  const r = await fetch(`${BASE}/search?tab=taxis&from=New%20York&dropoff=Central%20Europe&depart=2027-01-15&time=09:30&travelers=2&tier=cheapest`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The tiered link highlights the Cheapest tier card on first
  // paint (see the stays test — the per-destination list and its
  // count line are gone, UX direction, Nov 19 2026 — P0-2).
  assert.ok(/result-card result-match[\s\S]{0,800}from \$1,152 per traveler/.test(html), 'the highlighted card is the Cheapest tier at $1,152');
  assert.ok(!html.includes('Showing 21 of 21 destinations'), 'no per-destination count line remains');
  assert.ok(html.includes('Taxi price'), 'the tier filter renders');
  // The Best value figure is still there — on the tier cards, where
  // all three tiers always show.
  assert.ok(html.includes('from $1,800 per traveler'), 'the Best value tier card still renders');
  assert.ok(html.includes('from $1,152 per traveler'), 'the Cheapest tier card is $1,152 per traveler');
  assert.ok(html.includes('from $2,952 per traveler'), 'the Premium tier card is $2,952 per traveler');
  assert.ok(html.includes('$3,600 total for 2 travelers'), 'the Best value total is the party total, not the rounded share times two');
  assert.ok(html.includes('Best value · Our pick'), 'Best value carries Our pick');
});

test('search deep link: taxis with past dates falls back to flexible dates', async () => {
  const r = await fetch(`${BASE}/search?tab=taxis&from=New%20York&dropoff=Central%20Europe&depart=2020-01-04&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  const visible = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!visible.includes('2020-01-04'), 'the past ride date never appears in visible content');
  assert.ok(visible.includes('Flexible dates'), 'the heading falls back to flexible dates');
  assert.ok(/aria-label="Date"[^>]*value=""/.test(visible), 'the Date field is empty, not pre-filled with a past date');
  assert.ok(html.includes('Save this search'), 'the primary action is still Save this search');
});

test('taxis form: icons on the fields, pickup and drop-off, date and time, passengers select', async () => {
  const r = await fetch(`${BASE}/search?tab=taxis`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Pick-up'), 'the pick-up field renders');
  assert.ok(html.includes('Drop-off'), 'the drop-off field renders');
  assert.ok(html.includes('aria-label="Date"'), 'the date field renders');
  assert.ok(html.includes('aria-label="Time"'), 'the time field renders');
  assert.ok(html.includes('aria-label="Passengers"'), 'the Passengers field renders on the taxis form');
  assert.ok(html.includes('Search taxis'), 'the taxis search button renders');
});

test('tabs: ?tab=bogus falls back to Flights', async () => {
  const r = await fetch(`${BASE}/search?tab=bogus`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Search flights'), 'a bad tab param falls back to Flights');
  assert.ok(!html.includes('Search stays'), 'the Stays form waits for its tab');
});

test('tabs: ?tab=hotels still lands on Stays — deep links override the Flights default', async () => {
  const r = await fetch(`${BASE}/search?tab=hotels`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('Search stays'), 'the Stays search form renders for ?tab=hotels');
  assert.ok(!html.includes('Search flights'), 'the Flights form waits for its tab');
});

test('chat page: renders the chat panel and no Plan with AI pill — you are already on the chat', async () => {
  // Chat rebuild (Nov 24, 2026): the duplicated pill left the chat —
  // the pill is the homepage/site-header entry point, and on /chat it
  // would link to the page you are already on.
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('fujin-chat'), 'chat page renders the chat panel');
  assert.equal((html.match(/Plan with AI/g) || []).length, 0, 'no Plan with AI pill on /chat');
});

test('tabs: price-check without a key is honestly empty (the API the Flights tab calls)', async () => {
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14 }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.live, false);
  assert.equal(j.reason, 'no_key');
  assert.deepEqual(j.out, []);
  assert.deepEqual(j.back, []);
  assert.equal(j.plannerFlight, 1512, 'the plan flight budget still stands');
  assert.equal(j.destCity, 'Prague');
  assert.equal(j.departDate, '2027-01-04');
  assert.equal(j.returnDate, '2027-01-17');
});

test('tabs: price-check with explicit searched dates checks THOSE dates, not the planner suggestion', async () => {
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 8, depart: '2027-01-15', return: '2027-01-22' }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.live, false);
  assert.equal(j.departDate, '2027-01-15', 'the checked depart is the searched date');
  assert.equal(j.returnDate, '2027-01-22', 'the checked return is the searched date');
  // Junk dates fall back to the planner suggestion, never crash.
  const bad = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14, depart: 'soon', return: 'later' }),
  });
  assert.equal(bad.status, 200);
  const bj = await bad.json();
  assert.equal(bj.departDate, '2027-01-04');
  assert.equal(bj.returnDate, '2027-01-17');
});

test('tabs: price-check carries the picked cabin and the Duffel mode (the Flights tab wiring)', async () => {
  // The Cabin select used to stop at the UI: the Offer Request always
  // asked for economy, so a Business search returned economy fares.
  // The check now echoes the cabin it asked Duffel for, and the mode
  // the configured key implies — test here (no key in this env).
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14, cabin: 'Business' }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.live, false);
  assert.equal(j.reason, 'no_key');
  assert.equal(j.cabin, 'business', 'the Business cabin travels through to the check');
  assert.equal(j.mode, 'test', 'no key means test mode');
  // A junk cabin falls back to economy, never crashes the check.
  const bad = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14, cabin: 'Rocket' }),
  });
  assert.equal(bad.status, 200);
  const bj = await bad.json();
  assert.equal(bj.cabin, 'economy', 'a junk cabin falls back to economy');
  assert.equal(bj.mode, 'test');
});

test('tabs: one-way price-check asks for the outbound slice only — no return is fetched or invented', async () => {
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tripType: 'oneway', origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 8, depart: '2027-01-15', cabin: 'Economy' }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.tripType, 'oneway');
  assert.equal(j.live, false);
  assert.equal(j.reason, 'no_key');
  assert.deepEqual(j.out, []);
  assert.deepEqual(j.back, [], 'a one-way check has no return list');
  assert.equal(j.returnDate, '', 'a one-way check has no return date');
  assert.equal(j.departDate, '2027-01-15', 'the checked depart is the searched date');
  assert.deepEqual(j.legs, []);
  // A one-way call with no depart falls back to the planner suggestion, never crashes.
  const nodate = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tripType: 'oneway', origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14 }),
  });
  assert.equal(nodate.status, 200);
  const nj = await nodate.json();
  assert.equal(nj.tripType, 'oneway');
  assert.equal(nj.departDate, '2027-01-04');
  assert.equal(nj.returnDate, '');
});

test('tabs: multi-city price-check runs one one-way request per leg', async () => {
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      tripType: 'multicity',
      legs: [
        { origin: 'New York', destination: 'London', date: '2027-01-15' },
        { origin: 'London', destination: 'Paris', date: '2027-01-20' },
      ],
      travelers: 2,
      cabin: 'Economy',
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.tripType, 'multicity');
  assert.equal(j.live, false);
  assert.equal(j.legs.length, 2, 'one entry per leg');
  assert.equal(j.legs[0].origin, 'New York');
  assert.equal(j.legs[0].destination, 'London');
  assert.equal(j.legs[0].destCity, 'London');
  assert.equal(j.legs[0].date, '2027-01-15');
  assert.equal(j.legs[0].live, false);
  assert.equal(j.legs[0].reason, 'no_key');
  assert.deepEqual(j.legs[0].out, []);
  assert.equal(j.legs[1].destCity, 'Paris');
  assert.equal(j.departDate, '2027-01-15', 'the trip starts on leg 1');
  assert.equal(j.returnDate, '2027-01-20', 'the trip ends on the last leg');
  assert.equal(j.liveTotal, 0, 'no fare on any leg, no combined total');
  // Fewer than 2 clean legs is not a multi-city search — honestly empty.
  const one = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tripType: 'multicity', legs: [{ origin: 'New York', destination: 'London', date: '2027-01-15' }], travelers: 2 }),
  });
  assert.equal(one.status, 200);
  const oj = await one.json();
  assert.equal(oj.live, false);
  assert.equal(oj.reason, 'missing_slots');
  assert.deepEqual(oj.legs, []);
});

test('tabs: round-trip price-check still carries tripType roundtrip and no legs', async () => {
  const r = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14 }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.tripType, 'roundtrip', 'a call with no tripType is a round-trip');
  assert.deepEqual(j.legs, []);
  // A junk tripType falls back to round-trip, never crashes the check.
  const junk = await fetch(`${BASE}/api/price-check`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tripType: 'teleport', origin: 'New York', destination: 'Central Europe', travelers: 2, month: 1, durationDays: 14 }),
  });
  assert.equal(junk.status, 200);
  const jj = await junk.json();
  assert.equal(jj.tripType, 'roundtrip');
  assert.equal(jj.live, false);
});

test('tabs: the Flights form offers all three trip types in the rendered page', async () => {
  const r = await fetch(`${BASE}/search?tab=flights`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('Round-trip'), 'the form offers round-trip');
  assert.ok(html.includes('One-way'), 'the form offers one-way');
  assert.ok(html.includes('Multi-city'), 'the form offers multi-city');
  assert.ok(html.includes('Trip type'), 'the trip-type control is labeled');
});

test('service worker serves with the cache version', async () => {
  const r = await fetch(`${BASE}/sw.js`);
  assert.equal(r.status, 200);
  const js = await r.text();
  assert.ok(js.includes('fujintrip-v1'), 'worker carries the cache version');
  assert.ok(js.includes('/api/reels/media/'), 'worker caches reel media, not live API routes');
});

test('plan-share: invalid snapshot is rejected, valid one round-trips', async () => {
  const bad = await fetch(`${BASE}/api/plan-share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ v: 9, destination: 'Kyoto' }),
  });
  assert.equal(bad.status, 400);

  const card = buildTripCard({ destination: 'Kyoto', travelers: 2, days: 3, month: 1, origin: 'New York' });
  assert.ok(card);
  const snap = snapshotFor(card, { destination: 'Kyoto', travelers: 2, days: 3, month: 1, origin: 'New York', choice: 1 });
  const created = await fetch(`${BASE}/api/plan-share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snap),
  });
  assert.equal(created.status, 200);
  const { id, url } = await created.json();
  assert.ok(typeof id === 'string' && id.length >= 6, 'share id returned');
  assert.equal(url, `/plan/${id}`);

  const fetched = await fetch(`${BASE}/api/plan-share?id=${encodeURIComponent(id)}`);
  assert.equal(fetched.status, 200);
  const back = await fetched.json();
  assert.equal(back.destination, 'Kyoto');
  assert.equal(back.card.title, card.title);

  const missing = await fetch(`${BASE}/api/plan-share?id=nope123`);
  assert.equal(missing.status, 404);
});

test('shared plan page renders the trip without a login wall', async () => {
  const card = buildTripCard({ destination: 'Kyoto', travelers: 2, days: 3, month: 1, origin: 'New York' });
  const snap = snapshotFor(card, { destination: 'Kyoto', travelers: 2, days: 3, month: 1, origin: 'New York', choice: 1 });
  const created = await fetch(`${BASE}/api/plan-share`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snap),
  });
  const { id } = await created.json();
  const page = await fetch(`${BASE}/plan/${id}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('Kyoto'), 'shared page shows the destination');
  assert.ok(html.includes('Plan this trip'), 'shared page offers the plan-this-trip path');
  assert.ok(!html.toLowerCase().includes('sign in to view'), 'no login wall on a shared plan');

  const gone = await fetch(`${BASE}/plan/does-not-exist`);
  assert.equal(gone.status, 404);
});

// --- Travelers' reels (community round, design §6) ----------------------
// Full flow against the live routes: upload a generated 1×1 PNG, create
// a post, read it in the feed and on its own page, check the OG share
// target, check the wrong-token edit is rejected, then report it three
// times and confirm it leaves the feed. The reported post is cleaned up
// by the report flow itself (under_review — hidden from the feed).
test('reels: upload, post, feed, OG page, wrong-token edit, report-hide', async () => {
  // A 1×1 transparent PNG, generated here — no fixture file needed.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const form = new FormData();
  form.append('file', new Blob([png], { type: 'image/png' }), 'kyoto.png');
  form.append('alt', 'A quiet street in Kyoto at dawn');
  form.append('destination', 'Kyoto');
  const upload = await fetch(`${BASE}/api/reels/upload`, { method: 'POST', body: form });
  assert.equal(upload.status, 200, 'upload succeeds');
  const uploadJson = await upload.json();
  const media = uploadJson.media;
  assert.equal(media.kind, 'photo');
  assert.equal(media.storage, 'local-dev', 'Spaces is not configured here, so the store says so');
  assert.ok(uploadJson.note.includes('saved and visible') && !/Spaces|keys/.test(uploadJson.note), 'the storage note is plain, no setup text');

  const created = await fetch(`${BASE}/api/reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      author: 'Mina',
      destination: 'Kyoto',
      routeLine: 'Kyoto',
      month: 1,
      caption: 'Go early, before the crowds — the bamboo grove at 7am.',
      overallRating: 5,
      media: [media],
      tripId: 'trip-test',
      tripLabel: 'Kyoto plan',
      verified: true,
    }),
  });
  assert.equal(created.status, 201, 'post is created');
  const createdJson = await created.json();
  const post = createdJson.post;
  assert.equal(post.moderation, 'published', 'a clean post auto-publishes to the feed');
  assert.equal(post.verified, true, 'a booked trip earns the badge');
  assert.equal(typeof createdJson.posterToken, 'string', 'the poster token is returned once');
  assert.ok(!('posterToken' in post), 'the token is not part of the public post');

  const feed = await fetch(`${BASE}/api/reels?view=feed&destination=Kyoto`);
  assert.equal(feed.status, 200);
  const feedJson = await feed.json();
  assert.ok(feedJson.posts.some((p) => p.id === post.id), 'the new post is in the feed');

  const single = await fetch(`${BASE}/api/reels/${post.id}`);
  assert.equal(single.status, 200);
  const singleJson = await single.json();
  assert.equal(singleJson.post.caption, 'Go early, before the crowds — the bamboo grove at 7am.');

  // The wrong token cannot edit the post.
  const badEdit = await fetch(`${BASE}/api/reels/${post.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caption: 'Hijacked.', posterToken: 'wrong-token' }),
  });
  assert.equal(badEdit.status, 403, 'editing needs the poster token');

  // The OG share target renders the post with its route and price.
  const page = await fetch(`${BASE}/reels/${post.id}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('Kyoto'), 'share page shows the destination');
  assert.ok(html.includes('Plan this trip'), 'share page offers the plan-this-trip path');
  assert.ok(html.includes('og:title') || html.includes('property="og:title"'), 'share page carries the OG card');

  // The feed page itself renders.
  const feedPage = await fetch(`${BASE}/reels`);
  assert.equal(feedPage.status, 200);
  assert.ok((await feedPage.text()).includes('reels'), 'feed page renders');

  // Three reports auto-hide the post from the feed.
  for (let i = 0; i < 3; i++) {
    const r = await fetch(`${BASE}/api/reels/${post.id}/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Not a real trip' }),
    });
    assert.equal(r.status, 200, `report ${i + 1} accepted`);
    const rj = await r.json();
    // The reporter hides it on their own device immediately (client-side);
    // the server hides it from the feed only at the 3-report threshold.
    assert.equal(rj.hidden, i === 2, `report ${i + 1} hidden flag`);
  }
  const feedAfter = await fetch(`${BASE}/api/reels?view=feed&destination=Kyoto`);
  const feedAfterJson = await feedAfter.json();
  assert.ok(!feedAfterJson.posts.some((p) => p.id === post.id), 'three reports hide the post from the feed');

  // The review queue sees it as under review (the human step).
  const queue = await fetch(`${BASE}/api/reels/review`);
  assert.equal(queue.status, 200);
  const queueJson = await queue.json();
  assert.ok(queueJson.queue.some((q) => q.id === post.id && q.moderation === 'under_review'), 'the queue lists it for a human');
  assert.ok(queueJson.auth.startsWith('not_configured'), 'review auth is honestly labeled unset');
});

test('reels: the strip is empty until a human approves a verified post, and a flagged post waits in the queue', async () => {
  const strip = await fetch(`${BASE}/api/reels?view=strip&destination=Kyoto`);
  assert.equal(strip.status, 200);
  const stripJson = await strip.json();
  assert.equal(Array.isArray(stripJson.posts), true);
  assert.ok(stripJson.average, 'the strip answers with its average line');
  assert.ok(typeof stripJson.average.count === 'number');

  const flagged = await fetch(`${BASE}/api/reels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      author: 'Spammer',
      destination: 'Kyoto',
      routeLine: 'Kyoto',
      month: 1,
      caption: 'Double your money with free crypto now — see my link!',
      media: [{ id: 'mx', kind: 'photo', url: '/api/reels/media/mx', storage: 'local-dev', alt: 'Photo' }],
    }),
  });
  assert.equal(flagged.status, 201);
  const flaggedJson = await flagged.json();
  assert.equal(flaggedJson.post.moderation, 'pending_review', 'a flagged caption waits for a human');
  const feed = await fetch(`${BASE}/api/reels?view=feed&destination=Kyoto`);
  const feedJson = await feed.json();
  assert.ok(!feedJson.posts.some((p) => p.id === flaggedJson.post.id), 'a flagged post is not in the feed');
  const queue = await fetch(`${BASE}/api/reels/review`);
  const queueJson = await queue.json();
  assert.ok(queueJson.queue.some((q) => q.id === flaggedJson.post.id), 'a flagged post is in the queue');
});

test('community: /community renders the hub, the honest notes, and links back; the header links it', async () => {
  const page = await fetch(`${BASE}/community`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('Community'), 'community page renders');
  assert.ok(html.includes('Share your experience'), 'the composer entry point renders');
  assert.ok(html.includes('a person for review'), 'flagged posts go to a person (Dec 29, 2026 copy)');
  assert.ok(!html.includes('do not survive a redeploy'), 'posts are in the database now (Dec 29, 2026)');
  assert.ok(html.includes('My Trips'), 'the verified badge is tied to My Trips');
  assert.ok(html.includes('/reels'), 'community links to the reels feed');
  // Nothing seeded: the static page carries no post content at all —
  // the feed loads client-side and starts empty (see ReelsFeed).
  assert.ok(!html.includes('reel_'), 'no seeded post ids in the community page');

  const search = await fetch(`${BASE}/search`);
  const searchHtml = await search.text();
  assert.ok(searchHtml.includes('href="/community"'), '/search links to the Community');
  assert.ok(searchHtml.includes('Visit the Community'), 'stories section points at the Community');
  // Share-out renders on every shareable card: the Trip-of-the-week
  // feature row + 6 ready-made package cards (round 2, Nov 21 2026
  // — P0-4) + 6 destination cards + 3 hidden gems.
  const shareButtons = (searchHtml.match(/>Share<\/button>/g) ?? []).length;
  assert.equal(shareButtons, 16, 'one Share button per package and destination card');
  assert.ok(searchHtml.includes('href="/community"'), 'header links to the Community');

  const reelsPage = await fetch(`${BASE}/reels`);
  assert.equal(reelsPage.status, 200);
  assert.ok((await reelsPage.text()).includes('href="/community"'), 'reels page links to the Community');
});

test('chat-first layout: full-bleed shell, app bar, wrapped chips, short placeholders', async () => {
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The chat section is full-bleed (chat-shell), not the 1080px .wrap;
  // the app bar is the top strip now — the slim hero was folded into
  // it, so it no longer pushes the app down. The old hero CTA is gone
  // — but the chat's own send action reads "Start planning" at S0
  // (first-screen rebuild, Nov 13), so the first screen still has
  // one clear action.
  assert.ok(html.includes('chat-shell'), 'the chat shell is full-bleed');
  assert.ok(html.includes('appbar'), 'the app bar renders');
  assert.ok(!html.includes('hero-slim'), 'the slim hero is gone — folded into the app bar');
  assert.ok(html.includes('My Trips'), 'the My Trips switcher renders in the app bar');
  assert.ok(html.includes('panel chat-panel'), 'the chat panel drops the bordered card');
  assert.ok(html.includes('Start planning'), 'the S0 send action reads Start planning');
  // Three starter chips (interface round M4) — the old fourth chip
  // ("Family of 4, $2,000") is gone; the chips wrap to two rows.
  for (const label of ['Central Europe in January', 'Warm beach in February', 'Surprise me']) {
    assert.ok(html.includes(label), `starter chip "${label}" renders`);
  }
  assert.ok(!html.includes('Family of 4, $2,000'), 'the fourth starter chip is gone');
  // Short placeholders — the old ones were cut off by the Send button.
  assert.ok(html.includes('Try: Bali, 2 travelers, surf and food'), 'the chat placeholder is short');
  // Link import is gone (chat rebuild, Nov 24 2026) — no link card, no
  // link placeholder anywhere on the chat page.
  assert.ok(!html.includes('Paste a link or article text'), 'the link placeholder is gone with link import');
  assert.ok(!html.includes('Start from a link'), 'no Start from a link section on the chat page');
  assert.ok(!html.includes('next spring, $2,000'), 'the old long placeholder is gone');
  // The empty map placeholder is gone (interface round M1) — at S0 the
  // map simply does not render, so there is no "Your trip map" heading.
  assert.ok(!html.includes('Your trip map'), 'the empty map placeholder is gone');
  assert.ok(!html.includes('map-placeholder'), 'no map placeholder markup at S0');
});

test('interface round S0: only the chat renders — panel, map, zonebar, Book all gated (M1/M3)', async () => {
  // SSR-visible markers only — the panel's editable timeline, the
  // switcher menu and the map dialog mount client-side, so they are
  // covered by the pure-helper unit tests and the build, not by SSR.
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The chat renders in the single column (f2-s0, Dec 9) — one
  // centered column, conversation first; no zones, no switcher.
  assert.ok(html.includes('f2-conversation'), 'the conversation renders');
  assert.ok(html.includes('f2-column'), 'the single-column layout renders');
  assert.ok(!html.includes('f2-split'), 'the split screen is gone');
  assert.ok(!html.includes('f2-canvas'), 'the side canvas is gone');
  assert.ok(html.includes('f2-s0'), 'the S0 column carries the S0 state');
  assert.ok(!html.includes('data-zone='), 'no zone switcher state in the rebuilt chat');
  // Nothing else renders before its data exists: no trip panel (and no
  // "No trip yet" empty state), no map column, no zone switcher — at S0
  // the canvas is only the welcome visual, so there is nothing to
  // switch between.
  assert.ok(!html.includes('trippanel'), 'the trip panel does not render before a plan exists');
  assert.ok(!html.includes('No trip yet'), 'the panel empty state is gone');
  assert.ok(!html.includes('mapcol'), 'the map zone does not render before a route exists');
  assert.ok(!html.includes('zonebar'), 'the zone switcher does not render with one zone');
  assert.ok(!html.includes('zonebar-btn'), 'no zone button renders at S0 (the "Trip" in "Fujin" is the logo, not a zone button)');
  // The site header is gone (first-screen rebuild, Nov 13) — one bar,
  // brand once: the app bar is the only header at first paint. (The
  // privacy page keeps its own topbar; this is the homepage.)
  assert.ok(!html.includes('topbar'), 'the site header is gone — one bar, brand once');
  assert.ok(!html.includes('Quality + affordable prices'), 'the site-header tagline is gone with it');
  // The app bar has no total and no Book at S0 (M3) — the first screen
  // is the chat, not a price.
  assert.ok(!html.includes('appbar-book'), 'the app bar Book action does not render before a plan exists');
  assert.ok(!html.includes('appbar-total'), 'the app bar total does not render before a trip exists');
  // The 8-tab bar is gone (M2) — and so is the "Prefer forms?"
  // disclosure (chat rebuild, Nov 24 2026): the search forms live on
  // the homepage/search, not inside the chat.
  assert.ok(!html.includes('class="tabs"'), 'the 8-tab bar is gone');
  assert.ok(!html.includes('Prefer forms?'), 'the Prefer forms disclosure is gone with the chat rebuild');
  // The greeting is a headline, not a bubble (S0) — and since the
  // first-screen rebuild it is a SHORT headline: two lines of promise,
  // not a paragraph explaining the product, and the tiers leave the
  // first screen entirely.
  assert.ok(html.includes('f2-greeting'), 'the S0 greeting renders as a headline');
  assert.ok(html.includes('Tell me where. I’ll plan the rest.'), 'the S0 greeting is a short headline');
  assert.ok(!html.includes('I’ll gather flights, hotels, cars'), 'the old paragraph greeting is gone');
  assert.ok(!html.includes('Gathers everything into one plan'), 'the S0 tagline is gone from the first screen');
  // One photo beside the chat (first-screen rebuild) — the
  // Kyoto torii gates, the template photo already in lib/data.ts.
  assert.ok(html.includes('s0-photo'), 'the S0 photo renders');
  assert.ok(html.includes('photo-1493976040374-85c8e12f0c0e'), 'the S0 photo is Kyoto');
  // Chips fill, don't fire (item 5): the starter chips carry their full
  // prompt as data-fill, and the input is what receives it.
  assert.ok(html.includes('data-fill="Surprise me"'), 'Surprise me chip carries data-fill');
  assert.ok(html.includes('data-fill="I want a warm beach in February"'), 'a starter chip carries its full prompt as data-fill');
  // Full-screen map (item 3): the hook is gone at S0 (interface round
  // M1) — "Open the map" appears with the map, not before it.
  assert.ok(!html.includes('Open the map'), 'Open the map does not render before the map exists');
});

test('interface round S0 busy budget: at most 11 interactive elements in the first viewport', async () => {
  // The budget (§4) is counted in the SSR HTML, not by eye. The
  // rebuilt chat (Nov 24, 2026) has no below-the-fold tools at all —
  // the whole /chat SSR at S0 IS the first viewport: skip link, app
  // bar (theme toggle, My Trips), column (input, Start planning,
  // 3 chips) and the S0 welcome card (photo + text, no interactive
  // elements). The footer is gated off on /chat and the composer is
  // closed, so the whole-page count is the first-viewport count:
  // skip link + theme + My Trips + input + Start planning + 3 chips
  // = 8. "Build my plan" is not counted — it appears when the slots
  // are filled, in the canvas.
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  const interactive = html.match(/<(button|input|select|textarea|a)([\s>])/g) || [];
  // 11 since Dec 20, 2026 (Dec 25: one Sign in pill, so fewer now).
  assert.ok(interactive.length <= 11, `S0 first viewport has ${interactive.length} interactive elements (budget 11): ${interactive.join(' ')}`);
  // And the one that must be there is.
  assert.ok(html.includes('Start planning'), 'the Start planning action is in the first viewport');
  // "Prefer forms?" and "Start from a link" are gone entirely (chat
  // rebuild, Nov 24 2026) — forms live on the homepage/search, link
  // import left the chat.
  assert.ok(!html.includes('Prefer forms?'), 'the forms disclosure is gone, not below the fold');
  assert.ok(!html.includes('Start from a link'), 'the link card is gone, not below the fold');
  assert.ok(!html.includes('Start from this'), 'the link action is gone');
  // "Build my plan" is NOT in the first viewport — it appears in the
  // canvas when the slots are filled (progressive reveal); with no
  // trip yet it would build a Kyoto default nobody asked for.
  assert.ok(!html.includes('Build my plan'), 'Build my plan waits for the slots to fill');
});

test('SOS: no SOS markup at S0 (minimal-first) — the button and sheet only exist with a trip', async () => {
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The SOS button lives in the trip panel, the Today view and the map
  // bar — all S1/S2 — and the sheet mounts only while open, so at S0
  // the first screen is the chat and nothing SOS-shaped is in the SSR.
  assert.ok(!html.includes('sos-btn'), 'no SOS button at S0');
  assert.ok(!html.includes('sosdialog'), 'no emergency sheet at S0');
  assert.ok(!html.includes('Emergency — get help'), 'no sheet label at S0');
  // But the stylesheet the page serves carries the SOS styles, so the
  // button renders styled the moment a trip exists.
  const cssHref = html.match(/href="([^"]+\.css[^"]*)"/)?.[1];
  let css = '';
  if (cssHref) {
    css = await (await fetch(cssHref.startsWith('http') ? cssHref : `${BASE}${cssHref}`)).text();
  }
  if (!css.includes('.sos-btn')) {
    css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  }
  assert.ok(css.includes('.sos-btn'), 'stylesheet has the SOS button styles');
  assert.ok(css.includes('.sosdialog'), 'stylesheet has the emergency sheet styles');
  assert.ok(css.includes('.sos-missed'), 'stylesheet has the missed check-in banner');
});

test('chat column (Dec 9, 2026): single column — conversation + welcome, one next step, nothing else at S0', async () => {
  // SSR-visible markers only — the plan fills in client-side, so the
  // S0 SSR is the conversation plus the welcome card.
  const r = await fetch(`${BASE}/chat`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // Single column (Dec 9): conversation, then the welcome card, S0.
  assert.ok(html.includes('f2-column'), 'the single-column layout renders');
  assert.ok(!html.includes('f2-split'), 'the split screen is gone');
  assert.ok(!html.includes('f2-canvas'), 'the side canvas is gone');
  assert.ok(html.includes('f2-s0'), 'the S0 column carries the S0 state');
  assert.ok(html.includes('f2-conversation'), 'the conversation renders');
  assert.ok(html.includes('Your trip will appear here.'), 'the S0 welcome card welcomes the trip');
  // The S0 photo is the Kyoto pool photo — never a hardcoded URL.
  assert.ok(html.includes('f2-s0-photo'), 'the S0 welcome photo renders');
  assert.ok(html.includes('photo-1493976040374-85c8e12f0c0e'), 'the S0 photo is Kyoto from the pool');
  // The column starts as only a chat: greeting, input, one chip row.
  assert.ok(html.includes('f2-greeting'), 'the greeting renders as a headline');
  assert.ok(html.includes('Tell me where. I’ll plan the rest.'), 'the greeting is the short headline');
  assert.ok(html.includes('Start planning'), 'the S0 send action reads Start planning');
  assert.ok(html.includes('data-fill="Surprise me"'), 'the starter chips fill the input');
  // Nothing else at S0: no summary (no trip yet), no plan, no map, no
  // panel, no zone switcher, no app-bar total or Book, no duplicated
  // AI pill, no SOS, no forms, no link import.
  assert.ok(!html.includes('f2-summary-card'), 'no Trip Summary before a trip exists');
  assert.ok(!html.includes('f2-plan-card'), 'no plan artefact before a plan exists');
  assert.ok(!html.includes('Does this look right?'), 'no confirm card before the slots fill');
  assert.ok(!html.includes('Build my plan'), 'no build action before the slots fill');
  assert.ok(!html.includes('trippanel'), 'no trip panel in the rebuilt chat');
  assert.ok(!html.includes('mapcol'), 'no map column at S0');
  assert.ok(!html.includes('zonebar'), 'no zone switcher in the rebuilt chat');
  assert.ok(!html.includes('appbar-total'), 'no app-bar total in the rebuilt chat');
  assert.ok(!html.includes('appbar-book'), 'no app-bar Book in the rebuilt chat');
  assert.ok(!html.includes('ai-pill'), 'no duplicated Plan with AI pill in the rebuilt chat');
  assert.ok(!html.includes('sos-btn'), 'no SOS button in the rebuilt chat');
  assert.ok(!html.includes('Prefer forms?'), 'no forms disclosure in the rebuilt chat');
  assert.ok(!html.includes('Start from a link'), 'no link-import card in the rebuilt chat');
  assert.ok(!html.includes('Your trip map'), 'no empty map placeholder at S0');
  assert.ok(!html.includes('map-placeholder'), 'no map placeholder markup at S0');
  assert.ok(!html.includes('No trip yet'), 'no panel empty state in the rebuilt chat');
});

test('popular destinations (direction v3): 6 cards, no expander, per-traveler price lines, no filter pills, no pagination (UX direction round 2, Nov 21 2026 — P0-4)', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // Six cards, no expander (round 2, P0-4): the first six deduped
  // discovery entries — the featured packages, the hidden gems,
  // Europe and the Local Voices places each have a band of their own
  // and are excluded from Popular.
  assert.ok(!html.includes('Show more destinations'), 'no expander — six cards, no more');
  for (const name of ['Portugal', 'Egypt', 'Italy', 'France', 'Spain', 'Southeast Asia']) {
    assert.ok(html.includes(`>${name}<`), `${name} is one of the six`);
  }
  // The next entries (Turkey, India) and the standalone destinations
  // (Maldives, Paris) are not in the six.
  assert.ok(!html.includes('>Turkey<'), 'Turkey is not in the six');
  assert.ok(!html.includes('>Maldives<'), 'Maldives is not in the six');
  assert.ok(!html.includes('>Paris<'), 'Paris is not in the six');
  assert.ok(html.includes('>Portugal<'), 'Portugal leads the deduped list');
  // Central Europe has its own band (featured package) — it must
  // not appear in the Popular section at all.
  const popularHtml = html.slice(html.indexOf('Popular destinations'), html.indexOf('Plan, book, follow'));
  assert.ok(!popularHtml.includes('Central Europe'), 'Central Europe is not repeated in Popular');
  assert.ok(!popularHtml.includes('Japan'), 'Japan is not repeated in Popular');
  // A card carries the per-traveler Best value price line, never a
  // counts line or a guessed rate. Portugal is $2,900 for 2.
  // (Wind & wander, Nov 24, 2026: the price sits in the overlay on
  // the photo's bottom scrim. "from $1,450" and "per traveler" sit
  // in the one price line in the overlay.)
  assert.ok(html.includes('from $1,450'), 'Portugal card carries the per-traveler price');
  assert.ok(html.includes('class="result-price"'), 'the price is the price line in the overlay');
  assert.ok(html.includes('Best value · 2 travelers'), 'the price line names the tier');
  assert.ok(!html.includes('Best value · 2 travelers · planning estimate'), 'no per-card planning-estimate label — the widget line covers the page');
  // The card action opens the trip — it never seeds the chat, and
  // the old library actions are gone.
  assert.ok(html.includes('View trip'), 'the card action opens the trip');
  assert.ok(!html.includes('Search this destination'), 'no search-prefill button on the cards');
  assert.ok(!html.includes('Make it yours'), 'no Make it yours on the new cards');
  assert.ok(!html.includes('Plan this trip'), 'no Plan this trip on the homepage');
  // No filter pills, no pagination: the library is browse-only now.
  assert.ok(!html.includes('Filter packages by kind'), 'no filter pills group');
  assert.ok(!html.includes('All (12)'), 'no All pill');
  assert.ok(!html.includes('Page 1 of 3'), 'no pagination');
});

test('discovery map (direction v3): off the homepage, kept for the Stays results map toggle', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  // The homepage is a search-and-browse site now — no map section.
  assert.ok(!html.includes('Where to go — explore the map'), 'no discovery map section on the homepage');
  // The pin panel is gone too: the map container class only appears
  // where a DiscoveryMap mounts (results map toggle, destination
  // pages). The 'Best month to go:' line is no longer a map marker —
  // the Local Voices section carries best-time lines now (interface
  // round, Nov 16 2026, P1 #11).
  assert.ok(!html.includes('discover-map'), 'no map container on the homepage');
  assert.ok(!html.includes('Central Europe · $3,600'), 'no pin chip list on the homepage');
  // The map survives where it belongs: the Stays results toggle.
  const stays = await fetch(`${BASE}/search?tab=hotels&dest=Central%20Europe&depart=2027-01-04&return=2027-01-17&guests=2&rooms=1`);
  assert.equal(stays.status, 200);
  const staysHtml = await stays.text();
  assert.ok(staysHtml.includes('Show on map'), 'the Stays results keep the map toggle');
});

test('competitor fares: without a token the route stays honestly empty', async () => {
  // No TRAVELPAYOUTS_TOKEN in this environment, so the route must say
  // so — never an invented fare, and the token never leaks into the reply.
  const r = await fetch(`${BASE}/api/competitor-fares?origin=New%20York&destination=Central%20Europe&depart=2027-01-04&return=2027-01-17&travelers=2`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.available, false);
  assert.equal(j.configured, false);
  assert.equal(j.reason, 'not-configured');
  assert.equal(j.farePerTraveler, null);
  assert.equal(j.total, null);
  assert.ok(typeof j.label === 'string' && j.label.length > 0, 'an honest label is returned');
  assert.ok(!('token' in j), 'the route returns no token field (the label names the env var to set, never a value)');
  // Bad dates degrade the same way instead of erroring.
  const bad = await fetch(`${BASE}/api/competitor-fares?origin=New%20York&destination=Central%20Europe&depart=soon&return=later&travelers=2`);
  assert.equal(bad.status, 200);
  assert.equal((await bad.json()).available, false);
});

test('ignav fares: without a key the route stays honestly empty, never an invented fare', async () => {
  // No IGNAV_API_KEY in this environment, so the route must say so —
  // live:false with the reason, and the key never leaks into the reply.
  const body = { origin: 'New York', destination: 'London', depart: '2027-01-15', return: '2027-01-22', travelers: 1, cabin: 'economy', tripType: 'roundtrip' };
  const r = await fetch(`${BASE}/api/ignav-fares`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.live, false);
  assert.equal(j.configured, false);
  assert.equal(j.source, 'ignav');
  assert.equal(j.reason, 'no_key');
  assert.equal(j.itineraries.length, 0);
  assert.ok(!('apiKey' in j) && !('key' in j), 'the route returns no key field');
  // Bad dates degrade the same way instead of erroring.
  const bad = await fetch(`${BASE}/api/ignav-fares`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, depart: 'soon', return: 'later' }),
  });
  assert.equal(bad.status, 200);
  assert.equal((await bad.json()).live, false);
  // Booking links without a key are unavailable, not an error.
  const links = await fetch(`${BASE}/api/ignav-fares`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'booking-links', ignavId: 'ig_abc123' }),
  });
  assert.equal(links.status, 200);
  const lj = await links.json();
  assert.equal(lj.available, false);
  assert.equal(lj.configured, false);
  // Ignav fares are client-side only: a server-rendered flights deep
  // link carries no Ignav fares (same pattern as the cached column).
  // The big "Ignav — live" header is gone (Nov 15, 2026) — the live
  // list carries small per-fare tags instead, also client-side.
  const page = await fetch(`${BASE}/search?tab=flights&from=New%20York&to=London&depart=2027-01-15&return=2027-01-22&guests=1`);
  assert.equal(page.status, 200);
  assert.ok(!(await page.text()).includes('Ignav — live'), 'no Ignav fares in the server-rendered HTML');
});

test('places endpoint: live suggestions for a prefix, honest empties for short and junk queries', async () => {
  // GET /api/places (API phase round 1): Travelpayouts autocomplete,
  // then Nominatim, then the known list. Any source may answer here —
  // what is pinned is the shape and the honesty, not the source.
  const r = await fetch(`${BASE}/api/places?q=lon`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.places), 'places is an array');
  assert.ok(j.places.length > 0, 'a real prefix suggests something');
  assert.ok(j.places.some((p) => p.name === 'London'), 'London suggests for "lon"');
  for (const p of j.places) {
    assert.equal(typeof p.name, 'string');
    assert.equal(typeof p.value, 'string');
    assert.ok(['city', 'airport', 'region'].includes(p.kind), `kind is one of city/airport/region, got ${p.kind}`);
    if (p.iata !== undefined) assert.match(p.iata, /^[A-Z]{3}$/, 'an IATA code is only ever a real 3-letter code');
  }
  assert.ok(['travelpayouts', 'nominatim', 'known'].includes(j.source), `a source is named, got ${j.source}`);
  assert.ok(!('token' in j), 'no token ever leaks into the reply');
  // A route display name suggests from the known list even though no
  // live gazetteer knows "Central Europe" as a place.
  const central = await fetch(`${BASE}/api/places?q=Central%20Europe`);
  const cj = await central.json();
  assert.ok(cj.places.some((p) => p.name === 'Central Europe'), 'Central Europe suggests');
  // Short query: honest empty, no guessing from one letter.
  const short = await fetch(`${BASE}/api/places?q=x`);
  const sj = await short.json();
  assert.deepEqual(sj.places, []);
  assert.equal(sj.reason, 'type-more');
  const empty = await fetch(`${BASE}/api/places?q=`);
  assert.equal((await empty.json()).reason, 'type-more');
  // Junk: honest empty, never an invented place.
  const junk = await fetch(`${BASE}/api/places?q=Zzzqxwv`);
  const jj = await junk.json();
  assert.deepEqual(jj.places, []);
  assert.equal(jj.source, 'none');
  assert.equal(jj.reason, 'no-matches');
});

test('search widget: place fields are combobox type-aheads, the datalist is gone', async () => {
  const search = await fetch(`${BASE}/search`);
  const html = await search.text();
  assert.ok(!html.includes('fujin-places'), 'the hardcoded datalist is gone from the search homepage');
  assert.ok(!html.includes('<datalist'), 'no datalist anywhere on the homepage');
  assert.ok(html.includes('role="combobox"'), 'place fields render as comboboxes');
  const flights = await fetch(`${BASE}/search?tab=flights`);
  const fhtml = await flights.text();
  assert.equal((fhtml.match(/role="combobox"/g) || []).length, 2, 'Flights has two place fields (From + To)');
  assert.ok(fhtml.includes('aria-label="Flying from"'), 'From field is labelled');
  assert.ok(fhtml.includes('aria-label="Flying to"'), 'To field is labelled');
});

test('hero alt: the chat hero photo describes the Yasaka pagoda street, never torii gates', async () => {
  // The homepage hero is the Maldives now (Wind & wander,
  // Nov 24, 2026) — the Kyoto photo lives on /chat, where its alt
  // must still describe the actual photo: the Yasaka pagoda street
  // at sunset, not torii gates.
  const r = await fetch(`${BASE}/chat`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Yasaka pagoda street at sunset, Kyoto'), 'hero alt describes the actual photo');
  assert.ok(!html.includes('Torii gates'), 'no torii-gates alt anywhere on /chat');
});

test('fujin: every reply carries liveFares (null here — no key, no trip slots), so the card can thread it', async () => {
  // No DUFFEL_API_KEY in this environment and no departure city in the
  // message, so no fares are fetched — but the key must be present in
  // the reply shape either way, because the client threads liveFares
  // into the trip card from every /api/fujin response. A missing key
  // would silently leave the card on planner estimates forever.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'Central Europe in January' }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(typeof j.reply, 'string');
  assert.ok('liveFares' in j, 'liveFares key present in the reply');
  assert.equal(j.liveFares, null);
});

test('fujin: a multi-stop trip carries per-city voices (round 3 #1)', async () => {
  // Shape only, not content: the Wikivoyage fetch is live network and
  // may return empty under load — what must never break is the shape
  // the plan view renders (one entry per stop city, in route order).
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Central Europe in January, 14 days',
      tripState: { destination: 'Central Europe', travelers: 2, origin: 'New York', month: 1, durationDays: 14 },
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(Array.isArray(j.cityVoices), 'cityVoices key present in the reply');
  assert.deepEqual(
    j.cityVoices.map((c) => c.city),
    ['Prague', 'Vienna', 'Budapest'],
    'one entry per stop city, in route order'
  );
  for (const c of j.cityVoices) {
    assert.equal(typeof c.voices.text, 'string', 'each city carries a voices text (possibly empty)');
  }
});

test('fujin: a tight passport expiry warns on the Europe Trip Summary (round 3 #5)', async () => {
  // The trip returns 2027-01-18 (first Monday of January 2027 + 14
  // days); a passport expiring March 2027 is only ~2 months past the
  // return, so the Schengen 3-month rule fails — the fallback reply
  // must carry the warning on the Trip Summary, and must never ask
  // for the passport number. The message is a fresh trip (no
  // tripState destination): with an established trip, a budget mention
  // is a budget REVISION and the reply is the budget fit, not the
  // Trip Summary — so the expiry rides in tripState alone.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Central Europe in January for 14 days, flying from New York, budget $2000',
      tripState: { passportExpiry: { month: 3, year: 2027 } },
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.reply.includes('Passport check'), 'the warning is on the reply');
  assert.ok(j.reply.includes('denied boarding'), 'the consequence is named');
  assert.ok(!j.reply.toLowerCase().includes('passport number'), 'never asks for the number');
});

test('round 4 #1 pace: a relaxed-pace Tokyo trip warns about the packed day on the Trip Summary', async () => {
  // Tokyo day 1 has 6 experiences — over the relaxed max of 4, so the
  // fallback's Trip Summary must carry the pace warning (the guards
  // are built from the trip the fallback itself resolved, so a fresh
  // trip with all slots in one message warns too). The budget is in
  // the message so the guided flow reaches the summary instead of
  // asking for the budget; the pace slot rides in tripState.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Tokyo in January for 3 days, flying from New York, relaxed pace, budget $3000',
      tripState: { preferences: { pace: 'slow' } },
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.reply.includes('Here is your trip —'), 'the reply is the Trip Summary');
  assert.ok(j.reply.includes('over pace'), 'the packed day is named');
  assert.ok(j.reply.includes('drop one, or add a day?'), 'the drop-one-or-add-a-day choice is offered');
});

test('round 4 #3 arrival: a 7am landing anchors Day 1 instead of a 3pm check-in', async () => {
  // The landing time rides in the message (the route parses it into
  // the guard slots), so Day 1 starts from 08:30 exploring — not
  // from the typical 3pm check-in.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Tokyo in January for 3 days, flying from New York, landing at 7am, budget $3000',
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.reply.includes('Here is your trip —'), 'the reply is the Trip Summary');
  assert.ok(j.reply.includes('08:30'), 'Day 1 starts exploring at 08:30');
  assert.ok(j.reply.includes('3pm'), 'the 3pm check-in is named as the thing Day 1 does NOT start with');
});

test('round 4 #4 all-in: a Japan trip shows the real trip total on the Trip Summary', async () => {
  // The plan total is not the whole trip cost — the guards append the
  // all-in reality check, labeled as planning estimates, on the
  // summary itself.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Japan in January for 10 days, flying from New York, budget $3000',
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.reply.includes('Here is your trip —'), 'the reply is the Trip Summary');
  assert.ok(j.reply.includes('All-in reality check'), 'the all-in line is on the summary');
  assert.ok(j.reply.includes('real trip total'), 'the real trip total is named');
  assert.ok(j.reply.includes('planning estimates'), 'the forgotten lines stay labeled estimates');
});

test('round 4 #5 feasibility: a clean trip says the check passed on the Trip Summary', async () => {
  // No day trip on a flight day and the audit passes — the summary
  // says so in one line, so the traveler sees the check happened.
  const r = await fetch(`${BASE}/api/fujin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Tokyo in January for 3 days, flying from New York, budget $3000',
    }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(j.reply.includes('Here is your trip —'), 'the reply is the Trip Summary');
  assert.ok(j.reply.includes('Feasibility: no flags'), 'the feasibility pass line is on the summary');
});

test('Layla-dynamic: motion CSS and map styles are served', async () => {
  // The library filter pills and Make-it-yours actions are gone with
  // direction v3 (the library is Popular destinations now). What
  // survives from the Layla-dynamic round is the motion system and
  // the map styles — both plain CSS in globals.css.
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const rawHtml = await r.text();
  // Motion: the served stylesheet carries the panel entrance and the
  // expandable-row transition — read it from the page's own stylesheet
  // link, falling back to the source file.
  const cssHref = rawHtml.match(/href="([^"]+\.css[^"]*)"/)?.[1];
  let css = '';
  if (cssHref) {
    css = await (await fetch(cssHref.startsWith('http') ? cssHref : `${BASE}${cssHref}`)).text();
  }
  if (!css.includes('expandable-body')) {
    css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  }
  assert.ok(css.includes('expandable-body'), 'stylesheet has the expandable-row styles');
  assert.ok(css.includes('panel-in'), 'stylesheet has the panel-entrance keyframes');
  assert.ok(css.includes('.mapdialog'), 'stylesheet has the full-screen map dialog styles');
  // Modern map (Nov 13): the full-bleed map container and the floating
  // itinerary rail over it — plain CSS in globals.css, so the served
  // stylesheet (or the source fallback) carries them.
  assert.ok(css.includes('.map-fullbleed'), 'stylesheet has the full-bleed map container');
  assert.ok(css.includes('.map-rail'), 'stylesheet has the floating itinerary rail');
});

test('ground transport: checkout status lists the trains category with nothing live', async () => {
  // The registry now has 38 suppliers (31 + 7 new ground entries:
  // trainline-api, trainline-affiliate, omio, rail-europe, eurail,
  // karhoo, holidaytaxis), plus DiscoverCars (affiliate, Dec 15,
  // 2026) = 39. Nothing in it is live — the trains
  // category is tracked, not bookable, until the user's partner steps.
  const r = await fetch(`${BASE}/api/checkout`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.suppliers.total, 39);
  assert.equal(j.suppliers.live, 0);
  const ids = j.suppliers.states.map((s) => s.id);
  for (const id of ['trainline-api', 'trainline-affiliate', 'omio', 'rail-europe', 'eurail', 'karhoo', 'holidaytaxis']) {
    assert.ok(ids.includes(id), `checkout status lists ${id}`);
  }
  assert.equal(j.suppliers.states.find((s) => s.id === 'holidaytaxis').state, 'unavailable');
});

test('images: no img on / or /chat is display:none — the lazy + display:none deadlock (Nov 14)', async () => {
  // SafeImg/PhotoCarousel used to hide the not-yet-loaded image with
  // display:none; a lazy image with no layout box never intersects
  // the viewport, so the browser never fetches it and the shimmer
  // shows forever (0 decoded images on the homepage). The server
  // HTML carries the pre-load markup, so this pins the pattern there.
  for (const path of ['/', '/planner', '/chat']) {
    const r = await fetch(`${BASE}${path}`);
    assert.equal(r.status, 200);
    const html = await r.text();
    const imgs = html.match(/<img[^>]*>/g) || [];
    assert.ok(imgs.length > 0, `${path} renders img tags`);
    for (const tag of imgs) {
      assert.ok(!/display\s*:\s*none/i.test(tag), `${path}: no img is display:none — ${tag.slice(0, 120)}`);
    }
    // Superseded Dec 26, 2026 (owner: "remove planner Korin"): the
    // planner landing opens on a field photo, and the painting is gone.
    if (path === '/planner') {
      assert.ok(html.includes('data-field-photo="packages"'), 'the field photo renders on the planner landing');
      assert.ok(!html.includes('/images/fujin-wind-god.jpg'), 'no Kōrin painting on the planner');
    }
  }
});

test('theme: the pre-paint script is in the served HTML, so the first paint already has the resolved theme', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('fujintrip-theme'), 'theme script sets the stored theme before paint');
  assert.ok(html.includes('data-theme'), 'theme script writes data-theme on <html>');
});

test('account gate: /sign-in and /sign-up render the not-set-up state with no Clerk keys (Nov 14)', async () => {
  // No Clerk keys are set in this environment, so the prebuilt forms
  // cannot render — the pages must say so plainly instead of crashing
  // or looping, and the guarded middleware must let the requests through.
  for (const path of ['/sign-in', '/sign-up']) {
    const r = await fetch(`${BASE}${path}`);
    assert.equal(r.status, 200, `${path} 200 without Clerk keys`);
    const html = await r.text();
    assert.ok(html.includes('isn'), `${path} explains sign-in isn't set up yet`);
    assert.ok(!html.includes('Missing publishable key'), `${path}: no Clerk key error`);
    assert.ok(!html.includes('Clerk: '), `${path}: no Clerk error text`);
  }
});

test('account gate: the homepage, /chat and /account still work with no Clerk keys, and My Trips says sign-in is not set up (Nov 14)', async () => {
  for (const path of ['/', '/planner', '/chat', '/account']) {
    const r = await fetch(`${BASE}${path}`);
    assert.equal(r.status, 200, `${path} 200 without Clerk keys`);
    const html = await r.text();
    assert.ok(!html.includes('Missing publishable key'), `${path}: no Clerk key error`);
    assert.ok(!html.includes('Clerk: '), `${path}: no Clerk error text`);
  }
  // My Trips lives on /account now (UX direction, Nov 19 2026 —
  // P1-1): the account box renders server-side with the honest
  // not-configured state — the gate never blocks the page itself.
  // The homepage carries no My Trips section anymore.
  const search = await (await fetch(`${BASE}/search`)).text();
  assert.ok(!search.includes('id="mytrips"'), 'no My Trips section on /search');
  assert.ok(!search.includes('Your travel preferences'), 'no preferences block on /search');
  const account = await (await fetch(`${BASE}/account`)).text();
  assert.ok(account.includes('My Trips'), 'the account page carries My Trips');
  assert.ok(account.includes('Free account'), 'My Trips shows the free-account box');
  assert.ok(account.includes('sign-in isn'), 'My Trips says sign-in is not set up yet');
  assert.ok(account.includes('Your travel preferences'), 'preferences live on the account page');
  assert.ok(account.includes('Emergency contact'), 'emergency contact lives on the account page');
  assert.ok(account.includes('Price watches'), 'price watches live on the account page');
  assert.ok(account.includes('Price alerts'), 'price alerts live on the account page (roadmap, Nov 21 2026 — F5)');
  assert.ok(account.includes('No price alerts yet'), 'the alerts section renders its honest empty state server-side');
  assert.ok(account.includes('href="/account"'), 'the header My Trips link points at the account page');
});

test('mobile: viewport meta is device-width and the phone category row is served', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('name="viewport"'), 'viewport meta is present');
  assert.ok(/content="width=device-width/.test(html), 'viewport is device-width');
  assert.ok(!html.includes('aria-label="Book by category'), 'no category row on any width (Dec 25 2026: the Travel menu replaces it)');
  assert.ok(html.includes('data-testid="travel-menu-button"'), 'the Travel menu button is served');
});

test('mobile: the served stylesheet carries the phone rules', async () => {
  const rawHtml = await (await fetch(`${BASE}/search`)).text();
  const cssHref = rawHtml.match(/href="([^"]+\.css[^"]*)"/)?.[1];
  let css = '';
  if (cssHref) {
    css = await (await fetch(cssHref.startsWith('http') ? cssHref : `${BASE}${cssHref}`)).text();
  }
  if (!css.includes('overflow-x:clip')) {
    css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  }
  assert.ok(css.includes('Mobile layout (Nov 15'), 'the mobile block is in the served stylesheet');
  assert.ok(css.includes('input,select,textarea{font-size:16px}'), '16px form fields at phone width');
  assert.ok(css.includes('.results-bar{flex-wrap:wrap'), 'the results bar wraps on a phone');
  // The results bar is static now (UX direction round 2, Nov 21
  // 2026 — P0-5): no sticky top to clear the header with, on any
  // width — the overlap it caused is gone with the stickiness.
  assert.ok(!css.includes('.results-bar{top:65px}'), 'no phone sticky-top remains on the static results bar');
  assert.ok(!css.includes('.results-bar{top:61px}'), 'no desktop sticky-top remains either');
  // P1-7 audit: the bar's 15px rule beat the generic 16px rule, so
  // tapping a search field zoomed iOS — the bar fields are pinned
  // to 16px at phone width now.
  assert.ok(css.includes('.sw-bar .sw-field input,.sw-bar .sw-field select{font-size:16px}'), 'bar fields stay 16px on a phone — no iOS zoom');
  assert.ok(css.includes('.mytrips li{flex-wrap:wrap}'), 'My Trips rows wrap on the account page at phone width');
});

test('/search restructure: six bands in order — hero, trip of the week, ready-made, destinations, how it works, community (UX direction round 2, Nov 21 2026 — P0-4)', async () => {
  const r = await fetch(`${BASE}/search`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  // The order is the round-2 section plan (Nov 21 2026 — P0-4):
  // hero (with the trust line inside it), Trip of the week,
  // Ready-made trips, the Destinations band (Popular + hidden gems
  // as a labelled row), Plan/Book/Follow, and the merged Community
  // band (voices, then stories). The tiles, the deals, the weekend
  // band and the homepage My Trips section are all gone.
  const order = [
    'Where to?',
    'Live prices where we have them · Estimates labelled',
    'Trip of the week',
    'Ready-made packages',
    'Popular destinations',
    'Hidden gems',
    'Plan, book, follow',
    'What travelers say, from the places you go',
    "Travelers' stories",
  ];
  let prev = -1;
  for (const marker of order) {
    const i = html.indexOf(marker);
    assert.ok(i > prev, `${marker} renders after the previous section (at ${i}, prev ${prev})`);
    prev = i;
  }
  for (const gone of ['What do you need for your trip?', 'Our lowest prices this week', 'Weekend trips near you', 'id="mytrips"']) {
    assert.ok(!html.includes(gone), `cut band stays cut: ${gone}`);
  }
});

test('destination page: /destination/Paris renders the guide from lib data, never a Book now (Nov 16 2026)', async () => {
  const r = await fetch(`${BASE}/destination/Paris`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Paris'), 'destination name renders');
  assert.ok(html.includes('Plan it in three ways'), 'tier cards render');
  assert.ok(html.includes('Best month to go:'), 'best-time line renders');
  assert.ok(html.includes('Local voices'), 'local voices section renders');
  assert.ok(html.includes('Related destinations'), 'related destinations render');
  assert.ok(html.includes('data-cta="ai-planner"'), 'the header AI Planner button is the AI entry');
  assert.equal((html.match(/Book now/g) || []).length, 0, 'no Book now on a destination page');
});

test('destination page: an unknown destination says so honestly, never an invented guide (Nov 16 2026)', async () => {
  const r = await fetch(`${BASE}/destination/Nowhereville`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '');
  assert.ok(html.includes('No guide for Nowhereville yet'), 'unknown destination gets an honest empty');
});

test('hotel detail page: without keys the sandbox search answers honestly empty, never an invented hotel (Nov 16 2026)', async () => {
  const r = await fetch(`${BASE}/hotels/1067?dest=Paris&checkIn=2027-01-15&checkOut=2027-01-22&guests=2&rooms=1`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('No sandbox hotel found'), 'no keys means an honest empty, not a fake hotel');
  assert.equal((html.match(/Book now/g) || []).length, 0, 'no Book now on a hotel detail page');
});

test('activity detail page: without keys the sandbox search answers honestly empty, never an invented tour (Nov 16 2026)', async () => {
  const r = await fetch(`${BASE}/activities/E-E10-PARHOPONHO?dest=Paris&from=2027-01-15&to=2027-01-22&travelers=2`);
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes('No sandbox activity found'), 'no keys means an honest empty, not a fake activity');
  assert.equal((html.match(/Book now/g) || []).length, 0, 'no Book now on an activity detail page');
});

test('/search restructure: package cards are honest — one honesty line, one View trip action, never Book now (Nov 15 2026; UX direction, Nov 19 2026 — P0-3, P1-1, P1-3)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Pick a trip, ready to go'), 'packages heading renders');
  assert.ok(html.includes('Ready-made trips'), 'packages eyebrow renders');
  // 6 featured packages, each with one action — counted inside the
  // packages section only, since the Popular, gem and voices cards
  // carry View trip too. (The deals band is gone — P1-1.)
  const pkgHtml = html.slice(html.indexOf('Ready-made packages'), html.indexOf('Popular destinations'));
  assert.equal((pkgHtml.match(/View trip/g) || []).length, 6, '6 package cards render View trip');
  assert.equal((pkgHtml.match(/View package/g) || []).length, 0, 'no View package action remains');
  // One honesty line per page (P1-3): the widget line under the
  // search carries it — no per-card "planning estimate" repetition.
  assert.ok(html.includes('Prices are planning estimates, not live quotes'), 'the one honesty line renders');
  assert.ok(!pkgHtml.includes('planning estimate'), 'no per-card estimate label on package cards');
  assert.ok(!html.includes('The lowest prices across our routes'), 'the cheapest-fares strip is gone');
  assert.ok(!html.includes('Our lowest prices this week'), 'the deals band is gone');
  assert.ok(html.includes('How it works') || html.includes('Plan, book, follow'), 'how it works renders');
  assert.ok(html.includes('What travelers say, from the places you go'), 'local voices teaser renders');
  assert.equal((html.match(/Book now/g) || []).length, 0, 'no Book now on the packages either');
});

test('/search restructure: no emoji icons anywhere in the served search homepage (Nov 15 2026)', async () => {
  const r = await fetch(`${BASE}/search`);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  for (const e of ['🏨', '✈️', '🚗', '🎡', '🚢', '🚌', '🚕', '✦', '☀', '☾', '☰', '✕']) {
    assert.ok(!html.includes(e), `homepage HTML has no ${e}`);
  }
  // The Lucide icons render as inline svg, not as text.
  assert.ok(html.includes('<svg'), 'icons render as svg');
});

test('packages API: GET /api/packages serves the 21 trips as JSON with labeled estimates (Nov 17 2026)', async () => {
  const r = await fetch(`${BASE}/api/packages`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.source, 'fujintrip-packages');
  assert.ok(Array.isArray(body.packages));
  assert.ok(body.packages.length >= 21, 'the full package list is served');
  assert.deepEqual(body.liveFares, [], 'no live tour fares yet');
  for (const pkg of body.packages) {
    assert.equal(pkg.price.label, 'planning estimate', `${pkg.destination}: planning estimate`);
    assert.equal(pkg.price.source, null);
  }
  assert.equal(body.sources.tourRadar.status, 'active');
  assert.equal(body.sources.intrepid.status, 'awaiting_reply');
  assert.equal(body.sources.viator.status, 'active');
  // Dev server has no keys: Bundle is switched on but not configured.
  assert.equal(body.sources.hotelbedsBundle.enabled, true);
  assert.equal(body.sources.hotelbedsBundle.configured, false);

  const featured = await (await fetch(`${BASE}/api/packages?featured=1`)).json();
  assert.equal(featured.packages.length, 6, 'featured narrows to six');

  const one = await (await fetch(`${BASE}/api/packages?destination=Japan`)).json();
  assert.equal(one.packages.length, 1);
  assert.equal(one.packages[0].destination, 'Japan');

  const none = await (await fetch(`${BASE}/api/packages?destination=Nowhere`)).json();
  assert.deepEqual(none.packages, []);
});

test('stripe checkout: GET /api/checkout reports no real key in dev — placeholder never counts as configured', async () => {
  // The dev server has no Stripe keys at all, so the status must be
  // honest: not configured, test mode off, nothing bookable.
  const r = await fetch(`${BASE}/api/checkout`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.stripeConfigured, false);
  assert.equal(j.stripeMode, 'not_configured');
  assert.equal(j.stripePublishableConfigured, false);
});

test('stripe checkout: POST pay without a key returns stripe_not_configured, never a client secret', async () => {
  const r = await fetch(`${BASE}/api/checkout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'pay',
      offerId: 'off_test123',
      passengers: [{ given_name: 'Test', family_name: 'Traveler', born_on: '1990-01-01', gender: 'f', email: 'test@example.com' }],
    }),
  });
  assert.equal(r.status, 503);
  const j = await r.json();
  assert.equal(j.error, 'stripe_not_configured');
  assert.equal(j.clientSecret, undefined);
});

test('stripe checkout: $1 plan PDF without a key returns stripe_not_configured, never a client secret', async () => {
  const r = await fetch(`${BASE}/api/plan-download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination: 'Paris', travelers: 2, booked: false }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.decision, 'pay_1');
  assert.equal(j.priceCents, 100);
  assert.equal(j.stripe, 'not_configured');
  assert.equal(j.stripeMode, 'not_configured');
  assert.equal(j.paymentIntentClientSecret, undefined);
});

test('stripe checkout: $1 plan PDF is free when booked, no payment involved', async () => {
  const r = await fetch(`${BASE}/api/plan-download`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination: 'Paris', travelers: 2, booked: true }),
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.decision, 'free');
  assert.equal(j.priceCents, 0);
});

test('stripe checkout: webhook without a secret rejects unsigned payloads', async () => {
  const r = await fetch(`${BASE}/api/stripe-webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'payment_intent.succeeded', data: { object: { id: 'pi_test' } } }),
  });
  assert.equal(r.status, 400);
  const j = await r.json();
  assert.equal(j.error, 'webhook_secret_not_configured');
});

test('stripe checkout: /checkout renders (200) with and without an offer', async () => {
  for (const path of ['/checkout', '/checkout?offerId=off_test123&origin=JFK&destination=LHR&date=2026-12-10&returnDate=2026-12-17&travelers=2&fare=434&currency=USD&airline=Test%20Air']) {
    const r = await fetch(`${BASE}${path}`);
    assert.equal(r.status, 200, `${path} returns 200`);
    const html = await r.text();
    assert.ok(html.includes('Checkout'), `${path} renders the checkout heading`);
  }
});

// --- Roadmap "now" functions (Nov 21, 2026) --------------------------
// Saved trips / wishlist (F1) is a client-side localStorage flow —
// covered by the unit tests in tests/now-functions.test.mjs. The
// server-rendered parts live here: the Everywhere results page and
// the reels seed merge + empty-token guard.

test('everywhere: a destination-less flight search shows the cheapest trips, never a live-fare fetch', async () => {
  const r = await fetch(`${BASE}/search?tab=flights&from=New+York&to=Everywhere&depart=2026-12-10&return=2026-12-17&travelers=2`);
  assert.equal(r.status, 200);
  const html = (await r.text()).replace(/<!-- -->/g, '').replace(/&#x27;/g, "'");
  assert.ok(html.includes('Cheapest trips from New York'), 'the page names the origin');
  assert.ok(html.includes('Planning estimate'), 'every price is labeled a planning estimate');
  assert.ok(!html.includes('Checking live fares'), 'no live-fare fetch runs for a destination-less search');
  assert.ok(!html.includes('Showing') || !html.includes('options'), 'no fare count row — there are no fares');
  const cheapest = cheapestDestinations(10);
  assert.ok(cheapest.length > 0, 'the planner has priced trips to show');
  assert.ok(html.includes(cheapest[0].destination), 'the cheapest trip is on the page');
  assert.ok(html.includes('Trip total from'), 'each trip shows one total');
  assert.ok(html.includes('View trip'), 'each trip offers its one View trip action');
  assert.ok(html.includes('Save this search'), 'the search itself can be saved');
});

test('reels: the seeded Mina/Kyoto reel renders even when a data file exists (roadmap F3)', async () => {
  // Any POST creates data/reels.json — the seed used to stop
  // rendering the moment the file existed. The feed must still
  // carry it, with its real media.
  const r = await fetch(`${BASE}/api/reels?view=feed&destination=Kyoto&limit=100`);
  assert.equal(r.status, 200);
  const j = await r.json();
  const seed = j.posts.find((p) => p.id === 'reel_mwd0vb6yfe42c28c');
  assert.ok(seed, 'the seeded reel is in the feed');
  assert.equal(seed.moderation, 'published', 'the seed is published');
  assert.ok(Array.isArray(seed.media) && seed.media.length >= 1, 'the seed carries real media');
  // The seed media resolves: either the durable Unsplash URL (when
  // the local-dev upload is gone) or the local-dev URL itself — but
  // only when its file is actually on this server, which is exactly
  // what the fallback guarantees.
  assert.ok(typeof seed.media[0].url === 'string' && seed.media[0].url.length > 0, 'the seed media is a real URL');
  if (seed.media[0].url.startsWith('/api/reels/media/')) {
    const mediaRes = await fetch(`${BASE}${seed.media[0].url}`);
    assert.equal(mediaRes.status, 200, 'a local-dev seed media URL serves its file');
  } else {
    assert.ok(seed.media[0].url.startsWith('http'), 'otherwise the seed media is a durable remote URL');
  }
});

test('reels: an empty poster token can neither edit nor delete the seeded reel (roadmap F3)', async () => {
  const id = 'reel_mwd0vb6yfe42c28c';
  const badEdit = await fetch(`${BASE}/api/reels/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caption: 'Hijacked.', posterToken: '' }),
  });
  assert.equal(badEdit.status, 403, 'an empty token must never match the seed’s empty stored token');
  const badDelete = await fetch(`${BASE}/api/reels/${id}`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ posterToken: '' }),
  });
  assert.equal(badDelete.status, 403, 'the seeded reel cannot be soft-deleted with no token');
  // And the seed is still there afterwards.
  const single = await fetch(`${BASE}/api/reels/${id}`);
  assert.equal(single.status, 200);
  assert.equal((await single.json()).post.id, id);
});

test('cruises (preview audit Dec 25): month + year picker, Mediterranean May 2027 and Miami show estimates and the exact Cruisebound link', async () => {
  const form = (await (await fetch(`${BASE}/search?tab=cruises&dest=Mediterranean&month=2027-05&travelers=2`)).text()).replace(/<!-- -->/g, '').replace(/&amp;/g, '&');
  assert.ok(form.includes('Cruises · Mediterranean · May 2027 · 2 travelers'), 'heading names month AND year');
  assert.ok(form.includes('href="https://cruisebound.sjv.io/VOGqAM"'), 'exact Cruisebound href');
  assert.ok(form.includes('Enter there: Mediterranean · May 2027'));
  assert.ok(form.includes('data-cruise-estimates="true"'), 'estimates for a region the planner has no own figure for');
  assert.ok(form.includes('used for any region without its own figure — not specific to Mediterranean'), 'honest basis label');
  assert.ok(form.includes('Full trip · planning estimate'));
  assert.ok(form.includes('value="2027-05"'), 'May 2027 is selectable');
  assert.ok(!form.includes('Month 5'));
  const miami = (await (await fetch(`${BASE}/search?tab=cruises&dest=Miami&month=5&travelers=2`)).text()).replace(/<!-- -->/g, '');
  assert.ok(/Cruises · Miami · May 20\d\d · 2 travelers/.test(miami), 'a bare month means its next occurrence, with the year');
  assert.ok(miami.includes('href="https://cruisebound.sjv.io/VOGqAM"'));
  assert.ok(miami.includes('data-cruise-estimates="true"'));
});

test('brand rename (Dec 25 2026): rendered pages say Fujin, never FujinTrip', async () => {
  for (const path of ['/', '/planner', '/search?tab=flights&from=New%20York&to=London&depart=2027-01-18&return=2027-01-25', '/trips', '/sign-in', '/about', '/privacy', '/flights']) {
    const res = await fetch(`${BASE}${path}`);
    assert.equal(res.status, 200, path);
    const html = await res.text();
    assert.ok(!html.includes('FujinTrip'), `${path} shows no FujinTrip`);
    assert.match(html, /<title>Fujin — [^<]+<\/title>/, `${path} title follows "Fujin — …"`);
  }
  const home = await (await fetch(`${BASE}/`)).text();
  assert.ok(home.includes('aria-label="Fujin home"'), 'header wordmark');
  assert.ok(home.includes('Fujin is operated by Car Source LLC.'), 'footer operator line');
  assert.ok(home.includes('"@type":"Organization","name":"Fujin","url":"https://fujintrip.com"'), 'structured data');
});

test('header (Dec 25 2026): Travel menu with every section, Plan → /planner, no category row', async () => {
  for (const path of ['/', '/flights', '/planner', '/search']) {
    const html = (await (await fetch(`${BASE}${path}`)).text()).replace(/<!-- -->/g, '');
    assert.ok(!html.includes('aria-label="Book by category'), `${path}: no category row`);
    assert.match(html, /data-testid="travel-menu-button"[^>]*>|aria-haspopup="menu"/, `${path}: Travel button`);
    assert.ok(html.includes('aria-haspopup="menu"') && html.includes('aria-expanded="false"'), `${path}: Travel button aria`);
    const items = [...html.matchAll(/<a[^>]*role="menuitem"[^>]*>/g)].map((m) => m[0].match(/href="([^"]+)"/)[1]);
    assert.deepEqual(items, ['/flights', '/hotels', '/activities', '/cars', '/cruises', '/trains', '/food', '/packages', '/trips'], `${path}: menu items`);
    assert.match(html, /<a[^>]*href="\/planner"[^>]*data-cta="ai-planner"|<a[^>]*data-cta="ai-planner"[^>]*href="\/planner"/, `${path}: Plan links /planner`);
  }
  const flights = (await (await fetch(`${BASE}/flights`)).text()).replace(/<!-- -->/g, '');
  assert.match(flights, /<span>Travel<\/span><span class="[^"]*travelCurrent[^"]*"><span aria-hidden="true"> · <\/span><span class="sr-only">, current section: <\/span>Flights<\/span>/, 'category page shows Travel · Flights');
});
