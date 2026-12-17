'use client';

// "Book it" and "Eat like a local" for a plan (Dec 16, 2026).
//
// Book it: open by default, in trip order (transfer → flights → stays →
// activities → food → getting around → extras). Every button is a
// tracked partner link from lib/planBookings.ts with its disclosure; a
// step with no tracked partner says so instead of showing a plain link.
// Only LIVE prices are listed — sandbox / test results are never shown
// as prices.
//
// Eat like a local: the plan's traditional dishes and named restaurants,
// with ratings from Tripadvisor (bubbles, review count, one quotable
// review, attribution) or Google, fetched from /api/food-ratings. A
// restaurant with no rating says so — none is invented.
import { Fragment, useEffect, useMemo, useState } from 'react';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { BOOK_STEP_TITLES, planBookings, type BookItem, type BookStep } from '../../lib/planBookings';
import type { FlightsResult, StaysResult } from '../../lib/plannerAgent';
import { formatUsd, googleMapsUrl, type CityFood, type TripPlan } from '../../lib/tripPlan';
import type { FoodRating } from '../../lib/foodRatings';
import { checkedLabel } from '../../lib/checkedLabel';
import { tourRadarLinksFor } from '../../lib/tourRadarLinks';
import s from './Planner.module.css';

const STEP_ICON: Record<BookStep, string> = {
  transfer: '🚕',
  flights: '✈️',
  stays: '🛏️',
  activities: '🎟️',
  food: '🍽️',
  ground: '🚆',
  extras: '📶',
};
const ORDER: BookStep[] = ['transfer', 'flights', 'stays', 'activities', 'food', 'ground', 'extras'];

function money(n: number, currency: string) {
  return currency === 'USD' ? formatUsd(n) : `${n.toLocaleString()} ${currency}`;
}

function LinkButtons({ items }: { items: BookItem[] }) {
  // One disclosure per partner in a step, under its buttons.
  const disclosures = [...new Map(items.map((i) => [i.provider, i.disclosure])).values()];
  return (
    <>
      <div className={s.unlockBtns}>
        {items.map((i) => (
          <a key={i.url + i.label} className={s.bookBtn} href={i.url} target="_blank" rel="noopener noreferrer sponsored" data-source={i.source}>
            {i.label}
          </a>
        ))}
      </div>
      {items.some((i) => i.hint) && (
        <ul className={s.bookHints}>
          {items
            .filter((i) => i.hint)
            .map((i) => (
              <li key={i.label}>
                <b>{i.provider}:</b> {i.hint}
              </li>
            ))}
        </ul>
      )}
      <p className={s.fineprint}>{disclosures.join(' ')}</p>
    </>
  );
}

