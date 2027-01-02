'use client';
// The step-by-step flow in the chat (owner, Dec 18; rebuilt Dec 19,
// 2026): one decision at a time, as photo-first cards — photo, one title,
// one subtitle, rating with its source, the whole party's price with its
// label (live, cached or estimate, with source and checked time), and two
// actions: Choose, and the tracked link to book or search that very thing.
// Booking never needs choosing. Under them quiet chips: skip, you pick,
// change the previous step, something else. A chosen step folds to one
// line with Change and Book, so any choice can be redone or booked
// without restarting.
//
// Media comes from /api/place-cards (Wikimedia Commons with author and
// licence, Google — never scraped, never stored) and live Viator activities
// (their own photo and rating); Tripadvisor only in the card's fold-out. The image
// box has a fixed ratio and a skeleton, so nothing shifts while cards
// load, and a designed fallback when there is no licensed photo.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import PartnerCardList from '../PartnerCardList';
import { flightDetailsLine, flightPartnerCards } from '../../lib/partnerCatalog';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Heart } from 'lucide-react';
import { PRICE_ONLY_LABEL } from '../CardActions';
import type { ActivitiesResult, ActivityCard, FlightCard, FlightsResult, OfferedOption, OfferedOptions, StayCard, StaysResult } from '../../lib/plannerAgent';
import { liveOptions, missingTiers, orderByTier, resolveOption, type ResolvedOption } from '../../lib/choices';
import { bestPick, partyLine, partySize, termsOf } from '../../lib/plannerUi';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { PRICED_STEPS } from '../../lib/offerGuard';
import { applyFilter, sharedFilters, sortCards, STEP_FILTERS, usefulFilters, type CardSort } from '../../lib/cardFilters';
import { flightsForTrip } from '../../lib/flightFit';
import { chosenBookLink, otherLinks, stayPartnerCards, VRBO_CHOICE, type BookItem, type Extra, disclosureText } from '../../lib/planBookings';
import { isRailLook } from '../../lib/railRoutes';
import { centreDistance } from '../../lib/planAssembly';
import { feesLine, priceTag, sourceLine, tagShown } from '../../lib/priceLabel';
import { needsRecheck } from '../../lib/fareRecheck';
import { tourRadarLinksFor } from '../../lib/tourRadarLinks';
import { TripadvisorFoldout } from './TripadvisorFoldout';
export type { ResolvedOption };
import type { CardPhoto, CardRating, PlaceCard } from '../../lib/placeCards';
import { MULTI_STEPS, formatUsd, keptPhoto, type ChosenItem, type KeptPhoto, type TripPlan, WAY_LABEL, nightsText, stayNights } from '../../lib/tripPlan';
import { drawnAs, KindIcon, STEP_KIND } from './kinds';
import { QuickAnswers } from './QuickAnswers';
import { checkedAtLabel, checkedLabel } from '../../lib/checkedLabel';
import { CATEGORY_NAMES } from '../../lib/categoryNames';
import { AirlineLogo } from '../AirlineLogo';
import s from './Planner.module.css';

export type Offer = OfferedOptions & {
  at: string;
  picked?: string;
  reopened?: boolean;
  // Changing one pick or adding another: applied on the page at once, then
  // the cards that were open come back.
  mode?: 'change' | 'add';
  slot?: string;
  keep?: string; // the label being changed ("Keep Alfama")
  resume?: Offer | null;
};

export const FLOW_STEPS: { key: string; label: string; noun: string }[] = [
  { key: 'arrival', label: CATEGORY_NAMES.taxis.label, noun: 'airport transfer' },
  { key: 'flights', label: 'Flights', noun: 'flights' },
  { key: 'stay', label: 'Stay', noun: 'stay' },
  { key: 'activities', label: 'Activities', noun: 'activities' },
  { key: 'cruise', label: 'Cruise', noun: 'cruise' },
  { key: 'food', label: 'Food', noun: 'food' },
  { key: 'ground', label: 'Getting around', noun: 'ground transport' },
  { key: 'extras', label: 'Extras', noun: 'extras' },
  { key: 'plan', label: 'Your plan', noun: 'plan' },
];
const STEP = Object.fromEntries(FLOW_STEPS.map((x) => [x.key, x]));
/** Steps a traveler can arrange on their own or skip. */
const OWNABLE = new Set(['arrival', 'flights', 'stay', 'activities', 'cruise', 'food', 'ground']);

export const TIER_LABEL = { cheapest: 'Cheapest', best: 'Best value', premium: 'Premium' } as const;

