'use client';
// Fujin AI 2.0 — brand-new chat (Dec 1, 2026). Restart the experience,
// keep the engine: POST /api/fujin streaming + askFujin fallback +
// buildPlan client-side, the live PriceAnchor, ranked options, revision
// with undo, preference memory, deal veracity, checked-at tuples, the
// approval gate and opt-in price alerts.
//
// Dec 9, 2026 — Layla-style single column (user feedback after live
// test): the split screen is gone. One centered column, chat is the
// page, the plan renders inline as cards with progressive reveal
// (summary → resources → day-by-day collapsed), a sticky bottom stack
// carries chips + input and, once a plan exists, tier + all-in total
// + Book. "Your trip resources" lists Flights / Stay / Activities /
// Car, every card clickable to book on the provider's site. Book
// opens a booking sheet in the column; saving a booking request is
// the secondary "Ask the FujinTrip team" path. One all-in total
// everywhere (lib/displayTotals). The landing is greeting + Discover
// only — a restored trip waits behind a compact saved-trip card.
//
// The old chat (components/FujinChat.tsx) is untouched and stays in the
// repo. This component has the same props contract as <Chat> plus
// onAddAlert / onRemoveAlert (FujinApp owns alerts) and an optional
// alertKeys set so the toggle reflects alerts set in My Trips.
// Same localStorage keys as the old chat — trips and plans saved by
// the old chat open here. No new pricing, planning or fare logic: only
// presentation + the version stack, the fare-observation log and the
// honest slots.
import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { CITY_PHOTOS, GLOBAL_DESTINATIONS } from '../lib/data';
import {
  askFujin, applyRevision, buildPlan, findMonth, findOrigin, findOriginAnswer, MONTH_NAMES, parseDuration, parseKidAges, parseMonthDayHint, parseRevision, parseTierPreference,
  routeKeyForDestination, stopsForRoute, tripDays, type MonthDayHint, type Plan, type RouteOverride,
} from '../lib/planner';
import { buildTripCard, CITY_INFO, suggestedStart, type TripCard } from '../lib/tripCard';
import { parseLiveFares, type LiveFares } from '../lib/duffel';
import { formatCheckedAt, parsePriceAnchor, pickAnchoredFlight, type PriceAnchor } from '../lib/priceAnchor';
import { mergeProfile, parsePreferenceSignals, profileLine, profileSummary, tierForBudgetBand, type TravelerProfile } from '../lib/preferences';
import { parsePassportExpiry, parsePassportExpiryValue } from '../lib/passport';
import { parseHHMM, parseLandingTime, parseDepartureTime } from '../lib/arrival';
import { paceFromProfile } from '../lib/pace';
import { interfaceState } from '../lib/interface';
import { useTheme } from '../lib/theme';
import { gateDecision } from '../lib/auth';
import { AccountButton, SavePdfGateNotice, useAccount } from '../components/AccountGate';
import PlanPdfPayment from '../components/PlanPdfPayment';
import type { SavedDetail } from '../lib/savedTrips';
import type { TrendObservation } from '../lib/duffel';
import type { CityVoices } from '../lib/localVoices';
import type { ForecastByCity } from '../lib/daySwap';
import type { TonightResult } from '../lib/food';
import { createPriceAlert, priceAlertKey, type PriceAlert } from '../lib/priceAlerts';
import {
  emptyPlanHistory, lightenDay, pushVersion, redoVersion, revisionLabel, swapCrowdedSpot, undoVersion,
  type PlanHistory, type PlanVersion,
} from '../lib/planVersions';
import {
  appendFareObservations, FARE_OBSERVATIONS_KEY, parseFareObservations, thirtyDayLow,
  type FareObservation,
} from '../lib/fareObservations';
import { displayTotals } from '../lib/displayTotals';
import { buildResources } from '../lib/resources';
import { SafeImg, FUJIN_IMG, type Trip } from './FujinChat';
import GenerativeMessage from './fujin2/GenerativeMessage';
import DayStrip from './fujin2/DayStrip';
import ComparisonTable from './fujin2/ComparisonTable';
import RankedOptions from './fujin2/RankedOptions';
import DealVeracityBadge from './fujin2/DealVeracityBadge';
import { type PriceKind } from './fujin2/PriceChip';
import PreferenceChips from './fujin2/PreferenceChips';
import UndoBar from './fujin2/UndoBar';
import PriceAlertToggle from './fujin2/PriceAlertToggle';
import PlanHeader from './fujin2/PlanHeader';
import TripSummary2 from './fujin2/TripSummary2';
import DiscoverCards from './fujin2/DiscoverCards';
import WelcomeReel from './fujin2/WelcomeReel';
import ResourcesList from './fujin2/ResourcesList';
import type { StayOptionsData } from './fujin2/StayOptions';
import type { RatingChipData } from './fujin2/RatingChip';
import { EMPTY_AFFILIATES, type AffiliateConfig } from '../lib/bookLinks';
import BookingSheet from './fujin2/BookingSheet';
import Expander from './fujin2/Expander';
import { ignavBookingRequest } from '../lib/fareOptions';
import type { IgnavItinerary } from '../lib/ignav';

const TripMap = dynamic(() => import('../components/TripMap'), {
  ssr: false,
  loading: () => (
    <div className="map-skeleton" aria-label="Loading the map">
      <div className="skeleton" style={{ flex: 1, borderRadius: 16 }} />
      <p style={{ fontSize: 13, color: '#666', margin: 0 }}>Loading the map…</p>
    </div>
  ),
});

type ServerParsed = {
  destination: string; travelers: number; reply: string; missing: string[]; tips?: string[]; kids?: number[];
  routeOverride?: RouteOverride; tier?: number; cityVoices?: CityVoices[];
};

const fmtDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

type LastParsed = {
  destination: string;
  travelers: number;
  origin?: string;
  month?: number;
  durationDays?: number;
  startDayHint?: MonthDayHint;
  routeKey?: string;
  kids?: number[];
  routeOverride?: RouteOverride;
  sourceTips?: Record<string, string>;
  passportExpiry?: { month: number; year: number };
  landingTime?: string;
  departureTime?: string;
};

// The S0 photo: Kyoto, from the verified pool in lib/data.ts.
const S0_PHOTO = GLOBAL_DESTINATIONS.find((d) => d.name === 'Kyoto')?.image ?? null;

function photoForDestination(destination: string, firstCity?: string): string | null {
  if (firstCity && CITY_PHOTOS[firstCity]) return CITY_PHOTOS[firstCity];
  const own = GLOBAL_DESTINATIONS.find((d) => d.name === destination)?.image;
  if (own) return own;
  if (firstCity) {
    const byCity = GLOBAL_DESTINATIONS.find((d) => d.name === firstCity)?.image;
    if (byCity) return byCity;
  }
  return null;
}

function photoForCity(city: string): string | null {
  if (CITY_PHOTOS[city]) return CITY_PHOTOS[city];
  return GLOBAL_DESTINATIONS.find((d) => d.name === city)?.image ?? null;
}

