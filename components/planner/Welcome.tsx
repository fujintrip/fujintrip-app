'use client';
// The first screen: a face, a sentence, a box to type in, three ideas.
// At most ten things to tap. Everything else waits below the fold.
import { BOOK_MENU } from '../../lib/siteMenu';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowDown } from 'lucide-react';
import { Discover, type ReadyTrip } from './Discover';
import type { SavedPlace } from './saved';
import s from './Planner.module.css';

// Ogata Kōrin's Wind God (public domain) — served from our own origin.
export const FUJIN_ART = '/images/fujin-wind-god.jpg';
const STARTERS = ['5 days in Lisbon, food first', 'A week in Florida from New York', 'Somewhere warm in February'];
export const ROTATING = ['5 days in Lisbon in May, food first…', 'A week in Florida from New York…', 'Saudi Arabia in January…', 'Paris on a tight budget…', 'Japan with kids aged 7 and 10…'];

const HOW = [
  ['Say where, when, or just a mood', 'One sentence is enough to start.'],
  ['Choose one thing at a time', 'Flights, stay, things to do, food. Skip or change any of it.'],
  ['Book each part where you trust', 'You pay the airline, hotel or ticket site directly.'],
];
const WHY = [
  ['Three prices, side by side', 'Cheapest, Best value and Premium for every step, with what the extra money buys.'],
  ['Live or estimate, always said', 'A price is marked live only when a supplier just returned it.'],
  ['Free to plan', 'No FujinTrip fees and no subscription. Some booking links earn us a commission, at no cost to you.'],
];

export function Welcome({
  composer,
  mirror,
  ready,
  saved,
  busy,
  dueReview,
  onSend,
  onUse,
}: {
  composer: ReactNode;
  mirror: string;
  ready: ReadyTrip[];
  saved: SavedPlace[];
  busy: boolean;
  dueReview: { id: string; title: string } | null;
  onSend: (text: string) => void;
  onUse: (t: ReadyTrip) => void;
}) {
  return (
    <>
      <div className={s.welcome} data-state="S0">
        <figure className={s.art}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={FUJIN_ART} alt="Fūjin, the Japanese wind god, carrying his bag of winds. Painting by Ogata Kōrin" width={835} height={1036} />
        </figure>
        <h1 className={s.welcomeTitle}>Hi, I&apos;m Fujin. Where to next?</h1>
        <p className={s.welcomeSub}>Tell me a place, a vibe or a budget. I&apos;ll build it with you, step by step.</p>
        <div className={s.mirrorSlot} aria-hidden>
          {mirror && <span className={s.mirror}>{mirror}</span>}
        </div>
        {composer}
        <div className={s.chips}>
          {STARTERS.map((t) => (
            <button key={t} type="button" className={s.chip} disabled={busy} onClick={() => onSend(t)}>
              {t}
            </button>
          ))}
        </div>
        <a className={s.readyJump} href="#ready-trips">
          Or start from a ready trip <ArrowDown size={15} aria-hidden />
        </a>
        <p className={s.fineprint}>Free to plan. Private while you build; a finished plan is shared anonymously unless you keep it private.</p>
      </div>

      <div className={s.below}>
        {dueReview && (
          <Link href={`/trips/${dueReview.id}#review`} className={s.reviewNudge}>
            <b>{`How was ${dueReview.title}?`}</b>
            <small>Tell the next traveler what worked. It takes a minute.</small>
          </Link>
        )}
        {saved.length > 0 && (
          <div role="region" aria-label="Saved places">
            <h2>Saved for later</h2>
            <div className={s.chips}>
              {saved.slice(0, 12).map((p) => (
                <button key={p.key} type="button" className={s.chip} disabled={busy} onClick={() => onSend(`Plan a trip around ${p.name}${p.city && !p.name.includes(p.city) ? ` in ${p.city}` : ''}`)}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <Discover trips={ready} onUse={onUse} busy={busy} />
        <div role="region" aria-label="How it works">
          <h2>How it works</h2>
          <ol className={s.how}>
            {HOW.map(([t, d]) => (
              <li key={t}>
                <b>{t}</b>
                <span>{d}</span>
              </li>
            ))}
          </ol>
        </div>
        <div role="region" aria-label="Why FujinTrip">
          <h2>Why FujinTrip</h2>
          <ul className={s.whyList}>
            {WHY.map(([t, d]) => (
              <li key={t}>
                <b>{t}</b>
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <footer className={s.foot}>
          <nav aria-label="More from FujinTrip">
            <Link href="/search">Explore</Link>
            {BOOK_MENU.map((m) => (
              <Link key={m.href} href={m.href}>
                {m.label}
              </Link>
            ))}
            <Link href="/trips?tab=mine">My trips</Link>
            <Link href="/about">About</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
          <p>FujinTrip may earn a commission when you book through partner links. It costs you nothing extra.</p>
          <p>
            Art: <i>Wind God (Fūjin)</i> by Ogata Kōrin, c.1700 · public domain
          </p>
        </footer>
      </div>
    </>
  );
}