/** The name a card's media is looked up (and keyed) by. */
export const mediaKey = (o: OfferedOption) => o.place || o.city || '';

/** Photos + ratings for the cards that name a real place. */
// Place lookups per step (each costs a places search on the server).
const MEDIA_LOOKUPS = 16;

export function useCardMedia(options: OfferedOption[]): { cards: Record<string, PlaceCard | null>; loading: boolean } {
  const items = useMemo(
    () =>
      options
        .filter((o) => (o.place || (o.kind === 'stay' && o.city)) && o.kind && (['stay', 'activity', 'restaurant', 'place', 'cruise'].includes(o.kind) || isRailLook(o.place)))
        .map((o) => ({ name: mediaKey(o), city: o.city ?? '', kind: isRailLook(o.place) ? 'place' : (o.kind as string) }))
        // Photos and ratings for the first cards; the rest show their own or a drawing.
        .slice(0, MEDIA_LOOKUPS),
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
/** Card kinds that are a named place, where the fallback shows the name's first letter behind the icon. */
export const INITIAL_KINDS = new Set(['stay', 'activity', 'restaurant', 'place']);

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
        <img ref={img} src={photo.url} alt="" loading="lazy" referrerPolicy="no-referrer" style={state === 'waiting' ? { opacity: 0 } : undefined} onLoad={() => setState('shown')} onError={() => setState('failed')} />
        <figcaption hidden={state === 'waiting'}>
          {photo.area ? `Area photo: ${photo.area} · ` : ''}
          {photo.creditUrl ? (
            <a href={photo.creditUrl} target="_blank" rel="noopener noreferrer">
              {`${photo.credit ? `${photo.credit} · ` : ''}${photo.license ? `${photo.license} · ` : ''}${photo.source}`}
            </a>
          ) : (
            <>
              {`${photo.credit ? `${photo.credit} · ` : ''}${photo.source}`}
            </>
          )}
        </figcaption>
      </figure>
    );
  }
  if (loading) return <div className={`${s.cardMedia} ${s.skeleton}`} aria-hidden />;
  return (
    <div className={`${s.cardMedia} ${s.cardFallback}`} data-kind={kind} aria-hidden>
      {/* The faint letter is for named places only (review #8, Dec 27
          2026): on a transfer, ground, cruise or flight card it read as
          a stray glyph — those show the icon alone. */}
      {INITIAL_KINDS.has(kind) && <span className={s.fallbackInitial}>{name.trim().charAt(0).toUpperCase()}</span>}
      <span className={s.fallbackIcon}>{airline ? <AirlineLogo name={airline} size={40} /> : <KindIcon kind={kind} size={26} />}</span>
    </div>
  );
}

/** One photo, or a small carousel when the place has several of its own. */
export function Photos({ photos, ...rest }: { photos: CardPhoto[]; loading: boolean; kind: string; name: string }) {
  const [at, setAt] = useState(0);
  const n = photos.length;
  const i = n ? at % n : 0;
  return (
    <div className={s.carousel} data-photos={n}>
      <Photo key={photos[i]?.url ?? 'none'} photo={photos[i] ?? null} {...rest} />
      {n > 1 && (
        <>
          <button type="button" className={s.carPrev} onClick={() => setAt((i + n - 1) % n)} aria-label={`Previous photo of ${rest.name}`}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <button type="button" className={s.carNext} onClick={() => setAt((i + 1) % n)} aria-label={`Next photo of ${rest.name}`}>
            <ChevronRight size={18} aria-hidden />
          </button>
          <span className={s.carDots} aria-hidden>
            {photos.map((p, k) => (
              <i key={p.url} className={k === i ? s.carDotOn : ''} />
            ))}
          </span>
        </>
      )}
    </div>
  );
}

export function RatingLine({ rating }: { rating: CardRating | null }) {
  if (!rating) return null;
  return (
    <div className={s.cardRating}>
      <b>{`★ ${rating.value.toFixed(1)}`}</b>{' '}
      {rating.url ? (
        <a href={rating.url} target="_blank" rel="noopener noreferrer">
          {`${rating.count ? `${rating.count.toLocaleString('en-US')} reviews` : 'reviews'} · ${rating.source}`}
        </a>
      ) : (
        <span>
          {`${rating.count ? `${rating.count.toLocaleString('en-US')} reviews · ` : ''}${rating.source}`}
        </span>
      )}
    </div>
  );
}

/** The tracked link of a card or a line (owner, Dec 26 2026): "Book it now"
 *  for an exact offer, "Search deals" for a search, with the partner named
 *  underneath ("on X · you book and pay there"). New tab. The full link
 *  label stays in the accessible name and the tooltip. */
