'use client';
// Home section 4 (owner spec, Dec 26 2026): "Still looking for…", from the
// last search on this device. A Resume search button reopens it with the
// same route, dates and party. For a flight search with a departure date,
// the cached one-way fare calendar for that month adds the cheapest cached
// days as "similar options", each labelled cached with its source and check
// date, and a Refresh button. No last search: the section is absent.
// No cached fares: the price part is simply left out, never a "—".
import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { ACTIVITY_EVENT, LAST_SEARCH_KEY } from '../../lib/activity';
import { parseLastSearch, searchDates, searchHref, searchPlace, searchTabLabel } from '../../lib/rememberSearch';
import type { SearchQuery } from '../../lib/searchPlaces';
import type { FareCalendar, FareCalendarDay } from '../../lib/fareCalendar';
import { formatUsd } from '../../lib/tripPlan';
import s from './HomeSections.module.css';

const SOURCE: Record<FareCalendarDay['source'], string> = { aviasales: 'Aviasales', ignav: 'Ignav' };
const money = (d: FareCalendarDay) => (d.currency.toUpperCase() === 'USD' ? formatUsd(d.price) : `${Math.round(d.price).toLocaleString('en-US')} ${d.currency.toUpperCase()}`);
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

export function similarDays(cal: FareCalendar | null, picked: string, today: string): FareCalendarDay[] {
  if (!cal?.available) return [];
  return cal.days
    .filter((d) => d.date >= today && d.price > 0)
    .sort((a, b) => a.price - b.price || (a.date === picked ? -1 : 0))
    .slice(0, 3);
}

export default function StillLooking() {
  const [q, setQ] = useState<SearchQuery | null>(null);
  const [cal, setCal] = useState<FareCalendar | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  useEffect(() => {
    const read = () => {
      try {
        setQ(parseLastSearch(localStorage.getItem(LAST_SEARCH_KEY)));
      } catch {
        setQ(null);
      }
    };
    read();
    window.addEventListener(ACTIVITY_EVENT, read);
    return () => window.removeEventListener(ACTIVITY_EVENT, read);
  }, []);

  const flight = q && q.tab === 'flights' && q.from && q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.depart) ? q : null;
  const load = useCallback(
    async (fresh: boolean) => {
      if (!flight) return;
      setLoading(true);
      const p = new URLSearchParams({ from: flight.from, to: flight.to, month: flight.depart.slice(0, 7) });
      if (flight.fromIata) p.set('fromIata', flight.fromIata);
      if (flight.toIata) p.set('toIata', flight.toIata);
      try {
        const r = await fetch(`/api/fare-calendar?${p.toString()}`, fresh ? { cache: 'reload' } : undefined);
        setCal(r.ok ? ((await r.json()) as FareCalendar) : null);
      } catch {
        setCal(null);
      }
      setCheckedAt(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }));
      setLoading(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flight?.from, flight?.to, flight?.depart, flight?.fromIata, flight?.toIata],
  );
  useEffect(() => {
    setCal(null);
    void load(false);
  }, [load]);

  if (!q) return null;
  const today = new Date().toISOString().slice(0, 10);
  const days = similarDays(cal, flight?.depart ?? '', today);
  const href = searchHref(q);
  return (
    <section className={s.section} aria-labelledby="still-h" data-testid="home-still">
      <div className={s.head}>
        <h2 id="still-h">Still looking for…</h2>
      </div>
      <div className={s.still}>
        <div>
          <p className={s.meta}>{`${searchTabLabel(q)} · your last search on this device`}</p>
          <h3 className={s.stillTitle}>{searchPlace(q)}</h3>
          <p className={s.meta}>{`${searchDates(q)} · ${q.travelers} traveler${q.travelers > 1 ? 's' : ''}`}</p>
        </div>
        <a className={s.book} href={href} data-testid="resume-search">
          <Search size={16} strokeWidth={1.75} aria-hidden /> Resume search
        </a>
      </div>
      {flight && loading && !cal && (
        <div className={s.skelRow} aria-hidden="true" data-testid="still-skeleton">
          <span />
          <span />
          <span />
        </div>
      )}
      {days.length > 0 && (
        <div className={s.similar} data-testid="still-similar">
          <div className={s.similarHead}>
            <h3>Cheapest cached days that month</h3>
            <button type="button" className={s.linkBtn} onClick={() => void load(true)} disabled={loading}>
              <RefreshCw size={14} strokeWidth={1.75} aria-hidden /> {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <ul className={s.days}>
            {days.map((d) => (
              <li key={d.date}>
                <a href={searchHref({ ...q, depart: d.date, ret: q.ret && q.ret > d.date ? q.ret : '' })}>
                  <b>{day(d.date)}</b>
                  <span className={s.num}>{`${money(d)} one-way`}</span>
                  <small>{`cached · ${SOURCE[d.source]}, checked ${d.checkedAt.slice(0, 10)}${d.airline ? ` · ${d.airline}` : ''}`}</small>
                </a>
              </li>
            ))}
          </ul>
          <p className={s.note}>{`Cached one-way fares per traveler, not live prices: search to see what you can book now.${checkedAt ? ` Looked up ${checkedAt}.` : ''}`}</p>
        </div>
      )}
    </section>
  );
}
