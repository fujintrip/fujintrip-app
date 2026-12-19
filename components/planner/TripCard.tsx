'use client';
// The trip card (Dec 19, 2026): the one object the traveler is building.
// Photo, route, four facts, the total, the map, then one folded line per
// step and per day. Opened from the trip bar at any time, and shown in the
// chat itself once the steps are done. Printing opens everything.
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Maximize2 } from 'lucide-react';
import { chosenTotal, formatUsd, googleMapsUrl, tripNights, type ActivityKind, type ChosenItem, type TripDay, type TripPlan } from '../../lib/tripPlan';
import type { FlightsResult, StaysResult } from '../../lib/plannerAgent';
import type { AffiliateConfig } from '../../lib/bookLinks';
import { checkedLabel } from '../../lib/checkedLabel';
import { liveSoFar, priceLadder } from '../../lib/priceLadder';
import { leadPhotoFor } from '../../lib/data';
import { STEP_SHORT, atAGlance, dateLine, partyLine, partySize, providerOf, routeLine, tripSteps } from '../../lib/plannerUi';
import ShareMenu from '../ShareMenu';
import { BookIt, EatLikeALocal } from './BookAndEat';
import { TIER_LABEL, type Offer } from './ChoiceFlow';
import { DayGuide } from './DayGuide';
import { photoCredit } from './Discover';
import { Dialog } from './Dialog';
import { KindIcon, STEP_KIND } from './kinds';
import type { Focus } from './PlannerMap';
import { LocalGuide, RatingChip, SaveBar, SourcesPanel, VideoStrip, useDayRatings, type Evidence, type Rating, type SaveInfo } from './TripExtras';
import { useTick } from './TripBar';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

const PlannerMap = dynamic(() => import('./PlannerMap'), {
  ssr: false,
  loading: () => <div className={`${s.mapLoading} ${s.skeleton}`}>Drawing your map…</div>,
});

const ACT_KIND: Record<ActivityKind, string> = { sight: 'place', food: 'restaurant', activity: 'activity', nature: 'place', shopping: 'place', nightlife: 'activity', transport: 'ground', stay: 'stay' };

function fmtDate(iso: string | null, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!iso) return '';
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { ...opts, timeZone: 'UTC' });
}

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
function LazyFold({ title, sub, children }: { title: string; sub?: string; children: () => ReactNode }) {
  const [seen, setSeen] = useState(false);
  return (
    <details className={s.lazyFold} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && setSeen(true)}>
      <summary>
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </summary>
      {seen && children()}
    </details>
  );
}

function StepLine({ step, item, offer, busy, onReopen, onBooked }: { step: string; item: ChosenItem | null; offer: Offer | undefined; busy: boolean; onReopen: (step: string) => void; onBooked: () => void }) {
  const short = STEP_SHORT[step as keyof typeof STEP_SHORT] ?? step;
  const provider = item ? providerOf(item.bookUrl) : null;
  const others = (offer?.options ?? []).filter((o) => o.label !== item?.label);
  return (
    <li className={s.stepLine} data-step={step}>
      <details>
        <summary>
          <span className={s.foldIcon}>
            <KindIcon kind={STEP_KIND[step] ?? 'idea'} />
          </span>
          <span className={s.foldText}>
            <b>{short}{item && !item.own && item.tier ? ` · ${TIER_LABEL[item.tier]}` : ''}</b>
            <small>{item ? (item.own ? "I'll do this myself" : item.label) : 'Not chosen yet'}</small>
          </span>
          <span className={s.num}>{item?.own ? '$0' : item?.usd != null ? `${item.priceKind === 'estimate' ? '~' : ''}${formatUsd(item.usd)}` : ''}</span>
        </summary>
        <div className={s.stepMore}>
          {item && !item.own && (
            <p>
              {item.priceKind === 'live' ? `Live price, ${item.source ?? 'supplier'}${item.checkedAt ? `, ${checkedLabel(item.checkedAt)}` : ''}.` : item.priceKind === 'estimate' ? `Planning estimate${item.source && !/estimate/i.test(item.source) ? `. ${item.source}` : ''}.` : 'No price yet.'}{' '}
              {item.terms ? `${item.terms}.` : 'Bags, taxes and cancellation: not provided by source.'}
            </p>
          )}
          {others.length > 0 && <p>Also offered: {others.map((o) => `${o.label}${typeof o.estUsd === 'number' ? ` (~${formatUsd(o.estUsd)})` : ''}`).join(' · ')}</p>}
          {offer && (
            <button type="button" className={s.chipSm} disabled={busy} onClick={() => onReopen(step)}>
              {item ? 'Change' : 'Choose now'}
            </button>
          )}
        </div>
      </details>
      {item && !item.own && item.bookUrl && (
        <a className={s.lineBook} href={item.bookUrl} target="_blank" rel="sponsored noopener noreferrer" onClick={onBooked} title="FujinTrip may earn a commission. It costs you nothing extra.">
          Book{provider ? ` on ${provider}` : ''}
        </a>
      )}
    </li>
  );
}

