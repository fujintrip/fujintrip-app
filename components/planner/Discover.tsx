'use client';
// Ready trips under the first screen: our own packages, one photo, one
// title, one route, one count line, one price, one action. Prices are
// planning estimates and say so; nothing here claims who made a trip.
import { useMemo, useState } from 'react';
import s from './Planner.module.css';

export type ReadyTrip = {
  id: string;
  title: string;
  stops: string[];
  nights: number;
  experiences: number;
  photo: string | null;
  perPerson: number;
};
const PER_PAGE = 12;
const FILTERS: { label: string; ok: (t: ReadyTrip) => boolean }[] = [
  { label: 'All', ok: () => true },
  { label: 'Short break', ok: (t) => t.nights <= 4 },
  { label: 'About 10 days', ok: (t) => t.nights > 4 && t.nights <= 11 },
  { label: 'Two weeks', ok: (t) => t.nights > 11 },
  { label: 'Under $1,400', ok: (t) => t.perPerson < 1400 },
];

/** Commons photos link to their file page, which names the author and licence. */
export function photoCredit(url: string): { label: string; href: string } | null {
  const m = /wikimedia\.org\/wikipedia\/commons\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/.exec(url);
  if (m) return { label: 'Wikimedia Commons', href: `https://commons.wikimedia.org/wiki/File:${m[1]}` };
  const u = /images\.unsplash\.com/.test(url);
  return u ? { label: 'Unsplash', href: 'https://unsplash.com/license' } : null;
}

function ReadyCard({ trip: t, onUse, busy }: { trip: ReadyTrip; onUse: (t: ReadyTrip) => void; busy: boolean }) {
  const [failed, setFailed] = useState(false);
  const credit = t.photo && !failed ? photoCredit(t.photo) : null;
  return (
    <article className={s.readyCard}>
      <div className={`${s.readyPhoto} ${t.photo && !failed ? '' : s.cardFallback}`}>
        {t.photo && !failed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={t.photo} alt={t.title} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
        ) : (
          <span className={s.fallbackInitial}>{t.title.charAt(0)}</span>
        )}
        {credit && (
          <a className={s.photoCredit} href={credit.href} target="_blank" rel="noopener noreferrer">
            {credit.label}
          </a>
        )}
      </div>
      <h3>{t.title}</h3>
      {t.stops.length > 1 && <p>{t.stops.join(' → ')}</p>}
      <p className={s.muted2}>
        {`${t.nights} night${t.nights === 1 ? '' : 's'} · ${t.stops.length} stay${t.stops.length === 1 ? '' : 's'} · ${t.experiences} experience${t.experiences === 1 ? '' : 's'}`}
      </p>
      <p>
        <b className={s.num}>{`~\$${t.perPerson.toLocaleString('en-US')}`}</b> per person
        <small>Best value estimate · flights included</small>
      </p>
      <button type="button" className={s.selectBtn} disabled={busy} onClick={() => onUse(t)} aria-label={`Make ${t.title} yours`}>
        Make it yours
      </button>
    </article>
  );
}

export function Discover({ trips, onUse, busy }: { trips: ReadyTrip[]; onUse: (t: ReadyTrip) => void; busy: boolean }) {
  const [filter, setFilter] = useState(0);
  const [page, setPage] = useState(0);
  const shown = useMemo(() => trips.filter(FILTERS[filter].ok), [trips, filter]);
  const pages = Math.ceil(shown.length / PER_PAGE);
  if (!trips.length) return null;
  return (
    <div className={s.discover} id="ready-trips" role="region" aria-label="Ready trips">
      <h2>Or start from a ready trip</h2>
      <p className={s.lead}>Pick one and change anything. Fujin re-plans it for your dates and your people.</p>
      <div className={s.filterRow} role="group" aria-label="Filter ready trips">
        {FILTERS.map((f, i) => {
          const n = trips.filter(f.ok).length;
          if (!n) return null;
          return (
            <button key={f.label} type="button" className={s.chipSm} aria-pressed={i === filter} onClick={() => { setFilter(i); setPage(0); }}>
              {`${f.label} `}<small>{n}</small>
            </button>
          );
        })}
      </div>
      <div className={s.readyGrid}>
        {shown.slice(page * PER_PAGE, (page + 1) * PER_PAGE).map((t) => (
          <ReadyCard key={t.id} trip={t} onUse={onUse} busy={busy} />
        ))}
      </div>
      {pages > 1 && (
        <nav className={s.pager} aria-label="Ready trips pages">
          {Array.from({ length: pages }, (_, i) => (
            <button key={i} type="button" className={s.chipSm} aria-current={i === page ? 'page' : undefined} onClick={() => setPage(i)}>
              {i + 1}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
