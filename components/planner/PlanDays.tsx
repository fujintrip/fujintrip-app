'use client';
// The finished plan, day by day (Dec 19, 2026): one line per pick, each
// with its photo, price label and booking link. A line and its map pin
// point at each other. Ideas nobody picked stay folded and say so.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AssembledPlan, Idea, PlanDay, PlanLine } from '../../lib/planAssembly';
import type { PlaceCard } from '../../lib/placeCards';
import { sourceLine } from '../../lib/priceLabel';
import { isRailLook } from '../../lib/railRoutes';
import type { DayWeather } from '../../lib/weather';
import { formatUsd, googleMapsUrl, keptPhoto, stopDates, type ChosenItem, type KeptPhoto, type TripPlan } from '../../lib/tripPlan';
import { BookButton, PriceMark, Thumb } from './ChoiceFlow';
import { drawnAs } from './kinds';
import { dayColor } from './dayColors';
import s from './Planner.module.css';

/** Licensed photos for lines that have none yet (places Fujin filled in). */
export function useLinePhotos(lines: PlanLine[]): Record<string, KeptPhoto> {
  const names = useMemo(() => [...new Set(lines.filter((l) => !l.item?.photo && (['stay', 'activities', 'food', 'cruise'].includes(l.step) || isRailLook(l.place))).map((l) => l.place || (l.step === 'stay' ? l.city : '')).filter(Boolean))].slice(0, 24), [lines]);
  const [photos, setPhotos] = useState<Record<string, KeptPhoto>>({});
  const key = names.join('|');
  useEffect(() => {
    if (!names.length) return;
    let live = true;
    for (let i = 0; i < names.length; i += 12) {
      fetch('/api/place-cards', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: names.slice(i, i + 12).map((name) => ({ name, city: '', kind: 'place' })) }), signal: AbortSignal.timeout(15_000) })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { cards?: Record<string, PlaceCard | null> } | null) => {
          if (!live || !j?.cards) return;
          const got = Object.entries(j.cards).flatMap(([n, c]) => { const p = keptPhoto(c?.photo); return p ? [[n, p] as const] : []; });
          setPhotos((prev) => ({ ...prev, ...Object.fromEntries(got) }));
        })
        .catch(() => {});
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return photos;
}

type Forecast = { days: Record<string, DayWeather>; attribution: { text: string; url: string } | null; disclaimer: string | null };
/** The forecast per day, asked for only when the trip starts inside the 16 days one can cover. */
export function useTripWeather(trip: TripPlan): Forecast | null {
  const [got, setGot] = useState<Forecast | null>(null);
  const legs = useMemo(() => {
    if (!trip.startDate) return [];
    const ahead = (Date.parse(`${trip.startDate}T00:00:00Z`) - Date.now()) / 86_400_000;
    if (ahead > 15 || ahead < -30) return [];
    return stopDates(trip).map((l) => ({ ...trip.stops.find((x) => x.city === l.city), startDate: l.checkin, endDate: l.checkout })).map((l) => ({ lat: l.lat, lng: l.lng, startDate: l.startDate, endDate: l.endDate }));
  }, [trip]);
  const key = JSON.stringify(legs);
  useEffect(() => {
    setGot(null);
    if (!legs.length) return;
    let live = true;
    fetch('/api/trip-weather', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ legs }), signal: AbortSignal.timeout(15_000) })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: Forecast | null) => live && j && Object.keys(j.days ?? {}).length > 0 && setGot(j))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got;
}

const niceDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

export type LineActions = { busy: boolean; onChange: (item: ChosenItem) => void; onRemove: (item: ChosenItem) => void; onAddIdea: (idea: Idea) => void; onBooked: () => void; onDay?: (day: number) => void; onStep?: (step: string) => void };