export function TripView({
  trip,
  chosen,
  history,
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
  onSend,
  onBooked,
}: {
  trip: TripPlan;
  chosen: ChosenItem[];
  history: Record<string, Offer>;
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
  onReopen: (step: string) => void;
  onSend: (text: string) => void;
  onBooked: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const bookRef = useRef<HTMLDetailsElement>(null);
  const photo = useMemo(() => leadPhotoFor(trip.stops[0]?.city ?? trip.title, trip.stops.map((x) => x.city)), [trip]);
  const credit = photo ? photoCredit(photo) : null;
  // Day 1 is open to read at once; ratings are looked up only for a day
  // the traveler opens (each lookup is billed).
  const [openDay, setOpenDay] = useState<number | null>(trip.days[0]?.day ?? null);
  const [asked, setAsked] = useState<number | null>(null);
  const [printing, setPrinting] = useState(false);
  const [mapDay, setMapDay] = useState<number | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [fullMap, setFullMap] = useState(false);
  const hasMap = trip.stops.length > 0 || trip.days.some((d) => d.activities.some((a) => a.lat !== null && a.lng !== null));
  const live = liveSoFar(flights, stays);
  const ladder = priceLadder(trip, live.reduce((n, p) => n + p.usd, 0));
  const priced = ladder.filter((t) => t.totalUsd !== null).map((t) => t.totalUsd as number);
  const ratedDay = asked !== null ? trip.days.find((d) => d.day === asked) ?? null : null;
  const ratings = useDayRatings(ratedDay);
  const community = evidence.community?.trips ?? [];
  const reviewed = community.filter((t) => t.reviewCount > 0);
  const hasExperience = community.length > 0 || evidence.tips.some((t) => t.found) || (evidence.videos?.videos.length ?? 0) > 0;
  const sum = chosenTotal(chosen);
  const total = useTick(sum.totalUsd);
  const people = partySize(trip);
  const steps = tripSteps(trip, chosen);
  const open = steps.filter((x) => !chosen.some((c) => c.step === x));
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
    if (toBooking && bookRef.current) {
      bookRef.current.open = true;
      bookRef.current.scrollIntoView({ block: 'start' });
    }
  }, [toBooking]);

  // Card → pin: pointing pulses the pin, tapping glides there.
  const point = useCallback((key: string | null, tapped: boolean) => setFocus((f) => (key ? { key, glide: tapped } : f?.glide ? f : null)), []);
  // Pin → card: a tapped pin opens its day and marks its line.
  const pinned = useCallback((key: string | null, tapped: boolean) => {
    setFocus((f) => (key ? { key, glide: false } : f));
    if (!key || !tapped) return;
    setOpenDay(Number(key.split(':')[0]));
    requestAnimationFrame(() => root.current?.querySelector(`[data-pin="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  }, []);
  const map = (full: boolean) => (
    <>
      <PlannerMap trip={{ ...trip, chosen }} day={mapDay} focus={focus} dark={dark} wheel={full} affiliates={affiliates} onPin={pinned} onSwap={busy ? undefined : onSend} />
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
      <div className={s.hero} style={photo ? { backgroundImage: `linear-gradient(180deg,rgba(20,14,10,0) 30%,rgba(20,14,10,.8)),url(${photo})` } : undefined}>
        {busy && <div className={s.updating}>Updating…</div>}
        <div className={s.heroText}>
          <h2>{trip.title}</h2>
          <p>{routeLine(trip)}</p>
          <p>
            {dateLine(trip)} · {nights} night{nights === 1 ? '' : 's'} · {partyLine(trip)}
          </p>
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
      <p className={s.permission}>Everything&apos;s a suggestion. Swap anything and I&apos;ll rebuild around you.</p>

      {sum.totalUsd > 0 && (
        <div className={s.totalBlock}>
          <div>
            <span className={s.micro}>All your choices</span>
            <strong className={s.total}>{formatUsd(total)}</strong>
            <small>
              for {partyLine(trip)}
              {people > 1 ? ` · ${formatUsd(Math.round(sum.totalUsd / people))} per person` : ''}
            </small>
          </div>
          <small>
            {[sum.liveUsd > 0 && `${formatUsd(sum.liveUsd)} live`, sum.estimateUsd > 0 && `${formatUsd(sum.estimateUsd)} estimated`, sum.unpriced > 0 && `${sum.unpriced} not priced`].filter(Boolean).join(' · ')}
            <br />
            FujinTrip may earn a commission on Book links.
          </small>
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

      {chosen.length + Object.keys(history).length > 0 && (
        <div className={s.block}>
          <h3 className={s.blockTitle}>Your choices</h3>
          <ul className={s.stepLines}>
            {steps.map((k) => (
              <StepLine key={k} step={k} item={chosen.find((c) => c.step === k) ?? null} offer={history[k]} busy={busy} onReopen={onReopen} onBooked={onBooked} />
            ))}
          </ul>
          {open.length > 0 && chosen.length > 0 && (
            <button type="button" className={`${s.chipSm} ${s.alignStart}`} disabled={busy} onClick={() => onSend('You pick the best value for every step that is left, and build my full plan.')}>
              Let Fujin pick the rest
            </button>
          )}
        </div>
      )}

      {trip.days.length > 0 && (
        <div className={s.block}>
          <h3 className={s.blockTitle}>Day by day</h3>
          {trip.summary && <p className={s.muted}>{trip.summary}</p>}
          <div className={s.days}>
            {trip.days.map((d) => (
              <DayCard
                key={d.day}
                day={d}
                locked={false}
                open={printing || openDay === d.day}
                onToggle={() => {
                  const next = openDay === d.day ? null : d.day;
                  setOpenDay(next);
                  setAsked(next);
                  setMapDay(next);
                }}
                ratings={asked === d.day ? ratings : {}}
                focusKey={focus?.key ?? null}
                onPoint={point}
              >
                {!printing && (
                  <LazyFold title="More for this day" sub="Weather, opening hours, food nearby">
                    {() => <DayGuide trip={trip} day={d} ratings={ratings} />}
                  </LazyFold>
                )}
              </DayCard>
            ))}
          </div>
        </div>
      )}

      <div className={s.folds}>
        <details className={s.fold} ref={bookRef} onToggle={(e) => (e.currentTarget as HTMLDetailsElement).open && onBooked()}>
          <summary>
            <span className={s.foldIcon}>
              <KindIcon kind="activity" />
            </span>
            <span className={s.foldText}>
              <b>Book it</b>
              <small>Every part, on the site that sells it</small>
            </span>
            <span className={s.foldChevron} aria-hidden>
              ›
            </span>
          </summary>
          <div className={s.foldBody}>
            <BookIt trip={{ ...trip, chosen }} flights={flights} stays={stays} affiliates={affiliates} />
          </div>
        </details>
        {ladder.some((t) => t.totalUsd !== null) && (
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
                      {p.label} from {formatUsd(p.usd)} <span className={s.src}>({p.source}{p.checkedAt ? `, ${checkedLabel(p.checkedAt)}` : ''})</span>
                    </Fragment>
                  ))}
                </>
              )}
            </p>
          </Fold>
        )}
        {(trip.food ?? []).length > 0 && (
          <Fold icon={<KindIcon kind="restaurant" />} title="Eat like a local" sub="Traditional dishes and where to have them">
            <EatLikeALocal trip={trip} affiliates={affiliates} />
          </Fold>
        )}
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

      {!busy && (
        <div className={s.planEnd}>
          <SaveBar trip={trip} save={save} onSaved={setSave} showPageLink={unlocked} />
          {save.id && save.visibility === 'public' && <ShareMenu url={`/trips/${save.id}`} title={trip.title} text={`${trip.title}: ${routeLine({ ...trip, origin: null })}`} label="Share this trip" buttonClassName={s.linkBtnBtn} />}
        </div>
      )}
    </div>
  );
}

function DayCard({
  day: d,
  locked,
  open,
  onToggle,
  ratings,
  focusKey,
  onPoint,
  children,
}: {
  day: TripDay;
  locked: boolean;
  open: boolean;
  onToggle: () => void;
  ratings: Record<string, Rating>;
  focusKey: string | null;
  onPoint: (key: string | null, tapped: boolean) => void;
  children?: ReactNode;
}) {
  const things = d.activities.filter((a) => a.kind !== 'transport' && a.kind !== 'stay');
  const preview = things.length ? `${things.length} experience${things.length === 1 ? '' : 's'} · ${things[0].title}` : '';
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
            Day {d.day}
            {d.date ? ` · ${fmtDate(d.date, { month: 'short', day: 'numeric' })}` : ''}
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
              <li
                key={i}
                data-pin={`${d.day}:${i}`}
                className={`${s.act} ${focusKey === `${d.day}:${i}` ? s.actOn : ''}`}
                onMouseEnter={() => onPoint(`${d.day}:${i}`, false)}
                onMouseLeave={() => onPoint(null, false)}
              >
                <div className={s.actTime}>{a.time}</div>
                <div className={s.actIcon} aria-hidden>
                  <KindIcon kind={ACT_KIND[a.kind]} size={17} />
                </div>
                <div className={s.actBody}>
                  {a.lat !== null && a.lng !== null ? (
                    <button type="button" className={s.actTitle} onClick={() => onPoint(`${d.day}:${i}`, true)} aria-label={`Show ${a.title} on the map`}>
                      {a.title}
                    </button>
                  ) : (
                    <div className={s.actTitle}>{a.title}</div>
                  )}
                  {a.place && (
                    <a className={s.actPlace} href={googleMapsUrl(a.place, d.city)} target="_blank" rel="noopener noreferrer">
                      {a.place}
                    </a>
                  )}
                  {a.description && <p>{a.description}</p>}
                  <div className={s.actChips}>
                    {a.durationMin !== null && (
                      <span>{a.durationMin >= 60 ? `${Math.round((a.durationMin / 60) * 10) / 10} h` : `${a.durationMin} min`}</span>
                    )}
                    {a.estCostUsd !== null && <span>{a.estCostUsd === 0 ? 'Free' : `~${formatUsd(a.estCostUsd)} pp`}</span>}
                    <RatingChip rating={ratings[`${d.city}|${a.place || a.title}`]} />
                  </div>
                </div>
              </li>
            ))}
          </ol>
          {children}
        </div>
      )}
    </article>
  );
}

