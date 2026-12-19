'use client';
// The step-by-step flow in the chat (owner, Dec 18; rebuilt Dec 19,
// 2026): one decision at a time, as photo-first cards — photo, one title,
// one subtitle, rating with its source, the whole party's price with its
// label (live + source + checked time, or "estimate"), Choose. Under them
// three quiet chips: skip, you pick, something else. A chosen step folds
// to one line with Change, so any choice can be redone without
// restarting.
//
// Media comes from /api/place-cards (Wikimedia Commons with author and
// licence, Google — never scraped, never stored) and live Viator activities
// (their own photo and rating); Tripadvisor only in the card's fold-out. The image
// box has a fixed ratio and a skeleton, so nothing shifts while cards
// load, and a designed fallback when there is no licensed photo.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Heart } from 'lucide-react';
import type { ActivitiesResult, ActivityCard, FlightCard, FlightsResult, OfferedOption, OfferedOptions, StayCard, StaysResult } from '../../lib/plannerAgent';
import { missingTiers, orderByTier, resolveOption, type ResolvedOption } from '../../lib/choices';
import { bestPick, partyLine, partySize } from '../../lib/plannerUi';
import { aviasalesUrl, commissionDisclosure, linkCarriesTracking, type AffiliateConfig } from '../../lib/bookLinks';
import { PRICED_STEPS } from '../../lib/offerGuard';
import { stepSearchLinks } from '../../lib/planBookings';
import { CITY_IATA } from '../../lib/duffel';
import { TripadvisorFoldout } from './TripadvisorFoldout';
export type { ResolvedOption };
import type { CardPhoto, CardRating, PlaceCard } from '../../lib/placeCards';
import { formatUsd, type ChosenItem, type TripPlan } from '../../lib/tripPlan';
import { KindIcon, STEP_KIND } from './kinds';
import { QuickAnswers } from './QuickAnswers';
import { checkedLabel } from '../../lib/checkedLabel';
import { AirlineLogo } from '../AirlineLogo';
import s from './Planner.module.css';

export type Offer = OfferedOptions & { at: string; picked?: string; reopened?: boolean };

export const FLOW_STEPS: { key: string; label: string; noun: string }[] = [
  { key: 'arrival', label: 'Transfer', noun: 'airport transfer' },
  { key: 'flights', label: 'Flights', noun: 'flights' },
  { key: 'stay', label: 'Stay', noun: 'stay' },
  { key: 'activities', label: 'Activities', noun: 'activities' },
  { key: 'cruise', label: 'Cruise', noun: 'cruise' },
  { key: 'food', label: 'Food', noun: 'food' },
  { key: 'ground', label: 'Getting around', noun: 'ground transport' },
  { key: 'plan', label: 'Your plan', noun: 'plan' },
];
const STEP = Object.fromEntries(FLOW_STEPS.map((x) => [x.key, x]));
/** Steps a traveler can arrange on their own or skip. */
const OWNABLE = new Set(['arrival', 'flights', 'stay', 'activities', 'cruise', 'food', 'ground']);

export const TIER_LABEL = { cheapest: 'Cheapest', best: 'Best value', premium: 'Premium' } as const;

/** The name a card's media is looked up (and keyed) by. */
const mediaKey = (o: OfferedOption) => o.place || o.city || '';

