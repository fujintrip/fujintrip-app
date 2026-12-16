'use client';
// Fujin AI planner — chat on the left, the live trip on the right
// (Dec 11, 2026 rebuild). The AI writes the trip through tools; this
// page streams its reply, renders the plan, map and live prices, and
// keeps the conversation in this browser (localStorage).
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  sanitizeTrip,
  formatUsd,
  googleMapsUrl,
  stopDates,
  travelerLabel,
  tripNights,
  type ActivityKind,
  type TripPlan,
} from '../../lib/tripPlan';
import type { CommunityResult, FlightsResult, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import { EMPTY_EVIDENCE, LocalGuide, RatingChip, ReadyPlans, SaveBar, SourcesPanel, VideoStrip, useDayRatings, type Evidence, type SaveInfo } from './TripExtras';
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
import { DayGuide } from './DayGuide';
import { checkedLabel } from '../../lib/checkedLabel';
import { FREE_PLAN_DAYS, isDayLocked } from '../../lib/plannerGate';
import { CLERK_SIGN_IN_URL, CLERK_SIGN_UP_URL } from '../../lib/auth';
import { useAccount } from '../AccountGate';
import { GLOBAL_DESTINATIONS, leadPhotoFor } from '../../lib/data';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

const PlannerMap = dynamic(() => import('./PlannerMap'), {
  ssr: false,
  loading: () => <div className={s.mapLoading}>Loading map…</div>,
});

type Msg = { id: string; role: 'user' | 'assistant'; content: string; status?: string; error?: string; gate?: boolean; ready?: LibraryCard[] };
type Saved = {
  v: 1;
  messages: Msg[];
  trip: TripPlan | null;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  evidence?: Evidence;
  save?: SaveInfo;
};
type DueReview = { id: string; title: string };
const NEW_SAVE: SaveInfo = { id: null, visibility: 'private', forkedFrom: null };

const STORE_KEY = 'fujin-planner-v1';
// Mirrors PLANNER_FREE_MESSAGES' default; the server is the real gate.
const FREE_MESSAGES = 2;
const signUpHref = `${CLERK_SIGN_UP_URL}?redirect_url=${encodeURIComponent('/')}`;
const signInHref = `${CLERK_SIGN_IN_URL}?redirect_url=${encodeURIComponent('/')}`;

// FujinTrip's strongest selling points, shown on the welcome screen.
const VALUE_PROPS = [
  { icon: '💰', title: 'One trip, three prices', text: 'Cheapest, Best value and Premium side by side — you see exactly what more money buys.' },
  { icon: '✈️', title: 'Real prices, clearly labeled', text: 'Live fares and hotel rates where we have them. Estimates are marked — never dressed up.' },
  { icon: '🧳', title: 'Built on real trips', text: 'Learns from travelers who went — their post-trip reviews, plus travel guides and recent videos. Every source shown.' },
  { icon: '🤝', title: 'Book direct, no FujinTrip fees', text: 'You book with the airline, hotel or site you trust. Planning is free.' },
];
const uid = () => Math.random().toString(36).slice(2, 10);

const STARTERS = [
  '5 days in Lisbon on a budget',
  '10 days in Japan for cherry blossom season',
  'Romantic long weekend in Paris',
  'Inspire me: warm beach in February',
  'Family trip to Costa Rica with 2 kids',
];
const REFINERS = [
  'Make it more relaxed',
  'Add a day trip',
  'Find cheaper hotels',
  'Check flights from New York',
  'More local food spots',
];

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
  const [mobileView, setMobileView] = useState<'chat' | 'trip'>('chat');
  const [tab, setTab] = useState<'plan' | 'map' | 'book'>('plan');
  const [focusDay, setFocusDay] = useState<number | null>(null);
  const [tripPulse, setTripPulse] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [affiliates, setAffiliates] = useState<AffiliateConfig>({});
  const [evidence, setEvidence] = useState<Evidence>(EMPTY_EVIDENCE);
  const [save, setSave] = useState<SaveInfo>(NEW_SAVE);
  const [dueReview, setDueReview] = useState<DueReview | null>(null);
  const account = useAccount();
  // The gate only applies once sign-up exists (Clerk configured).
  const unlocked = !account.configured || account.signedIn;
  const loaded = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const chatEnd = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Open a trip from the library (or the traveler's own) in the planner —
  // instant, no AI tokens spent.
  const openLibraryTrip = useCallback((id: string) => {
    abortRef.current?.abort();
      fetch(`/api/trips/${id}/reuse`, { method: 'POST' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { plan?: unknown; rootId?: string | null; ownId?: string; visibility?: 'private' | 'public' } | null) => {
          const plan = j?.plan ? sanitizeTrip(j.plan) : null;
          if (!plan) return;
          setTrip(plan);
          setFlights(null);
          setStays({});
          setEvidence(EMPTY_EVIDENCE);
          setFocusDay(null);
          setTab('plan');
          setMobileView('trip');
          if (j?.ownId) {
            setSave({ id: j.ownId, visibility: j.visibility ?? 'private', forkedFrom: j.rootId ?? null });
            setMessages([{ id: uid(), role: 'assistant', content: `Your saved trip **${plan.title}** is open. What would you like to change?` }]);
            return;
          }
          setSave({ id: null, visibility: 'private', forkedFrom: j?.rootId ?? id });
          setMessages([
            {
              id: uid(),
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
  }, []);

  useEffect(() => {
    if (!loaded.current || busy) return;
    const saved: Saved = { v: 1, messages, trip, flights, stays, evidence, save };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: the session still works */
    }
  }, [messages, trip, flights, stays, evidence, save, busy]);

  useEffect(() => {
    chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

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
    async (textIn?: string) => {
      const text = (textIn ?? input).trim();
      if (!text || busy) return;
      setInput('');
      const userMsg: Msg = { id: uid(), role: 'user', content: text };
      const history = [...messages.filter((m) => m.content && !m.error), userMsg].map((m) => ({ role: m.role, content: m.content }));
      const aiId = uid();
      setMessages((list) => [...list, userMsg, { id: aiId, role: 'assistant', content: '', status: 'Thinking…' }]);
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
                setTripPulse(true);
                setTimeout(() => setTripPulse(false), 1400);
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
                patchLast((m) => ({ ...m, error: String(ev.message ?? 'Something went wrong.'), status: undefined }));
                break;
              case 'gate':
                patchLast((m) => ({ ...m, gate: true, status: undefined }));
                break;
            }
          }
        }
      } catch (e) {
        if (!(e instanceof DOMException && e.name === 'AbortError')) {
          patchLast((m) => ({ ...m, error: 'Could not reach Fujin AI. Check your connection and try again.', status: undefined }));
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
    setFocusDay(null);
    setTab('plan');
    setMobileView('chat');
  };

  const empty = messages.length === 0;
  const userTurns = messages.filter((m) => m.role === 'user').length;
  const freeLeft = Math.max(0, FREE_MESSAGES - userTurns);
  const gated = !unlocked && messages.some((m) => m.gate);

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
          <Link href="/search">Explore</Link>
          <Link href="/flights">Flights</Link>
          <Link href="/hotels">Stays</Link>
          <Link href="/trips">Trip library</Link>
          <Link href="/trips?tab=mine">My trips</Link>
        </nav>
        <div className={s.headerActions}>
          <button type="button" className={s.ghostBtn} onClick={reset}>
            + New trip
          </button>
          <button type="button" className={s.iconBtn} onClick={toggleTheme} aria-label="Toggle dark mode">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
        </div>
      </header>

      <div className={s.mobileSwitch} role="tablist">
        <button type="button" role="tab" aria-selected={mobileView === 'chat'} className={mobileView === 'chat' ? s.on : ''} onClick={() => setMobileView('chat')}>
          Chat
        </button>
        <button type="button" role="tab" aria-selected={mobileView === 'trip'} className={mobileView === 'trip' ? s.on : ''} onClick={() => setMobileView('trip')}>
          Your trip {trip && <span className={s.dot} />}
        </button>
      </div>

      <main className={s.main}>
        {/* ---------------- chat ---------------- */}
        <section className={`${s.chat} ${mobileView === 'chat' ? s.showMobile : s.hideMobile}`} aria-label="Chat with Fujin AI">
          <div className={s.chatScroll}>
            {empty ? (
              <div className={s.welcome}>
                <div className={s.avatarLg}>風</div>
                <h1 className={s.welcomeTitle}>Where to next?</h1>
                <p className={s.kicker}>One trip. Three prices. You choose.</p>
                <p className={s.welcomeSub}>
                  Tell me where you dream of going — or just a vibe. I&apos;ll build a day-by-day plan with a map and live prices in seconds,
                  then refine it with you.
                </p>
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
                {dueReview && (
                  <Link href={`/trips/${dueReview.id}#review`} className={s.reviewNudge}>
                    <b>How was {dueReview.title}?</b>
                    <small>Tell the next traveler what worked — takes a minute →</small>
                  </Link>
                )}
                <div className={s.chips}>
                  {STARTERS.map((t) => (
                    <button key={t} type="button" className={s.chip} onClick={() => send(t)}>
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className={s.thread}>
                {messages.map((m) =>
                  m.role === 'user' ? (
                    <div key={m.id} className={s.userMsg}>
                      {m.content}
                    </div>
                  ) : (
                    <div key={m.id} className={s.aiRow}>
                      <div className={s.avatar}>風</div>
                      <div className={s.aiMsg}>
                        {m.content && <RichText text={m.content} />}
                        {m.status && (
                          <div className={s.status}>
                            <span className={s.spinner} /> {m.status}
                          </div>
                        )}
                        {m.error && <div className={s.errorBox}>{m.error}</div>}
                        {m.gate && <SignUpCard />}
                        {m.ready && !trip && <ReadyPlans cards={m.ready} onOpen={openLibraryTrip} />}
                      </div>
                    </div>
                  )
                )}
                {trip && !busy && (
                  <button type="button" className={`${s.viewTripBtn} ${s.onlyMobile}`} onClick={() => setMobileView('trip')}>
                    View your trip →
                  </button>
                )}
                <div ref={chatEnd} />
              </div>
            )}
          </div>

          <div className={s.composerWrap}>
            {trip && !busy && !gated && (
              <div className={s.refiners}>
                {REFINERS.map((t) => (
                  <button key={t} type="button" className={s.chipSm} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            <form
              className={s.composer}
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <textarea
                ref={inputRef}
                disabled={gated}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={1}
                placeholder={trip ? 'Ask for changes — "swap day 2 and 3", "cheaper hotels"…' : 'e.g. 7 days in Italy in May, food and history, from Chicago'}
                aria-label="Message Fujin AI"
                maxLength={2000}
              />
              {busy ? (
                <button type="button" className={s.sendBtn} onClick={stop} aria-label="Stop">
                  ■
                </button>
              ) : (
                <button type="submit" className={s.sendBtn} disabled={!input.trim()} aria-label="Send">
                  ↑
                </button>
              )}
            </form>
            {!unlocked && !gated && userTurns > 0 && (
              <p className={s.freeLeft}>
                {freeLeft > 0 ? `${freeLeft} free message${freeLeft === 1 ? '' : 's'} left · ` : 'Free messages used · '}
                <a href={signUpHref}>Sign up free for unlimited planning</a>
              </p>
            )}
            <p className={s.fineprint}>
              Fujin AI can make mistakes; prices are estimates unless marked live. New plans are shared anonymously in the{' '}
              <Link href="/trips">trip library</Link> — you can make yours private.
            </p>
          </div>
        </section>

        {/* ---------------- trip ---------------- */}
        <section className={`${s.tripPane} ${mobileView === 'trip' ? s.showMobile : s.hideMobile} ${tripPulse ? s.pulse : ''}`} aria-label="Your trip">
          {trip ? (
            <TripView
              trip={trip}
              flights={flights}
              stays={stays}
              tab={tab}
              setTab={setTab}
              focusDay={focusDay}
              setFocusDay={setFocusDay}
              busy={busy}
              unlocked={unlocked}
              affiliates={affiliates}
              evidence={evidence}
              save={save}
              setSave={setSave}
            />
          ) : (
            <Inspiration onPick={(t) => send(t)} busy={busy} />
          )}
        </section>
      </main>
    </div>
  );
}

function Inspiration({ onPick, busy }: { onPick: (text: string) => void; busy: boolean }) {
  return (
    <div className={s.inspo}>
      <div className={s.inspoHead}>
        <h2>{busy ? 'Your trip is on its way…' : 'Need ideas?'}</h2>
        <p>{busy ? 'The plan, map and prices will appear here.' : 'Tap a destination and Fujin AI will sketch a trip you can shape.'}</p>
      </div>
      <div className={s.inspoGrid}>
        {GLOBAL_DESTINATIONS.slice(0, 8).map((d) => (
          <button
            key={d.name}
            type="button"
            className={s.inspoCard}
            disabled={busy}
            onClick={() => onPick(`Plan a trip to ${d.name}${d.country && d.country !== 'Multiple islands' ? `, ${d.country}` : ''}`)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={d.image} alt="" loading="lazy" />
            <span className={s.inspoText}>
              <b>{d.name}</b>
              <small>{d.blurb}</small>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function TripView({
  trip,
  flights,
  stays,
  tab,
  setTab,
  focusDay,
  setFocusDay,
  busy,
  unlocked,
  affiliates,
  evidence,
  save,
  setSave,
}: {
  unlocked: boolean;
  affiliates: AffiliateConfig;
  evidence: Evidence;
  save: SaveInfo;
  setSave: (v: SaveInfo) => void;
  trip: TripPlan;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  tab: 'plan' | 'map' | 'book';
  setTab: (t: 'plan' | 'map' | 'book') => void;
  focusDay: number | null;
  setFocusDay: (d: number | null) => void;
  busy: boolean;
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
  const liveCount = (flights?.offers.length ? 1 : 0) + Object.values(stays).filter((r) => r.stays.length).length;
  // Google ratings only for the day being looked at (and only if unlocked).
  const ratedDay = focusDay !== null && !isDayLocked(focusDay, unlocked) ? trip.days.find((d) => d.day === focusDay) ?? null : null;
  const ratings = useDayRatings(ratedDay);

  return (
    <div className={s.tripWrap}>
      <div className={s.tripCol}>
        <div className={s.hero} style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(13,16,35,.05) 30%,rgba(13,16,35,.75)),url(${photo})` } : undefined}>
          <div className={s.heroText}>
            <h2>{trip.title}</h2>
            <div className={s.meta}>
              <span>📅 {dates}</span>
              <span>🌙 {nights} night{nights === 1 ? '' : 's'}</span>
              <span>👥 {travelerLabel(trip)}</span>
              <span className={s.capital}>💰 {trip.budget === 'mid' ? 'Mid-range' : trip.budget}</span>
              <span className={s.capital}>🚶 {trip.pace}</span>
            </div>
          </div>
          {busy && <div className={s.updating}>Updating…</div>}
        </div>

        {!busy && <SaveBar trip={trip} save={save} onSaved={setSave} showPageLink={unlocked} />}

        <div className={s.tabs} role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'plan'} className={tab === 'plan' ? s.tabOn : ''} onClick={() => setTab('plan')}>
            Itinerary
          </button>
          <button type="button" role="tab" aria-selected={tab === 'map'} className={`${tab === 'map' ? s.tabOn : ''} ${s.mapTab}`} onClick={() => setTab('map')}>
            Map
          </button>
          <button type="button" role="tab" aria-selected={tab === 'book'} className={tab === 'book' ? s.tabOn : ''} onClick={() => setTab('book')}>
            Prices & booking {liveCount > 0 && <span className={s.badge}>{liveCount}</span>}
          </button>
        </div>

        {tab === 'map' && (
          <div className={s.mapInline}>
            <PlannerMap trip={mapTrip} focusDay={focusDay} />
          </div>
        )}

        {tab === 'plan' && (
          <div className={s.planBody}>
            {trip.summary && <p className={s.summary}>{trip.summary}</p>}

            <SourcesPanel evidence={evidence} flights={flights} stays={stays} />

            <h3 className={s.sectionTitle}>Same trip, three ways to pay</h3>
            <div className={s.tiers}>
              {trip.tiers.map((t) => (
                <div key={t.name} className={`${s.tier} ${t.name === 'Best value' ? s.tierBest : ''}`}>
                  <div className={s.tierName}>
                    {t.name}
                    {t.name === 'Best value' && <span className={s.pick}>Our pick</span>}
                  </div>
                  <div className={s.tierPrice}>{formatUsd(t.totalUsd)}</div>
                  <div className={s.tierSub}>
                    {t.totalUsd !== null && trip.adults + trip.children > 1
                      ? `≈ ${formatUsd(Math.round(t.totalUsd / (trip.adults + trip.children)))} per person · `
                      : ''}
                    estimate
                  </div>
                  {t.note && <div className={s.tierNote}>{t.note}</div>}
                </div>
              ))}
            </div>

            {trip.stops.length > 0 && (
              <div className={s.route}>
                {trip.origin && (
                  <div className={s.routeStop}>
                    <span className={s.routeDot} />
                    <div>
                      <b>{trip.origin}</b>
                      <small>Departure</small>
                    </div>
                  </div>
                )}
                {trip.stops.map((st) => (
                  <div key={st.city} className={s.routeStop}>
                    <span className={`${s.routeDot} ${s.routeDotFill}`} />
                    <div>
                      <b>
                        {st.city}
                        {st.country ? `, ${st.country}` : ''}
                      </b>
                      <small>
                        {st.nights} night{st.nights === 1 ? '' : 's'}
                        {st.stayArea ? ` · Stay: ${st.stayArea}` : ''}
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className={s.dayFilter}>
              <button type="button" className={focusDay === null ? s.dayOn : ''} onClick={() => setFocusDay(null)}>
                All days
              </button>
              {trip.days.map((d) => (
                <button
                  key={d.day}
                  type="button"
                  className={focusDay === d.day ? s.dayOn : ''}
                  onClick={() => setFocusDay(focusDay === d.day ? null : d.day)}
                  style={{ ['--day' as string]: dayColor(d.day) }}
                >
                  Day {d.day}
                </button>
              ))}
            </div>

            {trip.days
              .filter((d) => focusDay === null || d.day === focusDay)
              .map((d) => (
                <article
                  key={d.day}
                  className={`${s.day} ${isDayLocked(d.day, unlocked) ? s.locked : ''}`}
                  style={{ ['--day' as string]: dayColor(d.day) }}
                  aria-hidden={isDayLocked(d.day, unlocked) || undefined}
                >
                  <header className={s.dayHead}>
                    <span className={s.dayNum}>{d.day}</span>
                    <div>
                      <div className={s.dayKicker}>
                        Day {d.day}
                        {d.date ? ` · ${fmtDate(d.date)}` : ''}
                        {d.city ? ` · ${d.city}` : ''}
                      </div>
                      <h3>{d.title || d.city}</h3>
                    </div>
                  </header>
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
                            {ratedDay?.day === d.day && <RatingChip rating={ratings[`${d.city}|${a.place || a.title}`]} />}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ol>
                </article>
              ))}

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
            {lockedCount === 0 && <LocalGuide trip={trip} tips={evidence.tips} />}
            {lockedCount === 0 && <VideoStrip videos={evidence.videos} />}

            {focusDay === null && lockedCount === 0 && trip.days.length > 0 && (
              <p className={s.fineprint}>Tap a day for its guide: morning, afternoon and evening, with hours, ratings, weather and events.</p>
            )}

            {trip.tips.length > 0 && lockedCount === 0 && (
              <div className={s.tips}>
                <h3>Good to know</h3>
                <ul>
                  {trip.tips.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === 'book' && <Bookings trip={trip} flights={flights} stays={stays} affiliates={affiliates} />}
      </div>

      <aside className={s.mapSide} aria-label="Trip map">
        <PlannerMap trip={mapTrip} focusDay={focusDay} />
      </aside>
    </div>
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
  return (
    <div className={s.planBody}>
      <section className={s.bookCard}>
        <h3>✈️ Flights</h3>
        {flights ? (
          <>
            <p className={s.bookMeta}>
              {flights.from} → {flights.to} · {fmtDate(flights.departDate)}
              {flights.returnDate ? ` – ${fmtDate(flights.returnDate)}` : ' · one way'} · {flights.adults} traveler{flights.adults === 1 ? '' : 's'}
            </p>
            {flights.offers.length ? (
              <>
                <span className={flights.live ? s.liveTag : s.testTag}>{flights.source}</span>
                {flights.checkedAt && <small className={s.checked}> {checkedLabel(flights.checkedAt)}</small>}
                <ul className={s.offerList}>
                  {flights.offers.map((o, i) => (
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
                        {o.bookUrl && (
                          <a className={s.offerLink} href={o.bookUrl} target="_blank" rel="noopener noreferrer sponsored">
                            Book on LetsFG ↗
                          </a>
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
            Tell Fujin AI where you&apos;re flying from{trip.startDate ? '' : ' and your dates'} — e.g. &ldquo;check flights from Chicago&rdquo; — to see live fares.
          </p>
        )}
      </section>

      {(legs.length ? legs : trip.stops.map((st) => ({ city: st.city, checkin: '', checkout: '' }))).map((leg) => {
        const r = stays[leg.city];
        const stop = trip.stops.find((st) => st.city === leg.city);
        const expediaHref =
          r?.expediaUrl ??
          (leg.checkin
            ? expediaSearchUrl({ city: leg.city, checkin: leg.checkin, checkout: leg.checkout }, affiliates)
            : 'https://www.expedia.com/');
        const url =
          r?.bookUrl ??
          (leg.checkin
            ? bookingSearchUrl({ city: leg.city, checkin: leg.checkin, checkout: leg.checkout, adults: trip.adults }, affiliates)
            : `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(leg.city)}${affiliates.bookingAid ? `&aid=${encodeURIComponent(affiliates.bookingAid)}` : ''}`);
        return (
          <section key={leg.city} className={s.bookCard}>
            <h3>🛏️ Stay in {leg.city}</h3>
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
          </section>
        );
      })}
      {(() => {
        const tours = tourRadarLinksFor([...trip.stops.map((st) => st.city), ...trip.stops.map((st) => st.country)]);
        return tours.length ? (
          <section className={s.bookCard}>
            <h3>🧭 Multi-day tours</h3>
            <div className={s.unlockBtns}>
              {tours.map((t) => (
                <a key={t.url} className={s.linkBtn} href={t.url} target="_blank" rel="noopener noreferrer sponsored">
                  {t.title}
                  {t.days ? ` · ${t.days} days` : ''} on TourRadar ↗
                </a>
              ))}
            </div>
            <p className={s.fineprint}>{`You book and pay on TourRadar. FujinTrip may earn a commission if you book through this link — it costs you nothing extra.`}</p>
          </section>
        ) : null;
      })()}
      {trip.stops[0] ? (
        <section className={s.bookCard}>
          <h3>🚕 Airport transfer</h3>
          <p className={s.bookMeta}>Pre-book a taxi from the airport in {trip.stops[0].city} — the driver waits with a name sign.</p>
          <a className={s.linkBtn} href={travelpayoutsUrl('welcomepickups', affiliates)} target="_blank" rel="noopener noreferrer sponsored">
            {bookLinkLabel('welcomepickups', trip.stops[0].city)}
          </a>
          <p className={s.fineprint}>{commissionDisclosure('welcomepickups', affiliates)}</p>
        </section>
      ) : null}
      {tripInvolvesDriving(trip) ? (
        <section className={s.bookCard}>
          <h3>🚗 Rental car</h3>
          <p className={s.bookMeta}>Your plan includes driving. Enter pickup in {trip.stops[0]?.city ?? 'your first stop'} and your dates on DiscoverCars.</p>
          <a className={s.linkBtn} href={discovercarsUrl(affiliates)} target="_blank" rel="noopener noreferrer sponsored">
            {bookLinkLabel('discovercars')}
          </a>
          <p className={s.fineprint}>{commissionDisclosure('discovercars', affiliates)}</p>
        </section>
      ) : null}
      <p className={s.fineprint}>FujinTrip doesn&apos;t take payment — you book directly with the airline, hotel or booking site. We may earn a commission on some links.</p>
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
