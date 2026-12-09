// Compare fares — Layla Phase 1 (Dec 1, 2026). The live fares behind
// the chat's headline pick: one row per live source (Ignav / LetsFG
// only — a Duffel test fare is never listed beside a live fare as if
// it were a market price), sortable Cheapest / Fastest, each row with
// its own book-on-provider link. The sort toggle only appears when
// there is more than one fare to sort. No live fares at all renders
// nothing here — the FareCard above already explains the fare kind.
'use client';
import { useState } from 'react';
import { fareOptionsFromAnchor, sortFareOptions, type FareOption, type FareSort } from '../../lib/fareOptions';
import { formatCheckedAt, type PriceAnchor } from '../../lib/priceAnchor';
import { formatMinutes } from '../../lib/duffel';
import BookOnProvider from './BookOnProvider';
import { ignavBookingRequest } from '../../lib/fareOptions';

function FareOptionRow({ option, onOpened }: { option: FareOption; onOpened?: (providerName: string) => void }) {
  return (
    <div className="f2-fare-option">
      <div className="f2-fare-option-head">
        <span className="f2-fare-option-provider">{option.providerName}</span>
        <span className="f2-fare-option-price">${option.price.toLocaleString()} round trip</span>
      </div>
      <p className="f2-fare-option-meta">
        {option.airline}
        {typeof option.durationMinutes === 'number' ? ` · ${formatMinutes(option.durationMinutes)}` : ' · duration not stated'} · checked {formatCheckedAt(option.checkedAt)}
        {option.status === 'stale' ? ' (last checked — the live re-check failed)' : ''}
      </p>
      <BookOnProvider
        provider={option.source}
        url={option.bookingUrl}
        ignavRequest={option.source === 'ignav' && 'ignavId' in option.itinerary ? ignavBookingRequest(option.itinerary) : null}
        onOpened={onOpened}
      />
    </div>
  );
}

export default function FareOptions({ anchor, onOpened }: { anchor: PriceAnchor | null; onOpened?: (providerName: string) => void }) {
  const [sort, setSort] = useState<FareSort>('cheapest');
  const options = sortFareOptions(fareOptionsFromAnchor(anchor), sort);
  if (options.length === 0) return null;
  return (
    <div className="f2-fare-options">
      <h4>Compare fares</h4>
      {options.length > 1 ? (
        <div className="f2-fare-sort" role="group" aria-label="Sort fares">
          <button type="button" className={`f2-sort-btn${sort === 'cheapest' ? ' chosen' : ''}`} aria-pressed={sort === 'cheapest'} onClick={() => setSort('cheapest')}>
            Cheapest
          </button>
          <button type="button" className={`f2-sort-btn${sort === 'fastest' ? ' chosen' : ''}`} aria-pressed={sort === 'fastest'} onClick={() => setSort('fastest')}>
            Fastest
          </button>
        </div>
      ) : null}
      {options.map((option) => (
        <FareOptionRow key={`${option.source}-${option.price}`} option={option} onOpened={onOpened} />
      ))}
    </div>
  );
}