/** Photos + ratings for the cards that name a real place. */
function useCardMedia(options: OfferedOption[]): { cards: Record<string, PlaceCard | null>; loading: boolean } {
  const items = useMemo(
    () =>
      options
        .filter((o) => (o.place || (o.kind === 'stay' && o.city)) && o.kind && ['stay', 'activity', 'restaurant', 'place', 'cruise'].includes(o.kind))
        .map((o) => ({ name: mediaKey(o), city: o.city ?? '', kind: o.kind as string })),
    [options]
  );
  const key = JSON.stringify(items);
  const [state, setState] = useState<{ key: string; cards: Record<string, PlaceCard | null>; loading: boolean }>({ key: '', cards: {}, loading: false });
  useEffect(() => {
    if (!items.length) return;
    let live = true;
    setState({ key, cards: {}, loading: true });
    fetch('/api/place-cards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
      signal: AbortSignal.timeout(15_000), // a skeleton never spins forever
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { cards?: Record<string, PlaceCard | null> } | null) => live && setState({ key, cards: j?.cards ?? {}, loading: false }))
      .catch(() => live && setState({ key, cards: {}, loading: false }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? { cards: state.cards, loading: state.loading } : { cards: {}, loading: items.length > 0 };
}

const PHOTO_WAIT_MS = 8000;

export function Photo({ photo, loading, kind, name, airline }: { photo: CardPhoto | null; loading: boolean; kind: string; name: string; airline?: string }) {
  // Never an empty box: a skeleton until the picture is really there, and
  // the designed fallback when it fails or takes longer than PHOTO_WAIT_MS.
  const [state, setState] = useState<'waiting' | 'shown' | 'failed'>('waiting');
  const box = useRef<HTMLElement>(null);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    if (!photo || state !== 'waiting') return;
    // Already in the browser's cache: its load event may have fired before React listened.
    if (img.current?.complete && img.current.naturalWidth > 0) {
      setState('shown');
      return;
    }
    // Cards further along a swipe row load when they come near, so the
    // clock starts then.
    let t: ReturnType<typeof setTimeout> | undefined;
    const start = () => (t ??= setTimeout(() => setState('failed'), PHOTO_WAIT_MS));
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && start(), { rootMargin: '200px' });
    if (box.current) io.observe(box.current);
    return () => {
      io.disconnect();
      clearTimeout(t);
    };
  }, [photo, state]);
  if (photo && state !== 'failed') {
    return (
      <figure ref={box} className={`${s.cardMedia} ${state === 'waiting' ? s.skeleton : ''}`} data-photo={state}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={img} src={photo.url} alt={name} loading="lazy" referrerPolicy="no-referrer" style={state === 'waiting' ? { opacity: 0 } : undefined} onLoad={() => setState('shown')} onError={() => setState('failed')} />
        <figcaption hidden={state === 'waiting'}>
          {photo.area ? `Area photo: ${photo.area} · ` : ''}
          {photo.creditUrl ? (
            <a href={photo.creditUrl} target="_blank" rel="noopener noreferrer">
              {photo.credit ? `${photo.credit} · ` : ''}
              {photo.license ? `${photo.license} · ` : ''}
              {photo.source}
            </a>
          ) : (
            <>
              {photo.credit ? `${photo.credit} · ` : ''}
              {photo.source}
            </>
          )}
        </figcaption>
      </figure>
    );
  }
  if (loading) return <div className={`${s.cardMedia} ${s.skeleton}`} aria-hidden />;
  return (
    <div className={`${s.cardMedia} ${s.cardFallback}`} data-kind={kind} aria-hidden>
      <span className={s.fallbackInitial}>{name.trim().charAt(0).toUpperCase()}</span>
      <span className={s.fallbackIcon}>{airline ? <AirlineLogo name={airline} size={40} /> : <KindIcon kind={kind} size={26} />}</span>
    </div>
  );
}

function RatingLine({ rating }: { rating: CardRating | null }) {
  if (!rating) return null;
  return (
    <div className={s.cardRating}>
      <b>★ {rating.value.toFixed(1)}</b>{' '}
      {rating.url ? (
        <a href={rating.url} target="_blank" rel="noopener noreferrer">
          {rating.count ? `${rating.count.toLocaleString('en-US')} reviews` : 'reviews'} · {rating.source}
        </a>
      ) : (
        <span>
          {rating.count ? `${rating.count.toLocaleString('en-US')} reviews · ` : ''}
          {rating.source}
        </span>
      )}
    </div>
  );
}

const usdCents = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

function priceLine(r: ResolvedOption): string {
  if (r.priceKind === 'live' && r.activity && r.activitiesSource) {
    const n = r.activitiesSource.travelers;
    return `Live · Viator from ${usdCents(r.activity.fromPriceUsd ?? 0)} pp${n > 1 ? ` × ${n}` : ''}${r.activitiesSource.childAges?.length ? ' (child prices may differ)' : ''}${r.checkedAt ? ` · ${checkedLabel(r.checkedAt)}` : ''}`;
  }
  if (r.priceKind === 'live') return `Live · ${r.source?.replace(/ live (fares|rates)$/i, '') ?? ''}${r.checkedAt ? ` · ${checkedLabel(r.checkedAt)}` : ''}`;
  if (r.priceKind === 'estimate') return 'Planning estimate · whole party';
  return '';
}

