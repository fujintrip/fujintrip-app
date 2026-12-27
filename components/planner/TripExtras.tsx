'use client';
// Trip pane extras (Dec 12, 2026): save / publish to the library, the
// "Where this plan comes from" sources panel, travel videos, and
// Google rating chips for the day a traveler is looking at.
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { BedDouble, BookOpen, Compass, Luggage, PlayCircle, Plane } from 'lucide-react';
import type { TripPlan } from '../../lib/tripPlan';
import type { CommunityResult, FlightsResult, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import { buildLocalGuide, guideIsEmpty, type GuidePlace } from '../../lib/localGuide';
import { checkedLabel } from '../../lib/checkedLabel';
import s from './Planner.module.css';
import { useAccount } from '../AccountGate';

export type Evidence = {
  community: CommunityResult | null;
  tips: TipsResult[];
  videos: VideosResult | null;
};
export const EMPTY_EVIDENCE: Evidence = { community: null, tips: [], videos: null };

export type SaveInfo = { id: string | null; visibility: 'private' | 'public'; forkedFrom: string | null; ownerPrivate?: boolean };

// ---- hybrid sharing (owner, Dec 20, 2026) -------------------------------
// Every plan is saved. It stays private while it is being built; once
// every step and day is decided it is shared anonymously in the trip
// library (no name, contact details or home city), unless the traveler
// taps Make private. They can make it private or delete it any time.

export function SaveBar({
  trip,
  save,
  onSaved,
  onPdf,
  showPageLink,
}: {
  trip: TripPlan;
  save: SaveInfo;
  onSaved: (next: SaveInfo) => void;
  onPdf: () => void;
  showPageLink: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // The PDF always needs an account (owner, Dec 20, 2026).
  const account = useAccount();

  async function setSharing(share: 'private' | 'public') {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/trips', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: save.id, plan: trip, share, forkedFrom: save.forkedFrom }),
      });
      const j = (await res.json().catch(() => ({}))) as { trip?: { id: string; visibility: 'private' | 'public'; ownerPrivate?: boolean }; error?: string };
      if (!res.ok || !j.trip) throw new Error(j.error || 'Could not change sharing');
      onSaved({ ...save, id: j.trip.id, visibility: j.trip.visibility, ownerPrivate: j.trip.ownerPrivate === true });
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
            <span className={s.publicTag} title="No name, contact details or home city">
              Shared anonymously in the trip library
            </span>
            <button type="button" className={s.linkBtnBtn} disabled={busy} onClick={() => setSharing('private')}>
              Make private
            </button>
          </>
        ) : save.ownerPrivate ? (
          <>
            <span className={s.privateTag}>Private</span>
            <button type="button" className={s.linkBtnBtn} disabled={busy} onClick={() => setSharing('public')}>
              Share anonymously when finished
            </button>
          </>
        ) : (
          <>
            <span className={s.privateTag} title="No name, contact details or home city are ever shared">
              Private while you build · shared anonymously when finished
            </span>
            <button type="button" className={s.linkBtnBtn} disabled={busy} onClick={() => setSharing('private')}>
              Keep private
            </button>
          </>
        )}
        <button type="button" className={s.linkBtnBtn} onClick={onPdf}>
          {account.signedIn ? 'Download PDF' : 'Download PDF (sign in)'}
        </button>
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
      <b>{`Ready now — ${cards.length} plan${cards.length === 1 ? '' : 's'} other travelers made`}</b>
      {cards.map((c) => (
        <button key={c.id} type="button" className={s.readyPlan} onClick={() => onOpen(c.id)}>
          <span>
            <b>{c.title}</b>
            <small>
              {`${c.days} days · ${c.pace}${c.bestValueUsd !== null ? ` · ≈ $${c.bestValueUsd.toLocaleString('en-US')}` : ''}${c.reviewCount ? ` · ★ ${c.avgOverall} (${c.reviewCount})` : ''}${c.reuseCount ? ` · used ${c.reuseCount}×` : ''}`}
            </small>
          </span>
          <span className={s.readyOpen}>Open</span>
        </button>
      ))}
      <small className={s.readyNote}>Opening one is instant — Fujin AI can then adapt it to your dates and budget.</small>
    </div>
  );
}

