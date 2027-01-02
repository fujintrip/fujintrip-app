// P2 polish (Jan 2 2027): compact results hero, compact flight rows
// with click-to-expand, the outbound → return → deals steps, one row
// per itinerary across sites, the "Also search" strip, and the sticky
// Best / Cheapest / Fastest bar. Pure logic is imported; components
// are checked by reading their source (tests cannot import .tsx).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  legSummary,
  legFactsLine,
  groupFlightOptions,
  outboundChoices,
  returnChoices,
  pairDeals,
  rowAction,
  itineraryIdentity,
  durationLabel,
} from '../lib/flightRows.ts';
import { compactHeroLines } from '../lib/rememberSearch.ts';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

const seg = (cc, fn, from, to, dep, arr) => ({ carrierCode: cc, carrierName: cc, flightNumber: fn, from, to, departIso: dep, arriveIso: arr });
const leg = (airline, segs, extra = {}) => ({
  airline,
  price: 0,
  currency: 'USD',
  stops: segs.length - 1,
  duration: '',
  departTime: '6:00 PM',
  arriveTime: '2:05 PM',
  durationMinutes: 760,
  carrierCode: segs[0].carrierCode,
  segments: segs,
  ...extra,
});
const OUT_A = leg('British Airways', [seg('BA', '178', 'JFK', 'LHR', '2027-02-10T18:00', '2027-02-11T06:10'), seg('BA', '155', 'LHR', 'CAI', '2027-02-11T09:00', '2027-02-11T14:05')]);
const OUT_B = leg('EgyptAir', [seg('MS', '986', 'JFK', 'CAI', '2027-02-10T13:00', '2027-02-11T06:00')], { departTime: '1:00 PM', arriveTime: '6:00 AM', durationMinutes: 660 });
const BACK_A = leg('British Airways', [seg('BA', '154', 'CAI', 'LHR', '2027-02-17T08:00', '2027-02-17T11:50'), seg('BA', '117', 'LHR', 'JFK', '2027-02-17T14:20', '2027-02-17T17:20')], { departTime: '8:00 AM', arriveTime: '5:20 PM' });
const BACK_B = leg('EgyptAir', [seg('MS', '985', 'CAI', 'JFK', '2027-02-17T10:00', '2027-02-17T15:30')], { departTime: '10:00 AM', arriveTime: '3:30 PM' });

const ignav = (key, out, back, total, id = 'ig') => ({ kind: 'ignav', key, total, durationMinutes: 1500, departMinutes: 0, itinerary: { ignavId: id, price: total, currency: 'USD', priceStatus: 'verified', legs: [out, back] } });
const letsfg = (key, out, back, total, url) => ({ kind: 'letsfg', key, total, durationMinutes: 1500, departMinutes: 0, itinerary: { letsfgId: 'lf', price: total, currency: 'USD', bookingUrl: url, legs: [out, back] } });

test('leg summary: codes, stop city, +1 only from segment dates, one facts line', () => {
  const s = legSummary(OUT_A);
  assert.equal(s.from, 'JFK');
  assert.equal(s.to, 'CAI');
  assert.equal(s.plusDays, 1);
  assert.equal(s.via.length, 1);
  assert.match(legFactsLine(s), /^12h 40m · 1 stop via (London|LHR)$/);
  assert.equal(legFactsLine(legSummary(OUT_B)), '11h · Nonstop');
  const noDates = legSummary({ ...OUT_B, segments: [] });
  assert.equal(noDates.plusDays, undefined, 'no segment dates: no +1, never guessed');
  assert.equal(durationLabel(undefined), '');
});

test('one row per itinerary across sites: the cheapest bookable deal leads, the others sit inside', () => {
  const opts = [
    ignav('i1', OUT_A, BACK_A, 1500, null), // no Ignav id: not bookable
    letsfg('l1', OUT_A, BACK_A, 1533, 'https://letsfg.co/book/abc'),
    ignav('i2', OUT_B, BACK_B, 1610),
  ];
  const groups = groupFlightOptions(opts);
  assert.equal(groups.length, 2);
  assert.equal(groups[0].deals.length, 2, 'the same flights on Ignav and LetsFG are one row');
  assert.equal(groups[0].lead.key, 'l1', 'the lead is the cheapest deal that can be booked');
  assert.equal(groups[1].lead.key, 'i2');
  assert.notEqual(itineraryIdentity(opts[0]), itineraryIdentity(opts[2]));
});

