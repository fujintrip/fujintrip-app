'use client';
// One compact flight row (P2, Jan 2 2027, owner Prompt 2 and the
// click-to-expand spec): 64–72px on desktop, at most two lines on a
// phone. The whole summary is one button that opens the details
// below it; only the parent decides which row is open, so one row is
// open at a time. The row's action (Book it now, Select, See deals)
// sits beside the summary, never inside it, so pressing it never
// opens or closes the row. Enter and Space open the row (native
// button); Escape closes it and puts focus back on the summary.
import { useRef, type ReactNode } from 'react';
import { AirlineLogo } from '../AirlineLogo';
import { legFactsLine, type LegSummary } from '../../lib/flightRows';

export type FlightRowAction =
  | { type: 'link'; href: string; label: string; source?: string }
  | { type: 'button'; label: string; onClick: () => void; primary?: boolean }
  | { type: 'none' };

export function LegLine({ leg, airline = false }: { leg: LegSummary; airline?: boolean }) {
  return (
    <span className="frow-leg">
      <span className="frow-times">
        <strong>{leg.departTime ?? '--'}</strong>
        {leg.from && <span className="frow-code">{leg.from}</span>}
        <span className="frow-dash" aria-hidden="true">
          {' '}
          to{' '}
        </span>
        <strong>{leg.arriveTime ?? '--'}</strong>
        {leg.plusDays ? (
          <sup className="frow-plus" title={`Arrives ${leg.plusDays} day${leg.plusDays > 1 ? 's' : ''} later`}>
            +{leg.plusDays}
          </sup>
        ) : null}
        {leg.to && <span className="frow-code">{leg.to}</span>}
      </span>
      <span className="frow-facts">
        {airline && <span className="frow-facts-airline">{leg.airline} · </span>}
        {legFactsLine(leg)}
      </span>
    </span>
  );
}

export default function FlightRow({
  id,
  open,
  onToggle,
  legs,
  priceLabel,
  price,
  source,
  action,
  children,
}: {
  id: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  legs: LegSummary[];
  priceLabel?: string;
  price: string;
  source?: string;
  action: FlightRowAction;
  children?: ReactNode;
}) {
  const summaryRef = useRef<HTMLButtonElement>(null);
  const panelId = `${id}-details`;
  const lead = legs[0];
  return (
    <div
      className="frow"
      data-open={open ? 'true' : 'false'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          onToggle(false);
          summaryRef.current?.focus();
        }
      }}
    >
      <div className="frow-bar">
        <button
          ref={summaryRef}
          type="button"
          className="frow-summary"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => onToggle(!open)}
        >
          <span className="frow-airline">
            <AirlineLogo code={lead?.carrierCode} name={lead?.airline ?? ''} size={24} />
            <span className="frow-airline-name">{lead?.airline}</span>
          </span>
          <span className="frow-legs">
            {legs.map((l, i) => (
              <LegLine key={i} leg={l} airline={i === 0} />
            ))}
          </span>
          <span className="frow-price">
            {priceLabel && <span className="frow-price-label">{priceLabel}</span>}
            <strong className="frow-price-value">{price}</strong>
            {source && <span className="frow-source">{source}</span>}
          </span>
          <span className="sr-only">{open ? 'Hide details' : 'Show details'}</span>
        </button>
        <span className="frow-action">
          {action.type === 'link' && (
            <a className="book-cta frow-book" data-cta="book" data-source={action.source} href={action.href} target="_blank" rel="noopener noreferrer">
              {action.label}
            </a>
          )}
          {action.type === 'button' && (
            <button type="button" className={action.primary ? 'book-cta frow-book' : 'ghost frow-book'} onClick={action.onClick}>
              {action.label}
            </button>
          )}
        </span>
      </div>
      <div id={panelId} className="frow-panel" hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}

// One deal for a chosen trip (Step 3) or one site inside a grouped
// row: the site, its price and its own action. The summary opens the
// site's full card (legs, bags, fare details, save, alerts).
export function DealRow({
  id,
  open,
  onToggle,
  source,
  note,
  price,
  priceLabel,
  action,
  children,
}: {
  id: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  source: string;
  note?: string;
  price: string;
  priceLabel?: string;
  action: FlightRowAction;
  children?: ReactNode;
}) {
  const summaryRef = useRef<HTMLButtonElement>(null);
  const panelId = `${id}-details`;
  return (
    <div
      className="frow frow-deal"
      data-open={open ? 'true' : 'false'}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          onToggle(false);
          summaryRef.current?.focus();
        }
      }}
    >
      <div className="frow-bar">
        <button ref={summaryRef} type="button" className="frow-summary" aria-expanded={open} aria-controls={panelId} onClick={() => onToggle(!open)}>
          <span className="frow-airline">
            <span className="frow-airline-name frow-deal-source">{source}</span>
          </span>
          <span className="frow-legs">{note && <span className="frow-facts">{note}</span>}</span>
          <span className="frow-price">
            {priceLabel && <span className="frow-price-label">{priceLabel}</span>}
            <strong className="frow-price-value">{price}</strong>
          </span>
          <span className="sr-only">{open ? 'Hide details' : 'Show details'}</span>
        </button>
        <span className="frow-action">
          {action.type === 'link' && (
            <a className="book-cta frow-book" data-cta="book" data-source={action.source} href={action.href} target="_blank" rel="noopener noreferrer">
              {action.label}
            </a>
          )}
          {action.type === 'button' && (
            <button type="button" className={action.primary ? 'book-cta frow-book' : 'ghost frow-book'} onClick={action.onClick}>
              {action.label}
            </button>
          )}
        </span>
      </div>
      <div id={panelId} className="frow-panel" hidden={!open}>
        {open ? children : null}
      </div>
    </div>
  );
}