function Line({ line, pin, on, photo, act, onPoint }: { line: PlanLine; pin: string; on: boolean; photo: KeptPhoto | null; act: LineActions; onPoint: (key: string | null, tapped: boolean) => void }) {
  const { item } = line;
  const placed = line.lat !== null && line.lng !== null;
  const elsewhere = Boolean(line.place) && line.place !== line.title;
  return (
    <li className={`${s.planLine} ${on ? s.actOn : ''}`} data-pin={pin} data-line={line.step} data-derived={line.derived || undefined} onMouseEnter={() => onPoint(pin, false)} onMouseLeave={() => onPoint(null, false)}>
      <Thumb photo={photo} kind={drawnAs(line.kind, line.title)} name={line.place || line.title} />
      <div className={s.lineMain}>
        <small className={s.lineTime}>{line.time}</small>
        {placed ? (
          <button type="button" className={s.actTitle} onClick={() => onPoint(pin, true)} aria-label={`Show ${line.title} on the map`}>
            {line.title}
          </button>
        ) : (
          <b className={s.actTitle}>{line.title}</b>
        )}
        {(line.facts.length > 0 || line.place) && (
          <small>
            {`${line.facts.join(' · ')}${elsewhere && line.facts.length ? ' · ' : ''}`}
            {elsewhere && (
              <a className={s.actPlace} href={googleMapsUrl(line.place, line.city)} target="_blank" rel="noopener noreferrer">
                {line.place}
              </a>
            )}
          </small>
        )}
        {line.description && <p>{line.description}</p>}
        {item && item.usd !== null && (
          <small>
            {`${sourceLine(item)}${item.terms ? `. ${item.terms}` : ''}`}
          </small>
        )}
      </div>
      <div className={s.lineSide}>
        {item ? <PriceMark item={item} /> : line.estPerPerson !== null && <small>{line.estPerPerson === 0 ? 'Free' : `~${formatUsd(line.estPerPerson)} per person · Estimate`}</small>}
        {line.link ? (
          <BookButton link={line.link} what={line.title} className={s.lineBook} onBooked={act.onBooked} />
        ) : (
          <>
            {line.note && <small className={line.choose ? s.warnText : undefined}>{line.note}</small>}
            {/* A free sight or a restaurant: where it is. Never "no booking partner". */}
            {line.mapUrl && (
              <a className={s.linklike} href={line.mapUrl} target="_blank" rel="noopener noreferrer" data-testid="line-map">
                Map ↗
              </a>
            )}
          </>
        )}
        {line.choose && !line.item && act.onStep && (
          <button type="button" className={s.chipSm} disabled={act.busy} onClick={() => act.onStep?.(line.choose as string)} data-testid="line-choose">
            Choose
          </button>
        )}
        {line.link && line.choose && !line.derived && line.note && <small className={s.warnText}>{line.note}</small>}
        {line.derived && line.link && line.note && <small>{line.note}</small>}
        {item && (
          <span className={s.lineEdits}>
            {item.step !== 'extras' && (
              <button type="button" className={s.linklike} disabled={act.busy} onClick={() => act.onChange(item)} aria-label={`Change ${line.title}`}>
                Change
              </button>
            )}
            {['activities', 'food', 'extras'].includes(item.step) && (
              <button type="button" className={s.linklike} disabled={act.busy} onClick={() => act.onRemove(item)} aria-label={`Remove ${line.title}`}>
                Remove
              </button>
            )}
          </span>
        )}
      </div>
    </li>
  );
}

const photoOf = (l: PlanLine, photos: Record<string, KeptPhoto>) => l.item?.photo ?? photos[l.place] ?? (l.step === 'stay' ? photos[l.city] : undefined) ?? null;

