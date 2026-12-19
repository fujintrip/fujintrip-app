'use client';
// Fujin AI planner — one calm, chat-first column (Dec 16, 2026; rebuilt
// Dec 19). It starts with a face, one sentence and the message box. Each
// message or choice then brings exactly one new thing: the next step's
// cards, or the finished trip card. Decided steps fold to one line; the
// trip bar above the box holds the route, the steps, the total and the
// next action, and opens the whole trip at any time. The conversation is
// kept in this browser (localStorage).
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  sanitizeTrip,
  staleLiveChoices,
  formatUsd,
  chosenTotal,
  type ChosenItem,
  type TripPlan,
} from '../../lib/tripPlan';
import type { ActivitiesResult, CommunityResult, FlightsResult, OfferedOptions, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import type { LibraryCard } from '../../lib/tripLibrary';
import { EMPTY_EVIDENCE, ReadyPlans, type Evidence, type SaveInfo } from './TripExtras';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { ChoiceCards, ChosenLine, FLOW_STEPS, SearchingCards, type Offer, type ResolvedOption } from './ChoiceFlow';
import { Dialog } from './Dialog';
import { TripBar } from './TripBar';
import { FUJIN_ART, ROTATING, Welcome } from './Welcome';
import type { ReadyTrip } from './Discover';
import { readSaved, toggleSaved, writeSaved, type SavedPlace } from './saved';
import { plannerFonts } from './fonts';
import { changeNote, termsOf, tripAction, waitLine } from '../../lib/plannerUi';
import { chosenBookLink } from '../../lib/planBookings';
import { countedTurns, nextStep } from '../../lib/offerGuard';
import { CLERK_SIGN_IN_URL, CLERK_SIGN_UP_URL } from '../../lib/auth';
import { useAccount } from '../AccountGate';
import { ArrowUp, Heart, Mic, Moon, Plus, Square, Sun, X } from 'lucide-react';
import s from './Planner.module.css';

const TripView = dynamic(() => import('./TripCard').then((m) => m.TripView), { loading: () => <div className={`${s.plan} ${s.planLoading} ${s.skeleton}`} /> });

type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  error?: string;
  errorKind?: string; // busy | timeout | network | service | setup | request | reply | unknown | limit
  gate?: boolean;
  ready?: LibraryCard[];
  tap?: boolean; // a card, Skip or Next: shown as the folded step, not as a bubble
  note?: { text: string; reprice: string[] }; // what a change did to the plan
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
/** Everything a change can touch, so Undo can put it all back. */
type Snapshot = Omit<Saved, 'v'>;
const UNDO_MS = 8000;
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

const uid = () => Math.random().toString(36).slice(2, 10);

const REFINERS = ['Make it cheaper', 'More relaxed', 'Add a day'];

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

export default function Planner({ readyTrips = [] }: { readyTrips?: ReadyTrip[] }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [trip, setTrip] = useState<TripPlan | null>(null);
  const [flights, setFlights] = useState<FlightsResult | null>(null);
  const [stays, setStays] = useState<Record<string, StaysResult>>({});
  const [activities, setActivities] = useState<Record<string, ActivitiesResult>>({});
  // Groups Tripadvisor fold-out spend per plan before the trip is saved.
  const [sessionKey] = useState(() => `s-${uid()}`);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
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
  const [undo, setUndo] = useState<{ text: string; snap: Snapshot } | null>(null);
  const [sheet, setSheet] = useState<'trip' | 'book' | 'saved' | null>(null);
  const [openedBooking, setOpenedBooking] = useState(false);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const savedKeys = useMemo(() => new Set(saved.map((x) => x.key)), [saved]);
  const [slim, setSlim] = useState(false);
  const stopped = useRef(false);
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
    setSaved(readSaved());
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
  // Cards that just arrived are read from the line that introduces them.
  const offerKey = offer && !offer.picked ? `${offer.at}-${offer.step}` : '';
  useEffect(() => {
    if (offerKey && loaded.current) lastMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [offerKey]);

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
    async (textIn?: string, retryOf?: string, opts: { tap?: boolean; undoText?: string } = {}) => {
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
      const userMsg: Msg = { id: uid(), role: 'user', content: text, ...(opts.tap || (retryOf && messages[failedAt - 1]?.tap) ? { tap: true } : {}) };
      // How things stood before this message (and before the tap it came from).
      const snap: Snapshot = { messages: base, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history };
      setUndo(opts.undoText ? { text: opts.undoText, snap } : null);
      setSheet(null);
      stopped.current = false;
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
                  setSave((prev) => ({ ...NEW_SAVE, visibility: prev.visibility }));
                  setOpenedBooking(false);
                  if (trip) setUndo({ text: `Started a new trip: ${(ev.trip as TripPlan).title}`, snap });
                } else {
                  // New dates or party: a live price picked earlier isn't live any more.
                  const note = changeNote(trip, ev.trip as TripPlan, choicesRef.current);
                  if (note) patchLast((m) => ({ ...m, note }));
                  if (trip && !opts.tap) setUndo({ text: 'Plan updated', snap });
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
        } else if (stopped.current) {
          patchLast((m) => ({ ...m, error: 'Stopped. Your choices are kept.', errorKind: 'stopped', status: undefined }));
        } else if (!(e instanceof DOMException && e.name === 'AbortError')) {
          patchLast((m) => ({ ...m, error: "Couldn't reach FujinTrip. Check your connection, then tap Retry.", errorKind: 'network', status: undefined }));
        }
      } finally {
        clearInterval(watchdog);
        patchLast((m) => ({ ...m, content: m.content.trim(), status: undefined }));
        setBusy(false);
        abortRef.current = null;
        // Back to the box on a computer; on a phone that would pop the keyboard up.
        if (window.matchMedia('(pointer: fine)').matches && (document.activeElement === document.body || !document.activeElement)) inputRef.current?.focus({ preventScroll: true });
      }
    },
    [input, busy, messages, trip, save, patchLast, flights, stays, activities, evidence, offer, tripAt, choices, history]
  );

  const stop = () => {
    stopped.current = true;
    abortRef.current?.abort();
  };

  /** Put everything back as it was before the last change. */
  const undoLast = () => {
    if (!undo) return;
    const b = undo.snap;
    stopped.current = false;
    abortRef.current?.abort();
    setMessages(b.messages);
    setTrip(b.trip);
    setFlights(b.flights);
    setStays(b.stays);
    setActivities(b.activities ?? {});
    setEvidence(b.evidence ?? EMPTY_EVIDENCE);
    setSave(b.save ?? NEW_SAVE);
    setOffer(b.offer ?? null);
    setTripAt(b.tripAt ?? null);
    setChoices(b.choices ?? []);
    choicesRef.current = b.choices ?? [];
    setHistory(b.history ?? {});
    setUndo(null);
    // The saved copy (and its PDF) goes back too.
    if (b.trip && b.save?.id) {
      fetch('/api/trips', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: b.save.id, plan: { ...b.trip, chosen: b.choices ?? [] }, visibility: b.save.visibility, forkedFrom: b.save.forkedFrom }) }).catch(() => {});
    }
  };
  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), UNDO_MS);
    return () => clearTimeout(t);
  }, [undo]);
  // Scrolling down to read makes the trip bar slim; scrolling up brings it back.
  useEffect(() => {
    let last = window.scrollY;
    let now = false;
    let quietUntil = 0;
    const on = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      const next = y > last && y > 120;
      last = y;
      // The bar's own change of height moves the page (most of all at its
      // end); that movement must not flip the bar back.
      const atEnd = y + window.innerHeight > document.documentElement.scrollHeight - 140;
      if (next === now || performance.now() < quietUntil || (!next && atEnd)) return;
      now = next;
      quietUntil = performance.now() + 400;
      setSlim(next);
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const saveForLater = (item: Omit<SavedPlace, 'key'>) => {
    const next = toggleSaved(saved, item);
    setSaved(next);
    writeSaved(next);
  };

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
    setOffer(null);
    setTripAt(null);
    setChoices([]);
    setHistory({});
    choicesRef.current = [];
    setUndo(null);
    setSheet(null);
    setOpenedBooking(false);
    setInput('');
  };

  /** Record (or replace) the choice for a step; the total updates at once. */
  const record = (item: ChosenItem) => {
    const next = [...choicesRef.current.filter((c) => c.step !== item.step), item];
    choicesRef.current = next;
    setChoices(next);
  };

  const pick = (r: ResolvedOption, why?: string) => {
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
        ...(o.tier ? { tier: o.tier } : {}),
        ...(termsOf(r) ? { terms: termsOf(r) } : {}),
        ...(why ? { why } : {}),
      });
      setHistory((h) => ({ ...h, [step]: { ...offer, picked: o.label, reopened: false } }));
    }
    const stepLabel = FLOW_STEPS.find((x) => x.key === step)?.noun ?? 'step';
    const onFlow = Boolean(step && step !== 'plan' && step !== 'destination');
    send(offer.reopened ? `Change my ${stepLabel} choice to: ${o.label}` : o.label, undefined, { tap: onFlow, undoText: onFlow ? `${why ? 'Fujin picked' : 'Chosen'}: ${o.label}` : undefined });
  };

  const skip = () => {
    if (busy || !offer?.step) return;
    const step = offer.step;
    const noun = FLOW_STEPS.find((x) => x.key === step)?.noun ?? step;
    // A transfer is arranged by the traveler; any other step is skipped.
    const own = step === 'arrival';
    record({ step, label: own ? 'Own arrangement' : 'Skipped', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city: null, place: null, own: true });
    setOffer({ ...offer, picked: own ? 'Own' : 'Skip', reopened: false });
    send(own ? `I'll arrange my own ${noun}.` : `Skip the ${noun} step.`, undefined, { tap: true, undoText: `You'll do this yourself: ${noun}` });
  };

  /** Reopen an earlier step's choices — no restart, later picks are kept. */
  const reopen = (step: string) => {
    const h = history[step];
    if (!h || busy) return;
    const lastAiId = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? h.at;
    setOffer({ ...h, at: lastAiId, reopened: true, picked: undefined });
    setSheet(null);
    requestAnimationFrame(() => lastMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const empty = messages.length === 0;
  const counted = countedTurns(messages.filter((m) => m.role === 'user').map((m) => m.content), choices);
  const freeLeft = Math.max(0, FREE_MESSAGES - counted);
  const gated = !unlocked && messages.some((m) => m.gate);
  const lastAi = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null;
  const openOffer = offer && !offer.picked && offer.step !== 'plan' ? offer : null;
  const offerAnchor = offer && messages.some((m) => m.id === offer.at) ? offer.at : offer ? lastAi : null;
  const toGo = choices.length ? nextStep(choices, trip) : null;
  const failed = Boolean(messages[messages.length - 1]?.error);
  // A pick whose reply brought no next cards never leaves the traveler stuck.
  const upNext = !busy && !openOffer && toGo && !failed ? toGo : null;
  const upNextNoun = FLOW_STEPS.find((x) => x.key === upNext)?.noun;
  // One new thing per turn: the trip card joins the chat only when no step
  // is waiting for an answer. Until then the trip bar opens it.
  const planReady = !busy && !openOffer && (!choices.length || !toGo || !offer?.picked);
  const planAnchor = trip && planReady ? (tripAt && messages.some((m) => m.id === tripAt) ? tripAt : lastAi) : null;
  const action = tripAction(trip, choices, openedBooking, Boolean(save.id));
  const spoken = choices.length ? `${choices.length} step${choices.length === 1 ? '' : 's'} chosen. Total ${formatUsd(chosenTotal(choices).totalUsd)}.` : '';
  const onAction = () => {
    if (action === 'pdf' && save.id) {
      window.location.assign(account.configured && !account.signedIn ? signInHref : `/api/trips/${save.id}/download`);
    } else setSheet(action === 'book' ? 'book' : 'trip');
  };
  const tripView = (booking: boolean) =>
    trip && (
      <TripView
        trip={trip}
        chosen={choices}
        history={history}
        flights={flights}
        stays={stays}
        busy={busy}
        dark={theme === 'dark'}
        unlocked={unlocked}
        affiliates={affiliates}
        evidence={evidence}
        save={save}
        setSave={setSave}
        toBooking={booking}
        onReopen={reopen}
        onSend={(t) => send(t)}
        onBooked={() => setOpenedBooking(true)}
      />
    );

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
      placeholder={empty ? ROTATING[0] : trip ? 'Ask for any change…' : 'Reply to Fujin…'}
      rotate={empty ? ROTATING : undefined}
    />
  );

  return (
    <div className={`${s.app} ${plannerFonts}`}>
      <header className={s.header}>
        <Link href="/" className={s.logo} aria-label="FujinTrip home">
          <span className={s.logoMark}>風</span>
          <span>
            Fujin<b>Trip</b>
          </span>
        </Link>
        <div className={s.headerActions}>
          {!empty && (
            <button type="button" className={s.textBtn} onClick={reset}>
              <Plus size={16} aria-hidden /> New trip
            </button>
          )}
          {!empty && saved.length > 0 && (
            <button type="button" className={s.textBtn} onClick={() => setSheet('saved')} aria-label={`Saved places, ${saved.length}`}>
              <Heart size={16} aria-hidden /> {saved.length}
            </button>
          )}
          <Link href="/trips" className={s.textBtn}>
            Trips
          </Link>
          {account.configured && !account.signedIn && (
            <a href={signInHref} className={s.textBtn}>
              Sign in
            </a>
          )}
          <button type="button" className={s.iconBtn} onClick={toggleTheme} aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}>
            {theme === 'dark' ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
          </button>
        </div>
      </header>

      <main className={`${s.column} ${empty ? s.columnWide : ''}`} aria-label="Plan a trip with Fujin AI">
        {empty ? (
          <Welcome
            composer={composer}
            mirror={input.trim()}
            ready={readyTrips}
            saved={saved}
            busy={busy}
            dueReview={dueReview}
            onSend={(t) => send(t)}
            onUse={(t) => send(`Make this trip mine: ${t.title}${t.stops.length > 1 ? `, ${t.stops.join(' → ')}` : ''}, ${t.nights} nights`)}
          />
        ) : (
          <div className={s.thread}>
            {messages.map((m, i) => {
              const last = i === messages.length - 1;
              const lines = choices.filter((c) => history[c.step]?.at === m.id && !(offer && offer.step === c.step && offerAnchor === m.id) && openOffer?.step !== c.step);
              return (
                <Fragment key={m.id}>
                  {m.role === 'user' ? (
                    !m.tap && (
                      <div className={s.userMsg} ref={last ? lastMsgRef : undefined}>
                        {m.content}
                      </div>
                    )
                  ) : (
                    <div className={`${s.aiRow} ${m.content || m.status || m.error || m.gate || m.note || (m.ready && !trip) ? '' : s.aiRowBare}`} ref={last ? lastMsgRef : undefined}>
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
                            {/(Checking|Finding|Lining)/.test(m.status) ? '' : m.status}
                          </div>
                        )}
                        {m.note && (
                          <div className={s.changeNote}>
                            <span>{m.note.text}</span>
                            {last && !busy && m.note.reprice.filter((x) => choices.some((c) => c.step === x)).map((x) => {
                              const noun = FLOW_STEPS.find((f) => f.key === x)?.noun ?? x;
                              return (
                                <button key={x} type="button" className={s.linklike} onClick={() => send(`Show me other ${noun} options: priced for the new trip.`)}>
                                  Re-price {noun}
                                </button>
                              );
                            })}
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
                        {m.ready && !trip && !openOffer && !busy && <ReadyPlans cards={m.ready} onOpen={openLibraryTrip} />}
                      </div>
                    </div>
                  )}
                  {lines.map((c) => (
                    <ChosenLine key={c.step} item={c} busy={busy} canReopen={Boolean(history[c.step])} onReopen={reopen} />
                  ))}
                  {offer && m.id === offerAnchor && (
                    <ChoiceCards
                      key={`${offer.step}-${offer.at}-${offer.options[0]?.label}`}
                      offer={offer}
                      trip={trip}
                      chosen={choices.find((c) => c.step === offer.step) ?? null}
                      flights={flights}
                      stays={stays}
                      activities={activities}
                      affiliates={affiliates}
                      planKey={save.id ?? sessionKey}
                      saved={savedKeys}
                      onSave={saveForLater}
                      busy={busy}
                      onPick={pick}
                      onSkip={skip}
                      onSomethingElse={() => inputRef.current?.focus()}
                      onFilter={(t) => send(t)}
                      onAnswer={(t) => send(t)}
                      onReopen={reopen}
                    />
                  )}
                  {last && busy && m.status && m.status !== 'Thinking…' && !openOffer && <SearchingCards line={waitLine(m.status) ?? ''} onCancel={stop} />}
                  {trip && m.id === planAnchor && (
                    tripView(false)
                  )}
                </Fragment>
              );
            })}
            {!gated && !busy && !openOffer && !failed && trip && (
              <div className={s.nextRow}>
                {upNextNoun && (
                  <button type="button" className={s.smallBtn} onClick={() => send(`Next: show me ${upNextNoun} options.`, undefined, { tap: true })}>
                    Next: {upNextNoun}
                  </button>
                )}
                {(upNextNoun ? [] : REFINERS).map((t) => (
                  <button key={t} type="button" className={s.chipSm} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <div className={s.srOnly} aria-live="polite">
        {spoken}
      </div>

      {!empty && (
        <div className={s.dock}>
          <div className={s.dockInner}>
            {undo && (
              <div className={s.toast} role="status">
                <span>{undo.text}</span>
                <button type="button" onClick={undoLast}>
                  Undo
                </button>
                <button type="button" onClick={() => setUndo(null)} aria-label="Dismiss">
                  <X size={15} aria-hidden />
                </button>
              </div>
            )}
            {trip && <TripBar trip={trip} chosen={choices} current={openOffer?.step ?? upNext} action={action} slim={slim} onOpen={() => setSheet('trip')} onAction={onAction} />}
            {composer}
            {!unlocked && !gated && counted > 0 ? (
              <p className={s.freeLeft}>
                {freeLeft > 0 ? `${freeLeft} typed message${freeLeft === 1 ? '' : 's'} left; tapping cards is free · ` : 'Keep tapping cards for free · '}
                <a href={signUpHref}>Sign up free for unlimited planning</a>
              </p>
            ) : (
              <p className={s.fineprint}>Fujin AI can make mistakes. Prices are estimates unless marked live.</p>
            )}
          </div>
        </div>
      )}

      {(sheet === 'trip' || sheet === 'book') && trip && (
        <Dialog label="Your trip" className={s.sheet} onClose={() => setSheet(null)}>
          {tripView(sheet === 'book')}
        </Dialog>
      )}
      {sheet === 'saved' && (
        <Dialog label="Saved for later" className={s.sheetSmall} onClose={() => setSheet(null)}>
          <h2 className={s.blockTitle}>Saved for later</h2>
          <ul className={s.savedList}>
            {saved.map((p) => (
              <li key={p.key}>
                <span>
                  <b>{p.name}</b>
                  {p.city && <small>{p.city}</small>}
                </span>
                <button type="button" className={s.chipSm} disabled={busy} onClick={() => send(`Add ${p.name}${p.city ? ` in ${p.city}` : ''} to my trip`)}>
                  Add to trip
                </button>
                <button type="button" className={s.linklike} onClick={() => saveForLater(p)} aria-label={`Remove ${p.name}`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
          <p className={s.muted}>Kept on this device only.</p>
        </Dialog>
      )}
    </div>
  );
}

type Recognizer = { lang: string; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

/** The browser's own speech input, where it has one; otherwise no button. */
function useVoice(onText: (t: string) => void): { can: boolean; on: boolean; toggle: () => void } {
  const [can, setCan] = useState(false);
  const [on, setOn] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const put = useRef(onText);
  put.current = onText;
  const maker = () => {
    const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
    return w.SpeechRecognition ?? w.webkitSpeechRecognition;
  };
  useEffect(() => {
    setCan(Boolean(maker()));
    return () => rec.current?.stop();
  }, []);
  const toggle = () => {
    if (on) return rec.current?.stop();
    const Make = maker();
    if (!Make) return;
    const r = new Make();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.onresult = (e) => put.current(Array.from(e.results, (x) => x[0].transcript).join(' ').trim());
    r.onend = () => setOn(false);
    r.onerror = () => setOn(false);
    rec.current = r;
    try {
      r.start();
      setOn(true);
    } catch {
      setOn(false);
    }
  };
  return { can, on, toggle };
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
  rotate,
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
  rotate?: string[];
}) {
  const voice = useVoice(onChange);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!rotate || value || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setTurn((n) => n + 1), 3500);
    return () => clearInterval(t);
  }, [rotate, value]);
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
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            onSend();
          }
        }}
        rows={1}
        placeholder={rotate ? rotate[turn % rotate.length] : placeholder}
        aria-label="Message Fujin AI"
        maxLength={2000}
      />
      {voice.can && !busy && !disabled && (
        <button type="button" className={`${s.micBtn} ${voice.on ? s.micOn : ''}`} onClick={voice.toggle} aria-pressed={voice.on} aria-label={voice.on ? 'Stop listening' : 'Speak instead of typing'}>
          <Mic size={18} aria-hidden />
        </button>
      )}
      {busy ? (
        <button type="button" className={s.sendBtn} onClick={onStop} aria-label="Stop">
          <Square size={14} fill="currentColor" aria-hidden />
        </button>
      ) : (
        value.trim() !== '' && (
          <button type="submit" className={s.sendBtn} disabled={disabled} aria-label="Send">
            <ArrowUp size={20} aria-hidden />
          </button>
        )
      )}
    </form>
  );
}

function SignUpCard() {
  return (
    <div className={s.gateCard}>
      <b>You&apos;ve used your {FREE_MESSAGES} free typed messages</b>
      <p>Create a free account to keep chatting and download your trip as a PDF. No password: we email you a sign-in link. Your plan and choices stay here either way.</p>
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