/**
 * A saved public plan that answers this very request (Dec 25, 2026): the
 * AI call is held until the traveller chooses. "Use saved plan" copies the
 * stored itinerary with no AI call; "Plan fresh with AI" sends the message.
 */
export function SavedFirst({ cards, onOpen, onFresh }: { cards: LibraryCard[]; onOpen: (id: string) => void; onFresh: () => void }) {
  if (!cards.length) return null;
  return (
    <div className={s.readyPlans} data-testid="saved-first">
      <b>No AI needed — saved plan</b>
      {cards.map((c) => (
        <button key={c.id} type="button" className={s.readyPlan} onClick={() => onOpen(c.id)} data-cta="use-saved">
          <span>
            <b>{c.title}</b>
            <small>
              {`${c.days} days · ${c.cities.slice(0, 4).join(' → ')}${c.reviewCount ? ` · ★ ${c.avgOverall} (${c.reviewCount})` : ''}${c.reuseCount ? ` · used ${c.reuseCount}×` : ''}`}
            </small>
          </span>
          <span className={s.readyOpen}>Use saved plan</span>
        </button>
      ))}
      <button type="button" className={s.chipSm} onClick={onFresh} data-cta="plan-fresh">
        Plan fresh with AI
      </button>
      <small className={s.readyNote}>Instant and free. Prices come along as dated estimates and links are rebuilt when it opens; Fujin AI only runs if you ask for a change.</small>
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
  const items: { icon: ReactNode; text: string; sub?: string }[] = [];
  if (trips.length) {
    const avg = reviews ? (reviewed.reduce((n, t) => n + (t.avgOverall ?? 0) * t.reviewCount, 0) / reviews).toFixed(1) : null;
    items.push({
      icon: <Luggage size={18} />,
      text: `${trips.length} trip${trips.length === 1 ? '' : 's'} past travelers took`,
      sub: reviews ? `${avg}★ from ${reviews} post-trip review${reviews === 1 ? '' : 's'}` : 'not reviewed yet',
    });
  }
  const when = (iso?: string | null) => (iso ? ` · ${checkedLabel(iso)}` : '');
  if (tipsFound.length) items.push({ icon: <BookOpen size={18} />, text: 'Traveler guide tips', sub: `${tipsFound[0].source} · ${tipsFound.map((t) => t.city).join(', ')}${when(tipsFound[0].checkedAt)}` });
  if (videos.length) items.push({ icon: <PlayCircle size={18} />, text: `${videos.length} recent travel videos`, sub: `YouTube${when(evidence.videos?.checkedAt)}` });
  if (flights?.offers.length) items.push({ icon: <Plane size={18} />, text: 'Flight prices', sub: `${flights.source}${when(flights.checkedAt)}` });
  if (liveStays.length) items.push({ icon: <BedDouble size={18} />, text: `Hotel rates in ${liveStays.length} cit${liveStays.length === 1 ? 'y' : 'ies'}`, sub: `${liveStays[0].source}${when(liveStays[0].checkedAt)}` });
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
                {`${t.days} days · ${t.avgOverall ? `${t.avgOverall}★ (${t.reviewCount})` : 'no reviews yet'}${t.reuseCount ? ` · reused ${t.reuseCount}×` : ''}`}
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
              {`${v.channel}${v.publishedAt ? ` · ${v.publishedAt.slice(0, 7)}` : ''}`}
            </small>
          </a>
        ))}
      </div>
      <p className={s.fineprint}>
        {`${videos.checkedAt ? `List ${checkedLabel(videos.checkedAt)}. ` : ''}Videos from YouTube; opening one takes you to YouTube (`}<a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
          YouTube Terms of Service
        </a>
        ).
      </p>
    </div>
  );
}

// ---- Google rating chips ------------------------------------------------

export type Rating = { name: string; rating: number; reviewCount: number; mapsUrl: string | null; checkedAt?: string } | null;
const ratingCache = new Map<string, Rating>();

