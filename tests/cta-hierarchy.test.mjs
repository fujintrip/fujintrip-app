// CTA hierarchy (owner, Dec 25 2026): Book is the primary action on
// every bookable card; Save is a secondary heart icon; price-only and
// estimate cards have no Book button and say so.
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/cta-hierarchy.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { register } from 'node:module';

register('./tsx-hooks.mjs', import.meta.url);
const { SaveIconButton, PriceOnly, bookLabel, PRICE_ONLY_LABEL, ESTIMATE_ONLY_LABEL } = await import('../components/CardActions.tsx');

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const results = src('../components/SearchResults.tsx');
const noop = () => {};

/** The JSX of one function component, by name. */
function fn(name) {
  const i = results.indexOf(`function ${name}(`);
  assert.ok(i >= 0, name);
  const j = results.indexOf('\nfunction ', i + 10);
  return results.slice(i, j < 0 ? undefined : j);
}
/** The first .flight-option-actions row of a component. */
function actions(name) {
  const f = fn(name);
  const i = f.indexOf('<div className="flight-option-actions">');
  assert.ok(i >= 0, `${name} has an action row`);
  return f.slice(i, f.indexOf('</div>\n', i));
}

test('Book wording: "Book" on Fujin, "Book on {site}" when booking leaves Fujin', () => {
  assert.equal(bookLabel(), 'Book');
  assert.equal(bookLabel('Iberia'), 'Book on Iberia');
  assert.equal(bookLabel(' LetsFG '), 'Book on LetsFG');
  assert.equal(PRICE_ONLY_LABEL, 'Price only — no booking link');
});

test('Save is a secondary heart icon with the tooltip "Save"; saved = filled heart + "Saved"', () => {
  const off = renderToString(h(SaveIconButton, { onSave: noop, label: 'Save this fare' }));
  assert.match(off, /class="save-icon-btn"/);
  assert.match(off, /title="Save"/);
  assert.match(off, /aria-label="Save this fare"/);
  assert.match(off, /aria-pressed="false"/);
  assert.match(off, /<svg[^>]*fill="none"/);
  assert.ok(!/class="primary"|book-cta/.test(off), 'never the filled primary style');
  assert.ok(!/>Save this fare</.test(off), 'no visible "Save this fare" text');
  const on = renderToString(h(SaveIconButton, { onSave: noop, saved: true }));
  assert.match(on, /aria-pressed="true"/);
  assert.match(on, /<svg[^>]*fill="currentColor"/);
  assert.match(on, /<small>Saved<\/small>/);
  assert.match(renderToString(h(PriceOnly)), /data-price-only="true"[^>]*>Price only — no booking link</);
  assert.match(renderToString(h(PriceOnly, { estimate: true })), new RegExp(`>${ESTIMATE_ONLY_LABEL}<`));
});

test('every bookable flight card: Book first, then the Save icon', () => {
  const rows = {
    IgnavItineraryGroup: /<IgnavBookingLinks key=/,
    HackerFareCard: /<IgnavBookingLinks label="Book outbound"[\s\S]*<IgnavBookingLinks label="Book return"/,
    LetsfgItineraryGroup: /\{bookLabel\('LetsFG'\)\}/,
    DuffelPairCard: /<a className="book-cta" data-cta="book" href=\{checkoutHref\}>\s*Book\s*<\/a>/,
    DuffelOneWayCard: /<a className="book-cta" data-cta="book" href=\{checkoutHref\}>\s*Book\s*<\/a>/,
  };
  for (const [name, book] of Object.entries(rows)) {
    const row = actions(name);
    const b = row.search(book);
    const save = row.indexOf('<SaveIconButton');
    assert.ok(b >= 0, `${name}: Book CTA`);
    assert.ok(save > b, `${name}: Save comes after Book`);
    assert.ok(!/className="primary"/.test(row), `${name}: no filled non-Book button`);
  }
});

test('deals: Ignav "Book" opens the deals; each deal is "Book on {provider}", a search page says "Search on"', () => {
  const links = fn('IgnavBookingLinks');
  assert.match(links, /label = 'Book'/);
  assert.match(links, /<button type="button" className="book-cta" data-cta="book" onClick=\{load\}>\s*\{label\}/);
  assert.match(links, /l\.specificity === 'search_results' \? `Search on \$\{l\.providerName\}` : bookLabel\(l\.providerName\)/);
  assert.match(links, /state\.links\.length === 0 && <PriceOnly \/>/, 'no links: price only, no Book');
  assert.match(links, /Fujin earns nothing on these Ignav links/);
  assert.ok(!/See booking options/.test(links));
});

test('unbookable fares: no Book button, "Price only — no booking link"', () => {
  assert.match(actions('LetsfgItineraryGroup'), /\) : \(\s*<PriceOnly \/>\s*\)\}/);
  for (const name of ['DuffelPairCard', 'DuffelOneWayCard']) assert.match(actions(name), /checkoutHref && !testFare \? \([\s\S]*?\) : \(\s*<PriceOnly \/>/, `${name}: a test fare is price only`);
});

test('estimate and sandbox cards: no filled Save, a price-only label and the Save icon', () => {
  assert.equal((results.match(/<PriceOnly estimate \/>/g) || []).length, 6, 'stays, cars, activities, cruises, estimate rows, map panel (bus and taxi tier cards removed, P1 Jan 2 2027)');
  assert.ok((results.match(/<SaveIconButton label="Save this search"/g) || []).length >= 10);
  assert.ok(!/className="primary"[^>]*onClick=\{\(\) => onSave/.test(results), 'no primary Save this search on a card');
  assert.ok(!/className="primary"[\s\S]{0,80}Save this search/.test(results));
  for (const f of ['../components/PackagesSection.tsx', '../components/FujinApp.tsx']) {
    const s = src(f);
    assert.ok(!s.includes("'♥ Save'"), `${f}: text Save button gone`);
    assert.match(s, /<SaveIconButton label="Save this trip"/);
  }
});

test('no "Save this fare" or "See booking options" left as visible button text in traveller UI', () => {
  for (const f of ['../components/SearchResults.tsx', '../components/PackagesSection.tsx', '../components/FujinApp.tsx', '../components/planner/ChoiceFlow.tsx', '../components/planner/TripCard.tsx']) {
    const s = src(f).split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.ok(!/>\s*Save this fare\s*</.test(s) && !/'Save this fare'\}/.test(s), `${f}: Save this fare`);
    assert.ok(!/>\s*See booking options/.test(s), `${f}: See booking options`);
  }
});

test('planner: Choose selects, Book on {site} books; an unlinked flight/stay/cruise is price only', () => {
  const flow = src('../components/planner/ChoiceFlow.tsx');
  assert.match(flow, /\{picked \? 'Chosen' : 'Choose'\}/);
  assert.match(flow, /\{link \? <BookButton link=\{link\}/);
  assert.match(flow, /cruise: PRICE_ONLY_LABEL, stay: PRICE_ONLY_LABEL, flights: PRICE_ONLY_LABEL/);
  assert.match(flow, /className=\{s\.heart\}[^>]*aria-label=\{`Save \$\{name\} for later`\}/, 'planner Save is already a heart icon');
});
