// Deal veracity — "Is this deal real?" (weekly competitor learning,
// Nov 29, 2026 — Travel Tuesday week).
//
// The honest constraint, stated up front: FujinTrip has NO
// 30-day price-history feed. A seller's crossed-out "was" price
// therefore cannot be verified against history — and this module
// never pretends otherwise. What it does instead:
//  (1) the sourced context — most sale discounts are not real cuts;
//  (2) a SAME-DAY comparison: a shown price against the cheapest
//      LIVE fare FujinTrip actually checked today for the same
//      route and dates, labelled as exactly that.
//
// A "deal" verdict from history would be invented data. A verdict
// from today's live fares is a real, labelled comparison — that is
// the only verdict this module ever returns.

export const DEAL_VERACITY_STUDY =
  'Groundwork Collaborative study, Nov 16, 2026: 29.1% of 351 featured Black Friday deals cost the same or more than their 30-day low.';

export const DEAL_VERACITY_CONTEXT =
  'Discounts are often measured against inflated "best available" rates — a 15% hotel discount can land at about last year\'s undiscounted price.';

// Plain-language explainer for the chat (model prompt and fallback
// share this text, so the answer is the same either way). It says
// what FujinTrip can and cannot check — no history claim anywhere.
export function dealVeracityExplainer(): string {
  return `A crossed-out "was" price is not proof of a discount. ${DEAL_VERACITY_STUDY} ${DEAL_VERACITY_CONTEXT} What I can check for you: the cheapest live fare for this exact route and dates, checked today — if the sale price beats that, it is a genuinely good price right now. What I cannot check: the seller's price over the last 30 days — FujinTrip does not keep price history, so I will not call a deal real or fake from history I do not have.`;
}

// The one-liner for result pages when no live fare is available to
// compare against — the honesty label, not a verdict.
export function dealVeracityNoHistoryNote(): string {
  return 'We cannot verify a seller\u2019s \u201cwas\u201d price — FujinTrip keeps no 30-day price history. Compare the price against the live fares checked today instead.';
}

export type DealVerdict = 'below-live' | 'at-live' | 'above-live';

export type SameDayComparison = {
  verdict: DealVerdict;
  // The labelled sentence for the UI. Always names the comparison
  // as same-day and never mentions history.
  line: string;
};

// Compare a shown price (for example the cached competitor fare)
// against the cheapest LIVE fare FujinTrip checked today for the
// same route and dates. Both prices must be party totals in the
// same currency for the same round trip — the caller guarantees
// that; this function only does the arithmetic and the labelling.
// A sale below today's live fare IS a good price today; a sale
// above it is not a bargain, whatever its "was" price says. Neither
// verdict says anything about the last 30 days.
export function compareSaleToLive(args: {
  salePrice: number;
  livePrice: number;
  liveSource: string;
}): SameDayComparison {
  const { salePrice, livePrice, liveSource } = args;
  const money = (n: number) => `$${Math.round(n).toLocaleString()}`;
  const suffix =
    'Same-day comparison — not a price history: we checked both prices today, we do not track this fare over 30 days.';
  if (salePrice < livePrice) {
    return {
      verdict: 'below-live',
      line: `This price (${money(salePrice)}) beats the cheapest live fare we checked today (${money(livePrice)} from ${liveSource}) by ${money(livePrice - salePrice)} — a genuinely good price right now. ${suffix}`,
    };
  }
  if (salePrice > livePrice) {
    return {
      verdict: 'above-live',
      line: `This price (${money(salePrice)}) is ${money(salePrice - livePrice)} above the cheapest live fare we checked today (${money(livePrice)} from ${liveSource}) — not a bargain, whatever its "was" price says. ${suffix}`,
    };
  }
  return {
    verdict: 'at-live',
    line: `This price (${money(salePrice)}) matches the cheapest live fare we checked today (${money(livePrice)} from ${liveSource}) — a fair price, not a discount. ${suffix}`,
  };
}
