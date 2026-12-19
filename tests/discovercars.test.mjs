// DiscoverCars affiliate wiring (Dec 15, 2026): a_aid=fujintrip on
// real discovercars.com pages only, may-earn disclosure, registry
// and /status entries.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/discovercars.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DISCOVERCARS_AFFILIATE_ID,
  bookLinkLabel,
  commissionDisclosure,
  discoverCarsUrl,
  discovercarsTrack,
  discovercarsUrl,
  earnsCommission,
  linkCarriesTracking,
  tripInvolvesDriving,
} from '../lib/bookLinks.ts';
import { listSuppliers } from '../lib/booking.ts';

const src = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('discovercarsUrl: tracked homepage with the built-in affiliate ID', () => {
  assert.equal(DISCOVERCARS_AFFILIATE_ID, 'fujintrip');
  assert.equal(discovercarsUrl(), 'https://www.discovercars.com/?a_aid=fujintrip');
  assert.equal(discoverCarsUrl(), discovercarsUrl(), 'old name still works');
});

test('discovercarsUrl: env override replaces the built-in ID; blank override ignored', () => {
  assert.equal(discovercarsUrl({ discovercarsId: 'other1' }), 'https://www.discovercars.com/?a_aid=other1');
  assert.equal(discovercarsUrl({ discovercarsId: '   ' }), 'https://www.discovercars.com/?a_aid=fujintrip');
});

test('discovercarsTrack: a_aid appended to real discovercars.com pages only', () => {
  assert.equal(
    discovercarsTrack('https://www.discovercars.com/italy/rome'),
    'https://www.discovercars.com/italy/rome?a_aid=fujintrip'
  );
  assert.equal(
    discovercarsTrack('https://www.discovercars.com/?a_aid=someone-else'),
    'https://www.discovercars.com/?a_aid=fujintrip',
    'never two a_aid values'
  );
  for (const bad of ['https://evil.example.com/x', 'http://www.discovercars.com/', 'https://discovercars.com.evil.io/', 'not a url']) {
    assert.equal(discovercarsTrack(bad), 'https://www.discovercars.com/?a_aid=fujintrip', bad);
  }
});

test('DiscoverCars label and disclosure: may earn, never a promised %', () => {
  assert.equal(bookLinkLabel('discovercars'), 'Rental cars on DiscoverCars ↗');
  const d = commissionDisclosure('discovercars');
  assert.match(d, /may earn a commission/);
  assert.match(d, /costs you nothing extra/);
  assert.ok(!/%|\d+ ?percent/i.test(d), 'no commission rate shown to travellers');
  assert.equal(linkCarriesTracking('discovercars'), true);
  assert.equal(earnsCommission('discovercars'), true);
});

test('tripInvolvesDriving: only plans that actually drive get the rental-car link', () => {
  const plan = (activities, extra = {}) => ({ title: 'Trip', summary: '', days: [{ activities }], ...extra });
  assert.equal(tripInvolvesDriving(plan([{ kind: 'transport', title: 'Pick up rental car', description: '' }])), true);
  assert.equal(tripInvolvesDriving(plan([{ kind: 'transport', title: 'Scenic drive to Sintra', description: '' }])), true);
  assert.equal(tripInvolvesDriving(plan([], { title: 'Iceland road trip' })), true);
  assert.equal(tripInvolvesDriving(plan([], { summary: 'A self-drive week in Scotland' })), true);
  // Not driving: metro/train transport, or "car" outside a transport item.
  assert.equal(tripInvolvesDriving(plan([{ kind: 'transport', title: 'Metro to Montmartre', description: 'Line 2' }])), false);
  assert.equal(tripInvolvesDriving(plan([{ kind: 'transport', title: 'Train to Kyoto', description: 'Shinkansen, 2h15' }])), false);
  assert.equal(tripInvolvesDriving(plan([{ kind: 'sight', title: 'Classic car museum', description: '' }])), false);
  assert.equal(tripInvolvesDriving(plan([{ kind: 'transport', title: 'Cable car up the hill', description: 'or the dining car on the train' }])), false);
  assert.equal(tripInvolvesDriving({}), false);
});

test('registry + /status + sources-config list DiscoverCars as live', () => {
  const dc = listSuppliers('cars').find((x) => x.id === 'discovercars');
  assert.ok(dc, 'in the supplier registry');
  assert.equal(dc.state, 'live');
  assert.equal(dc.mode, 'affiliate_link');
  assert.match(dc.notes, /% of provider profit, affiliate link a_aid=fujintrip/);
  assert.ok(listSuppliers('cars').some((x) => x.id === 'rentalcars'), 'existing car providers kept');
  assert.match(src('../app/status/page.tsx'), /sourceStatusRows\(process\.env\)/);
  assert.match(src('../lib/linkSources.ts'), /id: 'discovercars'[^}]*status: 'live'[^}]*DISCOVERCARS_AFFILIATE_ID/s);
  assert.match(src('../lib/affiliateEnv.ts'), /discovercarsId: clean\('DISCOVERCARS_AFFILIATE_ID'\)/);
  assert.match(src('../app/api/sources-config/route.ts'), /affiliatesFromEnv\(\)/);
});

test('resources car card and planner use the tracked link, never a guessed slug', () => {
  assert.match(src('../lib/resources.ts'), /discovercarsUrl\(affiliates\)/);
  assert.match(src('../lib/waysToGetThere.ts'), /discovercarsUrl\(\)/);
  const plan = src('../lib/planBookings.ts');
  assert.match(plan, /tripInvolvesDriving\(trip\)/);
  assert.match(plan, /discovercarsUrl\(config\)/);
  assert.match(src('../components/planner/ChoiceFlow.tsx'), /rel="sponsored noopener noreferrer"/);
});
