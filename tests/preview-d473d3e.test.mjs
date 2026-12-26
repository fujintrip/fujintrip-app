// What the real model still got wrong on the d473d3e preview (Dec 19, 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fitCards, wrongHome } from '../lib/offerGuard.ts';
import { sentenceGate } from '../lib/sayGuard.ts';
import { sanitizeTrip, staleLiveChoices } from '../lib/tripPlan.ts';

const at = { Miami: [25.76, -80.19], Orlando: [28.54, -81.38], Jeddah: [21.54, 39.17], Makkah: [21.39, 39.86] };
const trip = (...stops) => sanitizeTrip({ title: 'T', stops: stops.map(([city, nights]) => ({ city, country: 'X', nights, lat: at[city][0], lng: at[city][1] })), days: [] });
const florida = trip(['Miami', 2], ['Orlando', 2]);

test('the chat never says the flight home leaves from a later stop', () => {
  let out = '';
  const gate = sentenceGate(() => [], (x) => (out += x), () => null, new Set(), (x) => Boolean(wrongHome(x, florida)));
  // Superseded Dec 25 2026: open-jaw by default, so it is "home from Miami" (the first city) that is wrong now.
  gate.push('Miami first, then Orlando. These are round trips to Miami, with the return from Miami. You are flying home from Orlando. Which suits you?');
  gate.flush();
  assert.equal(out, 'Miami first, then Orlando. You are flying home from Orlando. Which suits you?');
  assert.ok(wrongHome('Flying home from Miami.', florida));
  assert.equal(wrongHome('Flying home from Orlando.', florida), null);
  // Makkah has no airport: that trip goes back to Jeddah by train and flies home from there, as before.
  const saudi = trip(['Jeddah', 4], ['Makkah', 4]);
  for (const ok of ['The Haramain train covers the return from Makkah.', 'Your return from Makkah to Jeddah is on Day 8.', 'Once you are back from Makkah, rest.', 'You fly home from Jeddah.']) assert.equal(wrongHome(ok, saudi), null, ok);
  assert.equal(wrongHome('Flying home from Miami.', florida, 'a round trip to Miami please'), null);
});

test('flight cards that still do so after a retry are corrected', () => {
  // Superseded Dec 25 2026: what still flies home from the first city is corrected to open-jaw.
  const shown = fitCards({ step: 'flights', question: 'Round trip to Miami?', options: [{ label: 'JetBlue', detail: 'Nonstop, return from Miami', estUsd: 400, facts: ['Nonstop', 'Home from Miami'] }] }, florida);
  assert.equal(shown.question, 'Into Miami, home from Orlando: which flight suits you?');
  assert.deepEqual([shown.options[0].label, shown.options[0].detail, shown.options[0].facts, shown.options[0].estUsd], ['JetBlue', 'Into Miami, home from Orlando.', ['Nonstop'], 400]);
});

test('a stay’s price follows its nights', () => {
  const stay = (o) => ({ step: 'stay', label: 'S', city: 'Jeddah', usd: 1300, priceKind: 'estimate', source: 'Fujin AI estimate', checkedAt: null, bookUrl: null, place: null, own: false, ...o });
  const [was, now] = [trip(['Jeddah', 3], ['Makkah', 5]), trip(['Jeddah', 3], ['Makkah', 4], ['Jeddah', 1])];
  const [a, b, live, own] = staleLiveChoices(was, now, [stay({ facts: ['3 nights', 'Pool'] }), stay({ city: 'Makkah', usd: 2000 }), stay({ priceKind: 'live', usd: 900, source: 'X' }), stay({ own: true, usd: null })]);
  assert.deepEqual([a.usd, a.facts], [1733, ['4 nights', 'Pool']]);
  assert.equal(b.usd, 1600);
  assert.deepEqual([live.usd, live.priceKind, live.source], [1200, 'estimate', 'Worked out from a price for 3 nights']);
  assert.equal(own.usd, null);
  const same = [stay({})];
  assert.equal(staleLiveChoices(was, was, same), same);
});