export function PlanDays({ plan, photos, weather, focusKey, onPoint, act, more }: { plan: AssembledPlan; photos: Record<string, KeptPhoto>; weather: Forecast | null; focusKey: string | null; onPoint: (key: string | null, tapped: boolean) => void; act: LineActions; more: (d: PlanDay) => ReactNode }) {
  return (
    <div className={s.days}>
      {plan.days.map((d) => {
        const w = d.date ? weather?.days[d.date] : undefined;
        return (
          <section key={d.day} className={s.planDay} style={{ ['--day' as string]: dayColor(d.day) }} aria-label={`Day ${d.day}`}>
            <header className={s.planDayHead}>
              <span className={s.dayNum}>{d.day}</span>
              <span className={s.dayHeadText}>
                <span className={s.dayKicker}>{`Day ${d.day}${d.date ? ` · ${niceDate(d.date)}` : ''} · ${d.city}`}
                </span>
                <b>{d.title}</b>
              </span>
              {w && (
                <span className={s.dayWeather}>
                  {`${Math.round(w.tempMaxC * 1.8 + 32)}°/${Math.round(w.tempMinC * 1.8 + 32)}°F`}<small>
                    {`${w.summary}${w.rainChancePct !== null ? `, ${w.rainChancePct}% rain` : ''}`}
                  </small>
                </span>
              )}
            </header>
            {d.summary && <p className={s.daySummary}>{d.summary}</p>}
            {d.lines.length > 0 ? (
              <ol className={s.planLines}>
                {d.lines.map((l, i) => (
                  <Line key={l.key} line={l} pin={`${d.day}:${i}`} on={focusKey === `${d.day}:${i}`} photo={photoOf(l, photos)} act={act} onPoint={onPoint} />
                ))}
              </ol>
            ) : null}
            {d.free && <p className={s.daySummary}>{d.lines.length ? 'The rest of this day is free, as you chose.' : 'A free day, as you chose.'}</p>}
            {d.open && <p className={s.daySummary}>Nothing chosen for this day yet.</p>}
            {plan.fromPicks && act.onDay && (
              <button type="button" className={s.linklike} disabled={act.busy} onClick={() => act.onDay?.(d.day)} aria-label={`${d.open ? 'Choose for' : 'Add to'} day ${d.day}`}>
                {d.open ? 'Choose for this day' : d.free ? 'Fill this day' : 'Add or change on this day'}
              </button>
            )}
            {plan.fromPicks && d.ideas.length > 0 && (
              <details className={s.lazyFold}>
                <summary>
                  <b>Ideas for this day</b>
                  <small>{`${d.ideas.length}, not in your plan or total`}</small>
                </summary>
                <ul className={s.ideaList}>
                  {d.ideas.map((x) => (
                    <li key={x.title}>
                      <span>
                        <b>{x.title}</b>
                        <small>{x.activity.estCostUsd === null ? x.activity.place : x.activity.estCostUsd === 0 ? 'Free' : `~${formatUsd(x.activity.estCostUsd)} per person, estimate`}</small>
                      </span>
                      <button type="button" className={s.chipSm} disabled={act.busy} onClick={() => act.onAddIdea(x)} aria-label={`Add ${x.title}`}>
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {more(d)}
          </section>
        );
      })}
      {weather?.attribution && (
        <p className={s.fineprint}>
          <a href={weather.attribution.url} target="_blank" rel="noopener noreferrer">
            {weather.attribution.text}
          </a>
          {weather.disclaimer ? ` ${weather.disclaimer}` : ''}
        </p>
      )}
      {plan.extras.length > 0 && (
        <section className={s.planDay} aria-label="Extras">
          <h4 className={s.bookSub}>Extras, not part of the total</h4>
          <ol className={s.planLines}>
            {plan.extras.map((l) => (
              <Line key={l.key} line={l} pin={`x:${l.key}`} on={false} photo={null} act={act} onPoint={() => {}} />
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** Author and licence of every photo on the plan's lines. */
export function PhotoCredits({ plan, photos }: { plan: AssembledPlan; photos: Record<string, KeptPhoto> }) {
  const used = [...new Map(plan.days.flatMap((d) => d.lines).flatMap((l) => { const p = photoOf(l, photos); return p ? [[p.url, { p, name: l.place || l.title }] as const] : []; })).values()];
  if (!used.length) return null;
  return (
    <p className={s.fineprint}>
      Photos:{' '}
      {used.map(({ p, name }, i) => (
        <span key={p.url}>
          {i > 0 && '; '}
          {p.creditUrl ? (
            <a href={p.creditUrl} target="_blank" rel="noopener noreferrer">
              {name}
            </a>
          ) : (
            name
          )}{' '}
          {`(${[p.credit, p.license, p.source].filter(Boolean).join(', ')})`}
        </span>
      ))}
    </p>
  );
}
