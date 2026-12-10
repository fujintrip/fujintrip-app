'use client';
// Real stay options (LiteAPI) inside the stay resource card —
// connect-sources build (Dec 9, 2026).
//
// Tier-aware: the pick for the traveler's chosen tier (affordable /
// best value / premium, lib/tierRank.ts) is highlighted and badged;
// the other tiers' picks are badged too, so switching tier visibly
// re-picks without a refetch. Display-only comparison, like
// ways-to-get-there: the all-in total keeps the planning estimate
// until on-site stay booking opens, and the card says so — the one
// total never disagrees with itself.
//
// Honesty: sandbox rates are labeled test data and never presented
// as bookable; production rates are live-checked with the checked
// time; booking itself is not open yet (LiteAPI checkout is
// on-site payment, which referral-first does not do today), so
// there is no fake Book button — the Booking.com/Expedia links on
// the card remain the way to book a stay today.
import type { LiteApiStay } from '../../lib/liteapi';
import { TIER_LABELS, tierKeyForChoice, type TierKey } from '../../lib/tierRank';
import RatingChip, { type RatingChipData } from './RatingChip';

export type StayOptionsData = {
  env: 'sandbox' | 'production' | null;
  checkedAt: string | null;
  stays: LiteApiStay[];
  picks: Record<TierKey, string | null>;
};

function checkedLabel(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : ` · checked ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

export default function StayOptions({
  city,
  data,
  choice,
  ratings,
}: {
  city: string;
  data: StayOptionsData | null | undefined;
  choice: number;
  ratings?: Record<string, RatingChipData | null>;
}) {
  if (!data || !data.stays.length) return null;
  const chosenTier = tierKeyForChoice(choice);
  const sandbox = data.env !== 'production';
  const badgeFor = (hotelId: string): string[] =>
    (Object.keys(TIER_LABELS) as TierKey[])
      .filter((tier) => data.picks[tier] === hotelId)
      .map((tier) => `${TIER_LABELS[tier]} pick`);
  return (
    <div className="f2-stay-options">
      <h5>Real stays in {city}</h5>
      <p className="f2-stay-options-note">
        {sandbox
          ? 'Sandbox test data from our hotel supplier — names and prices are for testing, not bookable. '
          : `Live rates from our hotel supplier${checkedLabel(data.checkedAt)}. `}
        Shown for comparison: your all-in total still uses the planning estimate above until stay booking opens
        here — book today via the links below.
      </p>
      <ul className="f2-stay-options-list">
        {data.stays.map((stay) => {
          const badges = badgeFor(stay.hotelId);
          const isChosenPick = data.picks[chosenTier] === stay.hotelId;
          return (
            <li key={stay.hotelId} className={`f2-stay-option${isChosenPick ? ' f2-stay-option-pick' : ''}`}>
              <div className="f2-stay-option-head">
                <span className="f2-stay-option-name">
                  {stay.name}
                  {stay.starClass ? <span className="f2-stay-option-stars"> {stay.starClass}★ class</span> : null}
                  {badges.map((b) => (
                    <span key={b} className="f2-way-badge">
                      {b}
                    </span>
                  ))}
                </span>
                <span className="f2-stay-option-price">
                  ${stay.price.toLocaleString()} total · ${stay.nightlyPrice.toLocaleString()}/night
                </span>
              </div>
              <p className="f2-stay-option-meta">
                {stay.rating ? (
                  <>
                    {stay.rating.toFixed(1)} guest rating
                    {stay.reviewCount ? ` (${stay.reviewCount.toLocaleString()} reviews)` : ''} ·{' '}
                  </>
                ) : null}
                {stay.refundable === true
                  ? 'Refundable rate'
                  : stay.refundable === false
                    ? 'Non-refundable rate'
                    : 'Cancellation terms confirmed at booking'}
                {sandbox ? ' · test data' : ''}
              </p>
              <RatingChip rating={ratings?.[`stay:${stay.hotelId}`]} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
