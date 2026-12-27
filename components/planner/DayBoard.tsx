'use client';
// Day by day: what to do and where to eat (Dec 20, 2026; owner's Rome
// test). Every part of a day shows its cards, the traveler takes as many as
// they like, keeps a day free, or lets Fujin fill one day or all of them.
// Nothing here sends a chat message except "More options".
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Heart } from 'lucide-react';
import type { ActivitiesResult } from '../../lib/plannerAgent';
import { orderByTier, resolveOption, type ResolvedOption } from '../../lib/choices';
import { countLine, dayBoard, DAY_SLOTS, dayCounts, isMeal, openDays, picksOn, SLOT_LABEL, type DayOption, type DayOptions } from '../../lib/dayPlan';
import { partyLine, partySize, termsOf } from '../../lib/plannerUi';
import { feesLine, priceTag, sourceLine, tagShown } from '../../lib/priceLabel';
import { chosenBookLink, otherLinks, type BookItem } from '../../lib/planBookings';
import { centreDistance } from '../../lib/planAssembly';
import type { AffiliateConfig } from '../../lib/bookLinks';
import type { CardPhoto, PlaceCard } from '../../lib/placeCards';
import { chosenTotal, formatUsd, keptPhoto, type ChosenItem, type KeptPhoto, type TripPlan } from '../../lib/tripPlan';
import { BookButton, Disclosure, mediaKey, OtherPlaces, Photos, RatingLine, TA_CATEGORY, TIER_LABEL, useCardMedia } from './ChoiceFlow';
import { TripadvisorFoldout } from './TripadvisorFoldout';
import { applyFilter, DAY_FILTERS, usefulFilters } from '../../lib/cardFilters';
import s from './Planner.module.css';

const niceDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function DayBoard({
  trip,
  day,
  offered,
  chosen,
  activities,
  affiliates,
  busy,
  planKey,
  saved,
  onSave,
  onDay,
  onToggle,
  onRemove,
  onFree,
  onFillDay,
  onFillAll,
  onMore,
  onDone,
  onBooked,
}: {
  trip: TripPlan;
  day: number;
  offered: DayOptions;
  chosen: ChosenItem[];
  activities: Record<string, ActivitiesResult>;
  affiliates: AffiliateConfig;
  busy: boolean;
  planKey: string;
  saved: Set<string>;
  onSave: (p: { name: string; city: string; kind: string }) => void;
  onDay: (day: number) => void;
  onToggle: (o: DayOption, r: ResolvedOption, photo?: KeptPhoto) => void;
  onRemove: (item: ChosenItem) => void;
  onFree: (day: number) => void;
  onFillDay: (day: number) => void;
  onFillAll: () => void;
  onMore: (day: number) => void;
  onDone: () => void;
  onBooked: () => void;
}) {
  const d = trip.days.find((x) => x.day === day) ?? trip.days[0];
  const board = useMemo(() => dayBoard(trip, day, offered, chosen), [trip, day, offered, chosen]);
  const [filter, setFilter] = useState<string | null>(null);
  const rows = useMemo(
    () => DAY_SLOTS.map((slot) => ({ slot, cards: orderByTier(board[slot].map((o) => resolveOption(o, null, {}, activities))) })).filter((r) => r.cards.length),
    [board, activities]
  );
  const all = useMemo(() => rows.flatMap((r) => r.cards), [rows]);
  const options = useMemo(() => all.map((r) => r.option), [all]);
  const { cards, loading } = useCardMedia(options);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setFilter(null);
    const el = document.activeElement;
    if (!(el instanceof HTMLTextAreaElement && el.value.trim())) heading.current?.focus({ preventScroll: true });
  }, [day]);

  const mine = picksOn(trip, chosen, day);
  const counts = dayCounts(trip, chosen);
  const now = counts.find((c) => c.day === day);
  const open = openDays(trip, chosen);
  const decided = !open.includes(day);
  const n = trip.days.length;
  const at = trip.days.findIndex((x) => x.day === day);
  const after = trip.days[at + 1]?.day ?? null;
  const tabs = usefulFilters(DAY_FILTERS, all);
  const on = tabs.find((f) => f.label === filter) ?? null;
  const shown = rows.map((r) => ({ ...r, cards: on ? applyFilter(on, r.cards) : r.cards })).filter((r) => r.cards.length);
  const pickOf = (o: DayOption) => mine.find((c) => same(c.label, o.label));
  const mediaOf = (r: ResolvedOption): PlaceCard | null => {
    const a = r.activity;
    if (!a) return mediaKey(r.option) ? cards[mediaKey(r.option)] ?? null : null;
    const photos = (a.imageUrls ?? (a.imageUrl ? [a.imageUrl] : [])).map((url): CardPhoto => ({ url, source: 'Viator', credit: null, creditUrl: a.bookUrl, license: null }));
    return { photo: photos[0] ?? null, photos, rating: a.rating !== null ? { value: a.rating, count: a.reviewCount, source: 'Viator', url: a.bookUrl, imageUrl: null } : null, priceLevel: null, checkedAt: r.checkedAt ?? '' };
  };
  const linkOf = (r: ResolvedOption) => chosenBookLink({ step: isMeal((r.option as DayOption).slot) ? 'food' : 'activities', label: r.option.label, place: r.option.place ?? r.activity?.title, city: d.city, liveUrl: r.activity?.bookUrl ?? null, usd: r.usd }, trip, affiliates);
  const people = partySize(trip);
  const sum = chosenTotal(mine).totalUsd;
  const card = (r: ResolvedOption, i: number) => {
    const o = r.option as DayOption;
    const meal = isMeal(o.slot);
    const media = mediaOf(r);
    const picked = Boolean(pickOf(o));
    const tag = priceTag(r);
    const link = linkOf(r);
    const terms = termsOf(r);
    const name = o.place || r.activity?.title || o.label;
    const distance = centreDistance(trip, d.city, o.lat, o.lng);
    const facts = [...(r.activity?.durationText ? [r.activity.durationText] : []), ...(o.facts ?? []), ...(distance && !(o.facts ?? []).length ? [distance] : [])].slice(0, 3);
    const p = media?.photo;
    const kind = meal ? 'restaurant' : 'activity';
    const taName = o.place || r.activity?.title || '';
    const step = meal ? 'food' : 'activities';
    const others = otherLinks(step, d.city, trip, affiliates, link?.source ?? null);
    const kept = saved.has(`${name}|${d.city}`);
    return (
      <article key={`${o.slot}-${o.label}`} className={`${s.choiceCard} ${picked ? s.choiceOn : ''}`} style={{ ['--i' as string]: i }}>
        <Photos
          key={p?.url ?? 'none'}
          photos={media?.photos?.length ? media.photos : p ? [p] : []}
          loading={!r.activity && loading && Boolean(mediaKey(o)) && media === null && !(mediaKey(o) in cards)}
          kind={kind}
          name={name}
        />
        <button type="button" className={s.heart} aria-pressed={kept} aria-label={`Save ${name} for later`} onClick={() => onSave({ name, city: d.city, kind })}>
          <Heart size={17} strokeWidth={2} fill={kept ? 'currentColor' : 'none'} aria-hidden />
        </button>
        {o.tier && (
          <span className={s.tierBadge} data-tier={o.tier}>
            {TIER_LABEL[o.tier]}
          </span>
        )}
        {picked && (
          <span className={s.smallCheck} aria-hidden>
            <Check size={16} strokeWidth={3} />
          </span>
        )}
        <div className={s.cardBody}>
          <b className={s.cardTitle}>{o.label}</b>
          <p className={s.cardSub}>{facts.join(' · ') || o.detail}</p>
          <RatingLine rating={media?.rating ?? null} />
          <div className={s.cardPrice}>
            {r.usd !== null ? (
              <>
                <span className={s.priceTop}>
                  <strong className={s.num}>{r.usd === 0 ? 'Free' : `${r.priceKind === 'estimate' ? '~' : ''}${formatUsd(r.usd)}`}</strong>
                  {tagShown(tag, r.usd) && <span className={tag === 'Live' ? s.liveTag : s.estTag}>{tag}</span>}
                </span>
                {r.usd > 0 && <small>{`for ${partyLine(trip)}${people > 1 ? ` · ${formatUsd(Math.round(r.usd / people))} each` : ''}`}</small>}
              </>
            ) : (
              <small>{media?.priceLevel ? `Price level ${media.priceLevel}` : 'No price yet'}</small>
            )}
          </div>
          <div className={s.cardActs}>
            <button type="button" className={s.selectBtn} disabled={busy} aria-pressed={picked} onClick={() => onToggle(o, r, p && !p.area ? keptPhoto(p) : undefined)} aria-label={`${picked ? 'Remove' : 'Choose'} ${o.label}`}>
              {picked ? 'Added' : 'Choose'}
            </button>
            {link ? <BookButton link={link} what={o.label} onBooked={onBooked} /> : <small className={s.noBook}>{meal ? 'Ask the restaurant for a table' : 'Nothing to book ahead'}</small>}
          </div>
          <details className={s.cardMore}>
            <summary>
              Details <ChevronDown size={14} aria-hidden />
            </summary>
            {o.detail && <p>{o.detail}</p>}
            {r.usd !== null && <p>{`${sourceLine(r)}. ${feesLine(r)}.`}</p>}
            {terms && <p>{terms}</p>}
            {link?.hint && <p>{link.hint}</p>}
            {link?.offer && <p>{link.offer}</p>}
            {taName && <TripadvisorFoldout name={taName} city={d.city} category={TA_CATEGORY[kind]} planKey={planKey} />}
            <OtherPlaces links={others} trip={trip} step={step} />
          </details>
        </div>
      </article>
    );
  };
  return (
    <div className={s.options} role="region" aria-label={`Day ${day} of ${n}`} data-testid="day-board">
      <p className={s.dayProgress}>{`Day ${day} of ${n}${open.length ? ` · ${n - open.length} of ${n} days set` : ' · every day is set'}`}</p>
      <div className={s.dayTabs} role="group" aria-label="Days of your trip">
        {trip.days.map((x) => {
          const c = counts.find((y) => y.day === x.day);
          const set = !open.includes(x.day);
          return (
            <button key={x.day} type="button" className={s.dayTab} data-set={set || undefined} aria-current={x.day === day ? 'step' : undefined} onClick={() => onDay(x.day)} aria-label={`Day ${x.day}: ${c && countLine(c) ? countLine(c) : c?.free ? 'free day' : 'not chosen yet'}`}>
              {set && <Check size={12} strokeWidth={3} aria-hidden />}
              {`Day ${x.day}`}
            </button>
          );
        })}
      </div>
      <h3 ref={heading} tabIndex={-1}>
        {`Day ${day} in ${d.city}${d.date ? ` · ${niceDate(d.date)}` : ''}`}
      </h3>
      <p className={s.quietLine}>{day === 1 && n > 1 ? 'You land today. Pick as many as you like.' : day === trip.days[n - 1].day && n > 1 ? 'You leave today, so keep it light. Pick as many as you like.' : 'Pick as many as you like.'}</p>
      {trip.dietary?.trim() && <p className={s.quietLine}>{`For your diet (${trip.dietary}). Please confirm with the kitchen.`}</p>}
      {tabs.length > 0 && (
        <div className={s.filterRow} role="group" aria-label="Filter these cards">
          {[null, ...tabs.map((f) => f.label)].map((f) => (
            <button key={f ?? 'all'} type="button" className={s.chipSm} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f ?? 'All'}
            </button>
          ))}
        </div>
      )}
      {shown.map((r) => (
        <section key={r.slot} className={s.slot} aria-label={`${SLOT_LABEL[r.slot]}, day ${day}`}>
          <h4 className={s.slotTitle}>{SLOT_LABEL[r.slot]}</h4>
          <div className={s.cardRow} data-count={r.cards.length} data-scroll={r.cards.length > 3 ? "" : undefined}>
            {r.cards.map(card)}
          </div>
        </section>
      ))}
      {!rows.length && <p className={s.quietLine}>No ideas for this day yet. Let Fujin find some, or keep it free.</p>}
      <Disclosure links={all.map(linkOf).filter((l): l is BookItem => Boolean(l))} />

      <div className={s.daySum}>
        <b>{mine.length ? `Day ${day}: ${countLine(now ?? { activities: 0, meals: 0 })}${sum > 0 ? ` · ${formatUsd(sum)}` : ''}` : now?.free ? `Day ${day} stays free` : `Nothing chosen for day ${day} yet`}</b>
        {mine.map((c) => (
          <span key={c.label} className={s.dayPick}>
            {c.label}
            <button type="button" className={s.linklike} disabled={busy} onClick={() => onRemove(c)} aria-label={`Take out ${c.label}`}>
              Remove
            </button>
          </span>
        ))}
      </div>
      <div className={s.choiceActions}>
        <button type="button" className={s.smallBtn} disabled={busy} onClick={() => (after !== null && decided ? onDay(after) : !decided ? onFillDay(day) : open.length ? onDay(open[0]) : onDone())}>
          {!decided ? (rows.length ? `You pick day ${day}` : `Find ideas for day ${day}`) : after !== null ? `Next: day ${after}` : open.length ? `Next: day ${open[0]}` : 'Done with the days'}
        </button>
        {decided && after !== null && !open.length && (
          <button type="button" className={s.chipSm} disabled={busy} onClick={onDone}>
            Done with the days
          </button>
        )}
        {!now?.free && (
          <button type="button" className={s.chipSm} disabled={busy} onClick={() => onFree(day)}>
            {`Keep day ${day} free`}
          </button>
        )}
        {open.length > 0 && (
          <button type="button" className={s.chipSm} disabled={busy} onClick={onFillAll}>
            {open.length === n ? 'You pick all days' : open.length === 1 && !decided ? 'You pick the rest' : `You pick the other ${open.length} day${open.length === 1 ? '' : 's'}`}
          </button>
        )}
        {rows.length > 0 && (
          <button type="button" className={s.chipSm} disabled={busy} onClick={() => onMore(day)}>
            {`More options for day ${day}`}
          </button>
        )}
      </div>
    </div>
  );
}