function flightFacts(f: FlightCard): string[] {
  const out: string[] = [];
  if (f.departTime && f.arriveTime) out.push(`${f.departTime} → ${f.arriveTime}`);
  out.push(f.stops === 0 ? 'Nonstop' : `${f.stops} stop${f.stops === 1 ? '' : 's'}`);
  if (f.duration) out.push(f.duration);
  return out;
}

function stayFacts(h: StayCard, r: StaysResult): string[] {
  const nights = Math.max(1, Math.round((Date.parse(r.checkout) - Date.parse(r.checkin)) / 86_400_000) || 1);
  const out = [`${nights} night${nights === 1 ? '' : 's'} × ${formatUsd(Math.round(h.total / nights))}`];
  if (h.refundable === true) out.push('Free cancellation');
  else if (h.refundable === false) out.push('Non-refundable');
  if (h.stars) out.push(`${h.stars}-star`);
  return out;
}

function activityFacts(a: ActivityCard): string[] {
  const out: string[] = [];
  if (a.durationText) out.push(a.durationText);
  if (a.freeCancellation) out.push('Free cancellation');
  return out;
}

const TA_CATEGORY: Record<string, 'RESTAURANT' | 'ATTRACTION' | 'HOTEL'> = { restaurant: 'RESTAURANT', activity: 'ATTRACTION', place: 'ATTRACTION', stay: 'HOTEL' };

/** No live fares: said plainly, with a tracked Aviasales search (never Google Flights). */
function NoLiveFares({ flights, affiliates }: { flights: FlightsResult; affiliates: AffiliateConfig }) {
  if (!linkCarriesTracking('aviasales', affiliates)) {
    return <p className={s.noFares}>No live fares for this route right now — the prices on these cards are planning estimates.</p>;
  }
  const iata = (c: string) => (CITY_IATA as Record<string, string | undefined>)[c] ?? (/^[A-Z]{3}$/.test(c) ? c : null);
  const link = aviasalesUrl({ origin: iata(flights.from), destination: iata(flights.to), depart: flights.departDate || null, ret: flights.returnDate, adults: flights.adults + (flights.childSeats ?? 0) }, affiliates);
  return (
    <p className={s.noFares}>
      No live fares for this route right now — the prices on these cards are planning estimates.{' '}
      <a href={link.url} target="_blank" rel="noopener noreferrer sponsored" data-source="aviasales">
        Search {flights.from} → {flights.to} on Aviasales ↗
      </a>
      {!link.deep && <small> Enter your route and dates there.</small>}
      <small> {commissionDisclosure('aviasales', affiliates)}</small>
    </p>
  );
}

/** Tracked searches for the step under its cards, each with its disclosure. */
function StepLinks({ step, city, live, affiliates }: { step?: string; city: string; live: boolean; affiliates: AffiliateConfig }) {
  const links = stepSearchLinks(step, city, affiliates);
  if (!links.length) return null;
  const lead =
    step === 'activities'
      ? live
        ? 'More to book on partner sites'
        : 'No live activity prices right now. These are estimates — search partner sites'
      : 'Cruise prices here are planning estimates. Search the partner site';
  return (
    <details className={s.stepLinks}>
      <summary>
        {lead} <ChevronDown size={14} aria-hidden />
      </summary>
      <ul>
        {links.map((l) => (
          <li key={l.source}>
            <a href={l.url} target="_blank" rel="noopener noreferrer sponsored" data-source={l.source}>
              {l.label}
            </a>
            {l.hint && <small> {l.hint}</small>}
          </li>
        ))}
      </ul>
      <small>
        You book and pay on {links.map((l) => l.provider).join(', ')}. FujinTrip may earn a commission if you book through these links — it costs you nothing extra.
      </small>
    </details>
  );
}