export function Chat2({ onParsed, onSaveTrip, onWatchPrices, bookedDestinations, watches, seed, onSeedUsed, onShareReel, trips, profile, onProfileChange, emergencyContact, embassyNumber, onEmbassyChange, onAddAlert, onRemoveAlert, alertKeys, onDiscoverSelect }: {
  onParsed?: (t: { destination: string; travelers: number; kids?: number[] }) => void;
  onSaveTrip: (label: string, status: string, destination?: string) => void;
  onWatchPrices: (w: Omit<import('./FujinChat').PriceWatch, 'id' | 'baselineAt' | 'lastCheckedAt'>) => void;
  bookedDestinations: string[]; watches: import('./FujinChat').PriceWatch[];
  // Fujin MCP deep link (Dec 9, 2026): origin/travelers/duration/
  // month/tier ride the seed when the link carried them, so the chat
  // opens on the same trip the MCP quoted.
  seed?: { destination: string; cities: string[]; sourceTips?: Record<string, string>; theme?: 'food'; origin?: string; travelers?: number; durationDays?: number; month?: number; tier?: number } | null;
  onSeedUsed?: () => void; onShareReel?: (destination: string) => void; trips: Trip[];
  profile: TravelerProfile; onProfileChange: (p: TravelerProfile) => void;
  emergencyContact: { name: string; phone: string }; embassyNumber: string; onEmbassyChange: (v: string) => void;
  onAddAlert?: (alert: PriceAlert) => void; onRemoveAlert?: (key: string) => void; alertKeys?: Set<string>;
  onDiscoverSelect?: (destination: string, cities: string[], theme?: 'food') => void;
}) {
  const GREETING = 'Tell me where. I’ll plan the rest.';
  const [msgs, setMsgs] = useState<{ who: string; text: string; tips?: string[] }[]>([{ who: 'ai', text: GREETING }]);
  const [input, setInput] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const conversationEndRef = useRef<HTMLDivElement>(null);
  const planSummaryRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [choice, setChoice] = useState(1);
  const [lastParsed, setLastParsed] = useState<LastParsed | null>(null);
  const [lastMissing, setLastMissing] = useState<string[]>([]);
  const [thinking, setThinking] = useState<'thinking' | 'searching' | null>(null);
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const thinkingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [liveFares, setLiveFares] = useState<LiveFares | null>(null);
  const [priceAnchor, setPriceAnchor] = useState<PriceAnchor | null>(null);
  const [selectedDay, setSelectedDay] = useState(1);
  const [confirmDismissed, setConfirmDismissed] = useState(false);
  const [tripsOpen, setTripsOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const [actionMsg, setActionMsg] = useState('');
  const [pdfNotice, setPdfNotice] = useState('');
  const [pdfPay, setPdfPay] = useState(false);
  const [pdfClientSecret, setPdfClientSecret] = useState('');
  const [pdfPaymentIntentId, setPdfPaymentIntentId] = useState('');
  const account = useAccount();
  const [pdfGate, setPdfGate] = useState(false);
  useEffect(() => { if (account.signedIn) setPdfGate(false); }, [account.signedIn]);
  const profileLineRef = useRef('');
  // Fujin AI 2.0 state: plan versions (undo/redo), price-alert opt-in,
  // the traveller-stated sale price for the deal badge, Local Voices
  // material for day-level swaps, and the device-local fare log.
  const [history, setHistory] = useState<PlanHistory<LastParsed>>(() => emptyPlanHistory<LastParsed>());
  const [undoVisible, setUndoVisible] = useState(false);
  const [undoLabel, setUndoLabel] = useState('');
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [alertOn, setAlertOn] = useState(false);
  const [alertMsg, setAlertMsg] = useState('');
  const [salePrice, setSalePrice] = useState<number | null>(null);
  const [cityVoices, setCityVoices] = useState<CityVoices[]>([]);
  // Layla Phase 2 — per-day extras for the plan. Weather: the Open-Meteo
  // forecast for the trip's stop cities (POST /api/weather). Food: the
  // Wikivoyage Eat listing per stop city (POST /api/food, one call per
  // city). Either fetch failing leaves that line absent — never a guessed
  // forecast or an invented restaurant.
  const [forecast, setForecast] = useState<{ byCity: ForecastByCity; checkedAt: string | null } | null>(null);
  const [foodByCity, setFoodByCity] = useState<Record<string, TonightResult>>({});
  // Connect-sources (Dec 9, 2026): public affiliate config + LiteAPI
  // stay options + Google rating chips. All start empty — absent
  // config/keys render exactly the estimate-only cards as before.
  const [affiliates, setAffiliates] = useState<AffiliateConfig>(EMPTY_AFFILIATES);
  const [stayOptionsByCity, setStayOptionsByCity] = useState<Record<string, StayOptionsData>>({});
  const [ratings, setRatings] = useState<Record<string, RatingChipData | null>>({});
  const [observations, setObservations] = useState<FareObservation[]>([]);
  const tierPickedRef = useRef(false);
  // Dec 9 column state: booking sheet, opened-link confirmation, and
  // the restored-trip gate (landing = greeting + Discover only until
  // the traveler opens their saved trip or starts talking).
  const [sheetOpen, setSheetOpen] = useState(false);
  const [openedMsg, setOpenedMsg] = useState('');
  const [askTeamMsg, setAskTeamMsg] = useState('');
  const [pendingRestore, setPendingRestore] = useState(false);
  const explicitTierRef = useRef<number | null>(null);
  const firstScrollRef = useRef(true);

  const stopThinking = () => {
    if (thinkingTimerRef.current) clearTimeout(thinkingTimerRef.current);
    thinkingTimerRef.current = null;
    setThinking(null);
    setStreamingText(null);
  };

  const showUndoBar = (label: string) => {
    setUndoLabel(label);
    setUndoVisible(true);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    // The bar auto-dismisses after 30s; the snapshot stays on the stack.
    undoTimerRef.current = setTimeout(() => setUndoVisible(false), 30000);
  };

  const scrollToConversationEnd = () => {
    conversationEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  };
  const scrollToPlanSummary = () => {
    // After the render that mounts the summary card.
    requestAnimationFrame(() => {
      planSummaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  };

  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      const obsRaw = localStorage.getItem(FARE_OBSERVATIONS_KEY);
      if (obsRaw) setObservations(parseFareObservations(JSON.parse(obsRaw)));
    } catch {}
    try {
      const t = localStorage.getItem('fujintrip-current-trip');
      let restored: LastParsed | null = null;
      if (t) {
        const p = JSON.parse(t) as { destination?: unknown; travelers?: unknown; origin?: unknown; month?: unknown; durationDays?: unknown; startDayHint?: unknown; routeKey?: unknown; kids?: unknown; routeOverride?: unknown; sourceTips?: unknown; passportExpiry?: unknown; landingTime?: unknown; departureTime?: unknown };
        if (typeof p.destination === 'string' && typeof p.travelers === 'number') {
          const restoredOverride: RouteOverride | undefined = (() => {
            const o = p.routeOverride as { cities?: unknown; weights?: unknown } | undefined;
            if (!o || typeof o !== 'object' || Array.isArray(o) || !Array.isArray(o.cities)) return undefined;
            const cities = (o.cities as unknown[]).filter((c): c is string => typeof c === 'string').slice(0, 8);
            if (!cities.length) return undefined;
            let weights: Record<string, number> | undefined;
            if (o.weights && typeof o.weights === 'object' && !Array.isArray(o.weights)) {
              const w = Object.fromEntries(
                Object.entries(o.weights as Record<string, unknown>).filter((e): e is [string, number] => typeof e[1] === 'number')
              );
              if (Object.keys(w).length) weights = w;
            }
            return { cities, ...(weights ? { weights } : {}) };
          })();
          const restoredSourceTips: Record<string, string> | undefined = (() => {
            if (!p.sourceTips || typeof p.sourceTips !== 'object' || Array.isArray(p.sourceTips)) return undefined;
            const tips = Object.fromEntries(
              Object.entries(p.sourceTips as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string')
            );
            return Object.keys(tips).length ? tips : undefined;
          })();
          const restoredExpiry = parsePassportExpiryValue(p.passportExpiry);
          const restoredLanding = parseHHMM(p.landingTime);
          const restoredDeparture = parseHHMM(p.departureTime);
          const restoredHint =
            p.startDayHint === 'early' || p.startDayHint === 'mid' || p.startDayHint === 'late' ? p.startDayHint : undefined;
          restored = {
            destination: p.destination,
            travelers: p.travelers,
            ...(typeof p.origin === 'string' && p.origin ? { origin: p.origin } : {}),
            ...(typeof p.month === 'number' ? { month: p.month } : {}),
            ...(typeof p.durationDays === 'number' ? { durationDays: p.durationDays } : {}),
            ...(restoredHint ? { startDayHint: restoredHint } : {}),
            ...(typeof p.routeKey === 'string' && p.routeKey ? { routeKey: p.routeKey } : {}),
            ...(Array.isArray(p.kids) ? { kids: p.kids.filter((k): k is number => typeof k === 'number' && k >= 0 && k <= 17).slice(0, 6) } : {}),
            ...(restoredOverride ? { routeOverride: restoredOverride } : {}),
            ...(restoredSourceTips ? { sourceTips: restoredSourceTips } : {}),
            ...(restoredExpiry ? { passportExpiry: restoredExpiry } : {}),
            ...(restoredLanding ? { landingTime: restoredLanding } : {}),
            ...(restoredDeparture ? { departureTime: restoredDeparture } : {}),
          };
          setLastParsed(restored);
          onParsed?.({ destination: p.destination, travelers: p.travelers });
        }
      }
      const pl = localStorage.getItem('fujintrip-current-plan');
      if (pl) {
        const d = JSON.parse(pl) as { plan?: unknown; choice?: unknown };
        const pp = d.plan as Plan | null;
        if (pp && typeof pp.destination === 'string' && Array.isArray(pp.options) && pp.options.length === 3 && Array.isArray(pp.days)) {
          const c = typeof d.choice === 'number' && d.choice >= 0 && d.choice <= 2 ? d.choice : 1;
          setPlan(pp);
          setChoice(c);
          // The restored plan becomes version 1; the stack starts here.
          if (restored) {
            setHistory(pushVersion(emptyPlanHistory<LastParsed>(), {
              label: 'Restored plan',
              plan: pp,
              choice: c,
              routeOverride: restored.routeOverride,
              durationDays: tripDays(restored.durationDays),
              lastParsed: restored,
            }));
          }
        }
      }
      // Landing crowding fix (Dec 9): a restored trip does not stack
      // its full plan under the greeting. It waits behind a compact
      // saved-trip card until the traveler opens it or starts talking.
      if (restored) setPendingRestore(true);
    } catch {}
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const pendingSentRef = useRef(false);
  useEffect(() => {
    if (pendingSentRef.current) return;
    pendingSentRef.current = true;
    try {
      const raw = localStorage.getItem('fujintrip-pending-message');
      if (!raw) return;
      localStorage.removeItem('fujintrip-pending-message');
      if (typeof raw === 'string' && raw.trim()) send(raw.trim());
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (lastParsed) localStorage.setItem('fujintrip-current-trip', JSON.stringify(lastParsed));
      else localStorage.removeItem('fujintrip-current-trip');
    } catch {}
  }, [hydrated, lastParsed]);
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (plan) localStorage.setItem('fujintrip-current-plan', JSON.stringify({ plan, choice }));
      else localStorage.removeItem('fujintrip-current-plan');
    } catch {}
  }, [hydrated, plan, choice]);
  // The conversation flows downward in the column: keep the newest
  // message in view while talking (never on first mount, never while
  // the booking sheet is open — the traveler is reading it).
  useEffect(() => {
    if (firstScrollRef.current) {
      firstScrollRef.current = false;
      return;
    }
    if (!sheetOpen) scrollToConversationEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs]);
  useEffect(() => {
    if (sheetOpen) {
      requestAnimationFrame(() => {
        sheetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  }, [sheetOpen]);

  // Snapshot the current plan BEFORE a change, for undo.
  const pushSnapshot = (label: string) => {
    if (!plan || !lastParsed) return;
    setHistory((h) => pushVersion(h, {
      label,
      plan,
      choice,
      routeOverride: lastParsed.routeOverride,
      durationDays: tripDays(lastParsed.durationDays),
      lastParsed,
    }));
  };

  const handleParsed = (parsed: ServerParsed, origin: string, month: number, durationDays: number, kids: number[], startDayHint?: MonthDayHint) => {
    setLastMissing(Array.isArray(parsed.missing) ? parsed.missing : []);
    if (parsed.destination) {
      if (lastParsed && parsed.destination !== lastParsed.destination) {
        setPlan(null);
        setLiveFares(null);
        setConfirmDismissed(false);
        setSelectedDay(1);
        setHistory(emptyPlanHistory<LastParsed>());
        setAlertOn(false);
        setAlertMsg('');
        setSalePrice(null);
        setSheetOpen(false);
        setOpenedMsg('');
        setAskTeamMsg('');
        setCityVoices(parsed.cityVoices ?? []);
      } else if (parsed.cityVoices?.length) {
        setCityVoices(parsed.cityVoices);
      }
      const isNewTrip = lastParsed ? parsed.destination !== lastParsed.destination : false;
      const routeOverrideOut = isNewTrip ? undefined : parsed.routeOverride ?? lastParsed?.routeOverride;
      const kidsOut = parsed.kids?.length ? parsed.kids : kids.length ? kids : lastParsed?.kids ?? [];
      // The traveler's own tier words win (Dec 9: "best value" was
      // ignored and Cheapest came pre-selected) — a tier the model
      // guesses never overrides an explicit pick in this message.
      if (explicitTierRef.current === null && typeof parsed.tier === 'number' && [0, 1, 2].includes(parsed.tier)) {
        setChoice(parsed.tier);
        tierPickedRef.current = true;
      }
      const nextParsed: LastParsed = {
        destination: parsed.destination,
        travelers: parsed.travelers,
        ...(origin ? { origin } : {}),
        ...(month ? { month } : {}),
        ...(durationDays ? { durationDays } : {}),
        ...(startDayHint ?? lastParsed?.startDayHint ? { startDayHint: startDayHint ?? lastParsed?.startDayHint } : {}),
        ...(routeKeyForDestination(parsed.destination) ? { routeKey: routeKeyForDestination(parsed.destination) } : {}),
        ...(kidsOut.length ? { kids: kidsOut } : {}),
        ...(routeOverrideOut ? { routeOverride: routeOverrideOut } : {}),
        ...(isNewTrip ? {} : lastParsed?.sourceTips ? { sourceTips: lastParsed.sourceTips } : {}),
        ...(lastParsed?.passportExpiry ? { passportExpiry: lastParsed.passportExpiry } : {}),
        ...(lastParsed?.landingTime ? { landingTime: lastParsed.landingTime } : {}),
        ...(lastParsed?.departureTime ? { departureTime: lastParsed.departureTime } : {}),
      };
      setLastParsed(nextParsed);
      onParsed?.({ destination: parsed.destination, travelers: parsed.travelers, ...(kidsOut.length ? { kids: kidsOut } : {}) });
      // A correction in chat updates the plan (Dec 9): when the length
      // or party size changed under an existing plan, rebuild it for
      // the new shape instead of leaving the old plan beside the new
      // summary. The reply above acknowledges the correction.
      if (plan && !isNewTrip) {
        const newDays = tripDays(durationDays || lastParsed?.durationDays);
        if (newDays !== tripDays(lastParsed?.durationDays) || parsed.travelers !== plan.travelers) {
          pushSnapshot('Updated the trip');
          setPlan(buildPlan(parsed.destination, parsed.travelers, newDays, { kids: kidsOut }));
          setSelectedDay(1);
          showUndoBar('Updated the trip');
        }
      }
    }
    const isFreshTrip = !lastParsed || parsed.destination !== lastParsed.destination;
    const profileNote = isFreshTrip && profileLineRef.current ? `\n\n${profileLineRef.current}` : '';
    profileLineRef.current = '';
    setMsgs((m) => [...m, { who: 'ai', text: parsed.reply + profileNote, tips: parsed.tips }]);
  };

  // Record this turn's fares in the device-local observation log.
  // Test fares are never recorded (the helper enforces it).
  const recordObservations = (anchor: PriceAnchor) => {
    try {
      const raw = localStorage.getItem(FARE_OBSERVATIONS_KEY);
      const log = parseFareObservations(raw ? JSON.parse(raw) : []);
      const next = appendFareObservations(log, anchor);
      localStorage.setItem(FARE_OBSERVATIONS_KEY, JSON.stringify(next));
      setObservations(next);
    } catch {}
  };

  // Day-level revisions (plan-text edits, not route edits): handled
  // locally, no server call. Returns true when the message was a
  // day-level revision (applied or honestly refused).
  const tryDayRevision = (text: string): boolean => {
    if (!plan || !lastParsed) return false;
    const lower = text.toLowerCase();
    const days = tripDays(lastParsed.durationDays);
    // "a lighter Day 1" / "make Day 1 easier" / "slow down Day 1".
    const lightMatch =
      lower.match(/\b(?:lighter|easier|slow down|lighten)\s+day\s+(\d+)/) ??
      lower.match(/\bday\s+(\d+)[^.]{0,30}?\b(?:lighter|easier|slow|lighten)\b/);
    if (lightMatch) {
      const dayNum = Number(lightMatch[1]);
      const result = lightenDay(plan, dayNum);
      if (result.ok) {
        pushSnapshot(result.label);
        setPlan(result.plan);
        setMsgs((m) => [...m, { who: 'ai', text: `${result.reply} Undo that change` }]);
        showUndoBar(result.label);
      } else {
        setMsgs((m) => [...m, { who: 'ai', text: result.reply }]);
      }
      return true;
    }
    // "shorter trip" / "make it 7 days" / "cut it to a week".
    if (/\bshorter\b|\blonger\b|\bmake it \d+ days?\b|\bcut it to\b|\bchange .* to \d+ days?\b/.test(lower)) {
      const parsedDays = parseDuration(text);
      const newDays = parsedDays || Math.max(2, days - 2);
      if (newDays !== days && newDays >= 2) {
        const newPlan = buildPlan(lastParsed.destination, lastParsed.travelers, newDays, { kids: lastParsed.kids ?? [] });
        const label = newDays < days ? `Shortened to ${newDays} days` : `Changed the trip to ${newDays} days`;
        pushSnapshot(label);
        setPlan(newPlan);
        setLastParsed({ ...lastParsed, durationDays: newDays });
        setSelectedDay(1);
        // No dollar total here (Dec 9): the one all-in total lives on
        // the plan card below and updates with the new length; a
        // planner total quoted in chat would contradict a live fare.
        setMsgs((m) => [
          ...m,
          {
            who: 'ai',
            text: `Done — your trip is now ${newDays} days. The plan and its all-in total below are updated; flight fares re-check on your next message. Nothing else changed. Undo that change`,
          },
        ]);
        showUndoBar(label);
        return true;
      }
      return false;
    }
    // "swap the crowded spot" / "swap [place] for something quieter".
    const swapMatch =
      lower.match(/\bswap\s+(.+?)\s+for\s+(?:something\s+)?quieter\b/) ??
      (/\bswap\b[^.]{0,40}?\bcrowded\b/.test(lower) ? ['', ''] : null);
    if (swapMatch) {
      const named = swapMatch[1] && !/^(the )?crowded spot$/.test(swapMatch[1].trim()) ? swapMatch[1].trim() : undefined;
      const result = swapCrowdedSpot(plan, cityVoices, named);
      if (result.ok) {
        pushSnapshot(result.label);
        setPlan(result.plan);
        setMsgs((m) => [...m, { who: 'ai', text: `${result.reply} Undo that change` }]);
        showUndoBar(result.label);
      } else {
        setMsgs((m) => [...m, { who: 'ai', text: result.reply }]);
      }
      return true;
    }
    return false;
  };

  const send = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text) return;
    if (thinking !== null || streamingText !== null) return;
    setInput('');
    setPendingRestore(false);
    setMsgs((m) => [...m, { who: 'user', text }]);
    // An explicit tier pick in the traveler's own words ("best value")
    // applies immediately and beats the stored budget band and any
    // tier the model returns (Dec 9 live test).
    const tierPref = parseTierPreference(text);
    explicitTierRef.current = tierPref;
    if (tierPref !== null) {
      setChoice(tierPref);
      tierPickedRef.current = true;
    }
    // Day-level revisions are plan-text edits — handled locally.
    if (tryDayRevision(text)) return;
    // A route/tier/budget revision: snapshot BEFORE the server applies
    // it, so Undo restores exactly what was there. A revision the
    // planner cannot apply pushes nothing (the server clarifies).
    if (plan && lastParsed) {
      const revision = parseRevision(text);
      if (revision) {
        const routeKey = lastParsed.routeKey ?? routeKeyForDestination(lastParsed.destination) ?? '';
        const currentStops = stopsForRoute(routeKey, lastParsed.routeOverride);
        const applied = applyRevision(currentStops, revision, tripDays(lastParsed.durationDays));
        if (applied) {
          const label = revisionLabel(revision, plan, choice);
          pushSnapshot(label);
          showUndoBar(label);
        }
      }
    }
    // A traveller-stated sale price ("I saw $X") is the deal badge's
    // sale price — compared same-day against the live fare.
    if (/sale|deal|discount|black friday|travel tuesday|\bwas\s+\$/i.test(text)) {
      const m = text.match(/\$\s?([\d,]+(?:\.\d+)?)/);
      if (m) setSalePrice(Math.round(Number(m[1].replace(/,/g, ''))));
    }
    const contextText = [...msgs.filter((m) => m.who === 'user').map((m) => m.text), text].join(' ');
    const origin = findOrigin(contextText) || findOriginAnswer(text) || lastParsed?.origin || '';
    // "mid-March" names the month AND the part of it (Dec 9).
    const hint = parseMonthDayHint(contextText);
    const month = hint?.month || findMonth(contextText) || lastParsed?.month || 0;
    const startDayHint = hint?.hint ?? lastParsed?.startDayHint;
    const durationDays = parseDuration(contextText) || lastParsed?.durationDays || 0;
    const kids = parseKidAges(contextText).length ? parseKidAges(contextText) : lastParsed?.kids ?? [];
    // Remembered kids' ages — pre-fill only, never silently applied to
    // a trip that did not mention kids.
    if (kids.length && JSON.stringify(kids) !== JSON.stringify(profile.lastKidsAges ?? [])) {
      onProfileChange(mergeProfile(profile, { lastKidsAges: kids }));
    }
    const signals = parsePreferenceSignals(text);
    const hasSignals = Object.keys(signals).length > 0;
    if (!hasSignals) profileLineRef.current = profileLine(profile);
    const profileForRequest = hasSignals ? mergeProfile(profile, signals) : profile;
    if (hasSignals) onProfileChange(profileForRequest);
    const expiryFromMsg = parsePassportExpiry(text);
    const passportExpiry = expiryFromMsg ?? lastParsed?.passportExpiry;
    if (expiryFromMsg) setLastParsed((p) => (p ? { ...p, passportExpiry: expiryFromMsg } : p));
    const landingFromMsg = parseLandingTime(contextText);
    const landingTime = landingFromMsg ?? lastParsed?.landingTime;
    if (landingFromMsg) setLastParsed((p) => (p ? { ...p, landingTime: landingFromMsg } : p));
    const departureFromMsg = parseDepartureTime(contextText);
    const departureTime = departureFromMsg ?? lastParsed?.departureTime;
    if (departureFromMsg) setLastParsed((p) => (p ? { ...p, departureTime: departureFromMsg } : p));
    const tripWatch = lastParsed ? watches.find((w) => w.destination === lastParsed.destination && w.travelers === lastParsed.travelers && (w.origin || '') === (lastParsed.origin || '') && w.month === (lastParsed.month ?? 0) && w.durationDays === (lastParsed.durationDays ?? 0)) : undefined;
    setThinking('thinking');
    thinkingTimerRef.current = setTimeout(() => setThinking((prev) => (prev === 'thinking' ? 'searching' : prev)), 5000);
    const requestBody = {
      message: text,
      history: msgs.slice(-10).map((m) => ({ role: m.who === 'user' ? 'user' : 'assistant', content: m.text })),
      tripState: {
        ...(lastParsed ?? { destination: '', travelers: 2 }),
        ...(origin ? { origin } : {}),
        ...(month ? { month } : {}),
        ...(durationDays ? { durationDays } : {}),
        ...(startDayHint ? { startDayHint } : {}),
        tier: tierPref ?? choice,
        ...(profileSummary(profileForRequest) ? { preferences: profileForRequest } : {}),
        ...(passportExpiry ? { passportExpiry } : {}),
        ...(landingTime ? { landingTime } : {}),
        ...(departureTime ? { departureTime } : {}),
        ...(tripWatch && tripWatch.history.length ? { priceHistory: tripWatch.history } : {}),
      },
    };
    const parseServerReply = (j: Record<string, unknown>): { parsed: ServerParsed; live: boolean } => {
      const routeStops = Array.isArray(j.routeStops) ? j.routeStops.filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0).map((s: string) => s.trim()).slice(0, 8) : [];
      const routeWeights =
        j.routeWeights && typeof j.routeWeights === 'object' && !Array.isArray(j.routeWeights)
          ? Object.fromEntries(
              Object.entries(j.routeWeights as Record<string, unknown>)
                .filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)
            )
          : undefined;
      const cityVoicesOut: CityVoices[] = Array.isArray(j.cityVoices)
        ? (j.cityVoices as unknown[])
            .filter((c): c is { city: string; voices: { text: string; source: string } } => {
              if (!c || typeof c !== 'object') return false;
              const cv = c as Record<string, unknown>;
              return (
                typeof cv.city === 'string' &&
                !!cv.voices &&
                typeof cv.voices === 'object' &&
                typeof (cv.voices as Record<string, unknown>).text === 'string' &&
                typeof (cv.voices as Record<string, unknown>).source === 'string'
              );
            })
            .map((c) => ({ city: c.city, voices: { text: c.voices.text, source: c.voices.source } }))
            .slice(0, 8)
        : [];
      const parsed: ServerParsed = {
        destination: j.destination as string,
        travelers: typeof j.travelers === 'number' ? j.travelers : 2,
        reply: j.reply as string,
        missing: Array.isArray(j.missing) ? j.missing : [],
        tips: Array.isArray(j.tips) ? j.tips.filter((t: unknown): t is string => typeof t === 'string').slice(0, 3) : [],
        kids: Array.isArray(j.kids) ? j.kids.filter((k: unknown): k is number => typeof k === 'number' && k >= 0 && k <= 17).slice(0, 6) : undefined,
        ...(routeStops.length ? { routeOverride: { cities: routeStops, ...(routeWeights && Object.keys(routeWeights).length ? { weights: routeWeights } : {}) } } : {}),
        ...(typeof j.tier === 'number' && [0, 1, 2].includes(j.tier) ? { tier: j.tier } : {}),
        ...(cityVoicesOut.length ? { cityVoices: cityVoicesOut } : {}),
      };
      return { parsed, live: j.live === true };
    };
    const keepFares = (j: Record<string, unknown>) => {
      if (j.liveFares === null || j.liveFares === undefined) return;
      setLiveFares(parseLiveFares(j.liveFares));
    };
    const keepAnchor = (j: Record<string, unknown>) => {
      if (j.priceAnchor === null || j.priceAnchor === undefined) return;
      const parsedAnchor = parsePriceAnchor(j.priceAnchor);
      setPriceAnchor(parsedAnchor);
      if (parsedAnchor) recordObservations(parsedAnchor);
    };
    const abort = new AbortController();
    streamAbortRef.current = abort;
    let streamedSoFar = '';
    try {
      const r = await fetch('/api/fujin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...requestBody, stream: true }),
        signal: abort.signal,
      });
      if (!r.ok || !r.body) throw new Error('stream unavailable');
      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let doneResult: Record<string, unknown> | null = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const payload = t.slice(5).trim();
          if (!payload) continue;
          let ev: { chunk?: string; done?: boolean; result?: Record<string, unknown>; error?: string };
          try {
            ev = JSON.parse(payload) as typeof ev;
          } catch {
            continue;
          }
          if (typeof ev.chunk === 'string') {
            streamedSoFar += ev.chunk;
            setThinking(null);
            setStreamingText(streamedSoFar);
          } else if (ev.done && ev.result) {
            doneResult = ev.result;
          } else if (typeof ev.error === 'string') {
            throw new Error(ev.error);
          }
        }
      }
      stopThinking();
      streamAbortRef.current = null;
      if (doneResult && typeof doneResult.reply === 'string' && typeof doneResult.destination === 'string') {
        keepFares(doneResult);
        keepAnchor(doneResult);
        const { parsed } = parseServerReply(doneResult);
        handleParsed(parsed, origin, month, durationDays, kids, startDayHint);
        return;
      }
      if (streamedSoFar) {
        setMsgs((m) => [...m, { who: 'ai', text: streamedSoFar + '…' }]);
        return;
      }
      throw new Error('empty stream');
    } catch (err) {
      stopThinking();
      streamAbortRef.current = null;
      if ((err as Error)?.name === 'AbortError') {
        if (streamedSoFar) setMsgs((m) => [...m, { who: 'ai', text: streamedSoFar + '…' }]);
        return;
      }
    }
    let parsed: ServerParsed;
    try {
      const r = await fetch('/api/fujin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
      });
      const j = await r.json();
      if (r.ok && typeof j.reply === 'string' && typeof j.destination === 'string') {
        keepFares(j);
        keepAnchor(j);
        const out = parseServerReply(j);
        parsed = out.parsed;
      } else {
        parsed = askFujin(contextText, lastParsed?.travelers ?? 2, lastParsed?.destination ?? '', text, origin, lastParsed?.routeOverride, kids.length ? kids : lastParsed?.kids ?? [], choice);
      }
    } catch {
      parsed = askFujin(contextText, lastParsed?.travelers ?? 2, lastParsed?.destination ?? '', text, origin, lastParsed?.routeOverride, kids.length ? kids : lastParsed?.kids ?? [], choice);
    }
    handleParsed(parsed, origin, month, durationDays, kids, startDayHint);
  };

  const stopStream = () => {
    streamAbortRef.current?.abort();
  };

  // Build the plan. The budget band suggests a default tier on a NEW
  // trip only — it never overrides an explicit tier pick. The build
  // announces itself in the chat (Dec 9: the plan used to appear
  // silently in the side pane) and scrolls the summary into view.
  const build = () => {
    const dest = lastParsed?.destination ?? 'Kyoto';
    const people = lastParsed?.travelers ?? 2;
    const days = tripDays(lastParsed?.durationDays);
    const built = buildPlan(dest, people, days, { kids: lastParsed?.kids ?? [] });
    const suggested = tierForBudgetBand(profile.budgetBand);
    const initialChoice = !tierPickedRef.current && suggested !== null ? suggested : choice;
    setChoice(initialChoice);
    setPlan(built);
    setSelectedDay(1);
    setConfirmDismissed(false);
    setPendingRestore(false);
    setActionMsg('');
    setSheetOpen(false);
    setOpenedMsg('');
    setAskTeamMsg('');
    if (lastParsed) {
      setHistory(pushVersion(emptyPlanHistory<LastParsed>(), {
        label: 'Initial plan',
        plan: built,
        choice: initialChoice,
        routeOverride: lastParsed.routeOverride,
        durationDays: days,
        lastParsed,
      }));
    }
    setUndoVisible(false);
    setMsgs((m) => [
      ...m,
      {
        who: 'ai',
        text: `Your ${dest} plan is ready below — ${days} days, ${people} traveler${people > 1 ? 's' : ''}, ${built.options[initialChoice].name} selected. Your trip resources are listed with book links for flights, stay, activities and car. Tap Book when you’re ready, or tell me what to change.`,
      },
    ]);
    scrollToPlanSummary();
  };

  const selectTier = (i: number) => {
    if (!plan || i === choice || i < 0 || i > 2) return;
    pushSnapshot(`Changed to ${plan.options[i].name}`);
    setChoice(i);
    tierPickedRef.current = true;
    showUndoBar(`Changed to ${plan.options[i].name}`);
  };

  const undo = () => {
    const next = undoVersion(history);
    if (!next) return;
    const prev = next.versions[next.versions.length - 1];
    const left = history.versions[history.versions.length - 1];
    setHistory(next);
    setPlan(prev.plan);
    setChoice(prev.choice);
    setLastParsed(prev.lastParsed);
    setSelectedDay(1);
    setConfirmDismissed(false);
    setMsgs((m) => [
      ...m,
      {
        who: 'ai',
        // No dollar total in chat (Dec 9): the one all-in total is on
        // the plan card; a planner total here could contradict it.
        text: `Undid: ${left.label}. Back to ${prev.label} — ${prev.lastParsed.destination}, ${prev.plan.options[prev.choice].name}. The total below is updated.`,
      },
    ]);
    setUndoVisible(true);
  };

  const redo = () => {
    const next = redoVersion(history);
    if (!next) return;
    const restored = next.versions[next.versions.length - 1];
    setHistory(next);
    setPlan(restored.plan);
    setChoice(restored.choice);
    setLastParsed(restored.lastParsed);
    setSelectedDay(1);
    setConfirmDismissed(false);
    setMsgs((m) => [
      ...m,
      {
        who: 'ai',
        text: `Redid: ${restored.label} — ${restored.lastParsed.destination}, ${restored.plan.options[restored.choice].name}. The total below is updated.`,
      },
    ]);
    setUndoVisible(true);
  };

  // Secondary path only (Dec 9): Book opens the booking sheet with
  // real provider links; this saves a request for the team to follow
  // up, clearly labeled as such in the sheet.
  const askTeamToBook = (totalLabel: string) => {
    if (!plan) return;
    const chosen = plan.options[choice];
    onSaveTrip(`${plan.destination} plan — ${chosen.name} ${totalLabel}`, 'Booking request — team follows up', plan.destination);
    setAskTeamMsg('Booking request saved to My Trips — the FujinTrip team will follow up by email. Once it’s marked booked, your plan PDF is free.');
  };

  const onOpened = (providerName: string) => {
    setOpenedMsg(`Opened ${providerName} in a new tab — your plan stays here.`);
  };

  const planBooked = plan ? bookedDestinations.includes(plan.destination) : false;
  const requestPdf = async () => {
    if (!plan) return;
    if (gateDecision(account) !== 'allowed') {
      setPdfGate(true);
      setPdfNotice('');
      setPdfPay(false);
      return;
    }
    setPdfPay(false);
    setPdfClientSecret('');
    setPdfPaymentIntentId('');
    setPdfNotice('Checking your download…');
    try {
      const r = await fetch('/api/plan-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: plan.destination, travelers: plan.travelers, booked: planBooked }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.decision === 'free') {
        setPdfNotice('Your guide is free — you booked with us. Your PDF is opening now.');
        window.print();
      } else if (r.ok && j.decision === 'pay_1') {
        if (typeof j.paymentIntentClientSecret === 'string' && j.paymentIntentClientSecret) {
          setPdfClientSecret(j.paymentIntentClientSecret);
          setPdfPaymentIntentId(typeof j.paymentIntentId === 'string' ? j.paymentIntentId : '');
          setPdfNotice('$1 to download the full plan — free if you book with us. Pay $1 below (test mode).');
          setPdfPay(true);
          return;
        }
        if (typeof j.checkoutUrl === 'string' && j.checkoutUrl) { window.location.href = j.checkoutUrl; return; }
        setPdfNotice('$1 to download the full plan — free if you book with us. The $1 checkout isn’t connected yet: Stripe setup is needed before anyone can pay. Your plan stays saved here — nothing was charged and no PDF was downloaded.');
        setPdfPay(true);
      } else {
        setPdfNotice('Couldn’t check the download right now — your plan is still saved; try again in a moment.');
      }
    } catch {
      setPdfNotice('Couldn’t reach the server to check the download — your plan is still saved; try again in a moment.');
    }
  };
  const confirmPdfPayment = async (paymentIntentId: string) => {
    if (!plan) return;
    setPdfNotice('Verifying your $1 payment…');
    try {
      const r = await fetch('/api/plan-download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: plan.destination, travelers: plan.travelers, booked: false, paymentIntentId }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.decision === 'paid') {
        setPdfClientSecret('');
        setPdfPaymentIntentId('');
        setPdfPay(false);
        setPdfNotice('$1 received — your PDF is opening now. Thank you.');
        window.print();
      } else {
        setPdfNotice('The $1 payment was not confirmed for this plan — no PDF was downloaded. Try again, or book the plan and the PDF is free.');
      }
    } catch {
      setPdfNotice('Couldn’t verify the payment right now — your plan is still saved; try again in a moment.');
    }
  };

  const resetToGreeting = () => {
    setPlan(null);
    setLastParsed(null);
    setLastMissing([]);
    setLiveFares(null);
    setPriceAnchor(null);
    setChoice(1);
    setSelectedDay(1);
    setConfirmDismissed(false);
    setActionMsg('');
    setPdfNotice('');
    setPdfPay(false);
    setPdfGate(false);
    setHistory(emptyPlanHistory<LastParsed>());
    setUndoVisible(false);
    setAlertOn(false);
    setAlertMsg('');
    setSalePrice(null);
    setCityVoices([]);
    setSheetOpen(false);
    setOpenedMsg('');
    setAskTeamMsg('');
    setPendingRestore(false);
    tierPickedRef.current = false;
    explicitTierRef.current = null;
    setMsgs([{ who: 'ai', text: GREETING }]);
  };
  const startNewTrip = () => {
    resetToGreeting();
    setActionMsg('Started a new trip — ask Fujin AI where to next.');
  };

  const switchToTrip = (t: Trip) => {
    if (!t.destination) return;
    setTripsOpen(false);
    setPlan(null);
    setLiveFares(null);
    setPriceAnchor(null);
    setLastMissing([]);
    setConfirmDismissed(false);
    setSelectedDay(1);
    setHistory(emptyPlanHistory<LastParsed>());
    setUndoVisible(false);
    setAlertOn(false);
    setSheetOpen(false);
    setPendingRestore(false);
    setLastParsed({
      destination: t.destination,
      travelers: 2,
      ...(routeKeyForDestination(t.destination) ? { routeKey: routeKeyForDestination(t.destination) } : {}),
    });
    setMsgs((m) => [...m, { who: 'ai', text: `Let's plan ${t.destination} — when are you going, and for how long?` }]);
  };

  const seedKeyRef = useRef('');
  useEffect(() => {
    if (!seed) return;
    const key = JSON.stringify(seed);
    if (seedKeyRef.current === key) return;
    seedKeyRef.current = key;
    const cities = seed.cities.filter((c): c is string => typeof c === 'string' && c.trim().length > 0).map((c) => c.trim()).slice(0, 8);
    if (!cities.length) return;
    setPlan(null);
    setLiveFares(null);
    setPriceAnchor(null);
    setLastMissing([]);
    setConfirmDismissed(false);
    setHistory(emptyPlanHistory<LastParsed>());
    setUndoVisible(false);
    setAlertOn(false);
    setSheetOpen(false);
    setPendingRestore(false);
    const seedTravelers =
      typeof seed.travelers === 'number' && seed.travelers >= 1 && seed.travelers <= 9 ? seed.travelers : 2;
    if (typeof seed.tier === 'number' && [0, 1, 2].includes(seed.tier)) {
      setChoice(seed.tier);
      tierPickedRef.current = true;
    }
    setLastParsed({
      destination: seed.destination,
      travelers: seedTravelers,
      ...(seed.origin ? { origin: seed.origin } : {}),
      ...(typeof seed.durationDays === 'number' && seed.durationDays >= 2 && seed.durationDays <= 30
        ? { durationDays: seed.durationDays }
        : {}),
      ...(typeof seed.month === 'number' && seed.month >= 1 && seed.month <= 12 ? { month: seed.month } : {}),
      ...(routeKeyForDestination(seed.destination) ? { routeKey: routeKeyForDestination(seed.destination) } : {}),
      routeOverride: { cities },
      ...(seed.sourceTips ? { sourceTips: seed.sourceTips } : {}),
    });
    onParsed?.({ destination: seed.destination, travelers: seedTravelers });
    const seedKnown = [
      seed.origin ? `from ${seed.origin}` : '',
      typeof seed.durationDays === 'number' ? `${seed.durationDays} days` : '',
      typeof seed.month === 'number' && seed.month >= 1 && seed.month <= 12
        ? `in ${MONTH_NAMES[seed.month - 1]}`
        : '',
    ].filter(Boolean);
    const seedAsk =
      seed.durationDays && seed.month
        ? 'Tap Build my plan when you’re ready, or tell me what to change.'
        : 'When are you going, and for how long?';
    setMsgs((m) => [
      ...m,
      {
        who: 'ai',
        text:
          seed.theme === 'food'
            ? `Let's plan a food-first trip through ${seed.destination}: ${cities.join(' → ')} — for ${seedTravelers} traveler${seedTravelers > 1 ? 's' : ''}, eating headline-first every day. When are you going, and for how long?`
            : `Let's plan ${seed.destination}: ${cities.join(' → ')} — for ${seedTravelers} traveler${seedTravelers > 1 ? 's' : ''}${seedKnown.length ? `, ${seedKnown.join(', ')}` : ''}. ${seedAsk}`,
      },
    ]);
    onSeedUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);
  useEffect(() => {
    const onFocusChat = () => inputRef.current?.focus();
    window.addEventListener('fujintrip:focus-chat', onFocusChat);
    return () => window.removeEventListener('fujintrip:focus-chat', onFocusChat);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const uiState = interfaceState({ lastParsed, plan });
  const hasUserMsg = msgs.some((m) => m.who === 'user');
  const busy = thinking !== null || streamingText !== null;

  const days = tripDays(lastParsed?.durationDays);
  const routeCities = lastParsed?.destination
    ? stopsForRoute(lastParsed.routeKey ?? routeKeyForDestination(lastParsed.destination) ?? '', lastParsed.routeOverride).map((s) => s.city)
    : [];
  const summaryRoute = routeCities.length ? routeCities.join(' → ') : lastParsed?.destination ?? '';
  const summaryDates = lastParsed?.month
    ? `${lastParsed.startDayHint ? `${lastParsed.startDayHint === 'mid' ? 'Mid' : lastParsed.startDayHint === 'early' ? 'Early' : 'Late'}-` : ''}${MONTH_NAMES[lastParsed.month - 1]} · ${days} days`
    : 'Not set yet';
  const summaryTravelers = lastParsed?.travelers ? `${lastParsed.travelers} traveler${lastParsed.travelers > 1 ? 's' : ''}${lastParsed.kids?.length ? ` · kids ${lastParsed.kids.join(', ')}` : ''}` : 'Not set yet';
  const summaryFrom = lastParsed?.origin || 'Not set yet';
  const slotsFilled = !!lastParsed?.destination && !!lastParsed.travelers && !!lastParsed.origin && !!lastParsed.month && !!lastParsed.durationDays;
  const missingSlots = [
    ...(lastParsed?.destination ? [] : ['destination']),
    ...(lastParsed?.origin ? [] : ['departure city']),
    ...(lastParsed?.month ? [] : ['dates']),
    ...(lastParsed?.durationDays ? [] : ['length']),
  ];

  type Chip = { label: string; text?: string; action?: 'build' | 'undo' };
  const fillChip = (c: Chip) => {
    if (c.action === 'build') { build(); return; }
    if (c.action === 'undo') { undo(); return; }
    setInput(c.text ?? c.label);
    inputRef.current?.focus();
  };
  const chips: Chip[] = (() => {
    const base: Chip[] = [];
    if (undoVisible && (history.versions.length > 1 || history.undone.length > 0)) base.push({ label: 'Undo that change', action: 'undo' });
    if (!hasUserMsg) {
      return [...base,
        { label: 'Central Europe in January', text: 'Central Europe in January' },
        { label: 'Warm beach in February', text: 'I want a warm beach in February' },
        { label: 'Surprise me', text: 'Surprise me' },
      ];
    }
    const firstHard = lastMissing.find((m) => !/budget|pace/i.test(m)) ?? '';
    if (/destination/i.test(firstHard)) {
      return [...base,
        { label: 'Central Europe', text: 'Central Europe' },
        { label: 'Portugal', text: 'Portugal' },
        { label: 'Kyoto', text: 'Kyoto' },
      ];
    }
    if (/departure city|origin/i.test(firstHard)) {
      return [...base,
        { label: 'New York', text: 'New York' },
        { label: 'Los Angeles', text: 'Los Angeles' },
        { label: 'Chicago', text: 'Chicago' },
      ];
    }
    if (/dates|month/i.test(firstHard)) {
      return [...base,
        { label: 'January', text: 'January' },
        { label: 'March', text: 'March' },
        { label: 'July', text: 'July' },
      ];
    }
    if (/duration|days|long/i.test(firstHard)) {
      return [...base,
        { label: '7 days', text: '7 days' },
        { label: '10 days', text: '10 days' },
        { label: '2 weeks', text: '2 weeks' },
      ];
    }
    if (/travelers|party|how many/i.test(firstHard)) {
      return [...base,
        { label: 'Just me', text: 'Just me, 1 traveler' },
        { label: '2 travelers', text: '2 travelers' },
        { label: '4 travelers', text: '4 travelers' },
      ];
    }
    if (/kids/i.test(firstHard)) {
      const out = [...base];
      if (profile.lastKidsAges?.length) {
        out.push({ label: `Kids, ages ${profile.lastKidsAges.join(' and ')}`, text: `Kids, ages ${profile.lastKidsAges.join(' and ')}` });
      }
      out.push(
        { label: '2 kids, ages 4 and 7', text: '2 kids, ages 4 and 7' },
        { label: 'No kids, just adults', text: 'No kids, just adults' },
      );
      return out;
    }
    if (/budget/i.test(firstHard)) {
      return [...base,
        { label: '$1,500', text: 'My budget is $1,500' },
        { label: '$2,000', text: 'My budget is $2,000' },
        { label: '$3,000', text: 'My budget is $3,000' },
      ];
    }
    if (/pace/i.test(firstHard)) {
      return [...base,
        { label: 'Slow and relaxed', text: 'Slow and relaxed' },
        { label: 'Food and culture', text: 'Food and culture' },
        { label: 'Adventure', text: 'Adventure' },
      ];
    }
    if (slotsFilled && !plan) {
      return [...base,
        { label: 'Build my plan', action: 'build' },
        { label: 'Nonstop flights', text: 'Nonstop flights please' },
        { label: 'Morning departures', text: 'Morning departures please' },
      ];
    }
    if (plan) {
      return [...base,
        { label: 'Make it cheaper', text: 'Make it cheaper' },
        { label: 'What should I eat there?', text: 'What should I eat there?' },
      ];
    }
    if (lastParsed?.destination) {
      return [...base,
        { label: 'Build my plan', action: 'build' },
        { label: 'Make it cheaper', text: 'Make it cheaper' },
        { label: 'What should I eat there?', text: 'What should I eat there?' },
      ];
    }
    return [...base,
      { label: 'Surprise me', text: 'Surprise me' },
      { label: 'Central Europe', text: 'Central Europe' },
      { label: 'Kyoto, 7 days', text: 'Kyoto for 7 days' },
    ];
  })();

  const cardOpts = (tier: number) => ({
    destination: lastParsed!.destination,
    travelers: lastParsed!.travelers,
    days: tripDays(lastParsed?.durationDays),
    month: lastParsed?.month ?? 0,
    origin: lastParsed?.origin ?? '',
    tier,
    kids: lastParsed?.kids ?? [],
    routeOverride: lastParsed?.routeOverride,
    sourceTips: lastParsed?.sourceTips,
    liveFares,
    priceAnchor,
    pace: paceFromProfile(profile),
    startDayHint: lastParsed?.startDayHint ?? null,
    ...(profile.maxSightsPerDay ? { maxSightsPerDay: profile.maxSightsPerDay } : {}),
    ...(lastParsed?.landingTime ? { landingTime: lastParsed.landingTime } : {}),
    ...(lastParsed?.departureTime ? { departureTime: lastParsed.departureTime } : {}),
  });
  const tripCard: TripCard | null = useMemo(
    () => (plan && lastParsed ? buildTripCard(cardOpts(choice)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plan, lastParsed, choice, liveFares, priceAnchor, profile]
  );
  // Layla Phase 2: one fetch per trip for the per-day extras — the
  // Open-Meteo forecast for the stop cities and the Wikivoyage Eat
  // listing per stop city. Keyed on the card's start date + stop cities
  // (the forecast and the food do not depend on travelers or tier, so a
  // tier change does not refetch). No month yet (a trip with no date)
  // means no forecast to fetch. Either fetch failing leaves that line
  // absent — never a guessed forecast or an invented restaurant.
  const dayExtrasKey = tripCard ? `${tripCard.startDate.toISOString().slice(0, 10)}|${tripCard.stops.map((s) => s.city).join(',')}` : '';
  useEffect(() => {
    if (!tripCard || !lastParsed?.month) return;
    let cancelled = false;
    const controller = new AbortController();
    setForecast(null);
    setFoodByCity({});
    (async () => {
      try {
        const res = await fetch('/api/weather', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            destination: lastParsed.destination,
            travelers: lastParsed.travelers,
            days: tripDays(lastParsed.durationDays),
            month: lastParsed.month,
            origin: lastParsed.origin ?? '',
            kids: lastParsed.kids ?? [],
            routeOverride: lastParsed.routeOverride,
          }),
          signal: controller.signal,
        });
        const j = (await res.json().catch(() => null)) as {
          forecastAvailable?: boolean;
          forecastByCity?: ForecastByCity;
          checkedAt?: string;
        } | null;
        if (!cancelled && j?.forecastAvailable) setForecast({ byCity: j.forecastByCity ?? {}, checkedAt: j.checkedAt ?? null });
      } catch {
        // No forecast — the days render no weather line rather than a guess.
      }
      try {
        const results = await Promise.all(
          tripCard.stops.map(async (stop) => {
            try {
              const r = await fetch('/api/food', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ city: stop.city }),
                signal: controller.signal,
              });
              const jj = (await r.json().catch(() => null)) as TonightResult | null;
              return jj?.places?.length ? ([stop.city, jj] as const) : null;
            } catch {
              return null;
            }
          })
        );
        if (!cancelled) {
          const next: Record<string, TonightResult> = {};
          for (const hit of results) if (hit) next[hit[0]] = hit[1];
          setFoodByCity(next);
        }
      } catch {
        // No food lines — never an invented restaurant.
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayExtrasKey]);

  // Connect-sources (Dec 9, 2026): public affiliate config once, then
  // LiteAPI stay options + Google rating chips per plan. One fetch
  // per plan signature (stops + dates + party) — never per keystroke
  // or per tier switch (tier picks come back together). Any failure
  // or unconfigured source leaves the estimate-only cards unchanged.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/sources-config');
        const j = (await res.json().catch(() => null)) as { affiliates?: AffiliateConfig } | null;
        if (!cancelled && j?.affiliates) setAffiliates(j.affiliates);
      } catch {
        // No config — plain links, earns-nothing disclosures.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const isoDay = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const stayStops = (tripCard?.legs ?? [])
    .filter((l) => l.kind === 'stay')
    .map((l) => {
      const checkout = new Date(l.endDate);
      checkout.setDate(checkout.getDate() + 1);
      return { city: l.city, lat: l.lat, lng: l.lng, checkin: isoDay(l.startDate), checkout: isoDay(checkout) };
    });
  const staysKey = plan
    ? `${stayStops.map((s) => `${s.city}:${s.checkin}:${s.checkout}`).join('|')}#${plan.travelers}#${(lastParsed?.kids ?? []).join('.')}`
    : '';
  useEffect(() => {
    if (!plan || !stayStops.length) return;
    let cancelled = false;
    const controller = new AbortController();
    setStayOptionsByCity({});
    (async () => {
      try {
        const kids = lastParsed?.kids ?? [];
        const res = await fetch('/api/stays', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            stops: stayStops,
            adults: Math.max(1, plan.travelers - kids.length),
            childrenAges: kids,
          }),
          signal: controller.signal,
        });
        const j = (await res.json().catch(() => null)) as {
          configured?: boolean;
          env?: 'sandbox' | 'production' | null;
          checkedAt?: string | null;
          byCity?: Record<string, { available?: boolean; stays?: StayOptionsData['stays']; picks?: StayOptionsData['picks'] }>;
        } | null;
        if (cancelled || !j?.configured || !j.byCity) return;
        const next: Record<string, StayOptionsData> = {};
        const ratingPlaces: Array<{ key: string; name: string; city: string }> = [];
        for (const [city, entry] of Object.entries(j.byCity)) {
          if (!entry?.available || !entry.stays?.length || !entry.picks) continue;
          next[city] = { env: j.env ?? null, checkedAt: j.checkedAt ?? null, stays: entry.stays, picks: entry.picks };
          for (const stay of entry.stays) {
            ratingPlaces.push({ key: `stay:${stay.hotelId}`, name: stay.name, city });
          }
        }
        setStayOptionsByCity(next);
        // Rating chips for the named stays (Google, rating + count
        // only). Quota-guarded server-side; absence is fine.
        if (ratingPlaces.length) {
          const r = await fetch('/api/ratings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ places: ratingPlaces.slice(0, 12) }),
            signal: controller.signal,
          });
          const rj = (await r.json().catch(() => null)) as {
            ratings?: Record<string, RatingChipData | null>;
          } | null;
          if (!cancelled && rj?.ratings) setRatings((prev) => ({ ...prev, ...rj.ratings }));
        }
      } catch {
        // No stay options — the estimate card stands as before.
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [staysKey]);

  // Food-place rating chips, once the Wikivoyage listings land.
  const foodRatingsKey = Object.entries(foodByCity)
    .map(([city, food]) => `${city}:${food.places?.[0]?.name ?? ''}`)
    .join('|');
  useEffect(() => {
    const places = Object.entries(foodByCity)
      .map(([city, food]) => ({ key: `food:${city}`, name: food.places?.[0]?.name ?? '', city }))
      .filter((p) => p.name);
    if (!places.length) return;
    let cancelled = false;
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch('/api/ratings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ places }),
          signal: controller.signal,
        });
        const j = (await res.json().catch(() => null)) as {
          ratings?: Record<string, RatingChipData | null>;
        } | null;
        if (!cancelled && j?.ratings) setRatings((prev) => ({ ...prev, ...j.ratings }));
      } catch {
        // No chips — the food line stands on its Wikivoyage source.
      }
    })();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [foodRatingsKey]);

  const previewCard: TripCard | null = useMemo(
    () => (lastParsed?.destination && !plan ? buildTripCard(cardOpts(choice)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastParsed, plan, choice, liveFares, priceAnchor, profile]
  );
  const mapCard = tripCard ?? previewCard;
  const mapStops = useMemo(
    () => (mapCard ? mapCard.stops.filter((s) => CITY_INFO[s.city]).map((s) => ({ city: s.city, lat: CITY_INFO[s.city].lat, lng: CITY_INFO[s.city].lng })) : []),
    [mapCard]
  );
  const mapLegs = useMemo(() => mapCard?.legs ?? [], [mapCard]);
  const canvasPhoto = lastParsed?.destination ? photoForDestination(lastParsed.destination, routeCities[0]) : null;
  const chosen = plan ? plan.options[choice] : null;
  const stayLegs = (tripCard?.legs ?? []).filter((l) => l.kind === 'stay');
  const suggestedStartLabel = lastParsed?.month
    ? fmtDate(suggestedStart(lastParsed.month, new Date(), lastParsed.startDayHint ?? null))
    : null;

  // The anchored pick: one headline fare. Live Ignav/LetsFG only for
  // the deal badge; Duffel test fares are never compared as live.
  const pick = priceAnchor ? pickAnchoredFlight(priceAnchor) : null;
  // Book-on-provider (Layla Phase 1): the Out card carries the
  // referral link for a live Ignav/LetsFG pick — LetsFG direct, Ignav
  // fetched on demand. The Back card carries none: the round-trip
  // booking covers it.
  const ignavItinerary = priceAnchor?.sources.find((s) => s.source === 'ignav')?.itinerary as IgnavItinerary | undefined;
  const outBooking =
    pick && (pick.source === 'ignav' || pick.source === 'letsfg')
      ? pick.source === 'letsfg'
        ? { provider: 'letsfg' as const, ...(pick.bookingUrl ? { url: pick.bookingUrl } : {}) }
        : { provider: 'ignav' as const, ignavRequest: ignavItinerary ? ignavBookingRequest(ignavItinerary) : null }
      : undefined;
  const livePick = pick && pick.status === 'live' && (pick.source === 'ignav' || pick.source === 'letsfg') ? pick : null;
  const liveSourceName = livePick ? (livePick.source === 'ignav' ? 'Ignav' : 'LetsFG') : null;
  const low30 = useMemo(() => {
    if (!priceAnchor) return null;
    return thirtyDayLow(observations, {
      routeKey: `${priceAnchor.origin}|${priceAnchor.destCity}`,
      departDate: priceAnchor.departDate,
      returnDate: priceAnchor.returnDate,
      travelers: priceAnchor.travelers,
    });
  }, [observations, priceAnchor]);

  // Price-alert state: live Ignav pick only (the createPriceAlert
  // guard enforces it — the caller checks the return, never the label).
  const alertKey = useMemo(() => {
    if (!priceAnchor || !pick || pick.source !== 'ignav' || pick.status !== 'live') return null;
    return priceAlertKey({
      from: priceAnchor.origin,
      to: priceAnchor.destCity,
      depart: priceAnchor.departDate,
      ret: priceAnchor.returnDate,
      travelers: priceAnchor.travelers,
      cabin: pick.cabin ?? 'economy',
    });
  }, [priceAnchor, pick]);
  const canWatch = alertKey !== null;
  useEffect(() => {
    // Authoritative from FujinApp's alert keys: a trip whose alert
    // already exists shows as watching; a trip with none shows off.
    setAlertOn(alertKey ? (alertKeys?.has(alertKey) ?? false) : false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alertKey]);
  const setAlert = (on: boolean) => {
    if (on) {
      if (!priceAnchor || !pick || pick.source !== 'ignav' || pick.status !== 'live') {
        setAlertMsg('Price alerts work on live Ignav fares — this fare isn’t one, so no alert can be set on it.');
        return;
      }
      const alert = createPriceAlert({
        source: 'Ignav',
        priceKind: 'live',
        tripType: 'roundtrip',
        from: priceAnchor.origin,
        to: priceAnchor.destCity,
        depart: priceAnchor.departDate,
        ret: priceAnchor.returnDate,
        travelers: priceAnchor.travelers,
        cabin: pick.cabin ?? 'economy',
        total: pick.tripPrice,
        checkedAt: pick.observedAt ?? priceAnchor.checkedAt,
      });
      if (!alert) {
        setAlertMsg('Price alerts work on live Ignav fares — this fare isn’t one, so no alert can be set on it.');
        return;
      }
      onAddAlert?.(alert);
      setAlertOn(true);
      setAlertMsg(`Watching ${priceAnchor.origin} → ${priceAnchor.destCity} from $${alert.baselineTotal.toLocaleString()}. We’ll flag a drop of 20% or more here in the chat.`);
    } else {
      if (alertKey) onRemoveAlert?.(alertKey);
      setAlertOn(false);
      setAlertMsg('Price watch off — we won’t check this fare again.');
    }
  };

  const fareKind = (leg: { live: boolean; sourceLabel?: string }): PriceKind => {
    if (!leg.live) return 'estimate';
    if ((leg.sourceLabel ?? '').includes('test')) return 'test';
    if (tripCard?.flight.anchor?.status === 'stale') return 'stale';
    return 'live';
  };
  const flightChip = tripCard
    ? tripCard.flight.anchor
      ? { source: tripCard.flight.anchor.sourceLabel, kind: (tripCard.flight.anchor.status === 'stale' ? 'stale' : 'live') as PriceKind, checkedAt: tripCard.flight.anchor.checkedAt }
      : tripCard.flight.live
        ? { source: tripCard.flight.out.sourceLabel ?? 'Live fare', kind: 'live' as PriceKind, checkedAt: tripCard.flight.out.checkedAt ?? null }
        : { source: 'Planning estimate', kind: 'estimate' as PriceKind, checkedAt: null }
    : { source: 'Planning estimate', kind: 'estimate' as PriceKind, checkedAt: null };

  // One all-in total (Dec 9) + the clickable resources list, both
  // derived from the same numbers every surface renders.
  const totals = plan && tripCard ? displayTotals(plan, tripCard, choice) : null;
  const resources =
    plan && tripCard && totals
      ? buildResources({
          plan,
          tripCard,
          totals,
          kids: lastParsed?.kids ?? [],
          flightBooking:
            outBooking?.provider === 'letsfg' && outBooking.url
              ? { provider: 'letsfg', url: outBooking.url }
              : outBooking?.provider === 'ignav'
                ? { provider: 'ignav', hasRequest: !!outBooking.ignavRequest }
                : null,
          flightChip,
          photoForCity,
          destinationPhoto: canvasPhoto,
          affiliates,
        })
      : [];

  const prefsRow = (
    <PreferenceChips
      profile={profile}
      onProfileChange={onProfileChange}
      onEditRequest={(text) => {
        setInput(text);
        inputRef.current?.focus();
      }}
      onRemoved={() => {}}
      onForgetAll={() => setMsgs((m) => [...m, { who: 'ai', text: 'Done — I’ve forgotten all your preferences.' }])}
    />
  );
  const currentVersion = history.versions.length ? history.versions[history.versions.length - 1] : null;
  // The bar keeps the latest revision's label across undo/redo (the
  // label describes the change, not the version it points at) and
  // stays up while either direction is possible, so Redo stays
  // reachable after an Undo.
  const undoBar = undoVisible && (history.versions.length > 1 || history.undone.length > 0) && currentVersion && plan ? (
    <UndoBar
      label={undoLabel || currentVersion.label}
      version={currentVersion.version}
      total={history.versions.length}
      canUndo={history.versions.length > 1}
      canRedo={history.undone.length > 0}
      busy={busy}
      onUndo={undo}
      onRedo={redo}
      onDismiss={() => setUndoVisible(false)}
    />
  ) : null;

  const openRestored = () => {
    setPendingRestore(false);
    if (plan && lastParsed) {
      setMsgs((m) => [
        ...m,
        {
          who: 'ai',
          text: `Here’s your ${lastParsed.destination} plan — ${plan.options[choice].name} selected. Your trip resources are below with book links; tap Book when you’re ready, or tell me what to change.`,
        },
      ]);
      scrollToPlanSummary();
    }
  };

  return (
    <div>
      <div className="appbar no-print">
        <div className="appbar-brand">
          <SafeImg className="fujin-portrait" src={FUJIN_IMG} alt="Wind God by Ogata Korin — Fujin, the Japanese wind god" label="風" />
          <h1 className="appbar-title">FujinTrip</h1>
        </div>
        <div className="appbar-actions">
          <button
            type="button"
            className="ghost appbar-theme"
            aria-pressed={theme === 'dark'}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? '☀ Light' : '☾ Dark'}
          </button>
          <AccountButton />
          <div className="mytrips-menu">
            <button type="button" className="ghost appbar-trips" aria-expanded={tripsOpen} aria-haspopup="true" onClick={() => setTripsOpen((o) => !o)}>
              My Trips ▾
            </button>
            {tripsOpen && (
              <>
                <button type="button" className="menu-backdrop" aria-label="Close My Trips menu" onClick={() => setTripsOpen(false)} />
                <div className="mytrips-dropdown" role="menu" aria-label="My Trips — switch trip">
                  <button type="button" role="menuitem" className="menu-new" onClick={() => { setTripsOpen(false); resetToGreeting(); }}>
                    ＋ New trip
                  </button>
                  {trips.length === 0 ? (
                    <p className="menu-note">No trips saved yet — a plan you book or watch will appear here.</p>
                  ) : (
                    trips.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        role="menuitem"
                        disabled={!t.destination}
                        title={t.destination ? `Switch to ${t.destination}` : 'A search request — no trip to open'}
                        onClick={() => switchToTrip(t)}
                      >
                        <span className="menu-label">{t.label}</span>
                        <span className="menu-sub">
                          {t.status} · {t.date}
                          {lastParsed?.destination === t.destination ? ' · Current' : ''}
                        </span>
                      </button>
                    ))
                  )}
                  <a href="/account" className="menu-all" onClick={() => setTripsOpen(false)}>
                    See all in My Trips ↓
                  </a>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className={`f2-column f2-${uiState.toLowerCase()}`} data-state={uiState}>
        <section className="f2-conversation no-print" aria-label="Chat with Fujin AI">
          {msgs.map((m, i) => (
            <div key={i} className="msg">
              {i === 0 && m.who === 'ai' ? (
                <div className="f2-greeting">{m.text}</div>
              ) : m.who === 'ai' ? (
                <GenerativeMessage text={m.text} tips={m.tips} />
              ) : (
                <div className="f2-bubble-user">{m.text}</div>
              )}
            </div>
          ))}
          {streamingText !== null && <GenerativeMessage text={streamingText} streaming />}
          {thinking !== null && (
            <div className="f2-thinking-status" role="status">
              {thinking === 'searching' ? 'Searching live fares…' : 'Thinking…'}
            </div>
          )}
          <div ref={conversationEndRef} className="f2-conversation-end" />
        </section>

        {pendingRestore && lastParsed && (
          <div className="f2-saved-card">
            <h2>Welcome back — your {lastParsed.destination} trip</h2>
            <p>
              {summaryRoute} · {summaryDates} · {summaryTravelers}
              {plan ? ` · ${plan.options[choice].name} selected` : ''}
            </p>
            <div className="f2-confirm-actions">
              <button type="button" className="primary" onClick={openRestored}>
                {plan ? 'Open my plan' : 'Continue planning'}
              </button>
              <button type="button" className="ghost" onClick={startNewTrip}>
                Start a new trip
              </button>
            </div>
          </div>
        )}

        {(uiState === 'S0' || pendingRestore) && (
          <div className="f2-welcome">
            {S0_PHOTO ? (
              <div className="f2-s0-photo">
                <SafeImg src={S0_PHOTO} alt="Yasaka pagoda street at sunset, Kyoto" label="Kyoto" className="f2-s0-photo-img" loading="eager" />
              </div>
            ) : null}
            <h2>Your trip will appear here.</h2>
            <p>Tell Fujin where you want to go — it asks one question at a time and builds one plan: flights, stay, car and activities, in Cheapest, Best value and Premium.</p>
            <DiscoverCards onSelect={(d, c, theme) => onDiscoverSelect?.(d, c, theme)} />
            <WelcomeReel />
          </div>
        )}

        {prefsRow}

        {!pendingRestore && uiState !== 'S0' && lastParsed && (
          <>
            <TripSummary2
              destination={lastParsed.destination}
              photo={canvasPhoto}
              route={summaryRoute}
              dates={summaryDates}
              travelers={summaryTravelers}
              from={summaryFrom}
              missingSlots={missingSlots}
              confirmVisible={!!lastParsed.destination && !plan && !confirmDismissed}
              onRow={(message) => send(message)}
              onBuild={build}
              onChangeSomething={() => {
                setConfirmDismissed(true);
                send('I want to change something');
              }}
            />
            {mapCard && mapStops.length > 0 && (
              <div className="f2-map-card no-print">
                <TripMap stops={mapStops} legs={mapLegs} dark={theme === 'dark'} />
              </div>
            )}
          </>
        )}

        {!pendingRestore && plan && tripCard && chosen && totals && (
          <>
            <div className="f2-plan-card plan-print" ref={planSummaryRef}>
              {undoBar}
              <PlanHeader
                plan={plan}
                tripCard={tripCard}
                choice={choice}
                total={totals.chosenTotal}
                photo={canvasPhoto}
                datesLabel={summaryDates}
                suggestedStartLabel={suggestedStartLabel}
                onShareReel={onShareReel}
              />
              <RankedOptions
                tiers={totals.tiers}
                choice={choice}
                onSelect={selectTier}
                travelers={plan.travelers}
                kids={lastParsed?.kids}
                flightKind={flightChip.kind}
                flightSource={flightChip.source}
                flightCheckedAt={flightChip.checkedAt}
              />
            </div>

            <ResourcesList
              resources={resources}
              tripCard={tripCard}
              totals={totals}
              destination={plan.destination}
              outBooking={outBooking}
              priceAnchor={priceAnchor}
              fareKind={fareKind}
              stayLegs={stayLegs}
              choice={choice}
              stayOptionsByCity={stayOptionsByCity}
              ratings={ratings}
              affiliates={affiliates}
              onOpened={onOpened}
              onCheckLiveFares={() => send('Check live fares again')}
              checkingFares={busy}
              alertSlot={
                canWatch ? (
                  <button type="button" className="ghost f2-alert-btn" disabled={alertOn} onClick={() => setAlert(true)}>
                    {alertOn ? 'Price alert set ✓' : 'Set price alert'}
                  </button>
                ) : (
                  <p className="f2-alert-sub">Price alerts work on live Ignav fares — this fare isn’t one, so no alert can be set on it.</p>
                )
              }
            />
            {openedMsg && !sheetOpen && (
              <p className="f2-opened-note" role="status">
                {openedMsg}
              </p>
            )}

            <Expander title="Day by day" subtitle={`${days} days · food, weather and the plan for each day`}>
              <div className="f2-timeline">
                <h3>Your route</h3>
                {tripCard.stops.map((s) => (
                  <div key={s.city} className="f2-timeline-stop">
                    <strong>
                      {s.city}
                      {s.country ? `, ${s.country}` : ''}
                    </strong>
                    <span>
                      {s.nights} night{s.nights !== 1 ? 's' : ''}
                    </span>
                    <span>{s.intro}</span>
                    <span>
                      {s.transportIn.mode} from {s.transportIn.from} ·{' '}
                      {s.transportIn.priceLabel ? `${s.transportIn.priceLabel} $${s.transportIn.price.toLocaleString()}` : `$${s.transportIn.price.toLocaleString()}`}
                    </span>
                  </div>
                ))}
                <p className="f2-timeline-return">
                  Return: {tripCard.returnTransport.mode} from {tripCard.returnTransport.from} ·{' '}
                  {tripCard.returnTransport.priceLabel ?? `$${tripCard.returnTransport.price.toLocaleString()}`}
                </p>
              </div>
              <DayStrip days={plan.days} selectedDay={selectedDay} onSelect={setSelectedDay} cardDays={tripCard.stops.flatMap((s) => s.days.map((d) => ({ ...d, city: s.city })))} forecastByCity={forecast?.byCity} forecastCheckedAt={forecast?.checkedAt ?? null} foodByCity={foodByCity} foodRatings={ratings} />
            </Expander>

            <Expander title="Compare the three options" subtitle="Cheapest · Best value · Premium, side by side">
              <ComparisonTable tiers={totals.tiers} choice={choice} onSelect={selectTier} travelers={plan.travelers} kids={lastParsed?.kids} />
            </Expander>

            <Expander title="Is this deal real?" subtitle="Same-day check against the live fare">
              <DealVeracityBadge salePrice={salePrice} livePrice={livePick ? livePick.tripPrice : null} liveSource={liveSourceName} low30={low30} />
            </Expander>

            <div className="f2-plan-actions no-print">
              <button type="button" className="primary" onClick={() => setSheetOpen(true)}>
                Book — {chosen.name} ${totals.chosenTotal.toLocaleString()}
              </button>
              <button type="button" className="ghost" onClick={requestPdf}>
                Save as PDF {planBooked ? '(free — you booked)' : '($1)'}
              </button>
              <button type="button" className="ghost" onClick={startNewTrip}>
                Start a new trip
              </button>
            </div>
            <PriceAlertToggle
              watching={alertOn}
              canWatch={canWatch}
              baseline={pick && pick.source === 'ignav' && pick.status === 'live' ? pick.tripPrice : null}
              routeLabel={priceAnchor ? `${priceAnchor.origin} → ${priceAnchor.destCity}` : undefined}
              checkedLabel={pick?.observedAt ? formatCheckedAt(pick.observedAt) : undefined}
              message={alertMsg}
              onToggle={setAlert}
            />

            {sheetOpen && (
              <div ref={sheetRef} className="f2-sheet-wrap">
                <BookingSheet
                  plan={plan}
                  tripCard={tripCard}
                  choice={choice}
                  totals={totals}
                  resources={resources}
                  outBooking={outBooking}
                  flightSource={outBooking?.provider ?? null}
                  openedMsg={openedMsg}
                  askTeamMsg={askTeamMsg}
                  onOpened={onOpened}
                  onAskTeam={() => askTeamToBook(`$${totals.chosenTotal.toLocaleString()}`)}
                  onClose={() => setSheetOpen(false)}
                  onCheckLiveFares={() => send('Check live fares again')}
                  checkingFares={busy}
                />
              </div>
            )}
          </>
        )}

        {pdfGate && (
          <div className="no-print">
            <SavePdfGateNotice onDismiss={() => setPdfGate(false)} />
          </div>
        )}
        {pdfPay && pdfClientSecret && (
          <div className="no-print">
            <PlanPdfPayment
              clientSecret={pdfClientSecret}
              onPaid={(intentId) => confirmPdfPayment(intentId || pdfPaymentIntentId)}
              onCancel={() => {
                setPdfPay(false);
                setPdfClientSecret('');
              }}
            />
          </div>
        )}
        {pdfNotice && (
          <p className="pdf-notice no-print" role="status">
            {pdfNotice}
          </p>
        )}
        {actionMsg && (
          <p className="action-msg no-print" role="status">
            {actionMsg}
          </p>
        )}

        <div className="f2-sticky-stack no-print">
          {!pendingRestore && plan && chosen && totals && (
            <div className="f2-book-bar">
              <span className="f2-book-bar-total">
                {chosen.name} · <strong>${totals.chosenTotal.toLocaleString()}</strong> all-in
              </span>
              <button type="button" className="primary" onClick={() => setSheetOpen(true)}>
                Book
              </button>
            </div>
          )}
          <div className="f2-chips" role="group" aria-label="Quick replies">
            {chips.map((c) => (
              <button key={c.label} type="button" className="chip" disabled={busy} data-fill={c.action === 'build' || c.action === 'undo' ? undefined : (c.text ?? c.label)} onClick={() => fillChip(c)}>
                {c.label}
              </button>
            ))}
          </div>
          <form
            className="f2-hero-input"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <input ref={inputRef} value={input} onChange={(e) => setInput(e.target.value)} placeholder="Try: Bali, 2 travelers, surf and food" aria-label="Message Fujin AI" />
            {busy ? (
              <button type="button" className="primary" onClick={stopStream}>
                Stop
              </button>
            ) : (
              <button type="submit" className="primary">
                {hasUserMsg ? 'Send' : 'Start planning'}
              </button>
            )}
          </form>
          <p className="f2-chat-hint">One trip, one plan — flights, stay, car and activities. All-in, no hidden fees.</p>
        </div>
      </div>
    </div>
  );
}

export default Chat2;
