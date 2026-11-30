// Biggest price drops + deal veracity + EES warning (weekly
// competitor learning, Nov 29, 2026 — "Ship these three", user
// pick Nov 30, 2026).
//
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/price-drops-deal-veracity-ees.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRICE_DROPS, priceDropsChatLine, priceDropsSourceLabel } from '../lib/priceDrops.ts';
import {
  compareSaleToLive,
  dealVeracityExplainer,
  dealVeracityNoHistoryNote,
  DEAL_VERACITY_STUDY,
} from '../lib/dealVeracity.ts';
import { VISA_LAST_CHECKED, visaForCountry, visaLine } from '../lib/visa.ts';
import { askFujin } from '../lib/planner.ts';

test('price drops: only the three Skyscanner-named destinations, exact falls, Wrocław hotels not reported', () => {
  assert.deepEqual(
    PRICE_DROPS.map((d) => d.city),
    ['Bilbao', 'Wrocław', 'Bordeaux'],
    'the report names the top 3 of 10 — the other 7 must never be invented'
  );
  const [bilbao, wroclaw, bordeaux] = PRICE_DROPS;
  assert.equal(bilbao.flightsPct, -66);
  assert.equal(bilbao.hotelsPct, -63);
  assert.equal(bilbao.country, 'Spain');
  assert.equal(wroclaw.flightsPct, -47);
  assert.equal(wroclaw.hotelsPct, null, 'no hotel figure was reported for Wrocław — null, never 0');
  assert.equal(bordeaux.flightsPct, -34);
  assert.equal(bordeaux.hotelsPct, -9);
});

test('price drops: the source label is dated and names the basis, never FujinTrip prices', () => {
  const label = priceDropsSourceLabel();
  assert.ok(label.includes('Skyscanner'), 'source named');
  assert.ok(label.includes('Nov 7, 2026'), 'publication date named');
  assert.ok(label.includes('Jan 1–Jun 17, 2026'), 'basis window named');
  assert.ok(!label.includes('FujinTrip'), 'never presented as our own data');
  const line = priceDropsChatLine();
  assert.ok(line.includes('Bilbao'));
  assert.ok(line.includes('Wrocław'));
  assert.ok(line.includes('Bordeaux'));
  assert.ok(line.includes('Skyscanner'));
  assert.ok(line.includes('not today\'s prices'), 'falls are not bookable fares');
});

test('deal veracity: the explainer states the study fact and the no-history limit', () => {
  assert.ok(DEAL_VERACITY_STUDY.includes('29.1%'));
  assert.ok(DEAL_VERACITY_STUDY.includes('351'));
  const explainer = dealVeracityExplainer();
  assert.ok(explainer.includes('29.1%'));
  assert.ok(explainer.includes('does not keep price history'), 'the limit is stated, not hidden');
  assert.ok(explainer.includes('live fare'), 'the honest alternative is named');
  const note = dealVeracityNoHistoryNote();
  assert.ok(note.includes('30-day price history'));
  assert.ok(note.includes('cannot verify'), 'no verdict from history we do not have');
});

test('deal veracity: same-day comparison verdicts are labelled, never history', () => {
  const below = compareSaleToLive({ salePrice: 100, livePrice: 150, liveSource: 'Ignav' });
  assert.equal(below.verdict, 'below-live');
  assert.ok(below.line.includes('beats the cheapest live fare'));
  assert.ok(below.line.includes('Ignav'));
  assert.ok(below.line.includes('Same-day comparison'));
  assert.ok(below.line.includes('not a price history'));
  const above = compareSaleToLive({ salePrice: 200, livePrice: 150, liveSource: 'LetsFG' });
  assert.equal(above.verdict, 'above-live');
  assert.ok(above.line.includes('not a bargain'));
  const at = compareSaleToLive({ salePrice: 150, livePrice: 150, liveSource: 'Ignav' });
  assert.equal(at.verdict, 'at-live');
  assert.ok(at.line.includes('fair price, not a discount'));
});

test('EES: Schengen notes carry the queue warning; visa line warns in chat; non-Schengen does not', () => {
  const france = visaForCountry('France');
  assert.ok(france);
  assert.ok(
    france.notes.some((n) => n.includes('2–5 hours') && n.includes('2.5 hours')),
    'the panel note names the 2–5 hour queues and the 2.5-hour arrival'
  );
  const paris = visaLine('Paris');
  assert.ok(paris.includes('Entry (US passport)'));
  assert.ok(paris.includes('France'));
  assert.ok(paris.includes('official source links'));
  assert.ok(paris.includes('2–5 hours'), 'the chat line warns in the Trip Summary');
  assert.ok(paris.includes('arrive at least 2.5 hours'));
  const kyoto = visaLine('Kyoto');
  assert.ok(!kyoto.includes('2–5 hours'), 'Japan is not Schengen — no EES warning');
  assert.ok(!kyoto.includes('EES'), 'no EES mention outside Schengen');
  assert.equal(VISA_LAST_CHECKED, '2026-11-11', 'the pinned check date is unchanged — the EES note carries its own inline citation');
});

test('fallback RECOMMEND: a cheap "surprise me" gets the price drops; a warm one does not', () => {
  const cheap = askFujin('surprise me, cheapest please', 2);
  assert.ok(cheap.reply.includes('Bilbao'), 'price-led suggestion names Bilbao');
  assert.ok(cheap.reply.includes('Skyscanner'), 'the source is named in the reply');
  const warm = askFujin('surprise me, somewhere warm and cheap', 2);
  assert.ok(!warm.reply.includes('Bilbao'), 'warmth wins over the (European) drops list');
  assert.ok(warm.reply.includes('Southeast Asia'));
});

test('fallback DEALS: a sale question gets the explainer, not a verdict from history', () => {
  const deal = askFujin('is this Black Friday sale real?', 2);
  assert.ok(deal.reply.includes('29.1%'), 'the study fact is quoted');
  assert.ok(deal.reply.includes('does not keep price history'), 'the limit is stated');
  assert.ok(!deal.reply.includes('genuine discount'), 'no verdict from history we do not have');
  const wholesale = askFujin('I want wholesale fares to Paris', 2);
  assert.ok(!wholesale.reply.includes('29.1%'), '"wholesale" must not trip the deals branch');
});
