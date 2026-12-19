'use client';
// The step-by-step flow in the chat (owner, Dec 18, 2026): one decision
// at a time, each as visual choice cards — photo, rating with its
// source, all-in price with its label (live + source + checked time, or
// "estimate"), 2–3 facts, Select — plus "I'll arrange my own", "Skip",
// "You pick best value" and "Something else". Earlier steps stay
// tappable in the step bar, so any choice can be changed without
// restarting, and a running total adds up the picks.
//
// Media comes from /api/place-cards (Wikimedia Commons with author and
// licence, Google — never scraped, never stored) and live Viator activities
// (their own photo and rating); Tripadvisor only in the card's fold-out. The image
// box has a fixed ratio and a skeleton, so nothing shifts while cards
// load, and a designed fallback when there is no licensed photo.
import { useEffect, useMemo, useState } from 'react';
import type { ActivitiesResult, ActivityCard, FlightCard, FlightsResult, OfferedOption, OfferedOptions, StayCard, StaysResult } from '../../lib/plannerAgent';
import { missingTiers, orderByTier, resolveOption, type ResolvedOption } from '../../lib/choices';
import { aviasalesUrl, commissionDisclosure, linkCarriesTracking, type AffiliateConfig } from '../../lib/bookLinks';
import { PRICED_STEPS } from '../../lib/offerGuard';
import { stepSearchLinks } from '../../lib/planBookings';
import { CITY_IATA } from '../../lib/duffel';
import { TripadvisorFoldout } from './TripadvisorFoldout';
export type { ResolvedOption };
import type { CardPhoto, CardRating, PlaceCard } from '../../lib/placeCards';
import { chosenTotal, formatUsd, type ChosenItem } from '../../lib/tripPlan';
import { checkedLabel } from '../../lib/checkedLabel';
import { AirlineLogo } from '../AirlineLogo';
import s from './Planner.module.css';

export type Offer = OfferedOptions & { at: string; picked?: string; reopened?: boolean };