// Ratings for a handful of places, fetched only when the traveler
// looks at them (Google is billed per lookup; the server caps it).
// Never stored on our server — Google's terms. Keys are "city|name".
export function usePlaceRatings(places: { name: string; city: string }[], enabled = true): Record<string, Rating> {
  const [ratings, setRatings] = useState<Record<string, Rating>>({});
  const sig = enabled ? places.map((p) => `${p.city}|${p.name}`).join('||') : '';
  useEffect(() => {
    if (!sig) return;
    const wanted = places.map((p) => ({ key: `${p.city}|${p.name}`, name: p.name, city: p.city })).slice(0, 8);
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

// Ratings for the day a traveler has open (sights, food, activities).
export function useDayRatings(day: { city: string; activities: { title: string; place: string; kind: string }[] } | null): Record<string, Rating> {
  const places = day
    ? day.activities
        .filter((a) => ['sight', 'food', 'activity', 'nature', 'nightlife', 'shopping'].includes(a.kind))
        .map((a) => ({ name: a.place || a.title, city: day.city }))
        .slice(0, 6)
    : [];
  return usePlaceRatings(places, Boolean(day));
}

export function RatingChip({ rating }: { rating: Rating | undefined }) {
  if (!rating) return null;
  return (
    <a className={s.gChip} href={rating.mapsUrl ?? '#'} target="_blank" rel="noopener noreferrer" title={`${rating.name} on Google Maps`}>{`★ ${rating.rating.toFixed(1)} `}<small>{`(${rating.reviewCount.toLocaleString('en-US')}) · Google${rating.checkedAt ? ` · ${checkedLabel(rating.checkedAt)}` : ''}`}</small>
    </a>
  );
}

// ---- local guide ----------------------------------------------------------
// Landmarks, food, neighbourhoods and tips from the plan, with source
// labels. Google ratings load only when the traveler opens the guide.

export function LocalGuide({ trip, tips }: { trip: TripPlan; tips: TipsResult[] }) {
  const [open, setOpen] = useState(false);
  const guide = buildLocalGuide(trip, tips);
  const ratings = usePlaceRatings([...guide.landmarks, ...guide.food], open);
  if (guideIsEmpty(guide)) return null;
  const place = (p: GuidePlace) => (
    <li key={`${p.city}|${p.name}`}>
      <div>
        <b>{p.name}</b>
        <small>
          {`${p.city}${p.note ? ` · ${p.note}` : ''}`}
        </small>
      </div>
      <RatingChip rating={ratings[`${p.city}|${p.name}`]} />
    </li>
  );
  return (
    <details className={s.guide} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>
        <span className={s.foldIcon} aria-hidden>
          <Compass size={18} />
        </span>
        <span className={s.foldText}>
          <b>Local guide</b>
          <small>Landmarks, food, neighbourhoods and tips — with where each comes from</small>
        </span>
        <span className={s.foldChevron} aria-hidden>
          ›
        </span>
      </summary>
      {guide.landmarks.length > 0 && (
        <>
          <h4>Landmarks</h4>
          <ul className={s.guideList}>{guide.landmarks.map(place)}</ul>
        </>
      )}
      {guide.food.length > 0 && (
        <>
          <h4>Food</h4>
          <ul className={s.guideList}>{guide.food.map(place)}</ul>
        </>
      )}
      {guide.neighbourhoods.length > 0 && (
        <>
          <h4>Where to stay</h4>
          <ul className={s.guideList}>
            {guide.neighbourhoods.map((n) => (
              <li key={n.city}>
                <div>
                  <b>{n.area}</b>
                  <small>{n.city}</small>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {guide.tips.length > 0 && (
        <>
          <h4>Local tips</h4>
          <ul className={s.guideTips}>
            {guide.tips.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </>
      )}
      <p className={s.fineprint} style={{ textAlign: 'left' }}>
        Places, areas and tips: Fujin AI&apos;s plan — check opening times and details before you go.
        {guide.guides.map((g) => (
          <span key={g.city}>
            {` ${g.city}: `}
            {g.url ? (
              <a href={g.url} target="_blank" rel="noopener noreferrer">
                {g.source}
              </a>
            ) : (
              g.source
            )}
            {`${g.checkedAt ? ` (${checkedLabel(g.checkedAt)})` : ''}.`}
          </span>
        ))}{' '}
        {open ? 'Ratings: Google, fetched just now — shown only where Google has a match.' : ''}
      </p>
    </details>
  );
}
