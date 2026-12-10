'use client';
// One trip resource — chat column rebuild (Dec 9, 2026). Photo from
// the verified pool only (lib/data.ts via the caller's lookup —
// never an invented URL), name, price with its PriceChip, honest
// feedback placeholder, and the book action(s). Every card is
// clickable to book or says plainly why not; nothing dead-ends.
// Link clicks report through onOpened so the column/sheet confirms
// "Opened … in a new tab — your plan stays here" in place.
import type { ReactNode } from 'react';
import type { TripResource } from '../../lib/resources';
import { BOOK_SOURCE_NAMES } from '../../lib/bookLinks';
import { SafeImg } from '../FujinChat';
import PriceChip from './PriceChip';
import { formatPriceForKind } from '../../lib/priceRanges';

export default function ResourceCard({
  resource,
  onOpened,
  children,
}: {
  resource: TripResource;
  onOpened?: (providerName: string) => void;
  // Extra detail under the header (fare cards, stay terms, Q&A).
  children?: ReactNode;
}) {
  return (
    <article className={`f2-resource-card f2-resource-${resource.kind}`}>
      {resource.photo ? (
        <div className="f2-resource-photo">
          <SafeImg src={resource.photo} alt={resource.title} label={resource.title} className="f2-resource-photo-img" />
        </div>
      ) : null}
      <div className="f2-resource-head">
        <h4>{resource.title}</h4>
        <span className="f2-resource-price">{formatPriceForKind(resource.price, resource.chip.kind)}</span>
      </div>
      <PriceChip source={resource.chip.source} kind={resource.chip.kind} checkedAt={resource.chip.checkedAt} />
      <p className="f2-resource-sub">{resource.subtitle}</p>
      {children}
      {resource.feedbackNote && (
        <div className="f2-complaints">
          <h5>What travelers say</h5>
          <p>{resource.feedbackNote}</p>
        </div>
      )}
      <div className="f2-resource-actions">
        {resource.actions.map((action, i) =>
          action.type === 'link' ? (
            <p key={i} className={`f2-resource-book${action.secondary ? ' f2-resource-book-secondary' : ''}`}>
              <a
                className="f2-book-link"
                href={action.url}
                target="_blank"
                rel="noreferrer"
                onClick={() => onOpened?.(BOOK_SOURCE_NAMES[action.source])}
              >
                {action.label}
              </a>
              <span className="f2-fare-commission"> {action.disclosure}</span>
            </p>
          ) : action.type === 'none' ? (
            <p key={i} className="f2-book-note">
              {action.reason}
            </p>
          ) : null
        )}
      </div>
    </article>
  );
}
