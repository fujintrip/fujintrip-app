'use client';
// Trip pane extras (Dec 12, 2026): save / publish to the library, the
// "Where this plan comes from" sources panel, travel videos, and
// Google rating chips for the day a traveler is looking at.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { TripPlan } from '../../lib/tripPlan';
import type { CommunityResult, FlightsResult, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import s from './Planner.module.css';

export type Evidence = {
  community: CommunityResult | null;
  tips: TipsResult[];
  videos: VideosResult | null;
};
export const EMPTY_EVIDENCE: Evidence = { community: null, tips: [], videos: null };

export type SaveInfo = { id: string | null; visibility: 'private' | 'public'; forkedFrom: string | null };

// ---- auto-saved; public by default ------------------------------------
// Every plan Fujin AI writes is saved and shared anonymously in the
// public trip library (that's what lets the next traveler start from it
// and lets search engines find it). The traveler can switch it to private.

export function SaveBar({
  trip,
  save,
  onSaved,
  showPageLink,
}: {
  trip: TripPlan;
  save: SaveInfo;
  onSaved: (next: SaveInfo) => void;
  showPageLink: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function setVisibility(visibility: 'private' | 'public') {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: save.id, plan: trip, visibility, forkedFrom: save.forkedFrom }),
      });
      const j = (await res.json().catch(() => ({}))) as { trip?: { id: string }; error?: string };
      if (!res.ok || !j.trip) throw new Error(j.error || 'Could not change sharing');
      onSaved({ ...save, id: j.trip.id, visibility });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change sharing');
    } finally {
      setBusy(false);
    }
  }

  if (!save.id) return null;
  return (
    <div className={s.saveBar}>
      <div className={s.saveRow}>
        <span className={s.savedTag}>✓ Saved</span>
        {save.visibility === 'public' ? (
          <>
            <span className={s.publicTag} title="Shared without your name or departure city">
              🌍 Shared anonymously in the trip library
            </span>
            <button type="button" className={s.linkBtnBtn} disabled={busy} onClick={() => setVisibility('private')}>
              Make private
            </button>
          </>
        ) : (
          <>
            <span className={s.privateTag}>🔒 Private</span>
            <button type="button" className={s.linkBtnBtn} disabled={busy} onClick={() => setVisibility('public')}>
              🌍 Share to help other travelers
            </button>
          </>
        )}
        {showPageLink && (
          <Link className={s.saveLink} href={`/trips/${save.id}`}>
            Trip page →
          </Link>
        )}
      </div>
      {error && <p className={s.saveNote}>{error}</p>}
    </div>
  );
}

// Ready-made plans other travelers made for the destination the visitor
// asked about — opening one is instant and costs no AI tokens.
export function ReadyPlans({ cards, onOpen }: { cards: LibraryCard[]; onOpen: (id: string) => void }) {
  if (!cards.length) return null;
  return (
    <div className={s.readyPlans}>
      <b>⚡ Ready now — {cards.length} plan{cards.length === 1 ? '' : 's'} other travelers made</b>
      {cards.map((c) => (
        <button key={c.id} type="button" className={s.readyPlan} onClick={() => onOpen(c.id)}>
          <span>
            <b>{c.title}</b>
            <small>
              {c.days} days · {c.pace}
              {c.bestValueUsd !== null ? ` · ≈ $${c.bestValueUsd.toLocaleString('en-US')}` : ''}
              {c.reviewCount ? ` · ★ ${c.avgOverall} (${c.reviewCount})` : ''}
              {c.reuseCount ? ` · used ${c.reuseCount}×` : ''}
            </small>
          </span>
          <span className={s.readyOpen}>Open</span>
        </button>
      ))}
      <small className={s.readyNote}>Opening one is instant — Fujin AI can then adapt it to your dates and budget.</small>
    </div>
  );
}

// ---- sources ------------------------------------------------------------

