'use client';
// Deal-veracity badge — Fujin AI 2.0 (Dec 1, 2026).
// The honest version only: a SAME-DAY cached-vs-live comparison from
// lib/dealVeracity.ts. There is no 30-day price history; the badge
// must never claim one. The optional 30-day-low line appears only
// when the device-local fare log meets the gate (>= 3 observations
// across >= 2 dates within 30 days) and sits UNDER the same-day
// comparison, never replacing it.
import { useState } from 'react';
import { compareSaleToLive, DEAL_VERACITY_STUDY, dealVeracityNoHistoryNote } from '../../lib/dealVeracity';
import { thirtyDayLowLine, type ThirtyDayLow } from '../../lib/fareObservations';

export default function DealVeracityBadge({
  salePrice,
  livePrice,
  liveSource,
  low30,
}: {
  salePrice?: number | null;
  livePrice?: number | null;
  liveSource?: string | null;
  low30?: ThirtyDayLow | null;
}) {
  const [showWhy, setShowWhy] = useState(false);
  if (salePrice == null || livePrice == null || !liveSource) {
    return (
      <div className="f2-deal-badge f2-deal-none">
        <p>{dealVeracityNoHistoryNote()}</p>
        <button type="button" className="ghost f2-deal-why" aria-expanded={showWhy} onClick={() => setShowWhy((v) => !v)}>
          Why we check this {showWhy ? '▴' : '▾'}
        </button>
        {showWhy && <p>{DEAL_VERACITY_STUDY}</p>}
      </div>
    );
  }
  const comparison = compareSaleToLive({ salePrice, livePrice, liveSource });
  return (
    <div className={`f2-deal-badge f2-deal-${comparison.verdict}`}>
      <p>{comparison.line}</p>
      {low30 && <p>{thirtyDayLowLine(low30)}</p>}
      <button type="button" className="ghost f2-deal-why" aria-expanded={showWhy} onClick={() => setShowWhy((v) => !v)}>
        Why we check this {showWhy ? '▴' : '▾'}
      </button>
      {showWhy && <p>{DEAL_VERACITY_STUDY}</p>}
    </div>
  );
}