export function BookButton({ link, what, className, onBooked }: { link: BookItem; what: string; className?: string; onBooked?: () => void }) {
  const full = link.label.replace(/\s*↗$/, '');
  const main = link.exact ? 'Book it now' : 'Search deals';
  return (
    <a
      className={className ?? s.cardBook}
      href={link.url}
      target="_blank"
      rel={link.source === 'rail' ? 'noopener noreferrer' : 'sponsored noopener noreferrer'}
      data-source={link.source}
      data-exact={link.exact ? 'yes' : 'no'}
      data-prefilled={link.exact || !link.hint ? 'yes' : 'no'}
      title={[full, link.hint, link.offer, link.disclosure].filter(Boolean).join(' ')}
      aria-label={`${main} on ${link.provider}: ${what}. ${full} (opens a new tab)`}
      data-label={full}
      onClick={onBooked}
    >
      <span>{main}</span>
      {/* P1 (Jan 2 2027): a search that opens empty says so; a filled-in search or an exact offer names the partner. */}
      <small className={s.bookPartner}>{!link.exact && link.hint ? `search on ${link.provider} · enter your trip there` : `on ${link.provider} · you book and pay there`}</small>
    </a>
  );
}

/** One disclosure for the links shown together (wording in lib/planBookings disclosureText). */
export function Disclosure({ links }: { links: BookItem[] }) {
  if (!links.length) return null;
  return <p className={s.disclosure}>{disclosureText(links)}</p>;
}

const usdCents = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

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

export const TA_CATEGORY: Record<string, 'RESTAURANT' | 'ATTRACTION' | 'HOTEL'> = { restaurant: 'RESTAURANT', activity: 'ATTRACTION', place: 'ATTRACTION', stay: 'HOTEL' };

/** Other partners for the same thing, inside a card's details. */
export function OtherPlaces({ links, trip, step }: { links: BookItem[]; trip: TripPlan | null; step: string }) {
  const tours = step === 'activities' && trip ? tourRadarLinksFor([...trip.stops.map((x) => x.city), ...trip.stops.map((x) => x.country)]).slice(0, 1) : [];
  if (!links.length && !tours.length) return null;
  return (
    <div className={s.others}>
      <small>Compare on other sites</small>
      {links.map((l) => (
        <a key={l.source} href={l.url} target="_blank" rel="sponsored noopener noreferrer" data-source={l.source} title={[l.hint, l.disclosure].filter(Boolean).join(' ')}>
          {l.label}
        </a>
      ))}
      {tours.map((t) => (
        <a key={t.url} href={t.url} target="_blank" rel="sponsored noopener noreferrer" data-source="tourradar" title="You book and pay on TourRadar, with the tour operator.">
          {`${t.title}${t.days ? `, ${t.days} days` : ''} on TourRadar ↗`}</a>
      ))}
    </div>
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
          <AirlineLogo name={flight.airline} size={22} />{` ${flight.airline}`}
        </span>
      )}
    </div>
  );
}

/** A small picture for a chosen line. A licensed photo links to its author and licence. */
export function Thumb({ photo, kind, name }: { photo: KeptPhoto | null | undefined; kind: string; name: string }) {
  const [bad, setBad] = useState(false);
  if (!photo || bad) {
    return (
      <span className={s.thumb} data-kind={kind} aria-hidden>
        <KindIcon kind={kind} size={18} />
      </span>
    );
  }
  const credit = `Photo of ${name}: ${[photo.credit, photo.license, photo.source].filter(Boolean).join(', ')}`;
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={photo.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBad(true)} />;
  return photo.creditUrl ? (
    <a className={s.thumb} href={photo.creditUrl} target="_blank" rel="noopener noreferrer" title={credit} aria-label={credit}>
      {img}
    </a>
  ) : (
    <span className={s.thumb} title={credit}>
      {img}
    </span>
  );
}

/** "~$620 · Estimate": a price never stands without its label. */
export function PriceMark({ item }: { item: Pick<ChosenItem, 'usd' | 'priceKind' | 'source' | 'checkedAt' | 'own'> }) {
  if (item.own) return <span className={s.num}>$0</span>;
  const tag = priceTag(item);
  if (!tag || item.usd === null) return <small className={s.muted}>No price yet</small>;
  const shown = tagShown(tag, item.usd);
  return (
    <span className={s.priceMark} title={sourceLine(item)}>
      <span className={s.num}>
        {`${tag === 'Estimate' && item.usd > 0 ? '~' : ''}${item.usd === 0 ? 'Free' : formatUsd(item.usd)}`}
      </span>
      {shown && <span className={shown === 'Live' ? s.liveTag : s.estTag}>{shown}</span>}
    </span>
  );
}