/** A flight has no photo of itself: its times and route are the picture. */
function FlightVisual({ flight, from, to }: { flight: FlightCard | null; from: string; to: string }) {
  return (
    <div className={`${s.cardMedia} ${s.flightMedia}`} data-photo="route">
      <div className={s.flightEnds}>
        <span>
          <b>{flight?.departTime ?? from}</b>
          {flight?.departTime && <small>{from}</small>}
        </span>
        <span className={s.flightPath} aria-hidden>
          <KindIcon kind="flight" size={18} />
        </span>
        <span>
          <b>{flight?.arriveTime ?? to}</b>
          {flight?.arriveTime && <small>{to}</small>}
        </span>
      </div>
      {flight && (
        <span className={s.flightAir}>
          <AirlineLogo name={flight.airline} size={22} /> {flight.airline}
        </span>
      )}
    </div>
  );
}

/** A decided step, folded to one line: "Flights · Best value · $620 · Change". */
export function ChosenLine({ item, onReopen, canReopen, busy }: { item: ChosenItem; onReopen: (step: string) => void; canReopen: boolean; busy: boolean }) {
  const meta = STEP[item.step];
  return (
    <div className={s.chosenLine} data-step={item.step}>
      <span className={s.chosenCheck} aria-hidden>
        <Check size={14} strokeWidth={3} />
      </span>
      <span className={s.chosenText}>
        <b>{meta?.label ?? item.step}</b>
        <span>{item.own ? (item.label === 'Skipped' ? "Skipped. I'll do this myself" : "I'll do this myself") : [item.tier && TIER_LABEL[item.tier], item.label].filter(Boolean).join(' · ')}</span>
        {item.why && <small>Fujin picked {item.why}.</small>}
      </span>
      <span className={s.num}>{item.own ? '$0' : item.usd !== null ? `${item.priceKind === 'estimate' ? '~' : ''}${formatUsd(item.usd)}` : ''}</span>
      {canReopen && (
        <button type="button" className={s.linklike} disabled={busy} onClick={() => onReopen(item.step)} aria-label={`Change your ${meta?.noun ?? item.step} choice`}>
          Change
        </button>
      )}
    </div>
  );
}

