'use client';
// Fujin AI planner — one calm, chat-first column (Dec 16, 2026 clean
// interface). It starts with almost nothing: the Wind God, one line and
// the message box. Each reply reveals the next thing only when it is
// ready: option cards to pick from, then the plan building in place
// under the reply (trip card, ranked prices, map, day cards, booking),
// with the deep material — local guide, traveler experience, reviews —
// folded away until the traveler opens it. No split screen, no tabs.
// The conversation is kept in this browser (localStorage).
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  sanitizeTrip,
  formatUsd,
  googleMapsUrl,
  stopDates,
  travelerLabel,
  tripNights,
  type ActivityKind,
  type TripDay,
  type TripPlan,
} from '../../lib/tripPlan';
import type { CommunityResult, FlightsResult, OfferedOptions, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import { EMPTY_EVIDENCE, LocalGuide, RatingChip, ReadyPlans, SaveBar, SourcesPanel, VideoStrip, useDayRatings, type Evidence, type Rating, type SaveInfo } from './TripExtras';
import {
  bookLinkLabel,
  bookingSearchUrl,
  commissionDisclosure,
  discovercarsUrl,
  expediaSearchUrl,
  getyourguideUrl,
  klookUrl,
  travelpayoutsUrl,
  tripInvolvesDriving,
  viatorSearchUrl,
  type AffiliateConfig,
} from '../../lib/bookLinks';
import { tourRadarLinksFor } from '../../lib/tourRadarLinks';
import { slotLink } from '../../lib/linkSources';
import { DayGuide } from './DayGuide';
import { checkedLabel } from '../../lib/checkedLabel';
import { liveSoFar, priceLadder } from '../../lib/priceLadder';
import { FREE_PLAN_DAYS, isDayLocked } from '../../lib/plannerGate';
import { CLERK_SIGN_IN_URL, CLERK_SIGN_UP_URL } from '../../lib/auth';
import { useAccount } from '../AccountGate';
import { leadPhotoFor } from '../../lib/data';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

const PlannerMap = dynamic(() => import('./PlannerMap'), {
  ssr: false,
  loading: () => <div className={s.mapLoading}>Loading map…</div>,
});

type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  error?: string;
  errorKind?: string; // busy | timeout | network | service | setup | request | reply | unknown | limit
  gate?: boolean;
  ready?: LibraryCard[];
};
type Offer = OfferedOptions & { at: string; picked?: string };
type Saved = {
  v: 1;
  messages: Msg[];
  trip: TripPlan | null;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  evidence?: Evidence;
  save?: SaveInfo;
  offer?: Offer | null;
  tripAt?: string | null;
};
type DueReview = { id: string; title: string };

/** A failed reply: the honest reason, Retry, and never a dead end. */
function ErrorBox({ message, kind, busy, onRetry }: { message: string; kind?: string; busy: boolean; onRetry?: () => void }) {
  return (
    <div className={s.errorBox} role="alert" data-kind={kind ?? 'unknown'}>
      <div>{message}</div>
      <div className={s.errorActions}>
        {onRetry && (
          <button type="button" className={s.retryBtn} onClick={onRetry} disabled={busy}>
            Retry
          </button>
        )}
        {(kind === 'setup' || kind === 'request' || kind === 'unknown') && (
          <span className={s.errorAlt}>
            Meanwhile: <a href="/flights">search flights</a> · <a href="/hotels">search hotels</a>
          </span>
        )}
      </div>
    </div>
  );
}
const NEW_SAVE: SaveInfo = { id: null, visibility: 'private', forkedFrom: null };

const STORE_KEY = 'fujin-planner-v1';
// Mirrors PLANNER_FREE_MESSAGES' default; the server is the real gate.
const FREE_MESSAGES = 2;
const signUpHref = `${CLERK_SIGN_UP_URL}?redirect_url=${encodeURIComponent('/')}`;
const signInHref = `${CLERK_SIGN_IN_URL}?redirect_url=${encodeURIComponent('/')}`;

// Ogata Kōrin's Wind God (public domain) — served from our own origin.
const FUJIN_ART = '/images/fujin-wind-god.jpg';

// FujinTrip's strongest selling points — folded away on the welcome
// screen ("Why FujinTrip?") so the first view stays minimal.
const VALUE_PROPS = [
  { icon: '💰', title: 'One trip, three prices', text: 'Cheapest, Best value and Premium side by side — you see exactly what more money buys.' },
  { icon: '✈️', title: 'Real prices, clearly labeled', text: 'Live fares and hotel rates where we have them. Estimates are marked — never dressed up.' },
  { icon: '🧳', title: 'Built on real trips', text: 'Learns from travelers who went — their post-trip reviews, plus travel guides and recent videos. Every source shown.' },
  { icon: '🤝', title: 'Book direct, no FujinTrip fees', text: 'You book with the airline, hotel or site you trust. Planning is free.' },
];
const uid = () => Math.random().toString(36).slice(2, 10);

const STARTERS = ['5 days in Lisbon on a budget', 'Japan for cherry blossom season', 'Romantic weekend in Paris', 'Inspire me: warm beach in February'];
const REFINERS = ['Make it more relaxed', 'Add a day trip', 'Find cheaper hotels', 'Check flights from New York', 'More local food spots'];

const KIND_ICON: Record<ActivityKind, string> = {
  sight: '🏛️',
  food: '🍽️',
  activity: '🎟️',
  nature: '🌿',
  shopping: '🛍️',
  nightlife: '🌙',
  transport: '🚆',
  stay: '🛏️',
};

function fmtDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

