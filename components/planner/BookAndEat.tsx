'use client';

// "Eat like a local" for a plan (Dec 16, 2026; the separate "Book it" list
// went on Dec 19: every booking link now sits on its own card or line).
//
// Eat like a local: the plan's traditional dishes and named restaurants,
// with Google ratings fetched fresh from /api/food-ratings, and a
// "Tripadvisor reviews" fold-out that loads only when opened. A
// restaurant with no rating says so — none is invented.
import { useEffect, useState } from 'react';
import { googleMapsUrl, type CityFood, type TripPlan } from '../../lib/tripPlan';
import { TripadvisorFoldout } from './TripadvisorFoldout';
import type { FoodRating } from '../../lib/foodRatings';
import s from './Planner.module.css';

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
  return (
    <span className={s.taRating}>
      {`★ ${r.rating.toFixed(1)}${r.reviewCount ? ` (${r.reviewCount.toLocaleString('en-US')})` : ''} `}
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

function CityEats({ food }: { food: CityFood }) {
  const ratings = useFoodRatings(
    food.city,
    food.restaurants.map((r) => r.name)
  );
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
                  <TripadvisorFoldout name={r.name} city={food.city} category="RESTAURANT" />
                </div>
                <div className={s.offerPrice}>
                  <a className={s.offerLink} href={googleMapsUrl(r.name, food.city)} target="_blank" rel="noopener noreferrer">
                    Map ↗
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function EatLikeALocal({ trip }: { trip: TripPlan }) {
  const food = trip.food ?? [];
  if (!food.length) return null;
  return (
    <div className={s.eatList} data-testid="eat">
      {food.map((f) => (
        <CityEats key={f.city} food={f} />
      ))}
    </div>
  );
}