export const FLOW_STEPS: { key: string; label: string; noun: string }[] = [
  { key: 'arrival', label: 'Arrival', noun: 'airport transfer' },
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

const KIND_ICON: Record<string, string> = {
  flight: '✈️',
  stay: '🛏️',
  activity: '🎟️',
  restaurant: '🍽️',
  transfer: '🚕',
  ground: '🚆',
  cruise: '🚢',
  place: '📍',
  idea: '✨',
};
const TIER_LABEL = { cheapest: 'Cheapest', best: 'Best value', premium: 'Premium' } as const;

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

/** The step bar: done steps are buttons that reopen that choice. */
export function StepChips({ at, history, onReopen, busy }: { at: number; history: Record<string, Offer>; onReopen: (step: string) => void; busy: boolean }) {
  return (
    <ol className={s.flowSteps} aria-label="Planning steps">
      {FLOW_STEPS.map((x, i) => {
        // The cruise step shows only on trips that have one.
        if (x.key === 'cruise' && i !== at && !history.cruise) return null;
        const canReopen = i !== at && Boolean(history[x.key]) && x.key !== 'plan';
        const cls = i < at || canReopen ? s.flowDone : i === at ? s.flowNow : '';
        return (
          <li key={x.key} className={cls} aria-current={i === at ? 'step' : undefined}>
            {canReopen ? (
              <button type="button" className={s.flowBtn} disabled={busy} onClick={() => onReopen(x.key)} aria-label={`Change your ${x.noun} choice`}>
                {x.label} ✎
              </button>
            ) : (
              x.label
            )}
          </li>
        );
      })}
    </ol>
  );
}

const PHOTO_WAIT_MS = 8000;

function Photo({ photo, loading, kind, name, airline }: { photo: CardPhoto | null; loading: boolean; kind: string; name: string; airline?: string }) {
  // Never an empty box: a skeleton until the picture is really there, and
  // the designed fallback when it fails or takes longer than PHOTO_WAIT_MS.
  const [state, setState] = useState<'waiting' | 'shown' | 'failed'>('waiting');
  useEffect(() => {
    if (!photo || state !== 'waiting') return;
    const t = setTimeout(() => setState('failed'), PHOTO_WAIT_MS);
    return () => clearTimeout(t);
  }, [photo, state]);
  if (photo && state !== 'failed') {
    return (
      <figure className={`${s.cardMedia} ${state === 'waiting' ? s.skeleton : ''}`} data-photo={state}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo.url} alt={name} referrerPolicy="no-referrer" style={state === 'waiting' ? { opacity: 0 } : undefined} onLoad={() => setState('shown')} onError={() => setState('failed')} />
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
      {airline ? <AirlineLogo name={airline} size={44} /> : <span className={s.fallbackIcon}>{KIND_ICON[kind] ?? '✨'}</span>}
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
  if (r.priceKind === 'estimate') return 'Estimate · whole party';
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
  return (
    <p className={s.noFares}>
      {step === 'activities' && (live ? 'More to book: ' : 'No live activity prices right now — the prices on these cards are planning estimates. Search: ')}
      {step === 'cruise' && 'Cruise prices here are planning estimates. '}
      {links.map((l, i) => (
        <span key={l.source}>
          {i > 0 && ' · '}
          <a href={l.url} target="_blank" rel="noopener noreferrer sponsored" data-source={l.source}>
            {l.label}
          </a>
        </span>
      ))}
      {links.some((l) => l.hint) && <small>{links.map((l) => l.hint).filter(Boolean).join(' ')}</small>}
      <small>
        You book and pay on {links.map((l) => l.provider).join(', ')}. FujinTrip may earn a commission if you book through these links — it costs you nothing extra.
      </small>
    </p>
  );
}

/** The choice cards for one step. */
export function ChoiceCards({
  offer,
  flights,
  stays,
  activities = {},
  affiliates = {},
  planKey,
  history,
  busy,
  onPick,
  onOwn,
  onSkip,
  onBestValue,
  onSomethingElse,
  onReopen,
}: {
  offer: Offer;
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  activities?: Record<string, ActivitiesResult>;
  affiliates?: AffiliateConfig;
  planKey?: string;
  history: Record<string, Offer>;
  busy: boolean;
  onPick: (r: ResolvedOption) => void;
  onOwn: () => void;
  onSkip: () => void;
  onBestValue: () => void;
  onSomethingElse: () => void;
  onReopen: (step: string) => void;
}) {
  const at = FLOW_STEPS.findIndex((x) => x.key === offer.step);
  // Cheapest → Best value → Premium, the tier badges set by price.
  const resolved = useMemo(() => orderByTier(offer.options.map((o) => resolveOption(o, flights, stays, activities))), [offer, flights, stays, activities]);
  const { cards, loading } = useCardMedia(offer.options);
  const priced = resolved.filter((r) => r.usd !== null).map((r) => r.usd as number);
  const cheapest = priced.length > 1 ? Math.min(...priced) : null;
  const noTier = offer.step && PRICED_STEPS.has(offer.step) ? missingTiers(resolved) : [];
  const stepCity = offer.options.find((o) => o.city)?.city ?? resolved.find((r) => r.activitiesSource)?.activitiesSource?.city ?? '';
  const ownable = Boolean(offer.step && OWNABLE.has(offer.step));
  const noun = offer.step ? STEP[offer.step]?.noun : null;
  return (
    <section className={`${s.options} ${s.reveal}`} aria-label={offer.question}>
      {at >= 0 && <StepChips at={at} history={history} onReopen={onReopen} busy={busy} />}
      <h3>
        {offer.reopened && <span className={s.changing}>Changing · </span>}
        {offer.question}
      </h3>
      <div className={s.cardRow}>
        {resolved.map((r) => {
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
          const kind = o.kind ?? (r.flight ? 'flight' : r.stay ? 'stay' : a ? 'activity' : 'idea');
          const facts = r.flight
            ? flightFacts(r.flight)
            : r.stay && r.staysSource
              ? stayFacts(r.stay, r.staysSource)
              : a
                ? [...activityFacts(a), ...(o.facts ?? [])]
                : o.facts ?? [];
          const taName = o.place || a?.title || '';
          const picked = offer.picked === o.label;
          const over = cheapest !== null && r.usd !== null && r.usd > cheapest ? r.usd - cheapest : 0;
          return (
            <article key={o.label} className={`${s.choiceCard} ${picked ? s.choiceOn : ''}`}>
              <Photo
                key={media?.photo?.url ?? 'none'}
                photo={media?.photo ?? null}
                loading={!a && loading && Boolean(mediaKey(o)) && media === null && !(mediaKey(o) in cards)}
                kind={kind}
                name={o.place || a?.title || o.label}
                airline={r.flight?.airline}
              />
              {o.tier && <span className={s.tierBadge}>{TIER_LABEL[o.tier]}</span>}
              <div className={s.cardBody}>
                <b className={s.cardTitle}>{o.label}</b>
                <RatingLine rating={media?.rating ?? null} />
                {o.detail && <p className={s.cardDetail}>{o.detail}</p>}
                {facts.length > 0 && (
                  <ul className={s.cardFacts}>
                    {facts.slice(0, 3).map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                )}
                {taName && TA_CATEGORY[kind] && (
                  <TripadvisorFoldout name={taName} city={o.city ?? r.activitiesSource?.city ?? ''} category={TA_CATEGORY[kind]} planKey={planKey} />
                )}
                <div className={s.cardFoot}>
                  <div className={s.cardPrice}>
                    {r.usd !== null ? (
                      <>
                        <strong>
                          {r.priceKind === 'estimate' ? '≈ ' : ''}
                          {formatUsd(r.usd)}
                        </strong>
                        <small>
                          {priceLine(r)}
                          {over > 0 ? ` · +${formatUsd(over)} vs cheapest` : ''}
                        </small>
                      </>
                    ) : (
                      <small>{media?.priceLevel ? `Price level ${media.priceLevel}` : 'No price yet'}</small>
                    )}
                  </div>
                  <button type="button" className={s.selectBtn} disabled={busy} onClick={() => onPick(r)} aria-pressed={picked}>
                    {picked ? 'Selected ✓' : 'Select'}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {offer.step === 'flights' && flights && !flights.live && <NoLiveFares flights={flights} affiliates={affiliates} />}
      {offer.step !== 'flights' && <StepLinks step={offer.step} city={stepCity} live={resolved.some((r) => r.activity)} affiliates={affiliates} />}
      {noTier.length > 0 && <p className={s.noFares}>No {noTier.join(' or ')} option with its own price for this step right now.</p>}
      <div className={s.choiceActions}>
        {ownable && (
          <>
            <button type="button" className={s.chipSm} disabled={busy} onClick={onOwn}>
              I&apos;ll arrange my own{noun ? ` ${noun}` : ''}
            </button>
            <button type="button" className={s.chipSm} disabled={busy} onClick={onSkip}>
              Skip
            </button>
          </>
        )}
        <button type="button" className={s.chipSm} disabled={busy} onClick={onBestValue}>
          ✨ You pick best value
        </button>
        <button type="button" className={s.chipSm} disabled={busy} onClick={onSomethingElse}>
          ✎ Something else
        </button>
      </div>
    </section>
  );
}

/** Running total of the picks, each with its book link. */
export function ChoicesBar({ chosen, onReopen, canReopen, busy }: { chosen: ChosenItem[]; onReopen: (step: string) => void; canReopen: (step: string) => boolean; busy: boolean }) {
  const [open, setOpen] = useState(false);
  if (!chosen.length) return null;
  const t = chosenTotal(chosen);
  const order = (step: string) => FLOW_STEPS.findIndex((x) => x.key === step);
  const list = [...chosen].sort((a, b) => order(a.step) - order(b.step));
  return (
    <div className={s.choicesBar}>
      <button type="button" className={s.choicesHead} onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span>
          <b>Your choices</b> · {list.length} step{list.length === 1 ? '' : 's'}
        </span>
        <span className={s.choicesTotal}>
          {t.totalUsd > 0 ? formatUsd(t.totalUsd) : '—'}
          <small>
            {t.liveUsd > 0 ? `live ${formatUsd(t.liveUsd)}` : ''}
            {t.liveUsd > 0 && t.estimateUsd > 0 ? ' + ' : ''}
            {t.estimateUsd > 0 ? `est. ${formatUsd(t.estimateUsd)}` : ''}
            {t.unpriced > 0 ? ` · ${t.unpriced} not priced` : ''}
          </small>
        </span>
        <span className={s.foldChevron} aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <ul className={s.choicesList}>
          {list.map((c) => (
            <li key={c.step}>
              <span className={s.choiceStep}>{STEP[c.step]?.label ?? c.step}</span>
              <span className={s.choiceWhat}>
                {c.own ? (c.label === 'Skipped' ? 'Skipped' : 'Arranging my own') : c.label}
                {c.usd !== null && !c.own && (
                  <small>
                    {' '}
                    {c.priceKind === 'estimate' ? '≈ ' : ''}
                    {formatUsd(c.usd)} {c.priceKind === 'live' ? `· live${c.source ? `, ${c.source.replace(/ live (fares|rates)$/i, '')}` : ''}` : '· estimate'}
                  </small>
                )}
              </span>
              <span className={s.choiceLinks}>
                {c.bookUrl && !c.own && (
                  <a href={c.bookUrl} target="_blank" rel="sponsored noopener noreferrer">
                    Book ↗
                  </a>
                )}
                {canReopen(c.step) && (
                  <button type="button" className={s.linklike} disabled={busy} onClick={() => onReopen(c.step)}>
                    Change
                  </button>
                )}
              </span>
            </li>
          ))}
          <li className={s.choicesNote}>Totals add only what you picked: live prices are as checked; estimates are Fujin AI&apos;s. FujinTrip may earn a commission on Book links.</li>
        </ul>
      )}
    </div>
  );
}
