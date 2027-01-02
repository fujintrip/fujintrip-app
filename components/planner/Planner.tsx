'use client';
// Fujin AI planner — one calm, chat-first column (Dec 16, 2026; rebuilt
// Dec 19). It starts with a face, one sentence and the message box. Each
// message or choice then brings exactly one new thing: the next step's
// cards, or the finished trip card. Decided steps fold to one line; the
// trip bar above the box holds the route, the steps, the total and the
// next action, and opens the whole trip at any time. The conversation is
// kept in this browser (localStorage).
import { matchRecheckedFare, recheckRequest, recheckedPick } from '../../lib/fareRecheck';
import type { LetsfgItinerary } from '../../lib/letsfg';
import SiteTop from '../site/SiteTop';
import { BOOK_MENU } from '../../lib/siteMenu';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  sanitizeTrip,
  MULTI_STEPS,
  sanitizeChosen,
  slotOf,
  staleLiveChoices,
  withChoice,
  formatUsd,
  chosenTotal,
  type KeptPhoto,
  type ChosenItem,
  type TripPlan,
} from '../../lib/tripPlan';
import type { ActivitiesResult, CommunityResult, FlightsResult, OfferedOptions, StaysResult, TipsResult } from '../../lib/plannerAgent';
import type { VideosResult } from '../../lib/youtube';
import { sameRequest, type LibraryCard } from '../../lib/tripLibrary';
import { EMPTY_EVIDENCE, ReadyPlans, SavedFirst, type Evidence, type SaveInfo } from './TripExtras';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { ChoiceCards, ChosenLine, ExtrasStep, FLOW_STEPS, SearchingCards, type Offer, type ResolvedOption } from './ChoiceFlow';
import { Dialog } from './Dialog';
import { TripBar } from './TripBar';
import { ROTATING, Welcome } from './Welcome';
import type { ReadyTrip } from './Discover';
import { readSaved, toggleSaved, writeSaved, type SavedPlace } from './saved';
import { recheckSavedTrip } from '../../lib/savedTripCheck';
import { bestPick, changeNote, pickNote, termsOf, tripAction, waitLine, stepCount, planStatus } from '../../lib/plannerUi';
import { chosenFrom, orderByTier, resolveOption } from '../../lib/choices';
import { dayBoard, freeDay, isMeal, mergeDayOptions, openDays, picksOn, placePicks, slotsToFill, type DayOption, type DayOptions } from '../../lib/dayPlan';
import { DayBoard } from './DayBoard';
import { withoutOldTotals } from '../../lib/sayGuard';
import { tripExtras, type Extra } from '../../lib/planBookings';
import { draftPick, type Idea } from '../../lib/planAssembly';
import { countedTurns, nextStep, ownPicks, pruneChoices, samePlace, stayCity } from '../../lib/offerGuard';
import { CLERK_SIGN_UP_URL } from '../../lib/auth';
import { useAuthUi } from '../auth/AuthUi';
import authStyles from '../auth/Auth.module.css';
import { AccountButton, useAccount, useMounted } from '../AccountGate';
import { ArrowUp, Heart, Mic, Moon, Plus, Square, Sun, X } from 'lucide-react';
import s from './Planner.module.css';
import { PROFILE_KEY, parseProfile, picksToSave, picksToSaveLine, profileSummary, saveProfileFields, type TravelerProfile } from '../../lib/preferences';
import { planTotal, withLeg } from '../../lib/tripLogic';
import { BrandHead } from '../brand/BrandArt';

const TripView = dynamic(() => import('./TripCard').then((m) => m.TripView), { loading: () => <div className={`${s.plan} ${s.planLoading} ${s.skeleton}`} /> });

type Msg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  status?: string;
  /** Seconds since the reply started, shown next to the stage (honest progress). */
  elapsed?: number;
  /** When this reply was sent (client clock): the stage timer ticks from it every second. */
  since?: number;
  /** How long the first plan took to appear, from the server's own clock. */
  firstPlanS?: number;
  error?: string;
  errorKind?: string; // busy | timeout | network | service | setup | request | reply | unknown | limit
  gate?: boolean;
  ready?: LibraryCard[];
  /** Saved public plans that answer this very request: offered before any AI call (Dec 25, 2026). */
  saved?: { cards: LibraryCard[]; text: string };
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
  planShown?: boolean;
  dayOptions?: DayOptions;
  board?: number | null;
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
const NEW_SAVE: SaveInfo = { id: null, visibility: 'private', forkedFrom: null };

const STORE_KEY = 'fujin-planner-v1';
// Mirrors PLANNER_FREE_MESSAGES' default; the server is the real gate.
const FREE_MESSAGES = 2;
// Sign-in / sign-up open the one Fujin panel (Dec 25 2026) and come
// back to /planner; without JavaScript these links open the same panel
// as a page.
const signUpHref = `${CLERK_SIGN_UP_URL}?redirect_url=${encodeURIComponent('/planner')}`;

const BUILD = 'Just build it.';
const isStep = (step?: string): step is string => Boolean(step && step !== 'plan' && step !== 'destination');
/** Where a step's cards are remembered: one set per step, one per stop for stays. */
const histKey = (step: string, city?: string | null) => (step === 'stay' && city ? `stay|${city.trim().toLowerCase()}` : step);
const cardsFor = (history: Record<string, Offer>, c: Pick<ChosenItem, 'step' | 'city'>) => history[histKey(c.step, c.city)] ?? (c.step === 'stay' ? undefined : history[c.step]);
const nounOf = (step: string) => FLOW_STEPS.find((x) => x.key === step)?.noun ?? step;

const uid = () => Math.random().toString(36).slice(2, 10);

const REFINERS = ['Make it cheaper', 'More relaxed', 'Add a day'];

// Minimal, safe rich text for chat replies: **bold**, bullets, paragraphs.
/**
 * Seconds since the reply started. It ticks every second on the client, so it
 * never stands still while the model works between server updates (review
 * #18, Dec 27 2026); the server's own count is a floor when it is ahead.
 */
