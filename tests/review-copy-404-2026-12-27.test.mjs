// Preview review, Dec 27 2026, P1 #2–#3: the copy promised "All-in, no
// hidden fees / one price" while prices are estimates and booking happens on
// partner sites; unknown addresses showed Next.js's plain 404.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const PAGES = ['components/FujinApp.tsx', 'components/CategoryLanding.tsx', 'components/FujinChat.tsx', 'components/FujinChat2.tsx', 'lib/categoryLanding.ts'];

test('P1 #2: no page promises all-in prices or one price while booking is on partner sites', () => {
  for (const p of PAGES) {
    const src = read(p);
    assert.doesNotMatch(src, /no hidden fees/i, p);
    assert.doesNotMatch(src, /All-in prices|All-in, no/, p);
    assert.doesNotMatch(src, /one price, one plan/, p);
  }
  assert.match(read('components/FujinApp.tsx'), /Compare live prices and book with trusted partners\./);
});

test('P1 #2: "Ask Fujin AI" on search pages opens the planner, not the older chat', () => {
  for (const p of ['components/FujinApp.tsx', 'components/CategoryLanding.tsx']) {
    assert.match(read(p), /Not sure yet\? <a href="\/planner">Ask Fujin AI →<\/a>/, p);
  }
});

test('P1 #3: unknown addresses get a branded page with ways on, kept out of search', () => {
  const src = read('app/not-found.tsx');
  assert.match(src, /We couldn&rsquo;t find that page/);
  assert.match(src, /href="\/search"/);
  assert.match(src, /href="\/planner"/);
  assert.match(src, /robots: \{ index: false \}/);
  assert.match(src, /<SiteTop \/>/);
  assert.match(src, /<SiteFooter \/>/);
});
