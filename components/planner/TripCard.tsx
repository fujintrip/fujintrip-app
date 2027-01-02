'use client';
// The trip card (Dec 19, 2026): the one object the traveler is building.
// Photo, route, four facts, what is covered, the total, the map, then the
// days with one bookable line per pick. Opened from the trip bar at any time, and shown in the
// chat itself once the steps are done. Printing opens everything.
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Lightbulb, Maximize2, Users } from 'lucide-react';
import { chosenTotal, formatUsd, slotOf, tripNights, type ChosenItem, type TripPlan } from '../../lib/tripPlan';
import type { FlightsResult, StaysResult } from '../../lib/plannerAgent';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { checkedLabel } from '../../lib/checkedLabel';
import { liveSoFar, priceLadder } from '../../lib/priceLadder';
import { leadPhotoFor } from '../../lib/data';
import { STEP_SHORT, atAGlance, dateLine, overBudget, partyLine, partySize, routeLine, toldLine, type StepKey } from '../../lib/plannerUi';
import { assemblePlan, mapTrip, type Idea } from '../../lib/planAssembly';
import { coverage } from '../../lib/priceLabel';
import { coveredNights } from '../../lib/offerGuard';
import { perDayLine } from '../../lib/dayPlan';
import ShareMenu from '../ShareMenu';
import { EatLikeALocal } from './BookAndEat';
import { Disclosure } from './ChoiceFlow';
import { PhotoCredits, PlanDays, useLinePhotos, useTripWeather } from './PlanDays';
import { DayGuide } from './DayGuide';
import { photoCredit } from './Discover';
import { Dialog } from './Dialog';
import { KindIcon } from './kinds';
import type { Focus } from './PlannerMap';
import { LocalGuide, SaveBar, SourcesPanel, VideoStrip, useDayRatings, type Evidence, type SaveInfo } from './TripExtras';
import { useTick } from './TripBar';
import { PlanCheck, TotalSplit, TripLegs } from './TripLegs';
import { accurateTitle, effectiveChosen, legPick, planLiveSplit, planTotal, totalSplit, tripLegs, validateAssembled } from '../../lib/tripLogic';
import s from './Planner.module.css';

const PlannerMap = dynamic(() => import('./PlannerMap'), {
  ssr: false,
  loading: () => <div className={`${s.mapLoading} ${s.skeleton}`}>Drawing your map…</div>,
});

// A fold-out panel: closed until the traveler opens it.
function Fold({ icon, title, sub, children, open }: { icon: ReactNode; title: string; sub?: string; children: ReactNode; open?: boolean }) {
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


/** A fold whose content (and its lookups) starts only when opened. */
function LazyFold({ title, sub, onOpen, children }: { title: string; sub?: string; onOpen?: () => void; children: () => ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <details className={s.lazyFold} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && (setSeen(true), onOpen?.())}>
      <summary>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </summary>
      {seen && children()}
    </details>
  );
}

