'use client';
// Booking sheet — chat column rebuild (Dec 9, 2026). Book used to
// save a request and go nowhere; now Book opens this sheet in the
// column: every resource in the chosen tier with its book link, the
// one all-in total, what's covered, who you pay per leg and the
// cancellation honesty (ApprovalGate). The flight link is the
// primary action. After any book-link click the sheet confirms
// "Opened … in a new tab — your plan stays here" where the traveler
// is looking. Saving a booking request remains only as the clearly
// labeled secondary path.
import type { TripResource } from '../../lib/resources';
import type { DisplayTotals } from '../../lib/displayTotals';
import type { Plan } from '../../lib/planner';
import type { TripCard } from '../../lib/tripCard';
import type { IgnavBookingRequest } from '../../lib/fareOptions';
import { BOOK_SOURCE_NAMES } from '../../lib/bookLinks';
import ApprovalGate from './ApprovalGate';
import BookOnProvider from './BookOnProvider';
import { formatPriceForKind } from '../../lib/priceRanges';

export default function BookingSheet({
  plan,
  tripCard,
  choice,
  totals,
  resources,
  outBooking,
  flightSource,
  openedMsg,
  askTeamMsg,
  onOpened,
  onAskTeam,
  onClose,
  onCheckLiveFares,
  checkingFares,
}: {
  plan: Plan;
  tripCard: TripCard;
  choice: number;
  totals: DisplayTotals;
  resources: TripResource[];
  outBooking?: { provider: 'ignav' | 'letsfg'; url?: string; ignavRequest?: IgnavBookingRequest | null };
  flightSource?: 'ignav' | 'letsfg' | null;
  openedMsg?: string;
  askTeamMsg?: string;
  onOpened?: (providerName: string) => void;
  onAskTeam: () => void;
  onClose: () => void;
  onCheckLiveFares?: () => void;
  checkingFares?: boolean;
}) {
  const chosen = plan.options[choice];
  return (
    <section className="f2-booking-sheet" aria-label="Book your trip">
      <div className="f2-sheet-head">
        <h3>
          Book your {plan.destination} trip — {chosen.name}
        </h3>
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="f2-sheet-total">
        All-in total <strong>${totals.chosenTotal.toLocaleString()}</strong> for {plan.travelers} traveler
        {plan.travelers > 1 ? 's' : ''}. You book and pay each provider on their own site — start with the flights,
        then stay, activities and car.
      </p>
      {openedMsg && (
        <p className="f2-opened-note" role="status">
          {openedMsg}
        </p>
      )}
      <ul className="f2-sheet-rows">
        {resources.map((resource) => (
          <li key={`${resource.kind}-${resource.title}`} className="f2-sheet-row">
            <div className="f2-sheet-row-head">
              <span className="f2-sheet-row-title">{resource.title}</span>
              <span className="f2-sheet-row-price">{formatPriceForKind(resource.price, resource.chip.kind)}</span>
            </div>
            {resource.actions.map((action, i) =>
              action.type === 'link' ? (
                <p key={i} className={`f2-resource-book${action.secondary ? ' f2-resource-book-secondary' : ''}`}>
                  <a
                    className={resource.kind === 'flights' ? 'f2-book-link f2-book-primary' : 'f2-book-link'}
                    href={action.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => onOpened?.(BOOK_SOURCE_NAMES[action.source])}
                  >
                    {action.label}
                  </a>
                  <span className="f2-fare-commission"> {action.disclosure}</span>
                </p>
              ) : action.type === 'ignav-fetch' ? (
                <BookOnProvider
                  key={i}
                  provider="ignav"
                  ignavRequest={outBooking?.provider === 'ignav' ? outBooking.ignavRequest : null}
                  onOpened={onOpened}
                />
              ) : (
                <p key={i} className="f2-book-note">
                  {action.reason}
                  {resource.kind === 'flights' && onCheckLiveFares && (
                    <>
                      {' '}
                      <button type="button" className="ghost" onClick={onCheckLiveFares} disabled={checkingFares}>
                        {checkingFares ? 'Checking live fares…' : 'Check live fares again'}
                      </button>
                    </>
                  )}
                </p>
              )
            )}
          </li>
        ))}
      </ul>
      <ApprovalGate plan={plan} tripCard={tripCard} choice={choice} totals={totals} flightSource={flightSource} />
      <div className="f2-sheet-secondary">
        <p>Prefer a human to handle it?</p>
        <button type="button" className="ghost" onClick={onAskTeam}>
          Ask the FujinTrip team to book it for me
        </button>
        {askTeamMsg && (
          <p className="f2-opened-note" role="status">
            {askTeamMsg}
          </p>
        )}
      </div>
    </section>
  );
}
