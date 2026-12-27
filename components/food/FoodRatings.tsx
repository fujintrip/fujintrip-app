'use client';
// Top-rated restaurants in a city (Dec 26, 2026): Google Places ratings,
// fetched fresh when the traveller asks and never stored (not in
// localStorage, not on the server). Nothing is fetched until they ask, so
// a visit that never searches costs nothing. Each place links to its
// Google Maps page; Fujin has no restaurant booking partner, so there is
// no "Book" button and no earning claim here.
import { useState, type FormEvent } from 'react';
import { MapPin, Star } from 'lucide-react';
import s from './FoodRatings.module.css';

type Place = { placeId: string; name: string; rating: number; reviewCount: number; mapsUrl: string | null; address: string | null };
type State =
  | { status: 'idle' }
  | { status: 'loading'; city: string }
  | { status: 'done'; city: string; places: Place[]; checkedAt: string | null; reason?: string }
  | { status: 'error'; city: string };

const EXAMPLES = ['Rome', 'Lisbon', 'Tokyo', 'Cairo'];

function timeOf(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function FoodRatings() {
  const [city, setCity] = useState('');
  const [state, setState] = useState<State>({ status: 'idle' });

  const look = async (c: string) => {
    const q = c.trim();
    if (q.length < 2) return;
    setCity(q);
    setState({ status: 'loading', city: q });
    try {
      const res = await fetch(`/api/food-places?city=${encodeURIComponent(q)}`, { cache: 'no-store' });
      const j = await res.json();
      setState({ status: 'done', city: q, places: Array.isArray(j.places) ? j.places : [], checkedAt: j.checkedAt ?? null, reason: j.reason });
    } catch {
      setState({ status: 'error', city: q });
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void look(city);
  };

  return (
    <section className={s.box} aria-labelledby="food-ratings-h" data-testid="food-ratings">
      <h2 id="food-ratings-h">Top-rated restaurants</h2>
      <p className={s.lead}>Type a city to see well-rated restaurants with their Google rating, checked live when you ask.</p>
      <form className={s.form} onSubmit={onSubmit} role="search">
        <label className="sr-only" htmlFor="food-city">
          City
        </label>
        <input id="food-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="City, e.g. Rome" maxLength={60} autoComplete="off" />
        <button type="submit" disabled={city.trim().length < 2 || state.status === 'loading'}>
          Show restaurants
        </button>
      </form>
      <div className={s.chips}>
        {EXAMPLES.map((c) => (
          <button key={c} type="button" onClick={() => void look(c)} disabled={state.status === 'loading'}>
            {c}
          </button>
        ))}
      </div>

      {state.status === 'loading' && (
        <ul className={s.list} aria-busy="true" aria-label={`Loading restaurants in ${state.city}`}>
          {[0, 1, 2].map((i) => (
            <li key={i} className={`${s.item} skeleton`} style={{ height: 76 }} />
          ))}
        </ul>
      )}
      {state.status === 'error' && <p className={s.note}>Ratings could not be loaded just now. Try again in a moment.</p>}
      {state.status === 'done' && state.places.length === 0 && (
        <p className={s.note}>{state.reason === 'quota' ? 'Live ratings are paused for today. Try again tomorrow.' : `No rated restaurants found for ${state.city}.`}</p>
      )}
      {state.status === 'done' && state.places.length > 0 && (
        <>
          <ul className={s.list}>
            {state.places.map((p) => (
              <li key={p.placeId} className={s.item}>
                <div className={s.main}>
                  <b>{p.name}</b>
                  {p.address && (
                    <small>
                      <MapPin size={13} aria-hidden /> {p.address}
                    </small>
                  )}
                </div>
                <div className={s.side}>
                  <span className={s.rating} aria-label={`Rated ${p.rating.toFixed(1)} out of 5 from ${p.reviewCount.toLocaleString('en-US')} Google reviews`}>
                    <Star size={14} aria-hidden fill="currentColor" /> {p.rating.toFixed(1)} <small>({p.reviewCount.toLocaleString('en-US')})</small>
                  </span>
                  {p.mapsUrl && (
                    <a href={p.mapsUrl} target="_blank" rel="noopener noreferrer" className={s.maps}>
                      See on Google Maps
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <p className={s.note} data-testid="food-ratings-source">
            {`Ratings from Google · live, checked ${timeOf(state.checkedAt)} · not stored by Fujin. Ask the restaurant for a table; Fujin earns nothing on these links.`}
          </p>
        </>
      )}
    </section>
  );
}