export function TripView({
  trip,
  chosen,
  flights,
  stays,
  busy,
  dark,
  unlocked,
  affiliates,
  evidence,
  save,
  setSave,
  toBooking = false,
  onReopen,
  onAddIdea,
  onRemove,
  onStep,
  onDay,
  onPdf,
  onBuild,
  onBooked,
}: {
  trip: TripPlan;
  chosen: ChosenItem[];
  flights: FlightsResult | null;
  stays: Record<string, StaysResult>;
  busy: boolean;
  dark: boolean;
  unlocked: boolean;
  affiliates: AffiliateConfig;
  evidence: Evidence;
  save: SaveInfo;
  setSave: (v: SaveInfo) => void;
  toBooking?: boolean;
  onReopen: (item: ChosenItem) => void;
  onAddIdea: (idea: Idea) => void;
  onRemove: (item: ChosenItem) => void;
  onStep: (step: string) => void;
  onDay: (day: number) => void;
  onPdf: () => void;
  onBuild: () => void;
  onBooked: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const daysRef = useRef<HTMLDivElement>(null);
  const photo = useMemo(() => leadPhotoFor(trip.stops[0]?.city ?? trip.title, trip.stops.map((x) => x.city)), [trip]);
  const credit = photo ? photoCredit(photo) : null;
  // Every line is a pick with its own link; the map shows the same lines.
  // The plan as rendered is checked line by line; a line that contradicts
  // the route (a ride back to the start on an open-jaw trip, a price shown
  // twice, a search for another leg) is left out and named in the plan check.
  const checked = useMemo(() => {
    const raw = assemblePlan(trip, chosen, affiliates);
    const { issues } = validateAssembled(trip, raw.days);
    const bad = new Set(issues.flatMap((i) => (i.key ? [i.key] : [])));
    return { plan: bad.size ? { ...raw, days: raw.days.map((d) => ({ ...d, lines: d.lines.filter((l) => !bad.has(l.key)) })) } : raw, issues };
  }, [trip, chosen, affiliates]);
  const plan = checked.plan;
  const onMap = useMemo(() => ({ ...mapTrip(trip, plan), chosen }), [trip, plan, chosen]);
  const lines = useMemo(() => plan.days.flatMap((d) => d.lines), [plan]);
  const photos = useLinePhotos(lines);
  const weather = useTripWeather(trip);
  const between = tripLegs(trip).filter((l) => l.kind === 'between');
  const counted = effectiveChosen(trip, chosen).chosen;
  const covers = coverage(counted, coveredNights(trip, counted), { priced: between.filter((l) => legPick(l, counted, trip)?.usd != null).length, of: between.length });
  const split = totalSplit(trip, chosen);
  const excludedLegs = split.excluded.length;
  const perDay = perDayLine(trip, chosen);
  const links = [...lines, ...plan.extras].flatMap((l) => (l.link ? [l.link] : []));
  // Ratings are looked up only for a day whose guide the traveler opens
  // (each lookup is billed).
  const [asked, setAsked] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [mapDay, setMapDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [fullMap, setFullMap] = useState(false);
  const hasMap = trip.stops.length > 0 || onMap.days.some((d) => d.activities.some((a) => a.lat !== null && a.lng !== null));
  const live = liveSoFar(flights, stays);
  const ladder = priceLadder(trip, live.reduce((n, p) => n + p.usd, 0));
  const priced = ladder.filter((t) => t.totalUsd !== null).map((t) => t.totalUsd as number);
  const ratedDay = asked !== null ? onMap.days.find((d) => d.day === asked) ?? null : null;
  const ratings = useDayRatings(ratedDay);
  const community = evidence.community?.trips ?? [];
  const reviewed = community.filter((t) => t.reviewCount > 0);
  const hasExperience = community.length > 0 || evidence.tips.some((t) => t.found) || (evidence.videos?.videos.length ?? 0) > 0;
  const sum = planTotal(trip, chosen);
  const ages = planLiveSplit(trip, chosen);
  const total = useTick(sum.totalUsd);
  const people = partySize(trip);
  const nights = tripNights(trip);

  useEffect(() => {
    const before = () => {
      setPrinting(true);
      root.current?.querySelectorAll('details').forEach((d) => (d.open = true));
    };
    const after = () => setPrinting(false);
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  useEffect(() => {
    if (toBooking) daysRef.current?.scrollIntoView({ block: 'start' });
  }, [toBooking]);

  // Card → pin: pointing pulses the pin, tapping glides there.
  // A tapped pin scrolls the page; lines passing under the pointer then must not take its mark.
  const held = useRef(0);
  const point = useCallback((key: string | null, tapped: boolean) => (tapped || Date.now() > held.current) && setFocus((f) => (key ? { key, glide: tapped } : f?.glide ? f : null)), []);
  // Pin → card: a tapped pin marks its line and brings it into view.
  const pinned = useCallback((key: string | null, tapped: boolean) => {
    setFocus((f) => (key ? { key, glide: false } : f));
    if (!key || !tapped) return;
    held.current = Date.now() + 1200;
    requestAnimationFrame(() => root.current?.querySelector(`[data-pin="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }, []);
  const lineOf = useCallback((key: string) => {
    const [d, i] = key.split(':').map(Number);
    return plan.days.find((x) => x.day === d)?.lines[i] ?? null;
  }, [plan]);
  const map = (full: boolean) => (
    <>
      <PlannerMap trip={onMap} day={mapDay} focus={focus} dark={dark} wheel={full} lineOf={lineOf} onPin={pinned} onSwap={busy ? undefined : onReopen} onBooked={onBooked} />
      {trip.days.length > 1 && (
        <div className={s.mapDays} role="group" aria-label="Show on the map">
          {[null, ...trip.days.map((d) => d.day)].map((d) => (
            <button key={d ?? 'all'} type="button" aria-pressed={mapDay === d} onClick={() => setMapDay(d)}>
              {d === null ? 'All days' : `Day ${d}`}
            </button>
          ))}
        </div>
      )}
    </>
  );

  return (
    <div ref={root} className={`${s.plan} ${s.reveal}`} role="region" aria-label="Your trip">
      <div className={s.hero} style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(30,42,50,0) 30%,rgba(30,42,50,.82)),url(${photo})` } : undefined}>
        {busy && <div className={s.updating}>Updating…</div>}
        <div className={s.heroText}>
          <h2>{accurateTitle(trip.title, trip.stops)}</h2>
          <p>{routeLine(trip)}</p>
          <p>
            {`${dateLine(trip)} · ${nights} night${nights === 1 ? '' : 's'} · ${partyLine(trip)}`}
          </p>
          {toldLine(trip) && <p className={s.told}>{toldLine(trip)}</p>}
        </div>
        {credit && (
          <a className={s.photoCredit} href={credit.href} target="_blank" rel="noopener noreferrer">
            {credit.label}
          </a>
        )}
      </div>

      <dl className={s.glance} aria-label="Your trip at a glance">
        {atAGlance(trip, chosen).map((g) => (
          <div key={g.label}>
            <dt>{g.label}</dt>
            <dd>{g.value}</dd>
          </div>
        ))}
      </dl>
      {plan.fromPicks ? (
        <p className={s.permission}>
          <b>Covered:</b>{` ${covers.covered}. `}<b>Not covered:</b>{` ${covers.not}.`}
          {perDay && <span className={s.perDay}>{perDay}</span>}</p>
      ) : (
        <p className={s.permission}>A ready-made plan. Nothing in it is chosen or priced for you yet: tell me your dates and start city to make it yours.</p>
      )}

      <PlanCheck trip={trip} chosen={chosen} extra={checked.issues} />
      {sum.totalUsd > 0 && (
        <div className={s.totalBlock}>
          <div>
            <span className={s.micro}>All your choices</span>
            <strong className={s.total}>{formatUsd(total)}</strong>
            <small>{`for ${partyLine(trip)}${people > 1 ? ` · ${formatUsd(Math.round(sum.totalUsd / people))} per person` : ''}`}
            </small>
          </div>
          <small>
            {[ages.liveUsd > 0 && `${formatUsd(ages.liveUsd)} live`, ages.cachedUsd > 0 && `${formatUsd(ages.cachedUsd)} cached`, sum.estimateUsd > 0 && `${formatUsd(sum.estimateUsd)} estimated`, excludedLegs > 0 && `${excludedLegs} not priced`, split.unpricedOptional > 0 && `${split.unpricedOptional} with no price (pay there)`].filter(Boolean).join(' · ')}
            <br />
            {overBudget(trip, chosen) ?? (excludedLegs ? `Not in this total: ${excludedLegs} required part${excludedLegs === 1 ? '' : 's'} not priced yet (see below).` : plan.extras.length ? 'Extras are not included.' : 'Nothing hidden: this is the sum of the lines below.')}
          </small>
          <TotalSplit trip={trip} chosen={chosen} />
        </div>
      )}

      {hasMap && (
        <div className={s.mapBox}>
          {map(false)}
          <button type="button" className={s.mapFull} onClick={() => setFullMap(true)} aria-label="Open the map full screen">
            <Maximize2 size={16} aria-hidden />
          </button>
        </div>
      )}
      {fullMap && (
        <Dialog label="Map of your trip" className={s.mapDialog} onClose={() => setFullMap(false)}>
          <div className={s.mapFullBox}>{map(true)}</div>
        </Dialog>
      )}

      {plan.fromPicks && plan.open.length > 0 && (
        <div className={s.block}>
          <h3 className={s.blockTitle}>Still to choose</h3>
          <div className={s.choiceActions}>
            {plan.open.map((k) => (
              <button key={k} type="button" className={s.chipSm} disabled={busy} onClick={() => onStep(k)}>
                {STEP_SHORT[k as StepKey] ?? k}
              </button>
            ))}
            <button type="button" className={s.chipSm} disabled={busy} onClick={onBuild}>
              Let Fujin pick the rest
            </button>
          </div>
        </div>
      )}

      <TripLegs trip={trip} chosen={chosen} onChoose={onStep} />

      <div className={s.block} ref={daysRef}>
        <h3 className={s.blockTitle}>Day by day</h3>
        {plan.own.length > 0 && <p className={s.muted}>You&apos;re sorting out yourself: {[...new Set(plan.own.map((c) => STEP_SHORT[c.step as StepKey]?.toLowerCase() ?? c.step))].join(', ')}.{' '}
          {plan.own.map((c) => (
            <button key={slotOf(c)} type="button" className={s.linklike} disabled={busy} onClick={() => onReopen(c)}>{`Choose ${(STEP_SHORT[c.step as StepKey] ?? c.step).toLowerCase()}`}
            </button>
          ))}
        </p>}
        <PlanDays
          plan={plan}
          photos={photos}
          weather={weather}
          focusKey={focus?.key ?? null}
          onPoint={point}
          act={{ busy, onChange: onReopen, onRemove, onAddIdea, onBooked, onDay, onStep }}
          more={(d) => {
            const day = onMap.days.find((x) => x.day === d.day);
            return !printing && day && d.lines.length > 0 ? (
              <LazyFold title="More for this day" sub="Weather, opening hours, food nearby" onOpen={() => setAsked(d.day)}>
                {() => <DayGuide trip={onMap} day={day} ratings={asked === d.day ? ratings : {}} />}
              </LazyFold>
            ) : null;
          }}
        />
        <Disclosure links={links} />
        <PhotoCredits plan={plan} photos={photos} />
      </div>

      <div className={s.folds}>
        {/* Once things are chosen, their sum is the only total on the page. */}
        {!plan.fromPicks && ladder.some((t) => t.totalUsd !== null) && (
          <Fold icon={<KindIcon kind="idea" />} title="Same trip, three prices" sub={priced.length > 1 ? `${formatUsd(Math.min(...priced))} to ${formatUsd(Math.max(...priced))}, estimated` : 'Estimates for the whole party'}>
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
                      {p.label} from {formatUsd(p.usd)} <span className={s.src}>{`(${p.source}${p.checkedAt ? `, ${checkedLabel(p.checkedAt)}` : ''})`}</span>
                    </Fragment>
                  ))}
                </>
              )}
            </p>
          </Fold>
        )}
        {(trip.food ?? []).length > 0 && (
          <Fold icon={<KindIcon kind="restaurant" />} title="Eat like a local" sub="Traditional dishes and where to have them">
            <EatLikeALocal trip={trip} />
          </Fold>
        )}
        <LocalGuide trip={trip} tips={evidence.tips} />
        {hasExperience && (
          <Fold icon={<Users size={18} />} title="Traveler experience" sub="Where this plan comes from: past trips, guides, videos">
            <SourcesPanel evidence={evidence} flights={flights} stays={stays} />
            <VideoStrip videos={evidence.videos} />
          </Fold>
        )}
        <Fold
          icon="★"
          title="Reviews"
          sub={reviewed.length ? `${reviewed.reduce((n, t) => n + t.reviewCount, 0)} post-trip reviews of similar trips` : 'Post-trip reviews from Fujin travelers'}
        >
          {reviewed.length ? (
            <ul className={s.reviewTrips}>
              {reviewed.map((t) => (
                <li key={t.id}>
                  <Link href={`/trips/${t.id}#reviews`}>
                    <b>{t.title}</b>
                    <small>
                      {`★ ${t.avgOverall ?? ''} from ${t.reviewCount} review${t.reviewCount === 1 ? '' : 's'}${t.avgAsPlanned !== null ? ` · went as planned ${t.avgAsPlanned}/5` : ''} →`}
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={s.muted}>
              No Fujin traveler has reviewed a trip like this yet. After you travel, you can review yours — it helps the next person. Google ratings
              for each place appear when you open a day.
            </p>
          )}
        </Fold>
        {trip.tips.length > 0 && (
          <Fold icon={<Lightbulb size={18} />} title="Good to know" sub={`${trip.tips.length} practical tip${trip.tips.length === 1 ? '' : 's'}`}>
            <ul className={s.tipList}>
              {trip.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </Fold>
        )}
      </div>

      {!busy && (
        <div className={s.planEnd}>
          <SaveBar trip={trip} chosen={chosen} save={save} onSaved={setSave} onPdf={onPdf} showPageLink={unlocked} />
          {save.id && save.visibility === 'public' && <ShareMenu url={`/trips/${save.id}`} title={trip.title} text={`${trip.title}: ${routeLine({ ...trip, origin: null })}`} label="Share this trip" buttonClassName={s.linkBtnBtn} />}
        </div>
      )}
    </div>
  );
}
