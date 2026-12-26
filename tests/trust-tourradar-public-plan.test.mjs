// Trust fix (owner, Dec 26 2026): TourRadar credit is unconfirmed (no
// cbpid in the Share links), so no surface claims Fujin earns on it,
// the public plan's partner line claims earning only where a link's own
// disclosure does, and the saved-plan page keeps its no-AI note. The
// TourRadar Share hrefs themselves are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { commissionDisclosure, earnsCommission } from '../lib/bookLinks.ts';
import { TOURRADAR_SHARE_LINKS } from '../lib/tourRadarLinks.ts';

test('TourRadar disclosure makes no earning claim', () => {
  const d = commissionDisclosure('tourradar');
  assert.ok(!/commission|earn/i.test(d), d);
  assert.equal(earnsCommission('tourradar'), false);
});

test('TourRadar copy in the package strip and the planner has no earning claim', () => {
  for (const f of ['components/partners/PartnerStrip.tsx', 'components/planner/ChoiceFlow.tsx']) {
    const src = readFileSync(f, 'utf8');
    for (const line of src.split('\n').filter((l) => /tourradar/i.test(l) && /<a |title=|className=\{s\.note\}/.test(l))) {
      assert.ok(!/may earn|commission/i.test(line), `${f}: ${line.trim()}`);
    }
  }
});

test('public plan: earning claim only when a link says so; no-AI note kept', () => {
  const src = readFileSync('app/trips/[id]/page.tsx', 'utf8');
  assert.ok(!/Fujin may earn a commission on these links/.test(src), 'no blanket claim');
  assert.ok(/l\.link && \/may earn\/\.test\(l\.link\.disclosure\)/.test(src), 'claim gated on the link disclosure');
  assert.ok(/data-testid="no-ai-note"/.test(src) && /No AI needed — saved plan/.test(src), 'no-AI note');
});

test('TourRadar Share hrefs unchanged', () => {
  assert.equal(TOURRADAR_SHARE_LINKS.length, 8);
  for (const l of TOURRADAR_SHARE_LINKS) assert.match(l.url, /^https:\/\/travelagents\.tourradar\.com\/t\/\d+\?utm_source=partner-traveller-1478799&utm_medium=tourradar_web&utm_campaign=share_tdp$/);
});
