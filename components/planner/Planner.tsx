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
  staleLiveChoices,
  formatUsd,
  googleMapsUrl,
  travelerLabel,
  tripNights,
  type ActivityKind,
  type ChosenItem,
  type TripDay,
  type TripPlan,
} from '../../lib/tripPlan';
import type { ActivitiesResult, CommunityResult, FlightsResult, OfferedOptions, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import { EMPTY_EVIDENCE, LocalGuide, RatingChip, ReadyPlans, SaveBar, SourcesPanel, VideoStrip, useDayRatings, type Evidence, type Rating, type SaveInfo } from './TripExtras';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { DayGuide } from './DayGuide';
import { BookIt, EatLikeALocal } from './BookAndEat';
import { ChoiceCards, ChoicesBar, FLOW_STEPS, type Offer, type ResolvedOption } from './ChoiceFlow';
import { chosenBookLink } from '../../lib/planBookings';
import { nextStep } from '../../lib/offerGuard';
import { checkedLabel } from '../../lib/checkedLabel';
import { liveSoFar, priceLadder } from '../../lib/priceLadder';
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
type Saved = {
  v: 1;
  messages: Msg[];
  trip: TripPlan | null;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  activities?: Record<string, ActivitiesResult>;
  evidence?: Evidence;
  save?: SaveInfo;
  offer?: Offer | null;
  tripAt?: string | null;
  choices?: ChosenItem[];
  history?: Record<string, Offer>;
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
const NEW_SAVE: SaveInfo = { id: null, visibility: 'public', forkedFrom: null };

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
  const [activities, setActivities] = useState<Record<string, ActivitiesResult>>({});
  // Groups Tripadvisor fold-out spend per plan before the trip is saved.
  const [sessionKey] = useState(() => `s-${uid()}`);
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
  // The step-by-step picks (with live prices and tracked links), and each
  // step's last offer so an earlier choice can be reopened and changed.
  const [choices, setChoices] = useState<ChosenItem[]>([]);
  const [history, setHistory] = useState<Record<string, Offer>>({});
  const choicesRef = useRef<ChosenItem[]>([]);
  choicesRef.current = choices;
  const account = useAccount();
  // The gate only applies where sign-up works (Clerk configured for this host).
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
        setActivities({});
        setEvidence(EMPTY_EVIDENCE);
        setOpenDay(null);
        setOffer(null);
        setChoices([]);
        setHistory({});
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
          setActivities(saved.activities && typeof saved.activities === 'object' ? saved.activities : {});
          setEvidence(saved.evidence ?? EMPTY_EVIDENCE);
          setSave(saved.save ?? NEW_SAVE);
          setOffer(saved.offer ?? null);
          setTripAt(saved.tripAt ?? null);
          setChoices(Array.isArray(saved.choices) ? saved.choices : []);
          setHistory(saved.history && typeof saved.history === 'object' ? saved.history : {});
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
    const saved: Saved = { v: 1, messages, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: the session still works */
    }
  }, [messages, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history, busy]);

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
      // Typed instead of tapping: the open option cards are answered.
      if (!retryOf) setOffer((o) => (o && !o.picked && !o.options.some((x) => x.label === text) ? null : o));
      // Retry: the failed reply and the message it answered are replaced
      // by a fresh attempt, so a retry is never counted as a new message.
      // The same message sent again right after it failed (or got no
      // answer) replaces that attempt — never a duplicate in the thread.
      const lastTwo = messages.slice(-2);
      const resend =
        !retryOf && lastTwo.length === 2 && lastTwo[0].role === 'user' && lastTwo[0].content.trim() === text && (Boolean(lastTwo[1].error) || !lastTwo[1].content.trim())
          ? lastTwo[1].id
          : undefined;
      retryOf = retryOf ?? resend;
      const failedAt = retryOf ? messages.findIndex((m) => m.id === retryOf) : -1;
      const base = failedAt > 0 && messages[failedAt - 1].role === 'user' ? messages.slice(0, failedAt - 1) : messages;
      const userMsg: Msg = { id: uid(), role: 'user', content: text };
      const apiHistory = [...base.filter((m) => m.content && !m.error), userMsg].map((m) => ({ role: m.role, content: m.content }));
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
      // Spinner timeout: the server sends a heartbeat every 15 s, so a
      // silent stream for 90 s (or a reply past 5 min) is stuck — stop it
      // and offer Retry instead of spinning forever.
      let lastData = Date.now();
      const startedAt = Date.now();
      let timedOut = false;
      // What this reply found, and the plan as it stands: a new trip keeps
      // only these — never the old trip's fares, rates or tips.
      let planNow = trip;
      const found: { flights: FlightsResult | null; stays: Record<string, StaysResult>; activities: Record<string, ActivitiesResult>; evidence: Evidence } = { flights: null, stays: {}, activities: {}, evidence: EMPTY_EVIDENCE };
      const watchdog = setInterval(() => {
        if (Date.now() - lastData > 90_000 || Date.now() - startedAt > 300_000) {
          timedOut = true;
          ctrl.abort();
        }
      }, 5_000);

      try {
        const res = await fetch('/api/planner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: apiHistory,
            trip: trip ? { ...trip, chosen: choicesRef.current } : null,
            choices: choicesRef.current,
            save,
          }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          lastData = Date.now();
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
                // A new destination is a new trip: the old picks, their
                // step history and the old saved trip don't carry over.
                if (ev.fresh === true) {
                  choicesRef.current = [];
                  setChoices([]);
                  setHistory({});
                  setFlights(found.flights);
                  setStays(found.stays);
                  setActivities(found.activities);
                  setEvidence(found.evidence);
                  setOpenDay(null);
                  setSave((prev) => ({ ...NEW_SAVE, visibility: prev.visibility }));
                } else {
                  // New dates or party: a live price picked earlier isn't live any more.
                  const kept = staleLiveChoices(planNow, ev.trip as TripPlan, choicesRef.current);
                  choicesRef.current = kept;
                  setChoices(kept);
                }
                planNow = ev.trip as TripPlan;
                setTrip(planNow);
                setTripAt(aiId);
                break;
              case 'options': {
                const o: Offer = { ...(ev.result as OfferedOptions), at: aiId };
                setOffer(o);
                const step = o.step;
                if (step && step !== 'plan' && step !== 'destination') setHistory((h) => ({ ...h, [step]: o }));
                break;
              }
              case 'flights':
                found.flights = ev.result as FlightsResult;
                setFlights(found.flights);
                break;
              case 'stays': {
                const r = ev.result as StaysResult;
                found.stays = { ...found.stays, [r.city]: r };
                setStays((prev) => ({ ...prev, [r.city]: r }));
                break;
              }
              case 'activities': {
                const r = ev.result as ActivitiesResult;
                found.activities = { ...found.activities, [r.city]: r };
                setActivities((prev) => ({ ...prev, [r.city]: r }));
                break;
              }
              case 'community':
                found.evidence = { ...found.evidence, community: ev.result as CommunityResult };
                setEvidence((prev) => ({ ...prev, community: ev.result as CommunityResult }));
                break;
              case 'tips': {
                const r = ev.result as TipsResult;
                found.evidence = { ...found.evidence, tips: [...found.evidence.tips, r].slice(-6) };
                setEvidence((prev) => ({ ...prev, tips: [...prev.tips.filter((t) => t.city !== r.city), r].slice(-6) }));
                break;
              }
              case 'videos':
                found.evidence = { ...found.evidence, videos: ev.result as VideosResult };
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
        if (timedOut) {
          patchLast((m) => ({ ...m, error: 'Fujin AI stopped answering. Your message is kept. Tap Retry.', errorKind: 'timeout', status: undefined }));
        } else if (!(e instanceof DOMException && e.name === 'AbortError')) {
          patchLast((m) => ({ ...m, error: "Couldn't reach FujinTrip. Check your connection, then tap Retry.", errorKind: 'network', status: undefined }));
        }
      } finally {
        clearInterval(watchdog);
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
    if (messages.length && !window.confirm('Start a new trip? This clears the current chat and plan.')) return;
    if (busy) stop();
    // Cleared on disk at once, so a reload can't bring the old trip back.
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* blocked storage: nothing was kept */
    }
    setMessages([]);
    setTrip(null);
    setFlights(null);
    setStays({});
    setActivities({});
    setEvidence(EMPTY_EVIDENCE);
    setSave(NEW_SAVE);
    setOpenDay(null);
    setOffer(null);
    setTripAt(null);
    setChoices([]);
    setHistory({});
    choicesRef.current = [];
    setInput('');
  };

  /** Record (or replace) the choice for a step; the total updates at once. */
  const record = (item: ChosenItem) => {
    const next = [...choicesRef.current.filter((c) => c.step !== item.step), item];
    choicesRef.current = next;
    setChoices(next);
  };

  const pick = (r: ResolvedOption) => {
    if (busy || !offer) return;
    const o = r.option;
    const step = offer.step;
    setOffer({ ...offer, picked: o.label, reopened: false });
    if (step && step !== 'plan' && step !== 'destination') {
      const link = chosenBookLink({ step, place: o.place ?? null, city: o.city ?? null, liveUrl: r.flight?.bookUrl ?? r.activity?.bookUrl ?? null }, trip, affiliates);
      record({
        step,
        label: o.label,
        usd: r.usd,
        priceKind: r.priceKind,
        source: r.source,
        checkedAt: r.checkedAt,
        bookUrl: link?.url ?? null,
        city: o.city ?? null,
        place: o.place ?? null,
        own: false,
      });
      setHistory((h) => ({ ...h, [step]: { ...offer, picked: o.label, reopened: false } }));
    }
    const stepLabel = FLOW_STEPS.find((x) => x.key === step)?.noun ?? 'step';
    send(offer.reopened ? `Change my ${stepLabel} choice to: ${o.label}` : o.label);
  };

  const ownOrSkip = (kind: 'own' | 'skip') => {
    if (busy || !offer?.step) return;
    const step = offer.step;
    const noun = FLOW_STEPS.find((x) => x.key === step)?.noun ?? step;
    record({ step, label: kind === 'skip' ? 'Skipped' : 'Own arrangement', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: true });
    setOffer({ ...offer, picked: kind === 'skip' ? 'Skip' : 'Own', reopened: false });
    send(kind === 'skip' ? `Skip the ${noun} step.` : `I'll arrange my own ${noun}.`);
  };

  const bestValue = () => {
    if (busy) return;
    setOffer(null);
    send('You pick the best value for every step that is left, and build my full plan.');
  };

  /** Reopen an earlier step's choices — no restart, later picks are kept. */
  const reopen = (step: string) => {
    const h = history[step];
    if (!h || busy) return;
    const lastAiId = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? h.at;
    setOffer({ ...h, at: lastAiId, reopened: true });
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

  // A pick whose reply brought no next cards never leaves the traveler stuck.
  const upNext = !busy && offer?.picked && choices.length ? nextStep(choices, trip) : null;
  const upNextNoun = FLOW_STEPS.find((x) => x.key === upNext)?.noun;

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
                {offer && m.id === offerAnchor && (
                  <ChoiceCards
                    offer={offer}
                    flights={flights}
                    stays={stays}
                    activities={activities}
                    affiliates={affiliates}
                    planKey={save.id ?? sessionKey}
                    history={history}
                    busy={busy}
                    onPick={pick}
                    onOwn={() => ownOrSkip('own')}
                    onSkip={() => ownOrSkip('skip')}
                    onBestValue={bestValue}
                    onSomethingElse={() => inputRef.current?.focus()}
                    onReopen={reopen}
                  />
                )}
                {trip && m.id === planAnchor && (
                  <TripView
                    trip={choices.length ? { ...trip, chosen: choices } : trip}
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
            <ChoicesBar chosen={choices} onReopen={reopen} canReopen={(step) => Boolean(history[step])} busy={busy} />
            {upNextNoun && !gated && !messages[messages.length - 1]?.error && (
              <div className={s.refiners}>
                <button type="button" className={s.chipSm} onClick={() => send(`Next: show me ${upNextNoun} options.`)}>
                  Next: {upNextNoun} →
                </button>
              </div>
            )}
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
  activities?: Record<string, ActivitiesResult>;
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
  // One honest behaviour (Dec 18, 2026): the whole plan is always shown —
  // the chat already describes every day, so hiding days 3+ only made the
  // page disagree with the reply. An account unlocks unlimited chat and
  // the PDF instead.
  const lockedCount = 0;
  const mapTrip = trip;
  const hasMap = trip.stops.length > 0 || trip.days.some((d) => d.activities.some((a) => a.lat !== null && a.lng !== null));
  const live = liveSoFar(flights, stays);
  const ladder = priceLadder(trip, live.reduce((n, p) => n + p.usd, 0));
  // Google ratings only for the day being looked at (and only if unlocked).
  const ratedDay = openDay !== null ? trip.days.find((d) => d.day === openDay) ?? null : null;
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
                  {t.belowLive && <small className={s.warnText}>Below today&apos;s live flight + hotel prices — ask Fujin to re-price this tier.</small>}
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
                locked={false}
                open={openDay === d.day}
                onToggle={() => setOpenDay(openDay === d.day ? null : d.day)}
                ratings={openDay === d.day ? ratings : {}}
              />
            ))}
          </div>
          {ratedDay && <DayGuide trip={trip} day={ratedDay} ratings={ratings} />}
        </div>
      )}

      {/* 4b — food: traditional dishes + named restaurants, rated */}
      {(trip.food ?? []).length > 0 && lockedCount === 0 && (
        <div className={`${s.block} ${s.reveal}`}>
          <h3 className={s.blockTitle}>Eat like a local</h3>
          <EatLikeALocal trip={trip} affiliates={affiliates} />
        </div>
      )}

      {/* 5 — book it */}
      <div className={`${s.block} ${s.reveal}`}>
        <h3 className={s.blockTitle}>Book it</h3>
        <BookIt trip={trip} flights={flights} stays={stays} affiliates={affiliates} />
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
