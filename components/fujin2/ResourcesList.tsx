'use client';
// Your trip resources — chat column rebuild (Dec 9, 2026). The
// clickable resources list the traveler asked for: Flights, Stay,
// Activities, Car — always visible once a plan exists, every card
// with a real book link (or an honest no-live-fare state with a
// re-check action). Resource prices are the display-total legs, so
// they sum to the one all-in total.
import type { ReactNode } from 'react';
import { buildTripExtras, type TripResource } from '../../lib/resources';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { BOOK_SOURCE_NAMES } from '../../lib/bookLinks';
import type { DisplayTotals } from '../../lib/displayTotals';
import type { PriceAnchor } from '../../lib/priceAnchor';
import type { TripCard, TripLeg } from '../../lib/tripCard';
import type { IgnavBookingRequest } from '../../lib/fareOptions';
import ResourceCard from './ResourceCard';
import FareCard from './FareCard';
import FareOptions from './FareOptions';
import PreBookingQA from './PreBookingQA';
import GroupPoll from './GroupPoll';
import WaysToGetThere from './WaysToGetThere';
import StayOptions, { type StayOptionsData } from './StayOptions';
import type { RatingChipData } from './RatingChip';
import { buildWaysToGetThere } from '../../lib/waysToGetThere';
import { ESTIMATE_RANGE_NOTE } from '../../lib/priceRanges';
import type { PriceKind } from './PriceChip';

export default function ResourcesList({
  resources,
  tripCard,
  totals,
  destination,
  outBooking,
  priceAnchor,
  fareKind,
  alertSlot,
  stayLegs,
  onOpened,
  onCheckLiveFares,
  checkingFares,
  choice = 1,
  stayOptionsByCity,
  ratings,
  affiliates,
}: {
  resources: TripResource[];
  tripCard: TripCard;
  totals: DisplayTotals;
  destination: string;
  outBooking?: { provider: 'ignav' | 'letsfg'; url?: string; ignavRequest?: IgnavBookingRequest | null };
  priceAnchor: PriceAnchor | null;
  fareKind: (leg: { live: boolean; sourceLabel?: string }) => PriceKind;
  alertSlot?: ReactNode;
  stayLegs: TripLeg[];
  onOpened?: (providerName: string) => void;
  onCheckLiveFares?: () => void;
  checkingFares?: boolean;
  // Connect-sources (Dec 9, 2026): chosen tier for stay picks,
  // LiteAPI options per city, Google rating chips, affiliate config
  // for the trip-extras card. All optional — absent means today's
  // estimate-only cards, unchanged.
  choice?: number;
  stayOptionsByCity?: Record<string, StayOptionsData>;
  ratings?: Record<string, RatingChipData | null>;
  affiliates?: AffiliateConfig;
}) {
  const flights = resources.find((r) => r.kind === 'flights');
  const hasLiveBookAction = flights?.actions.some((a) => a.type === 'link' || a.type === 'ignav-fetch') ?? false;
  return (
    <section className="f2-resources" aria-label="Your trip resources">
      <h3>Your trip resources</h3>
      <p className="f2-resources-note">
        Book each part on the provider’s site — the prices below sum to your ${totals.chosenTotal.toLocaleString()}{' '}
        all-in total. {ESTIMATE_RANGE_NOTE}
      </p>
      {resources.map((resource) => {
        if (resource.kind === 'flights') {
          return (
            <ResourceCard key="flights" resource={resource} onOpened={onOpened}>
              <FareCard
                direction="Out"
                leg={tripCard.flight.out}
                kind={fareKind(tripCard.flight.out)}
                booking={outBooking}
                onOpened={onOpened}
                alertSlot={alertSlot}
              />
              <FareCard direction="Back" leg={tripCard.flight.back} kind={fareKind(tripCard.flight.back)} />
              <FareCard
                direction="Between cities"
                leg={{ airline: 'Intercity transport', price: tripCard.flight.intercity.price, live: false }}
                kind="estimate"
              />
              <p className="f2-fare-allin">
                All-in flights: ${tripCard.flight.total.toLocaleString()} (fares + between-cities estimate)
                {tripCard.flight.serviceFee > 0
                  ? ` + $${tripCard.flight.serviceFee.toLocaleString()} service fee`
                  : ' + $0 service fee (you book on the provider’s site)'}{' '}
                = ${(tripCard.flight.total + tripCard.flight.serviceFee).toLocaleString()} total. No bag fee is
                included — no source quoted one.
              </p>
              <FareOptions anchor={priceAnchor} onOpened={onOpened} />
              <WaysToGetThere legs={buildWaysToGetThere(tripCard, totals, affiliates)} onOpened={onOpened} />
              {!hasLiveBookAction && onCheckLiveFares && (
                <p className="f2-resource-recheck">
                  <button type="button" className="ghost" onClick={onCheckLiveFares} disabled={checkingFares}>
                    {checkingFares ? 'Checking live fares…' : 'Check live fares again'}
                  </button>
                </p>
              )}
            </ResourceCard>
          );
        }
        if (resource.kind === 'stay') {
          const leg = stayLegs.find((l) => `Stay in ${l.city}` === resource.title);
          return (
            <ResourceCard key={resource.title} resource={resource} onOpened={onOpened}>
              {leg && (
                <>
                  <p className="f2-stay-terms">
                    {leg.terms ?? 'Cancellation terms are confirmed at booking; nothing is booked until you confirm it.'}
                  </p>
                  {leg.feeWarning && <p className="f2-stay-fee">{leg.feeWarning}</p>}
                  <p className="f2-stay-note">
                    Planning estimate — real named stays with ratings arrive with a hotel supplier. Nothing is booked
                    until you confirm it.
                  </p>
                  <StayOptions city={leg.city} data={stayOptionsByCity?.[leg.city]} choice={choice} ratings={ratings} />
                  <GroupPoll city={leg.city} destination={destination} tiers={totals.tiers} />
                </>
              )}
            </ResourceCard>
          );
        }
        if (resource.kind === 'activities') {
          return (
            <ResourceCard key="activities" resource={resource} onOpened={onOpened}>
              <PreBookingQA />
            </ResourceCard>
          );
        }
        return <ResourceCard key={resource.kind} resource={resource} onOpened={onOpened} />;
      })}
      {/* Trip extras (connect-sources, Dec 9, 2026): optional
          add-ons, deliberately outside the all-in total. */}
      <article className="f2-resource-card f2-resource-extras">
        <div className="f2-resource-head">
          <h4>Trip extras</h4>
          <span className="f2-resource-price">Optional</span>
        </div>
        <p className="f2-resource-sub">
          Not in your all-in total — add only what you want, paid on the provider’s site.
        </p>
        <div className="f2-resource-actions">
          {buildTripExtras({
            firstCity: tripCard.stops[0]?.city ?? destination,
            affiliates,
          }).map((extra) => (
            <p key={extra.source} className="f2-resource-book f2-resource-book-secondary">
              <a
                className="f2-book-link"
                href={extra.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => onOpened?.(BOOK_SOURCE_NAMES[extra.source])}
              >
                {extra.label}
              </a>{' '}
              <span className="f2-extra-detail">{extra.detail}</span>
              <span className="f2-fare-commission"> {extra.disclosure}</span>
            </p>
          ))}
        </div>
      </article>
    </section>
  );
}
