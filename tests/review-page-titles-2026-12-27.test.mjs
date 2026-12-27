// Review #21 and #22 (Dec 27, 2026): unique page titles, and search
// results inside the page's <main> landmark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  searchPageTitle,
  destinationPageTitle,
  SEARCH_TITLE,
  ACCOUNT_TITLE,
  CHECKOUT_TITLE,
} from '../lib/pageTitles.ts';

test('a flight search names the route', () => {
  assert.equal(searchPageTitle({ tab: 'flights', from: 'New York', to: 'Rome' }), 'Fujin — Flights New York to Rome');
  assert.equal(searchPageTitle({ tab: 'flights', to: 'Rome' }), 'Fujin — Flights to Rome');
  assert.equal(searchPageTitle({ tab: 'flights', from: 'Paris' }), 'Fujin — Flights from Paris');
  assert.equal(searchPageTitle({ tab: 'flights', origin: 'Paris', destination: 'Lisbon' }), 'Fujin — Flights Paris to Lisbon');
});

test('a place search names the place with the tab label', () => {
  assert.equal(searchPageTitle({ tab: 'hotels', dest: 'Rome' }), 'Fujin — Stays in Rome');
  assert.equal(searchPageTitle({ tab: 'tours', dest: 'Kyoto' }), 'Fujin — Activities in Kyoto');
  assert.equal(searchPageTitle({ tab: 'cars', dest: 'Lisbon' }), 'Fujin — Cars in Lisbon');
  assert.equal(searchPageTitle({ tab: 'cruises', dest: 'Alaska' }), 'Fujin — Cruises to Alaska');
});

test('a tab with nothing searched names the tab; no tab keeps the general title', () => {
  assert.equal(searchPageTitle({ tab: 'hotels' }), 'Fujin — Search stays');
  assert.equal(searchPageTitle({}), SEARCH_TITLE);
});

test('place names are cleaned for the title', () => {
  const t = searchPageTitle({ tab: 'hotels', dest: '  Rome\n\n  Centro ' });
  assert.equal(t, 'Fujin — Stays in Rome Centro');
  assert.ok(searchPageTitle({ tab: 'hotels', dest: 'x'.repeat(200) }).length <= 'Fujin — Stays in '.length + 60);
});

test('destination titles decode the URL segment', () => {
  assert.equal(destinationPageTitle('Central%20Europe'), 'Fujin — Central Europe trip plan');
  assert.equal(destinationPageTitle('%E0%A4%A'), 'Fujin — %E0%A4%A trip plan');
  assert.equal(destinationPageTitle(''), 'Fujin — Destination');
});

test('account, checkout, destination and search pages set their own titles', () => {
  assert.match(readFileSync('app/account/page.tsx', 'utf8'), /title: ACCOUNT_TITLE/);
  assert.equal(ACCOUNT_TITLE, 'Fujin — My Trips');
  assert.ok(existsSync('app/checkout/layout.tsx'));
  assert.match(readFileSync('app/checkout/layout.tsx', 'utf8'), /CHECKOUT_TITLE/);
  assert.equal(CHECKOUT_TITLE, 'Fujin — Checkout');
  assert.match(readFileSync('app/destination/[name]/layout.tsx', 'utf8'), /destinationPageTitle\(params\.name\)/);
  assert.match(readFileSync('app/search/page.tsx', 'utf8'), /generateMetadata[\s\S]*searchPageTitle/);
});

test('search results render inside the home <main>', () => {
  const src = readFileSync('components/FujinApp.tsx', 'utf8');
  const mainAt = src.indexOf("{variant === 'home' && (\n      <main");
  const resultsAt = src.indexOf('<SearchResults');
  const mainEnd = src.indexOf('</main>', mainAt);
  assert.ok(mainAt > -1 && resultsAt > mainAt && resultsAt < mainEnd, 'SearchResults sits inside the home main');
});
