'use client';
// "Tripadvisor reviews" fold-out (Dec 18, 2026). Nothing is fetched until
// the traveler asks for it — each lookup spends Tripadvisor entities, so
// never on every chat message. Offered only when the server has a key. The
// fold-out itself exists only once real content is back (Dec 19, 2026: it
// used to open empty and then vanish); when there is nothing to show, one
// plain line says so and nothing is invented. Content is shown as returned, in its own
// clearly marked box, with the Tripadvisor mark and links back.
import { useEffect, useState } from 'react';
import s from './Planner.module.css';
import type { TaPlace } from '../../lib/tripadvisor';

type Category = 'RESTAURANT' | 'ATTRACTION' | 'HOTEL';

let onPromise: Promise<boolean> | null = null;
function tripadvisorOn(): Promise<boolean> {
  onPromise ??= fetch('/api/tripadvisor', { signal: AbortSignal.timeout(8000) })
    .then((r) => (r.ok ? r.json() : { on: false }))
    .then((j: { on?: boolean }) => j.on === true)
    .catch(() => false);
  return onPromise;
}

export function TripadvisorFoldout({ name, city, category, planKey }: { name: string; city: string; category: Category; planKey?: string }) {
  const [on, setOn] = useState(false);
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'gone'>('idle');
  const [place, setPlace] = useState<TaPlace | null>(null);
  useEffect(() => {
    let live = true;
    void tripadvisorOn().then((v) => live && setOn(v));
    return () => {
      live = false;
    };
  }, []);
  if (!on) return null;
  if (state === 'gone') return <p className={s.taMeta}>No Tripadvisor reviews to show for this place right now.</p>;

  const load = () => {
    if (state !== 'idle') return;
    setState('loading');
    fetch('/api/tripadvisor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, city, category, planKey }),
      signal: AbortSignal.timeout(15_000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { place?: TaPlace } | null) => {
        if (j?.place) {
          setPlace(j.place);
          setState('ok');
        } else setState('gone');
      })
      .catch(() => setState('gone'));
  };

  if (state !== 'ok' || !place) {
    return (
      <button type="button" className={s.linklike} disabled={state === 'loading'} onClick={load}>
        {state === 'loading' ? 'Getting Tripadvisor reviews…' : 'See Tripadvisor reviews'}
      </button>
    );
  }
  return (
    <details className={s.taFold} open>
      <summary>Tripadvisor reviews</summary>
      {(
        <div className={s.taBox}>
          <div className={s.taHead}>
            {place.ratingImageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={place.ratingImageUrl} alt={place.rating !== null ? `${place.rating} of 5 bubbles` : 'Tripadvisor rating'} width={88} height={16} />
            ) : place.rating !== null ? (
              <b>{place.rating.toFixed(1)} of 5</b>
            ) : null}
            <a href={place.url} target="_blank" rel="noopener noreferrer">
              {place.reviewCount !== null ? `${place.reviewCount.toLocaleString('en-US')} reviews` : place.name} on Tripadvisor ↗
            </a>
          </div>
          {place.ranking && (
            <p className={s.taMeta}>
              {place.ranking}
              {place.rankingAsOf ? ` (as of ${place.rankingAsOf})` : ''}
            </p>
          )}
          {place.photos.length > 0 && (
            <div className={s.taPhotos}>
              {place.photos.map((p) => (
                <a key={p.url} href={p.link} target="_blank" rel="noopener noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`${place.name}${p.by ? ` — photo by ${p.by}` : ''}`} loading="lazy" referrerPolicy="no-referrer" />
                </a>
              ))}
            </div>
          )}
          {place.reviews.length > 0 && (
            <ul className={s.taReviews}>
              {place.reviews.map((r) => (
                <li key={r.url}>
                  <div className={s.taMeta}>
                    {r.ratingImageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.ratingImageUrl} alt={r.rating !== null ? `${r.rating} of 5` : ''} width={66} height={12} />
                    ) : r.rating !== null ? (
                      `${r.rating} of 5 · `
                    ) : null}{' '}
                    {r.by ?? 'A traveler'}
                    {r.published ? ` · ${r.published}` : ''}
                  </div>
                  {r.title && <b>{r.title}</b>}
                  <p>
                    {r.text}{' '}
                    {r.truncated ? (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">
                        (shortened — read the full review on Tripadvisor ↗)
                      </a>
                    ) : (
                      <a href={r.url} target="_blank" rel="noopener noreferrer">
                        On Tripadvisor ↗
                      </a>
                    )}
                  </p>
                </li>
              ))}
            </ul>
          )}
          <p className={s.taMeta}>
            Ratings, reviews and photos from{' '}
            <a href={place.url} target="_blank" rel="noopener noreferrer">
              Tripadvisor
            </a>
            , checked {new Date(place.checkedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.
          </p>
        </div>
      )}
    </details>
  );
}