/** Cards on their way: the shape of what's coming, an honest line, and a way out. */
export function SearchingCards({ line, onCancel }: { line: string; onCancel: () => void }) {
  return (
    <div className={s.options}>
      <div className={s.searching}>
        <span role="status">{line}</span>
        <button type="button" className={s.linklike} onClick={onCancel}>
          Cancel
        </button>
      </div>
      <div className={s.cardRow} aria-hidden>
        {[0, 1, 2].map((i) => (
          <div key={i} className={`${s.choiceCard} ${s.ghostCard}`} style={{ ['--i' as string]: i }}>
            <div className={`${s.cardMedia} ${s.skeleton}`} />
            <div className={s.cardBody}>
              <span className={`${s.bone} ${s.skeleton}`} />
              <span className={`${s.bone} ${s.boneShort} ${s.skeleton}`} />
              <span className={`${s.bone} ${s.bonePrice} ${s.skeleton}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const FILTERS: Record<string, string[]> = {
  flights: ['Cheapest', 'Fastest', 'Nonstop'],
  stay: ['Central', 'Quiet', 'Family'],
  activities: ['Must-see', 'Food', 'Outdoors'],
};
const FILTER_NOUN: Record<string, string> = { flights: 'flight', stay: 'stay', activities: 'activity' };

const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The choice cards for one step. */
export function ChoiceCards({
  offer,
  trip,
  chosen,
  flights,
  stays,
  activities = {},
  affiliates = {},
  planKey,
  saved,
  onSave,
  busy,
  onPick,
  onSkip,
  onSomethingElse,
  onFilter,
  onAnswer,
  onReopen,
}: {
  offer: Offer;
  trip: TripPlan | null;
  chosen: ChosenItem | null;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  activities?: Record<string, ActivitiesResult>;
  affiliates?: AffiliateConfig;
  planKey?: string;
  saved: Set<string>;
  onSave: (item: { name: string; city: string; kind: string }) => void;
  busy: boolean;
  onPick: (r: ResolvedOption, why?: string) => void;
  onSkip: () => void;
  onSomethingElse: () => void;
  onFilter: (text: string) => void;
  onAnswer: (text: string) => void;
  onReopen: (step: string) => void;
}) {
  // Cheapest → Best value → Premium, the tier badges set by price.
  const resolved = useMemo(() => orderByTier(offer.options.map((o) => resolveOption(o, flights, stays, activities))), [offer, flights, stays, activities]);
  const { cards, loading } = useCardMedia(offer.options);
  const heading = useRef<HTMLHeadingElement>(null);
  // A pick shows its check for a moment, then the step folds to one line.
  const answered = Boolean(offer.picked);
  const [folded, setFolded] = useState(answered);
  useEffect(() => {
    if (!answered) return setFolded(false);
    if (still()) return setFolded(true);
    const t = setTimeout(() => setFolded(true), 650);
    return () => clearTimeout(t);
  }, [answered]);
  // Keyboard and screen-reader users land on the new step, unless typing.
  useEffect(() => {
    const el = document.activeElement;
    const typing = el instanceof HTMLTextAreaElement && el.value.trim() !== '';
    if (!offer.picked && !typing) heading.current?.focus({ preventScroll: true });
  }, [offer.step, offer.at, offer.picked]);

  if (folded && chosen) return <ChosenLine item={chosen} busy={busy} canReopen onReopen={onReopen} />;
  if (folded) return null;

  const step = offer.step ?? '';
  const priced = resolved.filter((r) => r.usd !== null).map((r) => r.usd as number);
  const cheapest = priced.length > 1 ? Math.min(...priced) : null;
  const noTier = PRICED_STEPS.has(step) ? missingTiers(resolved) : [];
  const stepCity = offer.options.find((o) => o.city)?.city ?? resolved.find((r) => r.activitiesSource)?.activitiesSource?.city ?? '';
  const noun = STEP[step]?.noun ?? null;
  const best = bestPick(resolved);
  const people = trip ? partySize(trip) : 0;
  const ask = offer.ask ?? (trip && trip.children > 0 && !trip.childAges?.length ? 'child_ages' : undefined);
  const off = busy || answered;
  return (
    <div className={s.options} role="region" aria-label={offer.question}>
      <h3 ref={heading} tabIndex={-1}>
        {offer.reopened && <span className={s.changing}>Changing · </span>}
        {offer.question}
      </h3>
      {FILTERS[step] && !offer.reopened && (
        <div className={s.filterRow} role="group" aria-label={`Show other ${noun}`}>
          {FILTERS[step].map((f) => (
            <button key={f} type="button" className={s.chipQuiet} disabled={off} onClick={() => onFilter(`Show me other ${FILTER_NOUN[step]} options: ${f.toLowerCase()}.`)}>
              {f}
            </button>
          ))}
        </div>
      )}
      <div className={s.cardRow} data-count={resolved.length}>
        {resolved.map((r, i) => {
          const o = r.option;
          const a = r.activity;
          // A live Viator activity brings its own photo and rating.
          const media: PlaceCard | null = a
            ? {
                photo: a.imageUrl ? { url: a.imageUrl, source: 'Viator', credit: null, creditUrl: a.bookUrl, license: null } : null,
                rating: a.rating !== null ? { value: a.rating, count: a.reviewCount, source: 'Viator', url: a.bookUrl, imageUrl: null } : null,
                priceLevel: null,
                checkedAt: r.checkedAt ?? '',
              }
            : mediaKey(o)
              ? cards[mediaKey(o)] ?? null
              : null;
          const kind = o.kind ?? (r.flight ? 'flight' : r.stay ? 'stay' : a ? 'activity' : STEP_KIND[step] ?? 'idea');
          const facts = r.flight
            ? flightFacts(r.flight)
            : r.stay && r.staysSource
              ? stayFacts(r.stay, r.staysSource)
              : a
                ? [...activityFacts(a), ...(o.facts ?? [])]
                : o.facts ?? [];
          const name = o.place || a?.title || o.label;
          const taName = o.place || a?.title || '';
          const picked = offer.picked === o.label;
          const over = cheapest !== null && r.usd !== null && r.usd > cheapest ? r.usd - cheapest : 0;
          const key = `${name}|${o.city ?? ''}`;
          const canSave = ['stay', 'activity', 'restaurant', 'place', 'cruise'].includes(kind);
          return (
            <article key={o.label} className={`${s.choiceCard} ${picked ? s.choiceOn : answered ? s.choiceOff : ''}`} style={{ ['--i' as string]: i }}>
              {kind === 'flight' ? (
                <FlightVisual flight={r.flight} from={flights?.from || trip?.origin || 'Home'} to={flights?.to || trip?.stops[0]?.city || o.city || 'There'} />
              ) : (
                <Photo
                  key={media?.photo?.url ?? 'none'}
                  photo={media?.photo ?? null}
                  loading={!a && loading && Boolean(mediaKey(o)) && media === null && !(mediaKey(o) in cards)}
                  kind={kind}
                  name={name}
                />
              )}
              {o.tier && <span className={s.tierBadge} data-tier={o.tier}>{TIER_LABEL[o.tier]}</span>}
              {canSave && (
                <button type="button" className={s.heart} aria-pressed={saved.has(key)} aria-label={`Save ${name} for later`} onClick={() => onSave({ name, city: o.city ?? '', kind })}>
                  <Heart size={17} strokeWidth={2} fill={saved.has(key) ? 'currentColor' : 'none'} aria-hidden />
                </button>
              )}
              {picked && (
                <span className={s.bigCheck} aria-hidden>
                  <Check size={26} strokeWidth={3} />
                </span>
              )}
              <div className={s.cardBody}>
                <b className={s.cardTitle}>{o.label}</b>
                <p className={s.cardSub}>{facts.slice(0, 3).join(' · ') || o.detail}</p>
                <RatingLine rating={media?.rating ?? null} />
                <div className={s.cardPrice}>
                  {r.usd !== null ? (
                    <>
                      <span className={s.priceTop}>
                        <strong className={s.num}>
                          {r.priceKind === 'estimate' ? '~' : ''}
                          {formatUsd(r.usd)}
                        </strong>
                        <span className={r.priceKind === 'live' ? s.liveTag : s.estTag}>{r.priceKind === 'live' ? (kind === 'flight' ? 'Live fare' : 'Live price') : 'Estimate'}</span>
                      </span>
                      <small>
                        {trip ? `for ${partyLine(trip)}` : 'whole party'}
                        {people > 1 ? ` · ${formatUsd(Math.round(r.usd / people))} each` : ''}
                      </small>
                      {cheapest !== null && <small>{over > 0 ? `+${formatUsd(over)} vs cheapest` : 'Lowest price here'}</small>}
                    </>
                  ) : (
                    <small>{media?.priceLevel ? `Price level ${media.priceLevel}` : 'No price yet'}</small>
                  )}
                </div>
                <button type="button" className={s.selectBtn} disabled={off} onClick={() => onPick(r)} aria-pressed={picked} aria-label={`Choose ${o.label}`}>
                  {picked ? 'Chosen' : 'Choose'}
                </button>
                <details className={s.cardMore}>
                  <summary>
                    Details <ChevronDown size={14} aria-hidden />
                  </summary>
                  {o.detail && <p>{o.detail}</p>}
                  {r.usd !== null && <p>{priceLine(r)}</p>}
                  {taName && TA_CATEGORY[kind] && (
                    <TripadvisorFoldout name={taName} city={o.city ?? r.activitiesSource?.city ?? ''} category={TA_CATEGORY[kind]} planKey={planKey} />
                  )}
                </details>
              </div>
            </article>
          );
        })}
      </div>
      {noTier.length > 0 && (
        <p className={s.quietLine}>
          No {noTier.join(' or ')} option came back for this step{trip?.startDate ? ' and these dates' : ''}.
        </p>
      )}
      {step === 'flights' && flights && !flights.live && <NoLiveFares flights={flights} affiliates={affiliates} />}
      {step !== 'flights' && <StepLinks step={offer.step} city={stepCity} live={resolved.some((r) => r.activity)} affiliates={affiliates} />}
      <div className={s.choiceActions}>
        {OWNABLE.has(step) && (
          <button type="button" className={s.chipSm} disabled={off} onClick={onSkip}>
            {step === 'arrival' ? "I'll do my own transfer" : 'Skip this step'}
          </button>
        )}
        {best && (
          <button type="button" className={s.chipSm} disabled={off} onClick={() => onPick(best.pick, best.why)}>
            You pick
          </button>
        )}
        <button type="button" className={s.chipSm} disabled={off} onClick={onSomethingElse}>
          Something else…
        </button>
      </div>
      {ask && !answered && (
        <QuickAnswers key={`${ask}-${trip?.children ?? 0}`} ask={ask} adults={trip?.adults ?? 2} children={trip?.children ?? 0} busy={busy} onAnswer={onAnswer} />
      )}
    </div>
  );
}
