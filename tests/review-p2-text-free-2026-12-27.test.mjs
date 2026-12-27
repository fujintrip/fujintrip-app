// Preview review, Dec 27 2026, P2:
//  9. a card fact was cut mid-word with a grammar slip: "Metro line from the airport is an cheaper altern";
// 10. Bairro Alto showed "~$40 Estimate" next to "Free to visit".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clipWords, fixArticles } from '../lib/textClip.ts';
import { freeNote } from '../lib/planAssembly.ts';
import { priceTag, sourceLine, tagShown } from '../lib/priceLabel.ts';

test('#9 facts are cut on a word boundary with an ellipsis, and "an cheaper" becomes "a cheaper"', () => {
  const out = clipWords('Metro line from the airport is an cheaper alternative to a taxi', 48, true);
  assert.equal(out, 'Metro line from the airport is a cheaper…');
  assert.ok(out.length <= 48);
  assert.equal(clipWords('Short fact', 48, true), 'Short fact');
  assert.equal(clipWords('  two   spaces  ', 48), 'two spaces');
});

test('#9 "an" stays before h, y, vowels, capitals and in names', () => {
  assert.equal(fixArticles('an hour, an MRI, an apple, an easy walk'), 'an hour, an MRI, an apple, an easy walk');
  assert.equal(fixArticles('An quick ride and an private car'), 'A quick ride and a private car');
  assert.equal(clipWords('Hội An phố cổ', 80), 'Hội An phố cổ', 'names are never changed');
});

test('#10 an estimated $0 shows "Free" with no Estimate tag; above $0 keeps it', () => {
  const free = { usd: 0, priceKind: 'estimate', source: null, checkedAt: null };
  assert.equal(priceTag(free), 'Estimate');
  assert.equal(tagShown(priceTag(free), 0), null);
  assert.equal(sourceLine(free), 'No entry cost expected, per Fujin AI');
  const paid = { usd: 40, priceKind: 'estimate', source: null, checkedAt: null };
  assert.equal(tagShown(priceTag(paid), 40), 'Estimate');
});

test('#10 a free sight with an estimated spend says the entry is free and the price is spending', () => {
  const base = { step: 'activities', label: 'Evening stroll in Bairro Alto', place: 'Bairro Alto', priceKind: 'estimate' };
  assert.equal(freeNote({ ...base, usd: 0 }).note, 'Free to visit');
  assert.equal(freeNote({ ...base, usd: 40 }).note, 'Free to enter. The price is an estimate of spending there');
  assert.equal(freeNote({ ...base, usd: 40, priceKind: 'live' }).note, undefined, 'a priced ticket gets no free note');
  assert.equal(freeNote({ ...base, step: 'food', usd: 0 }).note, undefined);
});

test('#10 the price marks hide the Estimate tag on a $0 price', () => {
  const flow = readFileSync(new URL('../components/planner/ChoiceFlow.tsx', import.meta.url), 'utf8');
  const board = readFileSync(new URL('../components/planner/DayBoard.tsx', import.meta.url), 'utf8');
  assert.ok(flow.includes('const shown = tagShown(tag, item.usd);'));
  assert.ok(flow.includes("{r.usd === 0 ? 'Free' : `${r.priceKind === 'estimate' ? '~' : ''}${formatUsd(r.usd)}`}"));
  assert.ok(board.includes('{tagShown(tag, r.usd) && '));
});
