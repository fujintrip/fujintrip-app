'use client';
// The public trip library + the traveler's own saved trips (Dec 12, 2026).
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { LibraryCard, LibrarySort } from '../../lib/tripLibrary';
import { leadPhotoFor } from '../../lib/data';
import { formatUsd } from '../../lib/tripPlan';
import s from './Library.module.css';

type MineRow = {
  id: string;
  title: string;
  cities: string[];
  startDate: string | null;
  endDate: string | null;
  visibility: 'private' | 'public';
  reuseCount: number;
  reviewDue: boolean;
  reviewed: boolean;
};

export default function TripLibrary({
  initialTab,
  initialQuery,
  initialCards = null,
  initialError = '',
}: {
  initialTab: 'library' | 'mine';
  initialQuery: string;
  // Audit fix (Dec 24, 2026): the server lists the public trips itself,
  // so the library never shows 0 while public trip pages exist just
  // because the browser's fetch failed.
  initialCards?: LibraryCard[] | null;
  initialError?: string;
}) {
  // The address is the tab: "My trips" in the header selects it here too.
  const router = useRouter();
  const asked = useSearchParams()?.get('tab');
  const tab = asked === undefined ? initialTab : asked === 'mine' ? 'mine' : 'library';
  const [q, setQ] = useState(initialQuery);
  const [cards, setCards] = useState<LibraryCard[] | null>(initialCards);
  const [sort, setSort] = useState<LibrarySort>('top');
  const [days, setDays] = useState('');
  const [budget, setBudget] = useState('');
  const [mine, setMine] = useState<MineRow[] | null>(null);
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState(initialError);

  useEffect(() => {
    if (tab !== 'library') return;
    const t = setTimeout(() => {
      fetch(`/api/library?q=${encodeURIComponent(q)}&sort=${sort}${days ? `&days=${days}` : ''}${budget ? `&budget=${budget}` : ''}`)
        .then((r) => r.json())
        .then((j: { trips?: LibraryCard[]; error?: string }) => {
          // A failed refresh keeps the trips already shown, never blanks them.
          if (j.error && !j.trips?.length) {
            setError(j.error);
            setCards((cur) => cur ?? []);
            return;
          }
          setCards(j.trips ?? []);
          setError('');
        })
        .catch(() => {
          setError('The library is unavailable right now.');
          setCards((cur) => cur ?? []);
        });
    }, 250);
    return () => clearTimeout(t);
  }, [q, tab, sort, days, budget]);

  useEffect(() => {
    if (tab !== 'mine') return;
    fetch('/api/trips')
      .then((r) => r.json())
      .then((j: { trips?: MineRow[]; signup?: boolean }) => {
        setMine(j.trips ?? []);
        setSignup(Boolean(j.signup));
      })
      .catch(() => setMine([]));
  }, [tab]);

  const switchTab = (next: 'library' | 'mine') => {
    router.replace(next === 'mine' ? '/trips?tab=mine' : '/trips', { scroll: false });
  };

  const remove = async (id: string) => {
    if (!window.confirm('Delete this saved trip? Its public page and reviews go too.')) return;
    await fetch(`/api/trips/${id}`, { method: 'DELETE' });
    setMine((list) => (list ?? []).filter((t) => t.id !== id));
  };

  return (
    <>
      <div className={s.tabs} role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'library'} className={tab === 'library' ? s.tabOn : ''} onClick={() => switchTab('library')}>
          Trip library
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mine'} className={tab === 'mine' ? s.tabOn : ''} onClick={() => switchTab('mine')}>
          My saved trips
        </button>
      </div>

      {tab === 'library' && (
        <>
          <div className={s.searchRow}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a city or country — Lisbon, Japan, Bali…" aria-label="Search trips" />
            <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Trip length" className={s.filter}>
              <option value="">Any length</option>
              <option value="short">1–3 days</option>
              <option value="week">4–7 days</option>
              <option value="two">8–14 days</option>
              <option value="long">15+ days</option>
            </select>
            <select value={budget} onChange={(e) => setBudget(e.target.value)} aria-label="Budget" className={s.filter}>
              <option value="">Any budget</option>
              <option value="budget">Budget</option>
              <option value="mid">Mid-range</option>
              <option value="luxury">Luxury</option>
            </select>
          </div>
          <div className={s.sortRow} role="radiogroup" aria-label="Sort trips">
            {(
              [
                ['top', '★ Top rated'],
                ['popular', 'Most reused'],
                ['new', 'Newest'],
              ] as [LibrarySort, string][]
            ).map(([key, label]) => (
              <button key={key} type="button" role="radio" aria-checked={sort === key} className={sort === key ? s.sortOn : ''} onClick={() => setSort(key)}>
                {label}
              </button>
            ))}
          </div>
          {error && <p className={s.err}>{error}</p>}
          {cards === null ? (
            <p className={s.muted}>Loading trips…</p>
          ) : cards.length === 0 ? (
            <div className={s.empty}>
              <b>
                {error
                  ? 'The library could not be loaded'
                  : q || days || budget
                    ? `No shared trips${q ? ` for “${q}”` : ''} with these filters yet`
                    : 'No public trips yet'}
              </b>
              {error ? (
                <span data-library-empty="error">
                  The trip list could not be read just now, so this is not a real “0”. Trip pages you have a link to still open. Try again in a minute.
                </span>
              ) : (
                <span data-library-empty="none">
                  Only trips their travelers chose to make public are listed here. A saved trip stays private until its traveler makes it
                  public, so a private trip can open from its own link and still not appear in this list. Your own saved trips are under{' '}
                  <Link href="/trips?tab=mine">My trips</Link>.
                </span>
              )}
              <p style={{ marginTop: 14 }}>
                <Link className={s.cta} href="/planner">
                  Plan a trip
                </Link>
              </p>
            </div>
          ) : (
            <div className={s.grid}>
              {cards.map((c) => {
                const photo = leadPhotoFor(c.cities[0] ?? c.title, c.cities);
                return (
                  <article key={c.id} className={s.card}>
                    <div className={s.cardImg} style={photo ? { backgroundImage: `linear-gradient(180deg,transparent 40%,rgba(0,0,0,.55)),url(${photo})` } : undefined}>
                      <span>{c.cities.slice(0, 4).join(' · ')}</span>
                    </div>
                    <div className={s.cardBody}>
                      <h3>
                        <Link href={c.path}>{c.title}</Link>
                      </h3>
                      {c.summary && <p>{c.summary}</p>}
                      <div className={s.facts}>
                        <span>{c.days} days</span>
                        <span>{c.pace}</span>
                        <span>{c.budget === 'mid' ? 'mid-range' : c.budget}</span>
                        {c.bestValueUsd !== null && <span>≈ {formatUsd(c.bestValueUsd)} best value</span>}
                      </div>
                      <div className={s.cardFoot}>
                        <small>
                          {c.reviewCount ? (
                            <span className={s.stars}>
                              ★ {c.avgOverall} ({c.reviewCount} review{c.reviewCount === 1 ? '' : 's'})
                            </span>
                          ) : (
                            'Not reviewed yet'
                          )}
                          {c.reuseCount ? ` · reused ${c.reuseCount}×` : ''}
                        </small>
                        <Link className={s.cta} href={`/?reuse=${c.id}`}>
                          Use free
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'mine' && (
        <div className={s.mine}>
          {mine === null ? (
            <p className={s.muted}>Loading your trips…</p>
          ) : signup ? (
            <div className={s.empty}>
              <b>Sign in to see your saved trips</b>
              <p style={{ marginTop: 14 }}>
                <a className={s.cta} href="/sign-up?redirect_url=%2Ftrips%3Ftab%3Dmine">
                  Sign up free
                </a>
              </p>
            </div>
          ) : mine.length === 0 ? (
            <div className={s.empty}>
              <b>No saved trips yet</b>
              Build a plan with Fujin AI and press “Save trip”.
            </div>
          ) : (
            mine.map((t) => (
              <div key={t.id} className={s.mineRow}>
                <div>
                  <b>
                    <Link href={`/trips/${t.id}`}>{t.title}</Link>
                  </b>
                  <small>
                    {t.cities.join(' · ')}
                    {t.startDate ? ` · ${t.startDate}${t.endDate ? ` → ${t.endDate}` : ''}` : ''}
                  </small>
                </div>
                <span className={s.tag}>{t.visibility === 'public' ? `🌍 Public${t.reuseCount ? ` · reused ${t.reuseCount}×` : ''}` : '🔒 Private'}</span>
                {t.reviewDue && (
                  <Link className={s.due} href={`/trips/${t.id}#review`}>
                    ✍️ How did it go?
                  </Link>
                )}
                {t.reviewed && <span className={s.tag}>✓ Reviewed</span>}
                <a className={s.tag} href={`/api/trips/${t.id}/download`}>
                  ⬇ Download PDF
                </a>
                <Link className={s.ghost} href={`/?reuse=${t.id}`}>
                  Open in planner
                </Link>
                <button type="button" className={s.ghost} onClick={() => remove(t.id)}>
                  Delete
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}