export function BookIt({
  trip,
  flights,
  stays,
  affiliates,
}: {
  trip: TripPlan;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  affiliates: AffiliateConfig;
}) {
  const { items, missing } = useMemo(() => planBookings(trip, affiliates), [trip, affiliates]);
  const liveFlights = flights?.live ? [...flights.offers].sort((a, b) => a.price - b.price).slice(0, 5) : [];
  const steps = ORDER.filter((st) => items.some((i) => i.step === st) || (st === 'flights' && liveFlights.length));
  return (
    <div className={s.bookList} data-testid="book-it">
      <p className={s.bookIntro}>Every part of your trip, ready to book. You pay on the partner&apos;s site; FujinTrip never takes payment.</p>
      {steps.map((st) => {
        const here = items.filter((i) => i.step === st);
        return (
          <section key={st} className={s.bookStep} aria-label={BOOK_STEP_TITLES[st]}>
            <h4 className={s.bookSub}>
              <span aria-hidden>{STEP_ICON[st]}</span> {BOOK_STEP_TITLES[st]}
            </h4>
            {st === 'flights' && liveFlights.length > 0 && flights && (
              <>
                <p className={s.bookMeta}>
                  {flights.from} → {flights.to} · {flights.departDate}
                  {flights.returnDate ? ` – ${flights.returnDate}` : ' · one way'} · <span className={s.liveTag}>{flights.source}</span>
                  {flights.checkedAt && <small className={s.checked}> {checkedLabel(flights.checkedAt)}</small>}
                </p>
                <ul className={s.offerList}>
                  {liveFlights.map((o, i) => (
                    <li key={i}>
                      <div>
                        <b>{o.airline}</b>
                        <small>
                          {o.departTime && o.arriveTime ? `${o.departTime} → ${o.arriveTime} · ` : ''}
                          {o.duration ? `${o.duration} · ` : ''}
                          {o.stops === 0 ? 'Nonstop' : `${o.stops} stop${o.stops > 1 ? 's' : ''}`}
                        </small>
                      </div>
                      <div className={s.offerPrice}>
                        {money(o.price, o.currency)}
                        <small>total</small>
                        {o.bookUrl ? (
                          <a className={s.offerLink} href={o.bookUrl} target="_blank" rel="noopener noreferrer sponsored">
                            Book on LetsFG ↗
                          </a>
                        ) : (
                          <span className={s.offerNone}>No direct link — compare below</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {st === 'stays'
              ? [...new Set(here.map((i) => i.city))].map((city) => {
                  const r = city ? stays[city] : undefined;
                  const live = r?.live ? r.stays.slice(0, 4) : [];
                  const stop = trip.stops.find((x) => x.city === city);
                  return (
                    <div key={city} className={s.bookCity}>
                      <p className={s.bookMeta}>
                        <b>{city}</b>
                        {stop?.stayArea ? ` · best area: ${stop.stayArea}` : ''}
                      </p>
                      {live.length > 0 && r && (
                        <ul className={s.offerList}>
                          {live.map((h, i) => (
                            <li key={i}>
                              <div>
                                <b>{h.name}</b>
                                <small>
                                  {h.rating ? `${h.rating.toFixed(1)}/10${h.reviewCount ? ` (${h.reviewCount.toLocaleString()})` : ''} · ` : ''}
                                  {r.source}
                                  {r.checkedAt ? `, ${checkedLabel(r.checkedAt)}` : ''}
                                </small>
                              </div>
                              <div className={s.offerPrice}>
                                {formatUsd(h.total)}
                                <small>{formatUsd(h.nightly)}/night</small>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                      <LinkButtons items={here.filter((i) => i.city === city)} />
                    </div>
                  );
                })
              : here.length > 0 && <LinkButtons items={here} />}
            {st === 'activities' && <MultiDayTours trip={trip} />}
          </section>
        );
      })}
      {missing.length > 0 && (
        <ul className={s.bookMissing}>
          {[...new Set(missing.map((m) => m.reason))].map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Multi-day tours (TourRadar, tracked links from lib/tourRadarLinks).
function MultiDayTours({ trip }: { trip: TripPlan }) {
  const tours = tourRadarLinksFor([...trip.stops.map((x) => x.city), ...trip.stops.map((x) => x.country)]);
  if (!tours.length) return null;
  return (
    <>
      <div className={s.unlockBtns}>
        {tours.map((t) => (
          <a key={t.url} className={s.bookBtn} href={t.url} target="_blank" rel="noopener noreferrer sponsored" data-source="tourradar">
            {t.title}
            {t.days ? ` · ${t.days} days` : ''} on TourRadar ↗
          </a>
        ))}
      </div>
      <p className={s.fineprint}>You book and pay on TourRadar. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.</p>
    </>
  );
}

type Ratings = Record<string, FoodRating>;

function useFoodRatings(city: string, names: string[]): Ratings {
  const [ratings, setRatings] = useState<Ratings>({});
  const key = `${city}|${names.join('|')}`;
  useEffect(() => {
    if (!city || !names.length) return;
    let live = true;
    fetch('/api/food-ratings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ city, places: names.map((name) => ({ name })) }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ratings?: Ratings } | null) => {
        if (live && j?.ratings) setRatings(j.ratings);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return ratings;
}

function RatingLine({ r }: { r: FoodRating | undefined }) {
  if (!r) return <small className={s.muted}>Checking ratings…</small>;
  if (r.source === null) return <small className={s.muted}>No rating from a connected source yet.</small>;
  if (r.source === 'Tripadvisor') {
    return (
      <span className={s.taRating}>
        {r.ratingImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={r.ratingImageUrl} alt={`${r.rating} of 5 bubbles`} width={88} height={16} />
        ) : (
          <b>{r.rating}/5</b>
        )}{' '}
        <a href={r.url ?? '#'} target="_blank" rel="noopener noreferrer">
          {r.reviewCount ? `${r.reviewCount.toLocaleString()} reviews` : 'reviews'} on Tripadvisor
        </a>
        {r.ranking && r.rankingAsOf && (
          <small>
            {' '}
            · {r.ranking} ({r.rankingAsOf})
          </small>
        )}
        {r.review && (
          <q className={s.taQuote}>
            {r.review.text}
            <small>
              {' '}
              Reviewed by a Tripadvisor traveler, {r.review.date}
            </small>
          </q>
        )}
      </span>
    );
  }
  return (
    <span className={s.taRating}>
      ★ {r.rating.toFixed(1)}
      {r.reviewCount ? ` (${r.reviewCount.toLocaleString()})` : ''}{' '}
      {r.url ? (
        <a href={r.url} target="_blank" rel="noopener noreferrer">
          on Google Maps
        </a>
      ) : (
        'on Google'
      )}
    </span>
  );
}

function CityEats({ food, tourItem }: { food: CityFood; tourItem?: BookItem }) {
  const ratings = useFoodRatings(
    food.city,
    food.restaurants.map((r) => r.name)
  );
  const anyTa = Object.values(ratings).some((r) => r.source === 'Tripadvisor');
  return (
    <div className={s.eatCity}>
      <h4 className={s.bookSub}>{food.city}</h4>
      {food.dishes.length > 0 && (
        <>
          <p className={s.eatLabel}>Traditional dishes to try</p>
          <ul className={s.dishList}>
            {food.dishes.map((d) => (
              <li key={d.name}>
                <b>{d.name}</b>
                {d.note ? ` · ${d.note}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}
      {food.restaurants.length > 0 && (
        <>
          <p className={s.eatLabel}>Where to eat them</p>
          <ul className={s.offerList}>
            {food.restaurants.map((r) => (
              <li key={r.name} className={s.eatPlace}>
                <div>
                  <b>{r.name}</b>
                  <small>
                    {[r.area, r.dish ? `order: ${r.dish}` : '', r.priceLevel].filter(Boolean).join(' · ')}
                  </small>
                  <RatingLine r={ratings[r.name]} />
                </div>
                <div className={s.offerPrice}>
                  <a className={s.offerLink} href={googleMapsUrl(r.name, food.city)} target="_blank" rel="noopener noreferrer">
                    Map ↗
                  </a>
                </div>
              </li>
            ))}
          </ul>
          {anyTa && <p className={s.fineprint}>Ratings and reviews from Tripadvisor.</p>}
        </>
      )}
      {tourItem && (
        <Fragment>
          <LinkButtons items={[tourItem]} />
        </Fragment>
      )}
    </div>
  );
}

export function EatLikeALocal({ trip, affiliates }: { trip: TripPlan; affiliates: AffiliateConfig }) {
  const food = trip.food ?? [];
  const tours = useMemo(() => planBookings(trip, affiliates).items.filter((i) => i.step === 'food'), [trip, affiliates]);
  if (!food.length) return null;
  return (
    <div className={s.eatList} data-testid="eat">
      {food.map((f) => (
        <CityEats key={f.city} food={f} tourItem={tours.find((t) => t.city === f.city)} />
      ))}
    </div>
  );
}