test('round trip in steps: outbound rows carry the cheapest round trip, never a one-way split', () => {
  const opts = [ignav('a', OUT_A, BACK_A, 1500), ignav('b', OUT_A, BACK_B, 1450), letsfg('c', OUT_B, BACK_B, 1610, 'https://letsfg.co/x'), letsfg('d', OUT_A, BACK_A, 1533, 'https://letsfg.co/y')];
  const outs = outboundChoices(opts);
  assert.equal(outs.length, 2);
  const a = outs.find((c) => c.leg === OUT_A);
  assert.equal(a.fromTotal, 1450, 'round trip from: the cheapest whole trip that starts with this flight');
  assert.equal(a.optionCount, 3);
  assert.deepEqual(a.sources, ['Ignav', 'LetsFG']);
  const backs = returnChoices(opts, a.key);
  assert.equal(backs.length, 2);
  assert.equal(backs.find((c) => c.leg === BACK_A).fromTotal, 1500);
  const deals = pairDeals(opts, a.key, backs.find((c) => c.leg === BACK_A).key);
  assert.deepEqual(deals.map((d) => d.key), ['a', 'd'], 'every site for the chosen pair, cheapest first');
});

test('row actions: the exact link the option carries, or the deals lookup; never a built link', () => {
  const lf = letsfg('l', OUT_A, BACK_A, 1533, 'https://letsfg.co/book/abc?x=1');
  assert.deepEqual(rowAction(lf), { type: 'link', href: 'https://letsfg.co/book/abc?x=1', label: 'Book it now' });
  assert.deepEqual(rowAction(letsfg('l2', OUT_A, BACK_A, 1533, undefined)), { type: 'none' });
  assert.deepEqual(rowAction(ignav('i', OUT_A, BACK_A, 1500)), { type: 'deals', label: 'See deals' });
  const pair = { kind: 'duffel-pair', key: 'p', total: 900, durationMinutes: 0, departMinutes: 0, out: OUT_A, back: BACK_A };
  assert.deepEqual(rowAction(pair, '/checkout?offer=off_1'), { type: 'link', href: '/checkout?offer=off_1', label: 'Book it now' });
  assert.deepEqual(rowAction(pair, undefined), { type: 'none' });
});

test('compact hero: the search in one title and one line', () => {
  const h = compactHeroLines({ tab: 'flights', from: 'New York', to: 'Cairo', dest: 'Cairo', depart: '2027-02-10', ret: '2027-02-17', travelers: 2, cabin: 'Economy' });
  assert.match(h.title, /Cairo/);
  assert.match(h.line, /2 travelers$/);
  const app = src('components/FujinApp.tsx');
  assert.ok(app.includes("className={search ? 'hero-booking hero-compact' : 'hero-booking'}"));
  assert.ok(app.includes('aria-controls="hero-search-panel"'), 'the phone toggle controls the search panel');
  const css = src('app/globals.css');
  assert.ok(css.includes('.hero-compact[data-open="false"] .hero-search-panel{display:none}'), 'on a phone the search folds away until asked for');
});