/** A decided step, folded to one line: photo, name, price, Change, Book. */
export function ChosenLine({
  item,
  trip,
  affiliates,
  onReopen,
  onAdd,
  onBooked,
  onRecheck,
  busy,
}: {
  item: ChosenItem;
  trip: TripPlan | null;
  affiliates: AffiliateConfig;
  onReopen: (item: ChosenItem) => void;
  onAdd?: () => void;
  onBooked?: () => void;
  /** Runs the flight search again for a cached fare (P0, Jan 2 2027). */
  onRecheck?: (item: ChosenItem) => Promise<'updated' | 'gone' | 'failed'>;
  busy: boolean;
}) {
  const meta = STEP[item.step];
  const [recheck, setRecheck] = useState<'idle' | 'running' | 'gone' | 'failed'>('idle');
  const stale = needsRecheck(item);
  const link = item.own ? null : chosenBookLink({ step: item.step, label: item.label, place: item.place, city: item.city, liveUrl: item.bookUrl, usd: item.usd, checkedAt: item.checkedAt }, trip, affiliates);
  const where = item.step === 'stay' && item.city && (trip?.stops.length ?? 0) > 1 ? ` in ${item.city}` : '';
  return (
    <div className={s.chosenLine} data-step={item.step}>
      {item.own ? (
        <span className={s.chosenCheck} aria-hidden>
          <Check size={14} strokeWidth={3} />
        </span>
      ) : (
        <Thumb photo={item.photo} kind={drawnAs(item.kind && item.kind !== 'idea' ? item.kind : STEP_KIND[item.step] ?? 'idea', item.label)} name={item.place || item.label} />
      )}
      <span className={s.chosenText}>
        <b>
          {`${meta?.label ?? item.step}${where}`}
        </b>
        <span>{item.own ? (item.label === 'Skipped' ? "Skipped. I'll do this myself" : "I'll do this myself") : [item.tier && TIER_LABEL[item.tier], item.label, item.way && WAY_LABEL[item.way], item.step === 'stay' && trip && stayNights(trip, item.city) > 0 && nightsText(stayNights(trip, item.city))].filter(Boolean).join(' · ')}</span>
        {item.why && <small>{`Fujin picked ${item.why}.`}</small>}
        {stale && (
          <small className={s.recheckLine} role="status">
            {recheck === 'gone'
              ? 'This fare is no longer offered. Choose Change to pick a current one.'
              : recheck === 'failed'
                ? 'The price could not be checked right now. Try again in a minute.'
                : `Cached price, ${checkedAtLabel(item.checkedAt)}. It may have changed.`}{' '}
            {onRecheck && recheck !== 'gone' && (
              <button
                type="button"
                className={s.linklike}
                disabled={busy || recheck === 'running'}
                onClick={async () => {
                  setRecheck('running');
                  const r = await onRecheck(item).catch(() => 'failed' as const);
                  setRecheck(r === 'updated' ? 'idle' : r);
                }}
              >
                {recheck === 'running' ? 'Checking the price…' : 'Check price again'}
              </button>
            )}
          </small>
        )}
      </span>
      <PriceMark item={item} />
      <span className={s.chosenActs}>
        {onAdd && (
          <button type="button" className={s.linklike} disabled={busy} onClick={onAdd}>
            Add another
          </button>
        )}
        <button type="button" className={s.linklike} disabled={busy} onClick={() => onReopen(item)} aria-label={`Change your ${meta?.noun ?? item.step} choice: ${item.own ? 'skipped' : item.label}`}>
          Change
        </button>
        {link && <BookButton link={link} what={item.label} className={s.lineBook} onBooked={onBooked} />}
      </span>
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

/** Said where a card has nothing to book ahead. */
const PAID_LATER: Record<string, string> = { arrival: 'Pay on the spot, nothing to book', ground: 'Buy tickets from the local operator', food: 'Ask the restaurant for a table', cruise: PRICE_ONLY_LABEL, stay: PRICE_ONLY_LABEL, flights: PRICE_ONLY_LABEL };

const still = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The choice cards for one step. */
export function ChoiceCards({
  offer,
  trip,
  flights: flightsAny,
  stays,
  activities = {},
  affiliates = {},
  planKey,
  saved,
  onSave,
  busy,
  foldedLine,
  previous,
  canBuild,
  onPick,
  onSkip,
  onKeep,
  onPrevious,
  onBuild,
  onSomethingElse,
  onAnswer,
  onBooked,
}: {
  offer: Offer;
  trip: TripPlan | null;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  activities?: Record<string, ActivitiesResult>;
  affiliates?: AffiliateConfig;
  planKey?: string;
  saved: Set<string>;
  onSave: (item: { name: string; city: string; kind: string }) => void;
  busy: boolean;
  foldedLine: ReactNode; // what the step becomes once it is decided
  previous: string | null; // the last decided step, in words
  canBuild: boolean;
  onPick: (r: ResolvedOption, opts: { why?: string; photo?: KeptPhoto }) => void;
  onSkip: () => void;
  onKeep: () => void;
  onPrevious: () => void;
  onBuild: () => void;
  onSomethingElse: () => void;
  onAnswer: (text: string) => void;
  onBooked?: () => void;
}) {
  // Every option (Dec 21, 2026): Fujin's cards and every other live result
  // of the search, in price order. Cheapest / Best value / Premium are
  // badges set by price on three of them; they don't limit the list.
  // Only a search for this plan's own flight leg prices a flight card (P0, Jan 2 2027).
  const flights = useMemo(() => flightsForTrip(flightsAny, trip), [flightsAny, trip]);
  const all = useMemo(() => [...offer.options, ...liveOptions(offer.step ?? '', offer.options, flights, stays, activities)], [offer, flights, stays, activities]);
  const ordered = useMemo(() => orderByTier(all.map((o) => resolveOption(o, flights, stays, activities))), [all, flights, stays, activities]);
  const { cards, loading } = useCardMedia(all);
  const heading = useRef<HTMLHeadingElement>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<CardSort>('recommended');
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

  if (folded) return <>{foldedLine}</>;

  const step = offer.step ?? '';
  const mediaOf = (r: ResolvedOption): PlaceCard | null => {
    const a = r.activity;
    // A live Viator activity brings its own photos and rating.
    if (a) {
      const photos = (a.imageUrls ?? (a.imageUrl ? [a.imageUrl] : [])).map((url): CardPhoto => ({ url, source: 'Viator', credit: null, creditUrl: a.bookUrl, license: null }));
      return { photo: photos[0] ?? null, photos, rating: a.rating !== null ? { value: a.rating, count: a.reviewCount, source: 'Viator', url: a.bookUrl, imageUrl: null } : null, priceLevel: null, checkedAt: r.checkedAt ?? '' };
    }
    return mediaKey(r.option) ? cards[mediaKey(r.option)] ?? null : null;
  };
  const ratingOf = (r: ResolvedOption) => mediaOf(r)?.rating?.value ?? null;
  const fromFujin = new Set(offer.options.map((o) => o.label));
  const resolved = sortCards(ordered, sort, ratingOf, (r) => fromFujin.has(r.option.label));
  const priced = resolved.filter((r) => r.usd !== null).map((r) => r.usd as number);
  const cheapest = priced.length > 1 ? Math.min(...priced) : null;
  const noTier = PRICED_STEPS.has(step) ? missingTiers(resolved) : [];
  const stepCity = offer.options.find((o) => o.city)?.city ?? resolved.find((r) => r.activitiesSource)?.activitiesSource?.city ?? '';
  const tabs = usefulFilters([...(STEP_FILTERS[step] ?? []), ...sharedFilters(ratingOf)], resolved);
  const tab = tabs.find((f) => f.label === filter) ?? null;
  const visible = new Set(tab ? applyFilter(tab, resolved) : resolved);
  const best = bestPick(resolved);
  const people = trip ? partySize(trip) : 0;
  const ask = offer.ask ?? (trip && trip.children > 0 && !trip.childAges?.length ? 'child_ages' : undefined);
  const off = busy || answered;
  const linkOf = (r: ResolvedOption) => chosenBookLink({ step, label: r.option.label, place: r.option.place ?? r.activity?.title, city: r.option.city ?? stepCity, liveUrl: r.flight?.bookUrl ?? r.activity?.bookUrl ?? null, usd: r.usd, checkedAt: r.checkedAt }, trip, affiliates);
  // An area photo shows the neighborhood, so it is not kept as the pick's own.
  const keep = (r: ResolvedOption) => { const p = mediaOf(r)?.photo; return p && !p.area ? keptPhoto(p) : undefined; };
  const links = resolved.map(linkOf);
  const homes = step === 'stay' ? chosenBookLink({ step, label: VRBO_CHOICE, city: stepCity }, trip, affiliates) : null;
  const vrbo = homes?.source === 'vrbo' ? homes : null;
  const testRates = step === 'stay' && Object.values(stays).some((x) => !x.live && /sandbox|test/i.test(x.source));
  return (
    <div className={s.options} role="region" aria-label={offer.question}>
      <h3 ref={heading} tabIndex={-1}>
        {offer.mode && <span className={s.changing}>{offer.mode === 'add' ? 'Adding · ' : 'Changing · '}</span>}
        {offer.question}
      </h3>
      {resolved.length > 3 && (
        <div className={s.sortRow}>
          <span className={s.quietLine}>{`${visible.size === resolved.length ? `All ${resolved.length}` : `${visible.size} of ${resolved.length}`} options${visible.size > 3 ? ' · scroll for more' : ''}`}</span>
          <label>
            Sort{' '}
            <select value={sort} disabled={off} onChange={(e) => setSort(e.target.value as CardSort)} aria-label="Sort these cards">
              <option value="recommended">Recommended</option>
              <option value="price">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="rating">Rating</option>
            </select>
          </label>
        </div>
      )}
      {tabs.length > 0 && (
        <div className={s.filterRow} role="group" aria-label="Filter these cards">
          {[null, ...tabs.map((f) => f.label)].map((f) => (
            <button key={f ?? 'all'} type="button" className={s.chipSm} disabled={off} aria-pressed={(tab?.label ?? null) === f} onClick={() => setFilter(f)}>
              {f ?? 'All'}
            </button>
          ))}
        </div>
      )}
      {step === 'food' && trip?.dietary?.trim() && <p className={s.quietLine}>{`For your diet (${trip.dietary}). Please confirm with the kitchen.`}</p>}
      <div className={s.cardRow} data-count={visible.size} data-scroll={visible.size > 3 ? '' : undefined}>
        {resolved.map((r, i) => {
          if (!visible.has(r)) return null;
          const o = r.option;
          const a = r.activity;
          const media = mediaOf(r);
          const kind = o.kind ?? (r.flight ? 'flight' : r.stay ? 'stay' : a ? 'activity' : STEP_KIND[step] ?? 'idea');
          const facts = r.flight
            ? flightFacts(r.flight)
            : r.stay && r.staysSource
              ? stayFacts(r.stay, r.staysSource)
              : a
                ? [...activityFacts(a), ...(o.facts ?? [])]
                : o.facts ?? [];
          const distance = ['stay', 'activities', 'food'].includes(step) ? centreDistance(trip, o.city ?? null, o.lat, o.lng) : null;
          const subline = [...(distance && !facts.some((f) => /\bkm\b|centr/i.test(f)) ? [distance] : []), ...facts].slice(0, 3);
          const link = links[i];
          const tag = priceTag(r);
          const terms = termsOf(r);
          const others = otherLinks(step, o.city ?? stepCity, trip, affiliates, link?.source ?? null);
          const name = o.place || a?.title || o.label;
          const taName = o.place || a?.title || '';
          const picked = offer.picked === o.label;
          const over = cheapest !== null && r.usd !== null && r.usd > cheapest ? r.usd - cheapest : 0;
          const key = `${name}|${o.city ?? ''}`;
          const canSave = ['stay', 'activity', 'restaurant', 'place', 'cruise'].includes(kind);
          return (
            <article key={o.label} className={`${s.choiceCard} ${picked ? s.choiceOn : answered ? s.choiceOff : ''}`} style={{ ['--i' as string]: Math.min(i, 5) }}>
              {kind === 'flight' ? (
                <FlightVisual flight={r.flight} from={flights?.from || trip?.origin || 'Home'} to={flights?.to || trip?.stops[0]?.city || o.city || 'There'} />
              ) : (
                <Photos
                  key={media?.photo?.url ?? 'none'}
                  photos={media?.photos?.length ? media.photos : media?.photo ? [media.photo] : []}
                  loading={!a && loading && Boolean(mediaKey(o)) && media === null && !(mediaKey(o) in cards)}
                  kind={drawnAs(kind, o.label)}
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
                <p className={s.cardSub}>{`${o.day && MULTI_STEPS.has(step) ? `Day ${o.day} · ` : ''}${subline.join(' · ') || o.detail}`}</p>
                <RatingLine rating={media?.rating ?? null} />
                <div className={s.cardPrice}>
                  {r.usd !== null ? (
                    <>
                      <span className={s.priceTop}>
                        <strong className={s.num}>
                          {r.usd === 0 ? 'Free' : `${r.priceKind === 'estimate' ? '~' : ''}${formatUsd(r.usd)}`}
                        </strong>
                        {tagShown(tag, r.usd) && <span className={tag === 'Live' ? s.liveTag : s.estTag}>{tag}</span>}
                      </span>
                      <small>
                        {`${o.way ? `${WAY_LABEL[o.way]}, ` : ''}${trip ? `for ${partyLine(trip)}` : 'whole party'}${people > 1 ? ` · ${formatUsd(Math.round(r.usd / people))} each` : ''}${cheapest !== null ? ` · ${over > 0 ? `+${formatUsd(over)} vs cheapest` : 'lowest here'}` : ''}`}
                      </small>
                      <small>
                        {`${sourceLine(r)}. ${feesLine(r)}.`}</small>
                    </>
                  ) : (
                    <small>{media?.priceLevel ? `Price level ${media.priceLevel}` : 'No price yet'}</small>
                  )}
                  {terms && <small>{terms}</small>}
                </div>
                <div className={s.cardActs}>
                  <button type="button" className={s.selectBtn} disabled={off} onClick={() => onPick(r, { photo: keep(r) })} aria-pressed={picked} aria-label={`Choose ${o.label}`}>
                    {picked ? 'Chosen' : 'Choose'}
                  </button>
                  {link ? <BookButton link={link} what={o.label} onBooked={onBooked} /> : step in PAID_LATER && <small className={s.noBook}>{PAID_LATER[step]}</small>}
                </div>
                <details className={s.cardMore}>
                  <summary>
                    Details <ChevronDown size={14} aria-hidden />
                  </summary>
                  {o.detail && <p>{o.detail}</p>}
                  {r.activity && r.activitiesSource && r.usd !== null && (
                    <p>{`Viator's lowest price is ${usdCents(r.activity.fromPriceUsd ?? 0)} per person, times ${r.activitiesSource.travelers}${r.activitiesSource.childAges?.length ? '. Child prices may differ' : ''}.`}</p>
                  )}
                  {link?.hint && <p>{link.hint}</p>}
                  {link?.offer && <p>{link.offer}</p>}
                  {taName && TA_CATEGORY[kind] && (
                    <TripadvisorFoldout name={taName} city={o.city ?? r.activitiesSource?.city ?? ''} category={TA_CATEGORY[kind]} planKey={planKey} />
                  )}
                  <OtherPlaces links={others} trip={trip} step={step} />
                </details>
              </div>
            </article>
          );
        })}
      </div>
      {step === 'stay' && vrbo && (
        <article className={s.altCard} aria-label={VRBO_CHOICE}>
          <span className={s.thumb} data-kind="stay" aria-hidden>
            <KindIcon kind="stay" size={18} />
          </span>
          <div>
            <b className={s.cardTitle}>Prefer a whole home?</b>
            <p className={s.cardSub}>{`Houses and apartments${stepCity ? ` in ${stepCity}` : ''}, good for families and groups. Photos and prices are on Vrbo.`}</p>
          </div>
          <div className={s.altActs}>
            <button type="button" className={s.chipSm} disabled={off} onClick={() => onPick(resolveOption({ label: VRBO_CHOICE, detail: 'Houses and apartments for the whole party.', kind: 'stay', ...(stepCity ? { city: stepCity } : {}) }, null, {}), {})} aria-label={`Choose ${VRBO_CHOICE}`}>
              {offer.picked === VRBO_CHOICE ? 'Chosen' : 'Choose'}
            </button>
            <BookButton link={vrbo} what={`whole homes${stepCity ? ` in ${stepCity}` : ''}`} onBooked={onBooked} />
          </div>
        </article>
      )}
      {noTier.length > 0 && (
        <p className={s.quietLine}>{`No ${noTier.join(' or ')} option came back for this step${trip?.startDate ? ' and these dates' : ''}.`}</p>
      )}
      {step === 'flights' && flights && !flights.live && <p className={s.noFares}>No live fares for this route right now. These are planning estimates; the search button on each card shows real fares.</p>}
      {/* Earning flight sites (owner, Dec 24, 2026): shown with or without
          live fares, never priced. Kiwi.com opens its own search for the
          plan's destination and dates; the others open their site and show
          the route and dates to enter there. */}
      {step === 'flights' && trip && (trip.stops[0]?.city || flights?.to) && (
        <PartnerCardList
          title="Compare flight sites"
          label="Flight sites to compare"
          cards={flightPartnerCards({
            from: flights?.from || trip.origin || '',
            to: flights?.to || trip.stops[0]?.city || '',
            depart: trip.startDate,
            ret: trip.endDate,
            adults: trip.adults,
          })}
          details={flightDetailsLine({ from: flights?.from || trip.origin || '', to: flights?.to || trip.stops[0]?.city || '', depart: trip.startDate, ret: trip.endDate, adults: trip.adults })}
          note="No prices here: each site shows its own live fares. Fujin may earn a commission on these links."
        />
      )}
      {/* Hotel sites to compare (owner, Dec 29, 2026): Agoda through Stay22,
          prefilled with this stop's city and dates, never priced. */}
      {step === 'stay' && trip && stepCity && (
        <PartnerCardList
          title="Compare hotel sites"
          label="Hotel sites to compare"
          cards={stayPartnerCards(trip, stepCity)}
          note="No prices here: each site shows its own live rates. Fujin may earn a commission on these links."
        />
      )}
      {testRates && !resolved.some((r) => r.priceKind === 'live') && <p className={s.noFares}>Live hotel prices aren&apos;t on yet (test data only, so we don&apos;t show it). These are planning estimates.</p>}
      <Disclosure links={[...links, vrbo].filter((l): l is BookItem => Boolean(l))} />
      <div className={s.choiceActions}>
        {offer.mode && (
          <button type="button" className={s.chipSm} disabled={off} onClick={onKeep}>
            {offer.mode === 'add' ? 'Done adding' : offer.keep ? `Keep ${offer.keep}` : 'Keep it as it was'}
          </button>
        )}
        {OWNABLE.has(step) && offer.mode !== 'add' && (
          <button type="button" className={s.chipSm} disabled={off} onClick={onSkip}>
            {offer.mode === 'change' && MULTI_STEPS.has(step) ? 'Remove it' : step === 'arrival' ? "I'll do my own transfer" : 'Skip this step'}
          </button>
        )}
        {best && (
          <button type="button" className={s.chipSm} disabled={off} onClick={() => onPick(best.pick, { why: best.why, photo: keep(best.pick) })}>
            You pick
          </button>
        )}
        {previous && !offer.mode && (
          <button type="button" className={s.chipSm} disabled={off} onClick={onPrevious} aria-label={`Change previous step: ${previous}`}>
            Change previous step
          </button>
        )}
        <button type="button" className={s.chipSm} disabled={off} onClick={onSomethingElse}>
          Something else…
        </button>
        {canBuild && !offer.mode && (
          <button type="button" className={s.chipSm} disabled={off} onClick={onBuild}>
            Just build it
          </button>
        )}
      </div>
      {ask && !answered && (
        <QuickAnswers key={`${ask}-${trip?.children ?? 0}`} ask={ask} adults={trip?.adults ?? 2} children={trip?.children ?? 0} busy={busy} onAnswer={onAnswer} />
      )}
    </div>
  );
}

/**
 * The last step: extras that have a tracked link right now. No price is
 * known for them, so none is shown and none joins the total.
 */
export function ExtrasStep({ extras, chosen, busy, onToggle, onDone, onBooked }: { extras: Extra[]; chosen: Set<string>; busy: boolean; onToggle: (x: Extra) => void; onDone: () => void; onBooked?: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLTextAreaElement && el.value.trim())) heading.current?.focus({ preventScroll: true });
  }, []);
  const n = extras.filter((x) => chosen.has(x.label)).length;
  return (
    <div className={s.options} role="region" aria-label="Anything extra for the trip?">
      <h3 ref={heading} tabIndex={-1}>
        Anything extra for the trip?
      </h3>
      <div className={s.cardRow} data-count={extras.length}>
        {extras.map((x, i) => {
          const on = chosen.has(x.label);
          return (
            <article key={x.label} className={`${s.choiceCard} ${on ? s.choiceOn : ''}`} style={{ ['--i' as string]: i }}>
              <div className={s.cardBody}>
                <b className={s.cardTitle}>{x.label}</b>
                <p className={s.cardSub}>{x.detail}</p>
                <div className={s.cardPrice}>
                  <small>{`Price on ${x.link.provider}. Not part of your total.`}</small>
                </div>
                <div className={s.cardActs}>
                  <button type="button" className={s.selectBtn} disabled={busy} aria-pressed={on} aria-label={`${on ? 'Remove' : 'Choose'} ${x.label}`} onClick={() => onToggle(x)}>
                    {on ? 'Added' : 'Choose'}
                  </button>
                  <BookButton link={x.link} what={x.label} onBooked={onBooked} />
                </div>
              </div>
            </article>
          );
        })}
      </div>
      <Disclosure links={extras.map((x) => x.link)} />
      <div className={s.choiceActions}>
        <button type="button" className={s.smallBtn} disabled={busy} onClick={onDone}>
          {n ? 'Show my final plan' : 'No extras, show my final plan'}
        </button>
      </div>
    </div>
  );
}