// Minimal, safe rich text for chat replies: **bold**, bullets, paragraphs.
function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  const inline = (line: string, key: string): ReactNode[] =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith('**') && part.endsWith('**') ? <strong key={`${key}-${i}`}>{part.slice(2, -2)}</strong> : <Fragment key={`${key}-${i}`}>{part}</Fragment>
    );
  return (
    <>
      {blocks.map((block, bi) => {
        const lines = block.split('\n').filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l))) {
          return (
            <ul key={bi}>
              {lines.map((l, li) => (
                <li key={li}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''), `${bi}-${li}`)}</li>
              ))}
            </ul>
          );
        }
        return (
          <p key={bi}>
            {lines.map((l, li) => (
              <Fragment key={li}>
                {li > 0 && <br />}
                {inline(l.replace(/^#+\s*/, ''), `${bi}-${li}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </>
  );
}

export default function Planner() {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [trip, setTrip] = useState<TripPlan | null>(null);
  const [flights, setFlights] = useState<FlightsResult | null>(null);
  const [stays, setStays] = useState<Record<string, StaysResult>>({});
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [openDay, setOpenDay] = useState<number | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [affiliates, setAffiliates] = useState<AffiliateConfig>({});
  const [evidence, setEvidence] = useState<Evidence>(EMPTY_EVIDENCE);
  const [save, setSave] = useState<SaveInfo>(NEW_SAVE);
  const [dueReview, setDueReview] = useState<DueReview | null>(null);
  // Options Fujin AI offered: they stay on screen until a plan exists.
  const [offer, setOffer] = useState<Offer | null>(null);
  // The reply the plan is shown under — it moves to each reply that
  // changes the plan, so the plan builds in place where the talk is.
  const [tripAt, setTripAt] = useState<string | null>(null);
  const account = useAccount();
  // The gate only applies once sign-up exists (Clerk configured).
  const unlocked = !account.configured || account.signedIn;
  const loaded = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastMsgRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Open a trip from the library (or the traveler's own) — instant, no
  // AI tokens spent.
  const openLibraryTrip = useCallback((id: string) => {
    abortRef.current?.abort();
    fetch(`/api/trips/${id}/reuse`, { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { plan?: unknown; rootId?: string | null; ownId?: string; visibility?: 'private' | 'public' } | null) => {
        const plan = j?.plan ? sanitizeTrip(j.plan) : null;
        if (!plan) return;
        const msgId = uid();
        setTrip(plan);
        setFlights(null);
        setStays({});
        setEvidence(EMPTY_EVIDENCE);
        setOpenDay(null);
        setOffer(null);
        setTripAt(msgId);
        if (j?.ownId) {
          setSave({ id: j.ownId, visibility: j.visibility ?? 'private', forkedFrom: j.rootId ?? null });
          setMessages([{ id: msgId, role: 'assistant', content: `Your saved trip **${plan.title}** is open. What would you like to change?` }]);
          return;
        }
        setSave({ id: null, visibility: 'private', forkedFrom: j?.rootId ?? id });
        setMessages([
          {
            id: msgId,
            role: 'assistant',
            content: `Here's **${plan.title}** from the FujinTrip library — a plan another traveler used, now yours to change for free.\n\nTell me your dates, where you're flying from and anything you'd like different, and I'll tailor it and check live prices.`,
          },
        ]);
      })
      .catch(() => {});
  }, []);

  // Restore the last conversation and trip from this browser.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Saved;
        if (saved.v === 1) {
          setMessages((saved.messages ?? []).filter((m) => m.content || m.error || m.gate));
          setTrip(saved.trip ? sanitizeTrip(saved.trip) : null);
          setFlights(saved.flights ?? null);
          setStays(saved.stays ?? {});
          setEvidence(saved.evidence ?? EMPTY_EVIDENCE);
          setSave(saved.save ?? NEW_SAVE);
          setOffer(saved.offer ?? null);
          setTripAt(saved.tripAt ?? null);
        }
      }
    } catch {
      /* a corrupt store just starts fresh */
    }
    // "Use this trip, free" from the library: /?reuse=<id>
    const reuseId = new URLSearchParams(window.location.search).get('reuse');
    if (reuseId && /^[A-Za-z0-9_-]{6,40}$/.test(reuseId)) {
      window.history.replaceState(null, '', '/');
      openLibraryTrip(reuseId);
    }
    // A trip that has ended and hasn't been reviewed yet.
    fetch('/api/trips')
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { trips?: { id: string; title: string; reviewDue: boolean }[] } | null) => {
        const due = j?.trips?.find((t) => t.reviewDue);
        if (due) setDueReview({ id: due.id, title: due.title });
      })
      .catch(() => {});
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    loaded.current = true;
    fetch('/api/sources-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.affiliates && setAffiliates(j.affiliates as AffiliateConfig))
      .catch(() => {});
  }, [openLibraryTrip]);

  useEffect(() => {
    if (!loaded.current || busy) return;
    const saved: Saved = { v: 1, messages, trip, flights, stays, evidence, save, offer, tripAt };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: the session still works */
    }
  }, [messages, trip, flights, stays, evidence, save, offer, tripAt, busy]);

  // Follow the conversation: bring the newest message's top into view
  // (not the page bottom), so a reply that carries a plan is read from
  // its first line and the plan unfolds below it.
  const msgCount = messages.length;
  useEffect(() => {
    if (msgCount) lastMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [msgCount]);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem('fujintrip-theme', next);
    } catch {
      /* ignore */
    }
  };

  const patchLast = useCallback((fn: (m: Msg) => Msg) => {
    setMessages((list) => {
      if (!list.length) return list;
      const copy = list.slice();
      copy[copy.length - 1] = fn(copy[copy.length - 1]);
      return copy;
    });
  }, []);

  const send = useCallback(
    async (textIn?: string, retryOf?: string) => {
      const text = (textIn ?? input).trim();
      if (!text || busy) return;
      if (!retryOf) setInput('');
      // Retry: the failed reply and the message it answered are replaced
      // by a fresh attempt, so a retry is never counted as a new message.
      const failedAt = retryOf ? messages.findIndex((m) => m.id === retryOf) : -1;
      const base = failedAt > 0 && messages[failedAt - 1].role === 'user' ? messages.slice(0, failedAt - 1) : messages;
      const userMsg: Msg = { id: uid(), role: 'user', content: text };
      const history = [...base.filter((m) => m.content && !m.error), userMsg].map((m) => ({ role: m.role, content: m.content }));
      const aiId = uid();
      setMessages([...base, userMsg, { id: aiId, role: 'assistant', content: '', status: 'Thinking…' }]);
      // Before a plan exists, look for ready-made plans for the same place.
      if (!trip) {
        fetch(`/api/library/suggest?text=${encodeURIComponent(text)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { trips?: LibraryCard[] } | null) => {
            if (j?.trips?.length) setMessages((list) => list.map((m) => (m.id === aiId ? { ...m, ready: j.trips } : m)));
          })
          .catch(() => {});
      }
      setBusy(true);
      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        const res = await fetch('/api/planner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: history, trip, save }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const parts = buf.split('\n\n');
          buf = parts.pop() ?? '';
          for (const part of parts) {
            const line = part.split('\n').find((l) => l.startsWith('data: '));
            if (!line) continue;
            let ev: Record<string, unknown>;
            try {
              ev = JSON.parse(line.slice(6));
            } catch {
              continue;
            }
            switch (ev.type) {
              case 'text':
                patchLast((m) => ({ ...m, content: m.content + String(ev.delta ?? ''), status: undefined }));
                break;
              case 'status':
                patchLast((m) => ({ ...m, status: String(ev.label ?? '') }));
                break;
              case 'trip':
                setTrip(ev.trip as TripPlan);
                setTripAt(aiId);
                // The plan was requested and built: offered options are done.
                setOffer(null);
                break;
              case 'options':
                setOffer({ ...(ev.result as OfferedOptions), at: aiId });
                break;
              case 'flights':
                setFlights(ev.result as FlightsResult);
                break;
              case 'stays': {
                const r = ev.result as StaysResult;
                setStays((prev) => ({ ...prev, [r.city]: r }));
                break;
              }
              case 'community':
                setEvidence((prev) => ({ ...prev, community: ev.result as CommunityResult }));
                break;
              case 'tips': {
                const r = ev.result as TipsResult;
                setEvidence((prev) => ({ ...prev, tips: [...prev.tips.filter((t) => t.city !== r.city), r].slice(-6) }));
                break;
              }
              case 'videos':
                setEvidence((prev) => ({ ...prev, videos: ev.result as VideosResult }));
                break;
              case 'saved':
                setSave((prev) => ({ ...prev, id: String(ev.id), visibility: ev.visibility === 'private' ? 'private' : 'public' }));
                break;
              case 'error':
                patchLast((m) => ({
                  ...m,
                  error: String(ev.message ?? 'Something went wrong on our side. Tap Retry.'),
                  errorKind: typeof ev.category === 'string' ? ev.category : 'unknown',
                  status: undefined,
                }));
                break;
              case 'gate':
                patchLast((m) => ({ ...m, gate: true, status: undefined }));
                break;
            }
          }
        }
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) {
          patchLast((m) => ({ ...m, error: "Couldn't reach FujinTrip. Check your connection, then tap Retry.", errorKind: 'network', status: undefined }));
        }
      } finally {
        patchLast((m) => ({ ...m, content: m.content.trim(), status: undefined }));
        setBusy(false);
        abortRef.current = null;
        inputRef.current?.focus();
      }
    },
    [input, busy, messages, trip, save, patchLast]
  );

  const stop = () => abortRef.current?.abort();

  const reset = () => {
    if (busy) stop();
    if (messages.length && !window.confirm('Start a new trip? This clears the current chat and plan.')) return;
    setMessages([]);
    setTrip(null);
    setFlights(null);
    setStays({});
    setEvidence(EMPTY_EVIDENCE);
    setSave(NEW_SAVE);
    setOpenDay(null);
    setOffer(null);
    setTripAt(null);
  };

  const pick = (label: string) => {
    if (busy || !offer) return;
    setOffer({ ...offer, picked: label });
    send(label);
  };

  const empty = messages.length === 0;
  const userTurns = messages.filter((m) => m.role === 'user').length;
  const freeLeft = Math.max(0, FREE_MESSAGES - userTurns);
  const gated = !unlocked && messages.some((m) => m.gate);
  // Where the plan sits: under the reply that last changed it (or the
  // last reply, for a plan restored from an older save).
  const lastAi = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null;
  const planAnchor = trip ? (tripAt && messages.some((m) => m.id === tripAt) ? tripAt : lastAi) : null;
  const offerAnchor = offer && messages.some((m) => m.id === offer.at) ? offer.at : offer ? lastAi : null;

  const composer = (
    <Composer
      inputRef={inputRef}
      value={input}
      onChange={setInput}
      onSend={() => send()}
      onStop={stop}
      busy={busy}
      disabled={gated}
      big={empty}
      placeholder={
        empty
          ? 'Where to? A place, a vibe, a budget…'
          : trip
            ? 'Ask for any change…'
            : 'Reply to Fujin…'
      }
    />
  );

  return (
    <div className={s.app}>
      <header className={s.header}>
        <Link href="/" className={s.logo} aria-label="FujinTrip home">
          <span className={s.logoMark}>風</span>
          <span>
            Fujin<b>Trip</b>
          </span>
        </Link>
        <nav className={s.nav}>
          <Link href="/trips">Trip library</Link>
          <Link href="/trips?tab=mine">My trips</Link>
        </nav>
        <div className={s.headerActions}>
          {!empty && (
            <button type="button" className={s.ghostBtn} onClick={reset}>
              + New trip
            </button>
          )}
          <button type="button" className={s.iconBtn} onClick={toggleTheme} aria-label="Toggle dark mode">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
      </header>

      <main className={s.column} aria-label="Plan a trip with Fujin AI">
        {empty ? (
          <section className={s.welcome}>
            <figure className={s.art}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={FUJIN_ART} alt="Fūjin, the Japanese wind god, carrying his bag of winds — painting by Ogata Kōrin" width={835} height={1036} />
            </figure>
            <h1 className={s.welcomeTitle}>Where to next?</h1>
            <p className={s.welcomeSub}>Tell me a place, a vibe or a budget. I&apos;ll plan it day by day, with three honest price levels.</p>
            {composer}
            <div className={s.chips}>
              {STARTERS.map((t) => (
                <button key={t} type="button" className={s.chip} onClick={() => send(t)}>
                  {t}
                </button>
              ))}
            </div>
            <p className={s.fineprint}>
              Free to plan. New plans are shared anonymously in the <Link href="/trips">trip library</Link> — you can make yours private.
            </p>
            {dueReview && (
              <Link href={`/trips/${dueReview.id}#review`} className={s.reviewNudge}>
                <b>How was {dueReview.title}?</b>
                <small>Tell the next traveler what worked — takes a minute →</small>
              </Link>
            )}
            <details className={s.why}>
              <summary>Why FujinTrip?</summary>
              <ul className={s.props}>
                {VALUE_PROPS.map((v) => (
                  <li key={v.title}>
                    <span aria-hidden>{v.icon}</span>
                    <div>
                      <b>{v.title}</b>
                      <small>{v.text}</small>
                    </div>
                  </li>
                ))}
              </ul>
            </details>
            <nav className={s.quietLinks} aria-label="More from FujinTrip">
              <Link href="/search">Explore</Link>
              <Link href="/flights">Flights</Link>
              <Link href="/hotels">Stays</Link>
              <Link href="/trips">Trip library</Link>
            </nav>
            <p className={s.artCredit}>
              Art: <i>Wind God (Fūjin)</i> by Ogata Kōrin, c.1700 · public domain · <Link href="/about">about</Link>
            </p>
          </section>
        ) : (
          <div className={s.thread}>
            {messages.map((m, i) => (
              <Fragment key={m.id}>
                {m.role === 'user' ? (
                  <div className={s.userMsg} ref={i === messages.length - 1 ? lastMsgRef : undefined}>
                    {m.content}
                  </div>
                ) : (
                  <div className={s.aiRow} ref={i === messages.length - 1 ? lastMsgRef : undefined}>
                    <span className={s.avatar} aria-hidden>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={FUJIN_ART} alt="" />
                    </span>
                    <div className={s.aiMsg}>
                      {m.content && <RichText text={m.content} />}
                      {m.status && (
                        <div className={s.status}>
                          <span className={s.typing} aria-hidden>
                            <i />
                            <i />
                            <i />
                          </span>{' '}
                          {m.status}
                        </div>
                      )}
                      {m.error && (
                        <ErrorBox
                          message={m.error}
                          kind={m.errorKind}
                          busy={busy}
                          onRetry={m.id !== messages[messages.length - 1]?.id ? undefined : () => {
                            const i = messages.findIndex((x) => x.id === m.id);
                            const asked = i > 0 && messages[i - 1].role === 'user' ? messages[i - 1].content : '';
                            if (asked) send(asked, m.id);
                          }}
                        />
                      )}
                      {m.gate && <SignUpCard />}
                      {m.ready && !trip && <ReadyPlans cards={m.ready} onOpen={openLibraryTrip} />}
                    </div>
                  </div>
                )}
                {offer && m.id === offerAnchor && !trip && <OptionsCard offer={offer} onPick={pick} busy={busy} />}
                {trip && m.id === planAnchor && (
                  <TripView
                    trip={trip}
                    flights={flights}
                    stays={stays}
                    openDay={openDay}
                    setOpenDay={setOpenDay}
                    busy={busy}
                    unlocked={unlocked}
                    affiliates={affiliates}
                    evidence={evidence}
                    save={save}
                    setSave={setSave}
                  />
                )}
              </Fragment>
            ))}
          </div>
        )}
      </main>

      {!empty && (
        <div className={s.dock}>
          <div className={s.dockInner}>
            {trip && !busy && !gated && (
              <div className={s.refiners}>
                {REFINERS.map((t) => (
                  <button key={t} type="button" className={s.chipSm} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            {composer}
            {!unlocked && !gated && userTurns > 0 ? (
              <p className={s.freeLeft}>
                {freeLeft > 0 ? `${freeLeft} free message${freeLeft === 1 ? '' : 's'} left · ` : 'Free messages used · '}
                <a href={signUpHref}>Sign up free for unlimited planning</a>
              </p>
            ) : (
              <p className={s.fineprint}>
                Fujin AI can make mistakes; prices are estimates unless marked live.{' '}
                <span className={s.wideOnly}>
                  New plans are shared anonymously in the <Link href="/trips">trip library</Link> — you can make yours private.
                </span>
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Composer({
  inputRef,
  value,
  onChange,
  onSend,
  onStop,
  busy,
  disabled,
  big,
  placeholder,
}: {
  inputRef: RefObject<HTMLTextAreaElement>;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  disabled: boolean;
  big: boolean;
  placeholder: string;
}) {
  return (
    <form
      className={`${s.composer} ${big ? s.composerBig : ''}`}
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <textarea
        ref={inputRef}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={1}
        placeholder={placeholder}
        aria-label="Message Fujin AI"
        maxLength={2000}
      />
      {busy ? (
        <button type="button" className={s.sendBtn} onClick={onStop} aria-label="Stop">
          ■
        </button>
      ) : (
        <button type="submit" className={s.sendBtn} disabled={!value.trim() || disabled} aria-label="Send">
          ↑
        </button>
      )}
    </form>
  );
}

// Choices Fujin AI offered (offer_options). Kept until a plan is built,
// so the traveler can change their mind without scrolling back.
function OptionsCard({ offer, onPick, busy }: { offer: Offer; onPick: (label: string) => void; busy: boolean }) {
  return (
    <section className={`${s.options} ${s.reveal}`} aria-label={offer.question}>
      <h3>{offer.question}</h3>
      <div className={s.optionGrid}>
        {offer.options.map((o, i) => (
          <button
            key={o.label}
            type="button"
            className={`${s.option} ${offer.picked === o.label ? s.optionOn : ''}`}
            disabled={busy}
            onClick={() => onPick(o.label)}
            aria-pressed={offer.picked === o.label}
          >
            <span className={s.optionNum}>{i + 1}</span>
            <span>
              <b>{o.label}</b>
              <small>{o.detail}</small>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

// A fold-out panel: closed until the traveler opens it.
function Fold({ icon, title, sub, children, open }: { icon: string; title: string; sub?: string; children: ReactNode; open?: boolean }) {
  return (
    <details className={s.fold} open={open}>
      <summary>
        <span className={s.foldIcon} aria-hidden>
          {icon}
        </span>
        <span className={s.foldText}>
          <b>{title}</b>
          {sub && <small>{sub}</small>}
        </span>
        <span className={s.foldChevron} aria-hidden>
          ›
        </span>
      </summary>
      <div className={s.foldBody}>{children}</div>
    </details>
  );
}

function TripView({
  trip,
  flights,
  stays,
  openDay,
  setOpenDay,
  busy,
  unlocked,
  affiliates,
  evidence,
  save,
  setSave,
}: {
  trip: TripPlan;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  openDay: number | null;
  setOpenDay: (d: number | null) => void;
  busy: boolean;
  unlocked: boolean;
  affiliates: AffiliateConfig;
  evidence: Evidence;
  save: SaveInfo;
  setSave: (v: SaveInfo) => void;
}) {
  const photo = useMemo(() => leadPhotoFor(trip.stops[0]?.city ?? trip.title, trip.stops.map((x) => x.city)), [trip]);
  const nights = tripNights(trip);
  const dates =
    trip.startDate && trip.endDate
      ? `${fmtDate(trip.startDate, { month: 'short', day: 'numeric' })} – ${fmtDate(trip.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}`
      : 'Dates flexible';
  const lockedCount = trip.days.filter((d) => isDayLocked(d.day, unlocked)).length;
  const mapTrip = useMemo(
    () => (lockedCount ? { ...trip, days: trip.days.filter((d) => !isDayLocked(d.day, unlocked)) } : trip),
    [trip, lockedCount, unlocked]
  );
  const hasMap = trip.stops.length > 0 || trip.days.some((d) => d.activities.some((a) => a.lat !== null && a.lng !== null));
  const ladder = priceLadder(trip);
  const live = liveSoFar(flights, stays);
  // Google ratings only for the day being looked at (and only if unlocked).
  const ratedDay = openDay !== null && !isDayLocked(openDay, unlocked) ? trip.days.find((d) => d.day === openDay) ?? null : null;
  const ratings = useDayRatings(ratedDay);
  const community = evidence.community?.trips ?? [];
  const reviewed = community.filter((t) => t.reviewCount > 0);
  const hasExperience = community.length > 0 || evidence.tips.some((t) => t.found) || (evidence.videos?.videos.length ?? 0) > 0;

  return (
    <section className={`${s.plan} ${s.reveal}`} aria-label="Your trip">
      {/* 1 — the trip at a glance */}
      <div
        className={s.hero}
        style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(13,16,35,0) 35%,rgba(13,16,35,.78)),url(${photo})` } : undefined}
      >
        {busy && <div className={s.updating}>Updating…</div>}
        <div className={s.heroText}>
          <h2>{trip.title}</h2>
          <div className={s.meta}>
            <span>{dates}</span>
            <span>
              {nights} night{nights === 1 ? '' : 's'}
            </span>
            <span>{travelerLabel(trip)}</span>
            <span className={s.capital}>{trip.pace}</span>
          </div>
        </div>
      </div>
      {trip.summary && <p className={s.summary}>{trip.summary}</p>}

      {/* 2 — prices, ranked */}
      {ladder.some((t) => t.totalUsd !== null) && (
        <div className={`${s.block} ${s.reveal}`}>
          <h3 className={s.blockTitle}>Same trip, three prices</h3>
          <ol className={s.ladder}>
            {ladder.map((t) => (
              <li key={t.name} className={`${s.rung} ${t.pick ? s.rungPick : ''}`}>
                <span className={s.rank}>{t.rank}</span>
                <div className={s.rungMain}>
                  <div className={s.rungHead}>
                    <b>{t.name}</b>
                    {t.pick && <span className={s.pick}>Our pick</span>}
                  </div>
                  {t.note && <small>{t.note}</small>}
                </div>
                <div className={s.rungPrice}>
                  {t.totalUsd === null ? <span className={s.unpriced}>Not priced yet</span> : formatUsd(t.totalUsd)}
                  <small>
                    {t.overCheapestUsd !== null && t.overCheapestUsd > 0
                      ? `+${formatUsd(t.overCheapestUsd)} vs cheapest`
                      : t.perPersonUsd !== null
                        ? `≈ ${formatUsd(t.perPersonUsd)} pp`
                        : 'whole trip'}
                  </small>
                </div>
              </li>
            ))}
          </ol>
          <p className={s.note}>
            Estimates for the whole party and whole trip.
            {live.length > 0 && (
              <>
                {' '}
                <b>Live so far:</b>{' '}
                {live.map((p, i) => (
                  <Fragment key={p.label}>
                    {i > 0 && ' · '}
                    {p.label} from {formatUsd(p.usd)} <span className={s.src}>({p.source}{p.checkedAt ? `, ${checkedLabel(p.checkedAt)}` : ''})</span>
                  </Fragment>
                ))}
              </>
            )}
          </p>
        </div>
      )}

      {/* 3 — the map */}
      {hasMap && (
        <div className={`${s.mapBox} ${s.reveal}`}>
          <PlannerMap trip={mapTrip} focusDay={openDay} />
        </div>
      )}

      {/* 4 — day by day */}
      {trip.days.length > 0 && (
        <div className={`${s.block} ${s.reveal}`}>
          <h3 className={s.blockTitle}>Day by day</h3>
          <div className={s.days}>
            {trip.days.map((d) => (
              <DayCard
                key={d.day}
                day={d}
                locked={isDayLocked(d.day, unlocked)}
                open={openDay === d.day}
                onToggle={() => setOpenDay(openDay === d.day ? null : d.day)}
                ratings={openDay === d.day ? ratings : {}}
              />
            ))}
          </div>
          {lockedCount > 0 && (
            <div className={s.unlockCard}>
              <b>
                Unlock day{lockedCount === 1 ? '' : 's'} {FREE_PLAN_DAYS + 1}
                {lockedCount > 1 ? `–${FREE_PLAN_DAYS + lockedCount}` : ''}, the full map and local tips
              </b>
              <p>Create a free account — no password, just a magic link to your email. Keep chatting with Fujin AI as long as you like.</p>
              <div className={s.unlockBtns}>
                <a className={s.bookBtn} href={signUpHref}>
                  Sign up free
                </a>
                <a className={s.linkBtn} href={signInHref}>
                  I have an account
                </a>
              </div>
            </div>
          )}
          {ratedDay && <DayGuide trip={trip} day={ratedDay} ratings={ratings} />}
        </div>
      )}

      {/* 5 — book it */}
      <div className={`${s.block} ${s.reveal}`}>
        <h3 className={s.blockTitle}>Book it</h3>
        <Bookings trip={trip} flights={flights} stays={stays} affiliates={affiliates} />
      </div>

      {/* 6 — depth, folded away until opened */}
      {lockedCount === 0 && (
        <div className={s.folds}>
          <LocalGuide trip={trip} tips={evidence.tips} />
          {hasExperience && (
            <Fold icon="🧳" title="Traveler experience" sub="Where this plan comes from: past trips, guides, videos">
              <SourcesPanel evidence={evidence} flights={flights} stays={stays} />
              <VideoStrip videos={evidence.videos} />
            </Fold>
          )}
          <Fold
            icon="★"
            title="Reviews"
            sub={reviewed.length ? `${reviewed.reduce((n, t) => n + t.reviewCount, 0)} post-trip reviews of similar trips` : 'Post-trip reviews from FujinTrip travelers'}
          >
            {reviewed.length ? (
              <ul className={s.reviewTrips}>
                {reviewed.map((t) => (
                  <li key={t.id}>
                    <Link href={`/trips/${t.id}#reviews`}>
                      <b>{t.title}</b>
                      <small>
                        ★ {t.avgOverall} from {t.reviewCount} review{t.reviewCount === 1 ? '' : 's'}
                        {t.avgAsPlanned !== null ? ` · went as planned ${t.avgAsPlanned}/5` : ''} →
                      </small>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={s.muted}>
                No FujinTrip traveler has reviewed a trip like this yet. After you travel, you can review yours — it helps the next person. Google ratings
                for each place appear when you open a day.
              </p>
            )}
          </Fold>
          {trip.tips.length > 0 && (
            <Fold icon="💡" title="Good to know" sub={`${trip.tips.length} practical tip${trip.tips.length === 1 ? '' : 's'}`}>
              <ul className={s.tipList}>
                {trip.tips.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </Fold>
          )}
        </div>
      )}

      {!busy && <SaveBar trip={trip} save={save} onSaved={setSave} showPageLink={unlocked} />}
    </section>
  );
}

function DayCard({
  day: d,
  locked,
  open,
  onToggle,
  ratings,
}: {
  day: TripDay;
  locked: boolean;
  open: boolean;
  onToggle: () => void;
  ratings: Record<string, Rating>;
}) {
  const preview = d.activities
    .filter((a) => a.kind !== 'transport' && a.kind !== 'stay')
    .slice(0, 3)
    .map((a) => a.title)
    .join(' · ');
  return (
    <article
      className={`${s.day} ${open ? s.dayOpen : ''} ${locked ? s.locked : ''}`}
      style={{ ['--day' as string]: dayColor(d.day) }}
      aria-hidden={locked || undefined}
    >
      <button type="button" className={s.dayHead} onClick={onToggle} aria-expanded={open} disabled={locked}>
        <span className={s.dayNum}>{d.day}</span>
        <span className={s.dayHeadText}>
          <span className={s.dayKicker}>
            {d.date ? fmtDate(d.date) : `Day ${d.day}`}
            {d.city ? ` · ${d.city}` : ''}
          </span>
          <b>{d.title || d.city}</b>
          {!open && preview && <small>{preview}</small>}
        </span>
        <span className={s.foldChevron} aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <div className={s.dayBody}>
          {d.summary && <p className={s.daySummary}>{d.summary}</p>}
          <ol className={s.timeline}>
            {d.activities.map((a, i) => (
              <li key={i} className={s.act}>
                <div className={s.actTime}>{a.time}</div>
                <div className={s.actIcon} aria-hidden>
                  {KIND_ICON[a.kind]}
                </div>
                <div className={s.actBody}>
                  <div className={s.actTitle}>{a.title}</div>
                  {a.place && (
                    <a className={s.actPlace} href={googleMapsUrl(a.place, d.city)} target="_blank" rel="noopener noreferrer">
                      📍 {a.place}
                    </a>
                  )}
                  {a.description && <p>{a.description}</p>}
                  <div className={s.actChips}>
                    {a.durationMin !== null && (
                      <span>⏱ {a.durationMin >= 60 ? `${Math.round((a.durationMin / 60) * 10) / 10} h` : `${a.durationMin} min`}</span>
                    )}
                    {a.estCostUsd !== null && <span>{a.estCostUsd === 0 ? 'Free' : `~${formatUsd(a.estCostUsd)} pp`}</span>}
                    <RatingChip rating={ratings[`${d.city}|${a.place || a.title}`]} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </article>
  );
}

function Bookings({
  trip,
  flights,
  stays,
  affiliates,
}: {
  trip: TripPlan;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  affiliates: AffiliateConfig;
}) {
  const legs = stopDates(trip);
  const cheapestFlight = flights?.offers.length ? flights.offers.reduce((a, b) => (b.price < a.price ? b : a)) : null;
  const tours = tourRadarLinksFor([...trip.stops.map((st) => st.city), ...trip.stops.map((st) => st.country)]);
  // Ground legs between consecutive stops; the plan's own transport
  // activity for that day, if any, says how the AI planned the hop.
  const hops = trip.stops.slice(1).map((st, i) => {
    const from = trip.stops[i].city;
    const move = trip.days
      .filter((d) => d.city === st.city || d.city === from)
      .flatMap((d) => d.activities)
      .find((a) => a.kind === 'transport' && `${a.title} ${a.description}`.toLowerCase().includes(st.city.toLowerCase()));
    return { from, to: st.city, how: move ? move.title : '' };
  });
  const omioLink = slotLink('omio', affiliates.slots ?? {});
  return (
    <div className={s.bookList}>
      <Fold
        icon="✈️"
        title="Flights"
        sub={
          cheapestFlight
            ? `from ${cheapestFlight.currency === 'USD' ? formatUsd(cheapestFlight.price) : `${cheapestFlight.price.toLocaleString()} ${cheapestFlight.currency}`} · ${flights!.live ? 'live' : 'test data'}`
            : flights
              ? 'No live fares — compare on Google Flights'
              : 'Tell Fujin where you fly from'
        }
        open={!!cheapestFlight}
      >
        {flights ? (
          <>
            <p className={s.bookMeta}>
              {flights.from} → {flights.to} · {fmtDate(flights.departDate)}
              {flights.returnDate ? ` – ${fmtDate(flights.returnDate)}` : ' · one way'} · {flights.adults} traveler{flights.adults === 1 ? '' : 's'}
            </p>
            {flights.offers.length ? (
              <>
                <span className={flights.live ? s.liveTag : s.testTag}>{flights.source}</span>
                {flights.checkedAt && <small className={s.checked}> {checkedLabel(flights.checkedAt)} · cheapest first</small>}
                <ul className={s.offerList}>
                  {[...flights.offers]
                    .sort((a, b) => a.price - b.price)
                    .map((o, i) => (
                      <li key={i}>
                        <div>
                          <b>{o.airline}</b>
                          <small>
                            {o.departTime && o.arriveTime ? `${o.departTime} → ${o.arriveTime} · ` : ''}
                            {o.duration ? `${o.duration} · ` : ''}
                            {o.stops === 0 ? 'Nonstop' : `${o.stops} stop${o.stops > 1 ? 's' : ''}`}
                          </small>
                        </div>
                        <div className={s.offerPrice}>
                          {o.currency === 'USD' ? formatUsd(o.price) : `${o.price.toLocaleString()} ${o.currency}`}
                          <small>total</small>
                          {o.bookUrl ? (
                            <a className={s.offerLink} href={o.bookUrl} target="_blank" rel="noopener noreferrer sponsored">
                              Book on LetsFG ↗
                            </a>
                          ) : (
                            <span className={s.offerNone}>No direct link — compare below</span>
                          )}
                        </div>
                      </li>
                    ))}
                </ul>
              </>
            ) : (
              <p className={s.muted}>No live fares for this search ({flights.reason ?? 'unavailable'}). Compare on Google Flights instead.</p>
            )}
            {flights.offers.some((o) => o.bookUrl) && <p className={s.fineprint}>{commissionDisclosure('letsfg')}</p>}
            <a className={flights.offers.some((o) => o.bookUrl) ? s.linkBtn : s.bookBtn} href={flights.bookUrl} target="_blank" rel="noopener noreferrer">
              Compare on Google Flights ↗
            </a>
          </>
        ) : (
          <p className={s.muted}>
            Booking unavailable until I know where you&apos;re flying from{trip.startDate ? '' : ' and your dates'} — say e.g. &ldquo;check flights from
            Chicago&rdquo; and I&apos;ll fetch live fares.
          </p>
        )}
      </Fold>

      {(legs.length ? legs : trip.stops.map((st) => ({ city: st.city, checkin: '', checkout: '' }))).map((leg) => {
        const r = stays[leg.city];
        const stop = trip.stops.find((st) => st.city === leg.city);
        const expediaHref =
          r?.expediaUrl ??
          (leg.checkin ? expediaSearchUrl({ city: leg.city, checkin: leg.checkin, checkout: leg.checkout }, affiliates) : 'https://www.expedia.com/');
        const url =
          r?.bookUrl ??
          (leg.checkin
            ? bookingSearchUrl({ city: leg.city, checkin: leg.checkin, checkout: leg.checkout, adults: trip.adults }, affiliates)
            : `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(leg.city)}${affiliates.bookingAid ? `&aid=${encodeURIComponent(affiliates.bookingAid)}` : ''}`);
        const cheapest = r?.stays.length ? r.stays.reduce((a, b) => (b.total < a.total ? b : a)) : null;
        return (
          <Fold
            key={leg.city}
            icon="🛏️"
            title={`Stay in ${leg.city}`}
            sub={
              cheapest
                ? `from ${formatUsd(cheapest.total)} total · ${r!.live ? 'live' : 'test rates'}`
                : `${leg.checkin ? `${fmtDate(leg.checkin)} – ${fmtDate(leg.checkout)}` : 'Dates to be decided'}${stop?.stayArea ? ` · ${stop.stayArea}` : ''}`
            }
            open={!!cheapest}
          >
            <p className={s.bookMeta}>
              {leg.checkin ? `${fmtDate(leg.checkin)} – ${fmtDate(leg.checkout)}` : 'Dates to be decided'}
              {stop?.stayArea ? ` · Best area: ${stop.stayArea}` : ''}
            </p>
            {r?.stays.length ? (
              <>
                <span className={r.live ? s.liveTag : s.testTag}>{r.source}</span>
                {r.checkedAt && <small className={s.checked}> {checkedLabel(r.checkedAt)} · cheapest first</small>}
                <ul className={s.offerList}>
                  {r.stays.map((h, i) => (
                    <li key={i}>
                      <div>
                        <b>{h.name}</b>
                        <small>
                          {h.stars ? `${'★'.repeat(Math.round(h.stars))} · ` : ''}
                          {h.rating ? `${h.rating.toFixed(1)}/10${h.reviewCount ? ` (${h.reviewCount.toLocaleString()})` : ''} · ` : ''}
                          {h.refundable === true ? 'Free cancellation' : h.refundable === false ? 'Non-refundable' : ''}
                        </small>
                      </div>
                      <div className={s.offerPrice}>
                        {formatUsd(h.total)}
                        <small>{formatUsd(h.nightly)}/night</small>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : r ? (
              <p className={s.muted}>No live rates ({r.reason ?? 'unavailable'}).</p>
            ) : null}
            <div className={s.unlockBtns}>
              <a className={s.bookBtn} href={url} target="_blank" rel="noopener noreferrer sponsored">
                See stays on Booking.com ↗
              </a>
              <a className={s.bookBtn} href={expediaHref} target="_blank" rel="noopener noreferrer sponsored">
                See stays on Expedia ↗
              </a>
            </div>
            <p className={s.fineprint}>
              Compare the same dates on both — their prices are live on their own sites. {commissionDisclosure('booking', affiliates)}{' '}
              {commissionDisclosure('expedia', affiliates)}
            </p>
            <h4 className={s.bookSub}>🎟️ Things to do in {leg.city}</h4>
            <div className={s.unlockBtns}>
              <a className={s.linkBtn} href={viatorSearchUrl(leg.city)} target="_blank" rel="noopener noreferrer sponsored">
                Tours & tickets on Viator ↗
              </a>
              <a className={s.linkBtn} href={getyourguideUrl(leg.city, affiliates)} target="_blank" rel="noopener noreferrer sponsored">
                {bookLinkLabel('getyourguide')}
              </a>
              <a className={s.linkBtn} href={klookUrl(affiliates)} target="_blank" rel="noopener noreferrer sponsored">
                {bookLinkLabel('klook')}
              </a>
            </div>
            <p className={s.fineprint}>{commissionDisclosure('viator', affiliates)}</p>
          </Fold>
        );
      })}
      {hops.length > 0 && (
        <Fold
          icon="🚆"
          title="Between cities"
          sub={`${hops.map((h) => `${h.from} → ${h.to}`).join(' · ')}${omioLink ? ' · trains & buses on Omio' : ''}`}
        >
          <ul className={s.offerList}>
            {hops.map((h) => (
              <li key={`${h.from}-${h.to}`}>
                <div>
                  <b>
                    {h.from} → {h.to}
                  </b>
                  <small>{h.how ? `In your plan: ${h.how}` : 'Train or bus — times and fares are on the operator’s site'}</small>
                </div>
              </li>
            ))}
          </ul>
          {omioLink ? (
            <>
              <a className={s.linkBtn} href={omioLink} target="_blank" rel="noopener noreferrer sponsored">
                Trains & buses on Omio ↗
              </a>
              <p className={s.fineprint}>Enter your route and date on Omio — prices are live there. {commissionDisclosure('omio', affiliates)}</p>
            </>
          ) : (
            <p className={s.muted}>Booking between cities isn&apos;t connected yet — check the national railway or bus operator for times and fares.</p>
          )}
        </Fold>
      )}
      {tours.length ? (
        <Fold icon="🧭" title="Multi-day tours" sub={`${tours.length} on TourRadar`}>
          <div className={s.unlockBtns}>
            {tours.map((t) => (
              <a key={t.url} className={s.linkBtn} href={t.url} target="_blank" rel="noopener noreferrer sponsored">
                {t.title}
                {t.days ? ` · ${t.days} days` : ''} on TourRadar ↗
              </a>
            ))}
          </div>
          <p className={s.fineprint}>{`You book and pay on TourRadar. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.`}</p>
        </Fold>
      ) : null}
      {trip.stops[0] ? (
        <Fold icon="🚕" title="Airport transfer" sub={`Pre-book a ride from the airport in ${trip.stops[0].city}`}>
          <p className={s.bookMeta}>The driver waits with a name sign.</p>
          <a className={s.linkBtn} href={travelpayoutsUrl('welcomepickups', affiliates)} target="_blank" rel="noopener noreferrer sponsored">
            {bookLinkLabel('welcomepickups', trip.stops[0].city)}
          </a>
          <p className={s.fineprint}>{commissionDisclosure('welcomepickups', affiliates)}</p>
        </Fold>
      ) : null}
      {tripInvolvesDriving(trip) ? (
        <Fold icon="🚗" title="Rental car" sub="Your plan includes driving">
          <p className={s.bookMeta}>Enter pickup in {trip.stops[0]?.city ?? 'your first stop'} and your dates on DiscoverCars.</p>
          <a className={s.linkBtn} href={discovercarsUrl(affiliates)} target="_blank" rel="noopener noreferrer sponsored">
            {bookLinkLabel('discovercars')}
          </a>
          <p className={s.fineprint}>{commissionDisclosure('discovercars', affiliates)}</p>
        </Fold>
      ) : null}
      <p className={s.note}>FujinTrip doesn&apos;t take payment — you book directly with the airline, hotel or booking site. We may earn a commission on some links.</p>
    </div>
  );
}

function SignUpCard() {
  return (
    <div className={s.gateCard}>
      <b>You&apos;ve used your {FREE_MESSAGES} free messages ✨</b>
      <p>Create a free account to keep planning, unlock the full day-by-day plan and save your trip. No password — we email you a magic link.</p>
      <div className={s.unlockBtns}>
        <a className={s.bookBtn} href={signUpHref}>
          Sign up free
        </a>
        <a className={s.linkBtn} href={signInHref}>
          Sign in
        </a>
      </div>
    </div>
  );
}
