// The one partner button (owner wording, Dec 26 2026): "Book it now" for a
// link to the very thing being booked, "Search deals" for a partner search,
// always a new tab, with the partner named in small text underneath so the
// traveller knows where they will book and pay. The href is passed through
// exactly as given: tracked links are never rebuilt here.
import s from './HomeSections.module.css';

export function partnerLine(partner: string): string {
  return `on ${partner} · you book and pay there`;
}

/** P1 (Jan 2 2027): a link that opens the partner's own search, empty, says so. */
export function searchOnPartnerLine(partner: string): string {
  return `search on ${partner} · enter your trip there`;
}

export default function BookCta({
  href,
  partner,
  bookable,
  activity,
  className,
  prefilled = true,
}: {
  href: string;
  partner: string;
  /** true: a link to the item itself ("Book it now"); false: a partner search ("Search deals"). */
  bookable: boolean;
  /** JSON for the device-only activity log, read by ActivityTracker. */
  activity?: string;
  className?: string;
  /** false: the link opens the partner's search with nothing filled in, and the card says so. */
  prefilled?: boolean;
}) {
  return (
    <span className={`${s.cta} ${className ?? ''}`}>
      <a className={s.book} href={href} target="_blank" rel="sponsored noopener noreferrer" data-cta="book" data-partner-href data-activity={activity}>
        {bookable ? 'Book it now' : 'Search deals'}
      </a>
      <small className={s.partnerSmall} data-prefilled={bookable || prefilled ? 'yes' : 'no'}>{bookable || prefilled ? partnerLine(partner) : searchOnPartnerLine(partner)}</small>
    </span>
  );
}
