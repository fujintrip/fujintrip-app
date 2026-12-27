'use client';
// Home section 10 (owner spec, Dec 26 2026): "Explore the world with Fujin".
// Domestic hotel links for the traveller's country (the approximate country
// from their connection, passed in by the server and not stored; changeable
// here, remembered on this device only), international hotels, and flight
// routes from the country's main airport city. With no country known the
// domestic group asks the traveller to choose one instead of guessing.
import { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { EXPLORE_COUNTRIES, INTERNATIONAL, countryByCode, flightHref, flightRoutes, hotelHref } from '../../lib/exploreLinks';
import s from './HomeSections.module.css';

const KEY = 'fujintrip-explore-country';

export default function ExploreWorld({ detected }: { detected: string | null }) {
  const [code, setCode] = useState<string | null>(countryByCode(detected)?.code ?? null);
  const [chosen, setChosen] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    try {
      const saved = countryByCode(localStorage.getItem(KEY));
      if (saved) {
        setCode(saved.code);
        setChosen(true);
      }
    } catch {}
  }, []);
  const country = countryByCode(code);
  const pick = (v: string) => {
    try {
      if (v) localStorage.setItem(KEY, v);
      else localStorage.removeItem(KEY);
    } catch {}
    setCode(v || countryByCode(detected)?.code || null);
    setChosen(Boolean(v));
    setEditing(false);
  };
  const routes = flightRoutes(country);
  const intl = INTERNATIONAL.filter((c) => !country?.cities.includes(c)).slice(0, 10);
  return (
    <section className={s.section} aria-labelledby="explore-h" data-testid="home-explore">
      <div className={s.head}>
        <h2 id="explore-h">Explore the world with Fujin</h2>
      </div>
      <div className={s.locBar}>
        <MapPin size={16} strokeWidth={1.75} aria-hidden />
        <span data-testid="explore-location">
          {country ? `Showing ideas for ${country.name}${chosen ? ' (your choice, saved on this device)' : ' (approximate, from your connection)'}` : 'Choose your country for trips close to home'}
        </span>
        {editing || !country ? (
          <label className={s.sort}>
            <span className="sr-only">Your country</span>
            <select value={chosen ? code ?? '' : ''} onChange={(e) => pick(e.target.value)} data-testid="explore-country">
              <option value="">{detected && countryByCode(detected) ? 'Use my approximate location' : 'Choose a country'}</option>
              {EXPLORE_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <button type="button" className={s.linkBtn} onClick={() => setEditing(true)}>
            Change location
          </button>
        )}
      </div>
      <p className={s.privacy}>Your approximate country comes from your internet connection and is used only to pick these links. Fujin does not store it; a country you choose is kept on this device only.</p>
      <div className={s.explore}>
        {country && (
          <div>
            <h3>{`Hotels in ${country.name}`}</h3>
            <ul>
              {country.cities.map((c) => (
                <li key={c}>
                  <a href={hotelHref(c)}>{`Hotels in ${c}`}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div>
          <h3>Hotels around the world</h3>
          <ul>
            {intl.map((c) => (
              <li key={c}>
                <a href={hotelHref(c)}>{`Hotels in ${c}`}</a>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>{`Flights from ${routes[0]?.from ?? 'New York'}`}</h3>
          <ul>
            {routes.map((r) => (
              <li key={r.to}>
                <a href={flightHref(r.from, r.to)}>{`${r.from} to ${r.to}`}</a>
              </li>
            ))}
          </ul>
          <p className={s.note}>Each route opens a flight search. Its date picker shows the fare calendar: cached one-way prices, labelled with source and date.</p>
        </div>
      </div>
    </section>
  );
}