test('flight rows: summary is one button; the action sits beside it; Escape closes; nothing open by default', () => {
  const row = src('components/flights/FlightRow.tsx');
  assert.ok(row.includes('aria-expanded={open}') && row.includes('aria-controls={panelId}'));
  assert.ok(row.includes("e.key === 'Escape' && open"), 'Escape closes the open row');
  assert.ok(row.includes('hidden={!open}'), 'details stay hidden until opened');
  assert.ok(row.includes('target="_blank"'), 'Book opens in a new tab');
  // The action is a sibling of the summary button, never inside it,
  // so pressing Book never toggles the row.
  const bar = row.slice(row.indexOf('<div className="frow-bar">'), row.indexOf('<div id={panelId}'));
  assert.ok(bar.indexOf('</button>') < bar.indexOf('<span className="frow-action">'));
  const r = src('components/SearchResults.tsx');
  assert.ok(r.includes('const [openKey, setOpenKey] = useState<string | null>(null);'), 'one open row at a time, none by default');
  assert.ok(r.includes("priceLabel={`Round trip from${partySuffix}`}"), 'outbound rows say round trip from');
  assert.ok(r.includes("['best', 'Best']") && r.includes("['cheapest', 'Cheapest']") && r.includes("['duration', 'Fastest']"));
  assert.ok(r.includes('results-layout results-layout-flights'), 'flights use the full width');
  const css = src('app/globals.css');
  assert.ok(css.includes('.flight-sortbar{position:sticky'), 'the sort bar sticks');
  assert.ok(css.includes('min-height:66px'), 'rows are 64–72px on desktop');
});

test('Also search strip: only link-out sites, each with its own exact tracked link', () => {
  const c = src('components/ProviderCards.tsx');
  assert.ok(c.includes('<h4>Also search</h4>'));
  assert.ok(c.includes("cards.filter((c): c is typeof c & { action: { type: 'link'; href: string; label: string } } => c.action.type === 'link')"));
  assert.ok(c.includes('href={c.action.href}'), 'the card\'s own href, unchanged');
  assert.ok(!c.includes('Compare sites'), 'the old priced summary block is gone');
});

test('compact cards: the inclusion list is folded until asked for; hrefs and price labels unchanged', async () => {
  const { packageIncluded, hotelIncluded, activityIncluded, highlightLine } = await import('../lib/compactCards.ts');
  assert.deepEqual(packageIncluded({ includes: { flight: 900, hotel: 700, car: 0, activities: 200 }, nights: 7, experiences: 4, stops: ['Cairo', 'Luxor'] }), ['Flights', 'Hotel, 7 nights', '4 experiences', 'Route: Cairo → Luxor']);
  assert.deepEqual(hotelIncluded({ roomName: 'Double', boardName: 'Bed and breakfast' }, 1), ['Double', 'Bed and breakfast', '1 room']);
  assert.deepEqual(hotelIncluded({}, 2), ['2 rooms'], 'no room or board data: left out, never filled in');
  assert.deepEqual(activityIncluded({ summary: 'A day on the Nile.' }), ['A day on the Nile.']);
  assert.equal(highlightLine('Best in March. Mild days.'), 'Best in March.');
  assert.equal(highlightLine(''), '');
  assert.ok(highlightLine('x '.repeat(80)).length <= 91);

  const t = src('components/IncludedToggle.tsx');
  assert.ok(t.includes('useState(false)'), 'folded by default');
  assert.ok(t.includes('aria-expanded={open}') && t.includes('aria-controls={`${id}-list`}'));
  assert.ok(t.includes('{open && ('), 'the list is not in the page while folded');
  assert.ok(t.includes("e.key === 'Escape' && open"));

  const p = src('components/PackagesSection.tsx');
  assert.ok(p.includes('<IncludedToggle items={packageIncluded(pkg)} />'));
  assert.ok(p.includes('href={`/destination/${encodeURIComponent(pkg.destination)}`}>View trip</a>'), 'the package link is unchanged');
  assert.ok(p.includes('from ${price.perTraveler.toLocaleString()} <span>per traveler</span>'), 'the price label is unchanged');
  const r = src('components/SearchResults.tsx');
  assert.ok(r.includes('<IncludedToggle items={hotelIncluded(hotel, query.rooms)} />'));
  assert.ok(r.includes('<IncludedToggle items={activityIncluded(activity)} />'));
  assert.ok(r.includes('<p className="result-price">from {money(hotel.price)} total</p>'), 'hotel price label unchanged');
  assert.ok(r.includes('from {money(activity.price)} per person'), 'activity price label unchanged');
  assert.ok(!/roomName \? ` · \$\{hotel\.roomName\}`/.test(r), 'room and board left the folded card');
});

// ---- P2 items 3 to 5 (Jan 2 2027): favicon, contrast, dates, category hero ----

