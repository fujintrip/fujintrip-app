'use client';
// One fare — Fujin AI 2.0 (Dec 1, 2026). Out / Back / Between cities.
// Data comes from tripCard.flight + the priceAnchor — the same fares
// the chat quoted, so card and chat never disagree.
//
// Hard rules: the back leg of an itinerary-priced round trip carries
// no separate price — it renders "Included in the round-trip total",
// never "$0", and the legs are never summed. Cancellation terms, bag
// fees and fare brand are NOT provided by any source: the explainer
// says so on every fare and never invents them.
//
// Book-on-provider (Layla Phase 1, Dec 1, 2026): when the chat passes
// `booking` (a live Ignav / LetsFG pick), BookOnProvider renders the
// referral link — LetsFG direct, Ignav fetched on demand. Without
// `booking`, the legacy leg.bookingUrl block stays as the fallback.
// The Book action that saves a booking request is NOT replaced; it
// lives in the approval gate below.
import { useState, type ReactNode } from 'react';
import type { CardFlightLeg } from '../../lib/tripCard';
import PriceChip, { type PriceKind } from './PriceChip';
import BookOnProvider from './BookOnProvider';
import type { IgnavBookingRequest } from '../../lib/fareOptions';
import { commissionDisclosure } from '../../lib/bookLinks';
import { formatPriceForKind } from '../../lib/priceRanges';

export default function FareCard({
  direction,
  leg,
  kind,
  alertSlot,
  booking,
  onOpened,
}: {
  direction: 'Out' | 'Back' | 'Between cities';
  leg: CardFlightLeg;
  kind: PriceKind;
  alertSlot?: ReactNode;
  booking?: { provider: 'ignav' | 'letsfg'; url?: string; ignavRequest?: IgnavBookingRequest | null };
  onOpened?: (providerName: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const source = leg.sourceLabel ?? (leg.source === 'ignav' ? 'Ignav · live fare' : leg.source === 'letsfg' ? 'LetsFG · live fare' : leg.source === 'duffel' ? 'Duffel · test fare' : 'Planning estimate');
  // Estimates render as ranges (Rome2rio lesson #2); fetched fares exact.
  const priceText = leg.priceLabel ?? formatPriceForKind(leg.price, kind);
  return (
    <div className="f2-fare-card">
      <div className="f2-fare-head">
        <h4>{direction}</h4>
        <span className="f2-fare-price">{priceText}</span>
      </div>
      <p className="f2-fare-airline">{leg.airline}</p>
      <PriceChip source={source} kind={kind} checkedAt={leg.checkedAt ?? null} />
      {kind === 'stale' && <p className="f2-fare-note">Last checked price — the live re-check failed.</p>}
      {kind === 'estimate' && <p className="f2-fare-note">Planning estimates — flight prices are estimates until live fares are fetched.</p>}
      {kind === 'test' && <p className="f2-fare-note">Test fares are not live quotes.</p>}
      {booking ? (
        <BookOnProvider provider={booking.provider} url={booking.url} ignavRequest={booking.ignavRequest} onOpened={onOpened} />
      ) : leg.bookingUrl ? (
        <p className="f2-fare-book">
          <a href={leg.bookingUrl} target="_blank" rel="noreferrer" onClick={() => onOpened?.(leg.source === 'ignav' ? 'Ignav' : leg.source === 'letsfg' ? 'LetsFG' : 'the provider')}>
            Book this fare on the provider’s site ↗
          </a>
          <span className="f2-fare-commission"> {leg.source === 'ignav' || leg.source === 'letsfg' ? commissionDisclosure(leg.source) : 'You book and pay on the provider’s site.'}</span>
        </p>
      ) : null}
      <button type="button" className="ghost f2-fare-details" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Fare details {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="f2-fare-explainer">
          <p>{leg.cabin ?? 'Cabin: Economy (as requested)'}</p>
          <p>{leg.bags ? `Bags: ${leg.bags}` : 'Bags: not stated by this source — check bag allowance at booking.'}</p>
          <p>{leg.aircraft ? `Aircraft: ${leg.aircraft}` : 'Aircraft: not stated by this source.'}</p>
          <p>{leg.fareBrand ?? 'Fare brand: not provided by this source — the fare shown is the cheapest for the cabin class requested, not necessarily Basic Economy or Main Cabin.'}</p>
          <p>{leg.cancellation ?? 'Cancellation: terms not provided by this source — check the cancellation and change terms on the provider’s site before booking.'}</p>
        </div>
      )}
      {alertSlot}
    </div>
  );
}