export function SourcesPanel({
  evidence,
  flights,
  stays,
}: {
  evidence: Evidence;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
}) {
  const trips = evidence.community?.trips ?? [];
  const reviewed = trips.filter((t) => t.reviewCount > 0);
  const reviews = reviewed.reduce((n, t) => n + t.reviewCount, 0);
  const tipsFound = evidence.tips.filter((t) => t.found);
  const liveStays = Object.values(stays).filter((r) => r.stays.length);
  const videos = evidence.videos?.videos ?? [];
  const items: { icon: string; text: string; sub?: string }[] = [];
  if (trips.length) {
    const avg = reviews ? (reviewed.reduce((n, t) => n + (t.avgOverall ?? 0) * t.reviewCount, 0) / reviews).toFixed(1) : null;
    items.push({
      icon: '🧳',
      text: `${trips.length} trip${trips.length === 1 ? '' : 's'} past travelers took`,
      sub: reviews ? `${avg}★ from ${reviews} post-trip review${reviews === 1 ? '' : 's'}` : 'not reviewed yet',
    });
  }
  if (tipsFound.length) items.push({ icon: '📖', text: 'Traveler guide tips', sub: `Wikivoyage · ${tipsFound.map((t) => t.city).join(', ')}` });
  if (videos.length) items.push({ icon: '▶️', text: `${videos.length} recent travel videos`, sub: 'YouTube' });
  if (flights?.offers.length) items.push({ icon: '✈️', text: 'Flight prices', sub: flights.source });
  if (liveStays.length) items.push({ icon: '🛏️', text: `Hotel rates in ${liveStays.length} cit${liveStays.length === 1 ? 'y' : 'ies'}`, sub: liveStays[0].source });
  if (!items.length) return null;
  return (
    <div className={s.sources}>
      <h3 className={s.sectionTitle}>Where this plan comes from</h3>
      <ul className={s.sourceList}>
        {items.map((it) => (
          <li key={it.text}>
            <span aria-hidden>{it.icon}</span>
            <div>
              <b>{it.text}</b>
              {it.sub && <small>{it.sub}</small>}
            </div>
          </li>
        ))}
      </ul>
      {trips.length > 0 && (
        <div className={s.pastTrips}>
          {trips.map((t) => (
            <Link key={t.id} href={`/trips/${t.id}`} className={s.pastTrip}>
              <b>{t.title}</b>
              <small>
                {t.days} days · {t.avgOverall ? `${t.avgOverall}★ (${t.reviewCount})` : 'no reviews yet'}
                {t.reuseCount ? ` · reused ${t.reuseCount}×` : ''}
              </small>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function VideoStrip({ videos }: { videos: VideosResult | null }) {
  if (!videos?.videos.length) return null;
  return (
    <div className={s.videos}>
      <h3 className={s.sectionTitle}>Watch before you go</h3>
      <div className={s.videoRow}>
        {videos.videos.map((v) => (
          <a key={v.id} href={v.url} target="_blank" rel="noopener noreferrer" className={s.video}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" />}
            <b>{v.title}</b>
            <small>
              {v.channel}
              {v.publishedAt ? ` · ${v.publishedAt.slice(0, 7)}` : ''}
            </small>
          </a>
        ))}
      </div>
      <p className={s.fineprint}>
        Videos from YouTube; opening one takes you to YouTube (
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
          YouTube Terms of Service
        </a>
        ).
      </p>
    </div>
  );
}

// ---- Google rating chips ------------------------------------------------

export type Rating = { name: string; rating: number; reviewCount: number; mapsUrl: string | null } | null;
const ratingCache = new Map<string, Rating>();

// Ratings for one day's sights, food and activities, fetched only when
// the traveler opens that day (Google is billed per lookup; the server
// caps it). Never stored on our server — Google's terms.
export function useDayRatings(day: { city: string; activities: { title: string; place: string; kind: string }[] } | null): Record<string, Rating> {
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const sig = day ? `${day.city}|${day.activities.map((a) => a.place || a.title).join('|')}` : '';
  useEffect(() => {
    if (!day) return;
    const wanted = day.activities
      .filter((a) => ['sight', 'food', 'activity', 'nature', 'nightlife', 'shopping'].includes(a.kind))
      .map((a) => ({ key: `${day.city}|${a.place || a.title}`, name: a.place || a.title, city: day.city }))
      .slice(0, 6);
    const known: Record<string, Rating> = {};
    const missing = wanted.filter((w) => {
      if (ratingCache.has(w.key)) {
        known[w.key] = ratingCache.get(w.key)!;
        return false;
      }
      return true;
    });
    setRatings(known);
    if (!missing.length) return;
    let alive = true;
    fetch('/api/ratings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ places: missing }) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { configured?: boolean; ratings?: Record<string, Rating> } | null) => {
        if (!alive || !j?.configured) return;
        for (const w of missing) ratingCache.set(w.key, j.ratings?.[w.key] ?? null);
        setRatings((prev) => ({ ...prev, ...(j.ratings ?? {}) }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  return ratings;
}

export function RatingChip({ rating }: { rating: Rating | undefined }) {
  if (!rating) return null;
  return (
    <a className={s.gChip} href={rating.mapsUrl ?? '#'} target="_blank" rel="noopener noreferrer" title={`${rating.name} on Google Maps`}>
      ★ {rating.rating.toFixed(1)} <small>({rating.reviewCount.toLocaleString('en-US')}) · Google</small>
    </a>
  );
}