function pngSize(file) {
  const b = readFileSync(new URL(`../${file}`, import.meta.url));
  assert.equal(b.subarray(1, 4).toString('latin1'), 'PNG', `${file} is a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), colorType: b[25], bytes: b };
}

test('p2 favicon: 16 and 32px circles are RGBA, the right size, and app icons match the brand files', () => {
  for (const [app, brand, px] of [['app/icon1.png', 'public/brand/favicon-16.png', 16], ['app/icon2.png', 'public/brand/favicon-32.png', 32]]) {
    const a = pngSize(app);
    const b = pngSize(brand);
    assert.equal(a.w, px); assert.equal(a.h, px);
    assert.equal(a.colorType, 6, `${app} keeps an alpha channel for the circle mask`);
    assert.ok(a.bytes.equals(b.bytes), `${app} is byte-identical to ${brand}`);
  }
});

function lum(hex) {
  const v = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('p2 contrast: small text tokens meet WCAG AA on white, Cream and their badge fills', () => {
  const css = src('app/globals.css');
  const root = css.match(/:root\{--ink:[^}]*\}/)[0];
  const t = Object.fromEntries([...root.matchAll(/--([a-z-]+):(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
  const pairs = [
    ['muted', 'card'], ['muted', 'cream'], ['muted', 'surface'], ['muted', 'line-soft'],
    ['ink', 'cream'], ['link', 'card'], ['link', 'cream'], ['cobalt', 'cobalt-soft'],
    ['success', 'success-soft'], ['leaf-ink', 'leaf-soft'], ['cream-ink', 'cream'],
    ['warn-ink', 'warn-bg'], ['danger', 'card'], ['danger', 'danger-soft'], ['on-ink-muted', 'ink'],
  ];
  for (const [fg, bg] of pairs) {
    const r = ratio(t[fg], t[bg]);
    assert.ok(r >= 4.5, `--${fg} on --${bg} is ${r.toFixed(2)}:1`);
  }
  // Leaf itself is for fills and borders only: too light for small text on white.
  assert.ok(ratio(t.leaf, t.card) < 4.5);
  assert.ok(!/(^|[;{\s])color:\s*var\(--leaf\)/.test(css), 'no small text in plain Leaf');
  // Small source text, freshness and Also search meta use --muted.
  for (const sel of ['.fare-card-source{', '.frow-price-label,.frow-source{', '.also-search-meta{', '.provider-card-fresh{']) {
    const at = css.indexOf(sel);
    assert.ok(at >= 0, sel);
    assert.match(css.slice(at, css.indexOf('}', at)), /color:var\(--muted\)/, sel);
  }
  // The sign-in panel's grey (#6b7690, 3.67:1 on Cream) is gone for the palette muted.
  assert.ok(!src('components/auth/Auth.module.css').includes('#6b7690'));
});

test('p2 dates: checked stamps carry the year for an older check, footer year is computed', async () => {
  const { checkedStamp, fareSourceTag } = await import('../lib/fareFreshness.ts');
  const now = Date.parse('2027-01-02T15:00:00Z');
  assert.doesNotMatch(checkedStamp('2027-01-02T14:00:00Z', now), /2027/);
  assert.match(checkedStamp('2026-12-28T14:00:00Z', now), /Dec 28, 2026/);
  assert.match(fareSourceTag('LetsFG', '2026-12-28T14:00:00Z', now), /LetsFG · cached, checked Dec 28, 2026/);
  const footer = src('components/site/SiteFooter.tsx');
  assert.ok(footer.includes('© {new Date().getFullYear()} Fujin.'));
  assert.ok(!/© 20\d\d Fujin/.test(footer));
});

test('p2 category hero: compact strip on every category landing, trust line desktop only', () => {
  const landing = src('components/CategoryLanding.tsx');
  assert.ok(landing.includes('className="hero-booking hero-category"'));
  const css = src('app/globals.css');
  assert.ok(css.includes('.hero-booking.hero-category .hero-booking-inner{padding:32px 24px 24px}'));
  assert.match(css, /max-width:640px\)\{[^@]*\.hero-booking\.hero-category \.hero-trust\{display:none\}/);
});