function StageTime({ since, elapsed, firstPlanS }: { since?: number; elapsed?: number; firstPlanS?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (since === undefined) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  const secs = Math.max(since === undefined ? 0 : Math.floor((now - since) / 1000), elapsed ?? 0);
  if (secs <= 0) return null;
  return (
    <small className={s.stageTime} data-testid="stage-time">
      {` ${secs}s${firstPlanS !== undefined ? ` · plan drafted in ${firstPlanS}s, now pricing` : ''}`}
    </small>
  );
}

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
  // Saved preferences on this device (set in My trips): sent to the planner as
  // starting answers the traveler confirms, never applied silently.
  const [profile, setProfile] = useState<TravelerProfile>({});
  // Trips where the traveler already answered "save these for next time?".
  const [askedSave, setAskedSave] = useState<string[]>([]);
  useEffect(() => {
    try {
      setProfile(parseProfile(JSON.parse(localStorage.getItem(PROFILE_KEY) ?? '{}')));
      const asked = JSON.parse(localStorage.getItem(`${PROFILE_KEY}-asked`) ?? '[]');
      if (Array.isArray(asked)) setAskedSave(asked.filter((x): x is string => typeof x === 'string').slice(-50));
    } catch {}
  }, []);
  const answerSave = (tripId: string, add: TravelerProfile | null) => {
    const asked = [...askedSave.filter((x) => x !== tripId), tripId].slice(-50);
    setAskedSave(asked);
    try {
      localStorage.setItem(`${PROFILE_KEY}-asked`, JSON.stringify(asked));
      if (add) {
        const next = saveProfileFields(profile, add);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(next));
        setProfile(next);
      }
    } catch {}
  };
  const [flights, setFlights] = useState<FlightsResult | null>(null);
  const [stays, setStays] = useState<Record<string, StaysResult>>({});
  const [activities, setActivities] = useState<Record<string, ActivitiesResult>>({});
  // Groups Tripadvisor fold-out spend per plan before the trip is saved.
  const [sessionKey] = useState(() => `s-${uid()}`);
  const [input, setInput] = useState('');
  // The home page's Plan button (/planner?q=…&go=1): sent once on arrival.
  const [autoAsk, setAutoAsk] = useState<string | null>(null);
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
  // The finished plan is on screen: after the extras, after "Just build it",
  // or because a ready-made trip was opened.
  const [planShown, setPlanShown] = useState(false);
  // Split view (owner, Dec 26 2026): chat 38% / plan 62% on desktop; a
  // Chat | Plan switch on phones. One plan view, never two copies.
  const wide = useWide();
  const [pane, setPane] = useState<'chat' | 'plan'>('chat');
  const planPaneRef = useRef<HTMLElement>(null);
  // Fujin's cards per plan day, and the day open on the board (null: none,
  // unless days are the next step).
  const [dayOptions, setDayOptions] = useState<DayOptions>({});
  const [board, setBoard] = useState<number | null>(null);
  // A PDF asked for while signed out: it downloads once signed in.
  const [wantsPdf, setWantsPdf] = useState<string | null>(null);
  // The pick a "show me others" message is about, until its cards arrive.
  const changing = useRef<string | null>(null);
  const synced = useRef('');
  const [undo, setUndo] = useState<{ text: string; snap: Snapshot } | null>(null);
  const [sheet, setSheet] = useState<'trip' | 'book' | 'saved' | null>(null);
  const [openedBooking, setOpenedBooking] = useState(false);
  const [saved, setSaved] = useState<SavedPlace[]>([]);
  const savedKeys = useMemo(() => new Set(saved.map((x) => x.key)), [saved]);
  const [slim, setSlim] = useState(false);
  const fillNext = useRef(false);
  const stopped = useRef(false);
  const account = useAccount();
  const authUi = useAuthUi();
  const mounted = useMounted();
  // The gate only applies where sign-up works (Clerk configured for this host).
  const unlocked = !account.configured || account.signedIn;
  const loaded = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const lastMsgRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  // Open a trip from the library (or the traveler's own) — instant, no
  // AI tokens spent.
  const openLibraryTrip = useCallback((id: string) => {
    abortRef.current?.abort();
    fetch(`/api/trips/${id}/reuse`, { method: 'POST' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { plan?: unknown; rootId?: string | null; ownId?: string; visibility?: 'private' | 'public'; ownerPrivate?: boolean; checkedOn?: string } | null) => {
        const plan = j?.plan ? sanitizeTrip(j.plan) : null;
        if (!plan) return;
        const msgId = uid();
        setTrip(plan);
        setFlights(null);
        setStays({});
        setActivities({});
        setEvidence(EMPTY_EVIDENCE);
        setOffer(null);
        // Nothing of the trip that was open comes along. Their own saved trip
        // and a library trip both come with their picks (a library trip's
        // without its flights, prices as estimates); no AI call is made.
        const mine = plan.chosen ?? [];
        choicesRef.current = mine;
        setChoices(mine);
        setHistory({});
        setDayOptions({});
        setBoard(null);
        setUndo(null);
        setSheet(null);
        setOpenedBooking(false);
        setPlanShown(true);
        setTripAt(msgId);
        if (j?.ownId) {
          setSave({ id: j.ownId, visibility: j.visibility ?? 'private', forkedFrom: j.rootId ?? null, ownerPrivate: j.ownerPrivate === true });
          setMessages([{ id: msgId, role: 'assistant', content: `Your saved trip **${plan.title}** is open. What would you like to change?` }]);
          return;
        }
        setSave({ id: null, visibility: 'private', forkedFrom: j?.rootId ?? id });
        setMessages([
          {
            id: msgId,
            role: 'assistant',
            content: `**No AI needed — saved plan.** Here's **${plan.title}** from the Fujin library — a plan another traveler made, now yours to change for free.${mine.length ? `\n\nIts picks came along. Prices are estimates from ${j?.checkedOn ?? 'when it was planned'}, not live quotes, and every booking link was rebuilt from today's partner links.` : ''}\n\nTell me your dates, where you're flying from and anything you'd like different, and I'll tailor it and check live prices.`,
          },
        ]);
      })
      .catch(() => {});
  }, []);

  // Restore the last conversation and trip from this browser.
  useEffect(() => {
    setSaved(readSaved());
    let hadChat = false;
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Saved;
        if (saved.v === 1) {
          const chat = (saved.messages ?? []).filter((m) => m.content || m.error || m.gate);
          hadChat = chat.length > 0;
          setMessages(chat);
          // What an older version left here is brought to today's rules: the
          // plan's nights and cities are checked again, and picks that belong
          // to another trip don't come back.
          const plan = saved.trip ? sanitizeTrip(saved.trip) : null;
          const kept = ownPicks(plan, sanitizeChosen(saved.choices));
          setTrip(plan);
          setFlights(saved.flights ?? null);
          setStays(saved.stays ?? {});
          setActivities(saved.activities && typeof saved.activities === 'object' ? saved.activities : {});
          setEvidence(saved.evidence ?? EMPTY_EVIDENCE);
          setSave(saved.save ?? NEW_SAVE);
          setOffer(saved.offer ?? null);
          setTripAt(saved.tripAt ?? null);
          choicesRef.current = kept;
          setChoices(kept);
          setHistory(kept.length && saved.history && typeof saved.history === 'object' ? saved.history : {});
          setPlanShown(saved.planShown === true);
          setDayOptions(saved.dayOptions && typeof saved.dayOptions === 'object' ? saved.dayOptions : {});
          setBoard(typeof saved.board === 'number' ? saved.board : null);
          // The saved copy on the server may be gone (see lib/savedTripCheck):
          // then the plan is saved again, so its links don't lead to a 404.
          if (saved.save?.id && plan) {
            const was = saved.save;
            void recheckSavedTrip(was, { ...plan, chosen: kept }, fetch).then((next) => {
              if (next) setSave((cur) => (cur.id === was.id ? next : cur));
            });
          }
        }
      }
    } catch {
      /* a corrupt store just starts fresh */
    }
    // Back from signing in for the PDF: /?pdf=<id>
    const params = new URLSearchParams(window.location.search);
    const pdfId = params.get('pdf');
    if (pdfId && /^[A-Za-z0-9_-]{6,40}$/.test(pdfId)) {
      window.history.replaceState(null, '', '/planner');
      setWantsPdf(pdfId);
    }
    // "Use this trip, free" from the library: /?reuse=<id>
    const reuseId = params.get('reuse');
    if (reuseId && /^[A-Za-z0-9_-]{6,40}$/.test(reuseId)) {
      window.history.replaceState(null, '', '/planner');
      openLibraryTrip(reuseId);
      // "Remix in chat": the box is ready for what they want different.
      if (params.get('remix') === '1') {
        setInput('Make this plan mine: ');
        setTimeout(() => inputRef.current?.focus(), 300);
      }
    }
    // A category page's search ("Trains from Rome to Florence"): /?q=… fills
    // the box; nothing is sent until the traveler taps send (no AI spent).
    // The home page's Plan button adds go=1: the traveler already tapped
    // Plan, so it is sent once (review, Dec 27 2026). The address is
    // cleaned first, so a refresh never sends it again, and a conversation
    // already on this device is never added to without a tap.
    const q = (params.get('q') ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (q && !reuseId) {
      window.history.replaceState(null, '', '/planner');
      setInput(q);
      if (params.get('go') === '1' && !hadChat) setAutoAsk(q);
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
    const saved: Saved = { v: 1, messages, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history, planShown, dayOptions, board };
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(saved));
    } catch {
      /* storage full or blocked: the session still works */
    }
  }, [messages, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history, planShown, dayOptions, board, busy]);

  // The saved copy (and the PDF and shared page made from it) follows every
  // pick, swap and undo, also those made without a reply from Fujin.
  useEffect(() => {
    if (!loaded.current || busy || !trip || !save.id) return;
    // 'auto': the server keeps the traveler's word on sharing and shares a finished plan.
    const body = JSON.stringify({ id: save.id, plan: { ...trip, chosen: choices }, share: 'auto', forkedFrom: save.forkedFrom });
    if (body === synced.current || (!choices.length && !synced.current)) return;
    const t = setTimeout(() => {
      synced.current = body;
      fetch('/api/trips', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { trip?: { id: string; visibility: 'private' | 'public'; ownerPrivate?: boolean } } | null) => {
          // A finished plan goes public here; the bar says so at once.
          const t = j?.trip;
          if (t) setSave((v) => (v.id === t.id && v.visibility === t.visibility && Boolean(v.ownerPrivate) === Boolean(t.ownerPrivate) ? v : { ...v, id: t.id, visibility: t.visibility, ownerPrivate: t.ownerPrivate === true }));
        })
        .catch(() => {});
    }, 500);
    return () => clearTimeout(t);
  }, [busy, trip, save, choices]);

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
    async (textIn?: string, retryOf?: string, opts: { tap?: boolean; undoText?: string; fresh?: boolean } = {}) => {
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
      const snap: Snapshot = { messages: base, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history, planShown, dayOptions, board };
      setUndo(opts.undoText ? { text: opts.undoText, snap } : null);
      setSheet(null);
      stopped.current = false;
      const apiHistory = [...base.filter((m) => m.content && !m.error), userMsg].map((m) => ({ role: m.role, content: m.content }));
      const aiId = uid();
      setMessages([...base, userMsg, { id: aiId, role: 'assistant', content: '', status: 'Thinking…', since: Date.now() }]);
      // Before a plan exists, look for ready-made plans for the same place.
      // Saved plan first (owner, Dec 25 2026): when a saved public plan
      // answers this very request (same cities, same length, same budget),
      // no AI call is made until the traveller chooses "Plan fresh with AI".
      if (!trip) {
        const suggested = fetch(`/api/library/suggest?text=${encodeURIComponent(text)}`)
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { trips?: LibraryCard[] } | null) => j?.trips ?? [])
          .catch(() => [] as LibraryCard[]);
        if (!opts.tap && !opts.fresh && !retryOf) {
          const cards = await Promise.race([suggested, new Promise<LibraryCard[]>((r) => setTimeout(() => r([]), 2500))]);
          const same = cards.filter((c) => sameRequest(c, text));
          if (same.length) {
            setMessages([...base, userMsg, { id: aiId, role: 'assistant', content: 'A saved plan already matches this trip. No AI needed — it opens instantly, and links and prices are checked again when it opens.', saved: { cards: same, text } }]);
            return;
          }
        }
        suggested.then((trips) => {
          if (trips.length) setMessages((list) => list.map((m) => (m.id === aiId ? { ...m, ready: trips } : m)));
        });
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
      const closeTrip = () => {
        setOffer(null);
        setPlanShown(false);
        changing.current = null;
        synced.current = '';
        choicesRef.current = [];
        setChoices([]);
        setHistory({});
        setDayOptions({});
        setBoard(null);
        // Another trip is private again: a yes to sharing was for the last one.
        setSave(NEW_SAVE);
        setOpenedBooking(false);
      };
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
            save: { id: save.id, share: 'auto', forkedFrom: save.forkedFrom },
            profile,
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
                patchLast((m) => ({ ...m, status: String(ev.label ?? ''), ...(typeof ev.elapsedMs === 'number' ? { elapsed: Math.round(ev.elapsedMs / 1000) } : {}) }));
                break;
              case 'timing':
                if (typeof ev.firstPlanMs === 'number') patchLast((m) => ({ ...m, firstPlanS: Math.round((ev.firstPlanMs as number) / 1000) }));
                break;
              case 'new':
                // The message asks for another trip: the open one, its bar and
                // its total go now, whatever the reply brings. Undo brings it back.
                closeTrip();
                setTrip(null);
                setTripAt(null);
                setFlights(null);
                setStays({});
                setActivities({});
                setEvidence(EMPTY_EVIDENCE);
                planNow = null;
                if (trip) setUndo({ text: 'Started a new trip', snap });
                break;
              case 'trip':
                // A new destination is a new trip: the old picks, their
                // step history and the old saved trip don't carry over.
                if (ev.fresh === true) {
                  closeTrip();
                  setFlights(found.flights);
                  setStays(found.stays);
                  setActivities(found.activities);
                  setEvidence(found.evidence);
                  if (trip) setUndo({ text: `Started a new trip: ${(ev.trip as TripPlan).title}`, snap });
                } else {
                  // New dates or party: a live price picked earlier isn't live any more.
                  const pruned = pruneChoices(ev.trip as TripPlan, planNow, choicesRef.current);
                  const moved = changeNote(trip, ev.trip as TripPlan, pruned.kept);
                  const gone = pruned.dropped.length ? `No longer on the route, so taken out: ${pruned.dropped.map((c) => c.label).join(', ')}.` : '';
                  const note = moved || gone ? { text: [moved?.text, gone].filter(Boolean).join(' '), reprice: moved?.reprice ?? [] } : null;
                  if (note) patchLast((m) => ({ ...m, note }));
                  if (trip && !opts.tap) setUndo({ text: 'Plan updated', snap });
                  const kept = staleLiveChoices(planNow, ev.trip as TripPlan, pruned.kept);
                  choicesRef.current = kept;
                  setChoices(kept);
                }
                planNow = ev.trip as TripPlan;
                setTrip(planNow);
                setTripAt(aiId);
                break;
              case 'options': {
                const got = ev.result as OfferedOptions;
                const step = got.step;
                const city = step === 'stay' ? stayCity(planNow, choicesRef.current, got.options.find((x) => x.city)?.city ?? null) : null;
                // Cards for something already decided change it (or add to it)
                // on the page; they never restart the steps after it.
                const had = isStep(step) ? choicesRef.current.filter((c) => c.step === step && (step !== 'stay' || !c.city || !city || samePlace(c.city, city))) : [];
                const slot = changing.current && had.some((c) => slotOf(c) === changing.current) ? changing.current : undefined;
                const picks = had.filter((c) => !c.own);
                const mode = !had.length ? undefined : MULTI_STEPS.has(step as string) && picks.length && !slot ? ('add' as const) : ('change' as const);
                const target = slot ?? (had[0] ? slotOf(had[0]) : undefined);
                const o: Offer = { ...got, at: aiId, ...(mode ? { mode, ...(mode === 'change' ? { slot: target, keep: had.find((c) => slotOf(c) === target && !c.own)?.label } : {}), resume: offer && !offer.picked && offer.step !== step ? (offer.mode ? offer.resume : offer) : null } : {}) };
                changing.current = null;
                setBoard(null);
                setOffer(o);
                if (isStep(step)) setHistory((h) => ({ ...h, [histKey(step, city)]: mode ? { ...got, at: h[histKey(step, city)]?.at ?? aiId } : o }));
                break;
              }
              case 'days': {
                // Cards for every day: the page walks through them from here.
                const got = ev.options as DayOptions;
                setDayOptions((prev) => mergeDayOptions(prev, got));
                setOffer((o) => (o && !o.picked && (o.step === 'activities' || o.step === 'food') ? null : o));
                break;
              }
              case 'picks': {
                const all = sanitizeChosen(ev.chosen);
                choicesRef.current = all;
                setChoices(all);
                setOffer(null);
                setBoard(null);
                setPlanShown(true);
                setTripAt(aiId);
                setUndo({ text: 'Fujin filled in the plan', snap });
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
                setSave((prev) => ({ ...prev, id: String(ev.id), visibility: ev.visibility === 'public' ? 'public' : 'private', ownerPrivate: ev.ownerPrivate === true }));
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
          patchLast((m) => ({ ...m, error: "Couldn't reach Fujin. Check your connection, then tap Retry.", errorKind: 'network', status: undefined }));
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
    [input, busy, messages, trip, save, patchLast, flights, stays, activities, evidence, offer, tripAt, choices, history, planShown, dayOptions, board]
  );

  // The home page's Plan button: its request goes out once, as if typed.
  useEffect(() => {
    if (!autoAsk || busy || !loaded.current) return;
    const text = autoAsk;
    setAutoAsk(null);
    void send(text);
  }, [autoAsk, busy, send]);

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
    setPlanShown(b.planShown === true);
    setDayOptions(b.dayOptions ?? {});
    setBoard(b.board ?? null);
    setUndo(null);
    // The saved copy (and its PDF) goes back too: the saving effect above sees
    // the restored picks. Going back to no picks at all still counts.
    if (!b.choices?.length) synced.current ||= ' ';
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
    // No browser confirm box: where it is blocked the button did nothing at
    // all (owner, Dec 19, 2026). It clears at once, and Undo brings it back.
    const back: Snapshot | null = messages.length ? snapshot() : null;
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
    setUndo(back && !busy ? { text: 'New trip started', snap: back } : null);
    setSheet(null);
    setOpenedBooking(false);
    setPlanShown(false);
    setDayOptions({});
    setBoard(null);
    setWantsPdf(null);
    setSlim(false);
    changing.current = null;
    synced.current = '';
    setInput('');
    window.scrollTo(0, 0);
  };

  /** Everything as it stands now, for Undo. */
  const snapshot = (): Snapshot => ({ messages, trip, flights, stays, activities, evidence, save, offer, tripAt, choices, history, planShown, dayOptions, board });
  const setPicks = (next: ChosenItem[]) => {
    choicesRef.current = next;
    setChoices(next);
  };

  /** Swap, add or drop a pick on the page itself: the total follows at once, every other pick stays. */
  const applyHere = (next: ChosenItem[], text: string, resume: Offer | null) => {
    const id = uid();
    // Undo goes back to before the cards were reopened, to the step that was waiting.
    const snap = { ...snapshot(), offer: offer?.mode ? offer.resume ?? null : offer };
    setPicks(next);
    setMessages((list) => [...list, { id, role: 'assistant', content: text }]);
    setOffer(resume && !resume.picked ? { ...resume, at: id } : null);
    setTripAt(id);
    setUndo({ text: 'Plan updated', snap });
  };
  const skipped = (step: string, city: string | null): ChosenItem => ({ step, label: step === 'arrival' ? 'Own arrangement' : 'Skipped', usd: null, priceKind: 'none', source: null, checkedAt: null, bookUrl: null, city, place: null, own: true });

  const pick = (r: ResolvedOption, opts: { why?: string; photo?: KeptPhoto }) => {
    if (busy || !offer) return;
    const o = r.option;
    const step = offer.step;
    if (!isStep(step)) {
      setOffer({ ...offer, picked: o.label });
      return void send(o.label);
    }
    const city = step === 'stay' ? (offer.mode === 'change' ? offer.options.find((x) => x.city)?.city ?? null : stayCity(trip, choicesRef.current, o.city ?? null)) : o.city ?? null;
    // A ground pick is for one leg: it replaces that leg's pick only (Dec 25 audit).
    const item = withLeg(trip, chosenFrom(step, r, { why: opts.why, city: step === 'stay' ? trip?.stops.find((x) => city && samePlace(x.city, city))?.city ?? city : city, photo: opts.photo, terms: termsOf(r) || undefined }));
    const next = withChoice(choicesRef.current, item, offer.mode === 'change' && !item.leg ? offer.slot : undefined);
    if (offer.mode) return applyHere(next, pickNote(choicesRef.current, next, item, offer.mode === 'add'), offer.resume ?? null);
    const done = { ...offer, picked: o.label };
    setOffer(done);
    setPicks(next);
    setHistory((h) => ({ ...h, [histKey(step, item.city)]: done }));
    send(o.label, undefined, { tap: true, undoText: `${opts.why ? 'Fujin picked' : 'Chosen'}: ${o.label}` });
  };

  const skip = () => {
    if (busy || !offer || !isStep(offer.step)) return;
    const step = offer.step;
    const noun = nounOf(step);
    const city = step === 'stay' ? stayCity(trip, choicesRef.current, offer.options.find((x) => x.city)?.city ?? null) : null;
    const many = (trip?.stops.length ?? 0) > 1;
    const item = skipped(step, many ? city : null);
    if (offer.mode) {
      const rest = choicesRef.current.filter((c) => slotOf(c) !== offer.slot);
      // Removing one activity of several keeps the others.
      const gone = MULTI_STEPS.has(step) && rest.some((c) => c.step === step);
      const next = gone ? rest : withChoice(choicesRef.current, item, offer.slot);
      return applyHere(next, gone ? `Removed ${offer.keep ?? 'it'}. Everything else is kept.` : pickNote(choicesRef.current, next, item, false), offer.resume ?? null);
    }
    const done = { ...offer, picked: 'Skip' };
    setOffer(done);
    setPicks(withChoice(choicesRef.current, item));
    setHistory((h) => ({ ...h, [histKey(step, item.city)]: done }));
    // A transfer is arranged by the traveler; any other step is skipped.
    send(step === 'arrival' ? `I'll arrange my own ${noun}.` : `Skip the ${noun}${step === 'stay' && many && city ? ` in ${city}` : ''} step.`, undefined, { tap: true, undoText: `You'll do this yourself: ${noun}` });
  };

  const lastAiId = () => [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? '';
  const openHere = (o: Offer) => {
    setOffer(o);
    setSheet(null);
    requestAnimationFrame(() => lastMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const waiting = () => (offer && !offer.picked ? (offer.mode ? offer.resume ?? null : offer) : null);

  /** A cached fare, checked again with one search of the plan's flight leg (P0, Jan 2 2027). */
  const recheck = async (item: ChosenItem): Promise<'updated' | 'gone' | 'failed'> => {
    const body = trip ? recheckRequest(trip) : null;
    if (!body) return 'failed';
    const r = await fetch('/api/letsfg-fares', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) })
      .then((x) => x.json() as Promise<{ live?: boolean; reason?: string; observedAt?: string | null; itineraries?: LetsfgItinerary[] }>)
      .catch(() => null);
    if (!r || (!r.live && r.reason !== 'no_offers' && r.reason !== 'off_route')) return 'failed';
    const next = recheckedPick(item, matchRecheckedFare(item, r.itineraries ?? []), r.observedAt ?? new Date().toISOString());
    if (!next) return 'gone';
    setPicks(withChoice(choicesRef.current, next));
    return 'updated';
  };

  /** Open a pick's cards again. No restart: later picks are kept. */
  const reopen = (item: ChosenItem) => {
    if (busy) return;
    if (trip?.days.length && (item.step === 'activities' || item.step === 'food')) return openBoard(placePicks(trip, choicesRef.current).get(item)?.day ?? item.day ?? openDays(trip, choicesRef.current)[0] ?? trip.days[0].day);
    const h = cardsFor(history, item);
    if (!h) {
      // Fujin picked this one, so there are no cards to go back to: ask for some.
      changing.current = slotOf(item);
      setSheet(null);
      const there = item.step === 'stay' && item.city ? `stay in ${item.city}` : nounOf(item.step);
      return void send(`Show me other ${there.slice(0, 40)} options: to compare.`, undefined, { tap: true });
    }
    openHere({ ...h, at: lastAiId(), picked: undefined, reopened: true, mode: 'change', slot: slotOf(item), keep: item.own ? undefined : item.label, resume: waiting() });
  };
  /** One more activity or meal: the cards not taken yet, or fresh ones. */
  const addMore = (step: string) => {
    if (busy) return;
    if (trip?.days.length) return openBoard(openDays(trip, choicesRef.current)[0] ?? trip.days[0].day);
    const h = history[step];
    const left = (h?.options ?? []).filter((x) => !choicesRef.current.some((c) => c.step === step && c.label === x.label));
    if (!h || left.length < 2) {
      setSheet(null);
      return void send(`Show me other ${nounOf(step)} options: something different.`, undefined, { tap: true });
    }
    openHere({ ...h, options: left, at: lastAiId(), picked: undefined, reopened: true, mode: 'add', resume: waiting() });
  };
  const remove = (item: ChosenItem) => {
    if (busy) return;
    if (trip?.days.length && (item.step === 'activities' || item.step === 'food')) {
      // The last thing on a day: the day is free now, and the message says so.
      const day = placePicks(trip, choicesRef.current).get(item)?.day;
      const left = choicesRef.current.filter((c) => c !== item);
      const emptied = day !== undefined && openDays(trip, left).includes(day);
      return applyHere(emptied ? [...left, freeDay(day)] : left, `Removed ${item.label}. ${emptied ? `Day ${day} is free now.` : 'Everything else is kept.'}`, waiting());
    }
    const rest = choicesRef.current.filter((c) => slotOf(c) !== slotOf(item));
    const next = rest.some((c) => c.step === item.step) || item.step === 'extras' ? rest : [...rest, skipped(item.step, null)];
    applyHere(next, `Removed ${item.label}. Everything else is kept.`, waiting());
  };
  const addIdea = (idea: Idea) => {
    if (busy || !trip) return;
    const item = draftPick(trip, idea.activity, idea.day, idea.city);
    const next = withChoice(choicesRef.current, item);
    applyHere(next, pickNote(choicesRef.current, next, item, true), waiting());
  };
  const toggleExtra = (x: Extra) => {
    const item: ChosenItem = { ...skipped('extras', null), label: x.label, own: false };
    const on = choicesRef.current.some((c) => slotOf(c) === slotOf(item));
    setPicks(on ? choicesRef.current.filter((c) => slotOf(c) !== slotOf(item)) : withChoice(choicesRef.current, item));
  };
  /** Go to a step from the plan: its cards if they were shown, else new ones. */
  const goTo = (step: string) => {
    setSheet(null);
    if (step === 'activities' && trip?.days.length) return openBoard(openDays(trip, choicesRef.current)[0] ?? trip.days[0].day);
    if (openOffer?.step === step) return void requestAnimationFrame(() => lastMsgRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    send(`Next: show me ${nounOf(step)} options.`, undefined, { tap: true });
  };

  // ---- the days: picked on the page, no message per tap ----------------
  const toTop = () => requestAnimationFrame(() => boardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  const openBoard = (day: number) => {
    setSheet(null);
    setBoard(day);
    toTop();
  };
  const toggleOption = (o: DayOption, r: ResolvedOption, photo?: KeptPhoto) => {
    if (busy || !trip || !o.day) return;
    setBoard(o.day);
    const had = picksOn(trip, choicesRef.current, o.day).find((c) => c.label.trim().toLowerCase() === o.label.trim().toLowerCase());
    if (had) return takeOut(had);
    // Its own Undo: an older one left standing would take this pick away with it.
    setUndo({ text: `Added: ${o.label}`, snap: snapshot() });
    const step = isMeal(o.slot) ? 'food' : 'activities';
    setPicks(withChoice(choicesRef.current, chosenFrom(step, r, { city: o.city ?? null, photo, terms: termsOf(r) || undefined })));
  };
  const takeOut = (item: ChosenItem) => {
    setUndo({ text: `Removed: ${item.label}`, snap: snapshot() });
    setPicks(choicesRef.current.filter((x) => x !== item));
  };
  const keepFree = (day: number) => {
    if (busy || !trip) return;
    const gone = new Set(picksOn(trip, choicesRef.current, day));
    setUndo({ text: `Day ${day} is free`, snap: snapshot() });
    setPicks(withChoice(choicesRef.current.filter((c) => !gone.has(c)), freeDay(day)));
    const next = openDays(trip, choicesRef.current)[0];
    setBoard(next ?? day);
    if (next) toTop();
  };
  /** Fresh cards for one day, or for every day still open. */
  const moreFor = (day: number | null, undoText?: string) =>
    send(day ? `Show me other day ${day} options: something different.` : 'Show me other day options: for every open day.', undefined, { tap: true, undoText });
  /** Fujin's Best value for each part of the day that has nothing yet. */
  const fillDays = (days: number[], all = false) => {
    if (busy || !trip || !days.length) return;
    const snap = snapshot();
    let next = choicesRef.current;
    for (const day of days) {
      const cards = dayBoard(trip, day, dayOptions, next);
      const taken = picksOn(trip, next, day).map((c) => c.slot ?? (c.step === 'food' ? 'dinner' : 'afternoon'));
      for (const slot of slotsToFill(trip, cards, taken)) {
        const best = bestPick(orderByTier(cards[slot].map((o) => resolveOption(o, null, {}, activities))));
        if (best) next = withChoice(next, chosenFrom(isMeal(slot) ? 'food' : 'activities', best.pick, { why: best.why, city: best.pick.option.city ?? null, terms: termsOf(best.pick) || undefined }));
      }
    }
    const left = openDays(trip, next).filter((d) => days.includes(d));
    const filled = days.length - left.length;
    if (filled) setPicks(next);
    // Days with no ideas to pick from: ask Fujin for some, never a button that does nothing.
    if (left.length) {
      setBoard(left[0]);
      fillNext.current = all;
      return void moreFor(left.length === 1 ? left[0] : null, filled ? `Fujin filled ${filled} ${filled === 1 ? 'day' : 'days'}` : undefined);
    }
    setUndo({ text: days.length === 1 ? `Fujin filled day ${days[0]}` : `Fujin filled ${days.length} days`, snap });
    setBoard(days.length === 1 ? days[0] : openDays(trip, next)[0] ?? days[days.length - 1]);
  };
  // "You pick all days" needed more ideas first: finish it once they are here.
  useEffect(() => {
    if (busy || !fillNext.current) return;
    fillNext.current = false;
    const open = openDays(trip, choicesRef.current).filter((d) => trip && slotsToFill(trip, dayBoard(trip, d, dayOptions, choicesRef.current), []).length);
    if (open.length) fillDays(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);
  const daysDone = () => {
    if (!trip) return;
    const left = openDays(trip, choicesRef.current);
    if (left.length) return openBoard(left[0]);
    setBoard(null);
    const next = nextStep(choicesRef.current, trip);
    if (next && !(offer && !offer.picked)) send(`Next: show me ${nounOf(next)} options.`, undefined, { tap: true });
  };

  /** The PDF of exactly what is on screen: saved first, and only for a signed-in traveler. */
  const downloadPdf = async () => {
    const id = save.id;
    if (!id || !trip) return setSheet('trip');
    const body = JSON.stringify({ id, plan: { ...trip, chosen: choicesRef.current }, share: 'auto', forkedFrom: save.forkedFrom });
    synced.current = body;
    const saved = await fetch('/api/trips', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const at: string = saved?.trip?.id ?? id;
    if (at !== id) setSave((v) => ({ ...v, id: at }));
    // Not signed in: the sign-in panel, titled for the download, which
    // comes back to /?pdf=<id> and so straight into the download.
    if (account.signedIn) window.location.assign(`/api/trips/${at}/download`);
    else authUi.open({ mode: 'sign-in', context: 'pdf', returnTo: `/?pdf=${at}` });
  };
  useEffect(() => {
    if (!wantsPdf || !account.signedIn) return;
    setWantsPdf(null);
    window.location.assign(`/api/trips/${wantsPdf}/download`);
  }, [wantsPdf, account.signedIn]);

  const build = () => {
    setSheet(null);
    setBoard(null);
    send(BUILD, undefined, { tap: true });
  };

  const empty = messages.length === 0;
  useEffect(() => {
    if (empty) setPane('chat');
  }, [empty]);
  const showPlan = () => {
    if (wide) planPaneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else {
      setPane('plan');
      window.scrollTo(0, 0);
    }
  };
  const counted = countedTurns(messages.filter((m) => m.role === 'user').map((m) => m.content), choices);
  const freeLeft = Math.max(0, FREE_MESSAGES - counted);
  const gated = !unlocked && messages.some((m) => m.gate);
  const lastAi = [...messages].reverse().find((m) => m.role === 'assistant')?.id ?? null;
  const openOffer = offer && !offer.picked && offer.step !== 'plan' && board === null ? offer : null;
  const offerAnchor = offer && messages.some((m) => m.id === offer.at) ? offer.at : offer ? lastAi : null;
  // A ready-made trip nobody has picked from is a plan already, not an open step.
  const readyMade = planShown && !choices.length;
  const toGo = trip && !readyMade ? nextStep(choices, trip) : null;
  const firstCity = trip?.stops?.[0]?.city;
  const extras = useMemo(() => tripExtras(affiliates, firstCity), [affiliates, firstCity]);
  const failed = Boolean(messages[messages.length - 1]?.error);
  // An earlier reply's total goes once the trip's own is another one.
  const realSums = [planTotal(trip, choices).totalUsd, chosenTotal(choices).totalUsd, ...(trip?.budgetUsd ? [trip.budgetUsd] : [])];
  // A pick whose reply brought no next cards never leaves the traveler stuck.
  // The days are filled on the page itself, whatever the reply brought.
  const boardDay = !trip?.days.length || busy || gated || openOffer || readyMade ? null : board !== null ? Math.min(board, trip.days.length) : toGo === 'activities' ? openDays(trip, choices)[0] ?? null : null;
  const upNext = !busy && !openOffer && boardDay === null && toGo && !failed ? toGo : null;
  const upNextNoun = upNext ? nounOf(upNext) : undefined;
  // Every step is decided: the extras that fit, then the plan.
  const extrasOpen = Boolean(trip && !busy && !openOffer && !toGo && !planShown && boardDay === null && choices.length && extras.length);
  const previous = [...choices].reverse().find((c) => c.step !== 'extras') ?? null;
  // The plan appears only once every step is decided (or was never asked:
  // "Just build it", a ready-made trip). Until then the trip bar opens what
  // has been chosen so far.
  const planReady = !busy && !openOffer && !toGo && !extrasOpen && boardDay === null;
  const planAnchor = trip && planReady ? lastAi : null;
  // Past choices: offered for saving once the plan is ready, saved only on Save.
  const saveAdd = trip && planReady && !gated && save.id && !askedSave.includes(save.id) && choices.filter((c) => !c.own).length >= 2 ? picksToSave(trip, choices, profile) : null;
  const saveOfferLine = saveAdd ? picksToSaveLine(saveAdd) : '';
  const saveOffer = saveAdd && saveOfferLine && save.id ? { id: save.id, add: saveAdd } : null;
  const action = tripAction(trip, choices, openedBooking, Boolean(save.id));
  const spoken = choices.length ? `${planStatus(trip, choices) ?? `${stepCount(trip, choices).done} of ${stepCount(trip, choices).of} steps chosen`}. Total ${formatUsd(planTotal(trip, choices).totalUsd)}.${toGo ? ` Next: ${nounOf(toGo)}.` : ''}` : '';
  const lineOf = (c: ChosenItem) => (
    <ChosenLine key={slotOf(c)} item={c} trip={trip} affiliates={affiliates} busy={busy} onReopen={reopen} onAdd={MULTI_STEPS.has(c.step) && !c.own && c === [...choices].reverse().find((x) => x.step === c.step) ? () => addMore(c.step) : undefined} onBooked={() => setOpenedBooking(true)} onRecheck={recheck} />
  );
  const onAction = () => {
    if (action === 'pdf' && save.id) void downloadPdf();
    else setSheet(action === 'book' ? 'book' : 'trip');
  };
  const tripView = (booking: boolean) =>
    trip && (
      <TripView
        trip={trip}
        chosen={choices}
        onAddIdea={addIdea}
        onRemove={remove}
        onStep={goTo}
        onDay={openBoard}
        onPdf={() => void downloadPdf()}
        onBuild={build}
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
        onBooked={() => setOpenedBooking(true)}
      />
    );

  const toast = undo && (
    <div className={s.toast} role="status">
      <span>{undo.text}</span>
      <button type="button" onClick={undoLast}>
        Undo
      </button>
      <button type="button" onClick={() => setUndo(null)} aria-label="Dismiss">
        <X size={15} aria-hidden />
      </button>
    </div>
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
    <div className={s.app}>
      <SiteTop
        active="/planner"
        theme={theme}
        onThemeToggle={toggleTheme}
        account={<AccountButton />}
      >
        {!empty && (
          <button type="button" className={s.textBtn} onClick={reset}>
            <Plus size={16} aria-hidden /> New trip
          </button>
        )}
        {!empty && saved.length > 0 && (
          <button type="button" className={s.textBtn} onClick={() => setSheet('saved')} aria-label={`Saved places, ${saved.length}`}>
            <Heart size={16} aria-hidden />{` ${saved.length}`}
          </button>
        )}
      </SiteTop>

      <main className={empty ? `${s.column} ${s.columnWide}` : s.split} data-pane={pane} aria-label="Plan a trip with Fujin AI">
        {empty ? (
          <Welcome
            remembered={profileSummary(profile)}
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
          <>
          <div className={s.paneTabs} role="tablist" aria-label="Chat or plan" data-testid="planner-pane-tabs">
            <button type="button" role="tab" aria-selected={pane === 'chat'} className={s.paneTab} onClick={() => setPane('chat')}>
              Chat
            </button>
            <button type="button" role="tab" aria-selected={pane === 'plan'} className={s.paneTab} onClick={() => setPane('plan')}>
              Plan
            </button>
          </div>
          <section className={s.chatPane} aria-label="Chat with Fujin AI" data-testid="planner-chat-pane">
          <div className={s.thread}>
            {messages.map((m, i) => {
              const last = i === messages.length - 1;
              const lines = choices.filter((c) => c.step !== 'extras' && cardsFor(history, c)?.at === m.id && !(offer?.mode === 'change' && offer.slot === slotOf(c)) && !(offer?.picked && offer.at === m.id && offer.step === c.step));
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
                        <BrandHead size={32} />
                      </span>
                      <div className={s.aiMsg}>
                        {m.content && <RichText text={withoutOldTotals(m.content, realSums)} />}
                        {m.status && (
                          <div className={s.status}>
                            <span className={s.typing} aria-hidden>
                              <i />
                              <i />
                              <i />
                            </span>{` ${/(Checking|Finding|Lining)/.test(m.status) ? '' : m.status}`}
                            <StageTime since={m.since} elapsed={m.elapsed} firstPlanS={m.firstPlanS} />
                          </div>
                        )}
                        {m.note && (
                          <div className={s.changeNote}>
                            <span>{m.note.text}</span>
                            {last && !busy && m.note.reprice.filter((x) => choices.some((c) => c.step === x)).map((x) => {
                              const noun = FLOW_STEPS.find((f) => f.key === x)?.noun ?? x;
                              return (
                                <button key={x} type="button" className={s.linklike} onClick={() => send(`Show me other ${noun} options: priced for the new trip.`)}>{`Re-price ${noun}`}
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
                        {m.saved && !trip && !busy && <SavedFirst cards={m.saved.cards} onOpen={openLibraryTrip} onFresh={() => send(m.saved?.text, m.id, { fresh: true })} />}
                      </div>
                    </div>
                  )}
                  {lines.map(lineOf)}
                  {offer && m.id === offerAnchor && (offer.picked || board === null) && (
                    <ChoiceCards
                      key={`${offer.step}-${offer.at}-${offer.options[0]?.label}`}
                      offer={offer}
                      trip={trip}
                      foldedLine={choices.filter((c) => c.step === offer.step && (offer.step !== 'stay' || cardsFor(history, c)?.at === offer.at)).map(lineOf)}
                      previous={previous ? nounOf(previous.step) : null}
                      canBuild={Boolean(trip && toGo && offer.step !== 'destination')}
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
                      onAnswer={(t) => send(t)}
                      onKeep={() => setOffer(offer.resume ? { ...offer.resume, at: lastAiId() } : null)}
                      onPrevious={() => previous && reopen(previous)}
                      onBuild={build}
                      onBooked={() => setOpenedBooking(true)}
                    />
                  )}
                  {last && busy && m.status && m.status !== 'Thinking…' && !openOffer && <SearchingCards line={waitLine(m.status) ?? ''} onCancel={stop} />}
                  {trip && boardDay !== null && m.id === lastAi && (
                    <div ref={boardRef} className={s.boardAnchor}>
                      <DayBoard
                        trip={trip}
                        day={boardDay}
                        offered={dayOptions}
                        chosen={choices}
                        activities={activities}
                        affiliates={affiliates}
                        busy={busy}
                        planKey={save.id ?? sessionKey}
                        saved={savedKeys}
                        onSave={saveForLater}
                        onDay={openBoard}
                        onToggle={toggleOption}
                        onRemove={takeOut}
                        onFree={keepFree}
                        onFillDay={(d) => fillDays([d])}
                        onFillAll={() => fillDays(openDays(trip, choicesRef.current), true)}
                        onMore={(d) => {
                          setBoard(d);
                          moreFor(d);
                        }}
                        onDone={daysDone}
                        onBooked={() => setOpenedBooking(true)}
                      />
                      {toGo && (
                        <div className={s.nextRow}>
                          <button type="button" className={s.chipSm} disabled={busy} onClick={build}>
                            Just build it
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                  {extrasOpen && m.id === lastAi && (
                    <ExtrasStep extras={extras} chosen={new Set(choices.filter((c) => c.step === 'extras').map((c) => c.label))} busy={busy} onToggle={toggleExtra} onDone={() => setPlanShown(true)} onBooked={() => setOpenedBooking(true)} />
                  )}
                  {trip && m.id === planAnchor && !wide && (
                    <div className={s.nextRow}>
                      <button type="button" className={s.smallBtn} onClick={showPlan} data-testid="see-plan">
                        See your plan
                      </button>
                    </div>
                  )}
                </Fragment>
              );
            })}
            {!gated && !busy && !openOffer && boardDay === null && !extrasOpen && !failed && trip && (
              <div className={s.nextRow}>
                {upNextNoun && (
                  <button type="button" className={s.smallBtn} onClick={() => send(`Next: show me ${upNextNoun} options.`, undefined, { tap: true })}>{`Next: ${upNextNoun}`}
                  </button>
                )}
                {upNextNoun && choices.length > 0 && previous && (
                  <button type="button" className={s.chipSm} onClick={() => reopen(previous)}>
                    Change previous step
                  </button>
                )}
                {upNextNoun && (
                  <button type="button" className={s.chipSm} onClick={build}>
                    Just build it
                  </button>
                )}
                {(upNextNoun ? [] : REFINERS).map((t) => (
                  <button key={t} type="button" className={s.chipSm} onClick={() => send(t)}>
                    {t}
                  </button>
                ))}
              </div>
            )}
            {saveOffer && (
              <div className={s.saveOffer} role="group" aria-label="Save for next time">
                <p>{`Save these for your next trip? ${saveOfferLine}`}</p>
                <button type="button" className={s.smallBtn} onClick={() => answerSave(saveOffer.id, saveOffer.add)}>
                  Save
                </button>
                <button type="button" className={s.chipSm} onClick={() => answerSave(saveOffer.id, null)}>
                  No thanks
                </button>
              </div>
            )}
          </div>
        <div className={s.dock}>
          <div className={s.dockInner}>
            {toast}
            {trip && <TripBar trip={trip} chosen={choices} current={openOffer?.step ?? (boardDay !== null ? 'activities' : null) ?? (extrasOpen ? 'extras' : toGo)} action={action} slim={slim} onOpen={showPlan} onAction={onAction} />}
            {composer}
            {!unlocked && !gated && counted > 0 ? (
              <p className={s.freeLeft}>
                {freeLeft > 0 ? `${freeLeft} typed message${freeLeft === 1 ? '' : 's'} left; tapping cards is free · ` : 'Keep tapping cards for free · '}
                <a
                  href={signUpHref}
                  onClick={(e) => {
                    e.preventDefault();
                    authUi.open({ mode: 'sign-up', context: 'planner', returnTo: '/planner' });
                  }}
                >
                  Sign up free for unlimited planning
                </a>
              </p>
            ) : (
              <p className={s.fineprint}>Fujin AI can make mistakes. Prices are estimates unless marked live.</p>
            )}
          </div>
        </div>
          </section>
          {(wide || pane === 'plan') && (
            <aside ref={planPaneRef} className={s.planPane} aria-label="Your plan" data-testid="planner-plan-pane">
              {trip ? (
                tripView(false)
              ) : (
                <div className={s.planEmpty}>
                  <b>Your plan builds here</b>
                  <p>As you choose flights, a stay and things to do, the days, the map and the prices appear on this side.</p>
                </div>
              )}
            </aside>
          )}
          </>
        )}
      </main>

      <div className={s.srOnly} aria-live="polite">
        {spoken}
      </div>

      {empty && toast && <div className={s.toastAlone}>{toast}</div>}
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
/** Desktop split from 1024px; below that the Chat | Plan switch. */
function useWide(): boolean {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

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
  const { open } = useAuthUi();
  return (
    <div className={authStyles.gate} data-testid="planner-gate">
      <b>Create free account to continue planning</b>
      <p>{`You've used your ${FREE_MESSAGES} free typed messages. A free account keeps the chat going and lets you download your trip as a PDF. No password: we email you a sign-in link. Your plan and choices stay here either way.`}</p>
      <div className={authStyles.gateBtns}>
        <button type="button" className={authStyles.primary} onClick={() => open({ mode: 'sign-up', context: 'planner', returnTo: '/planner' })}>
          Create free account
        </button>
        <button type="button" className={authStyles.secondary} onClick={() => open({ mode: 'sign-in', context: 'planner', returnTo: '/planner' })}>
          Sign in
        </button>
      </div>
    </div>
  );
}
