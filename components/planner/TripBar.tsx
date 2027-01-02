'use client';
// The trip, always in reach above the message box: route, steps done, the
// running total and the one next action.
import { partialTotalNote, planLiveSplit, planTotal, totalKindLabel } from '../../lib/tripLogic';
import { useEffect, useRef, useState } from 'react';
import { chosenTotal, formatUsd, type ChosenItem, type TripPlan } from '../../lib/tripPlan';
import { doneSteps, STEP_SHORT, dateLine, overBudget, partyLine, planStatus, routeLine, stepCount, tripSteps, type StepKey } from '../../lib/plannerUi';
import s from './Planner.module.css';

/** Counts to the new total; instantly when motion is reduced. */
export function useTick(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.hidden) {
      from.current = value;
      return setShown(value);
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 450);
      const now = Math.round(start + (value - start) * (1 - (1 - k) ** 3));
      from.current = now;
      setShown(now);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return shown;
}

const ACTION = { plan: 'See trip', book: 'Book your trip', pdf: 'Download PDF' } as const;

export function TripBar({
  trip,
  chosen,
  current,
  action,
  slim,
  onOpen,
  onAction,
}: {
  trip: TripPlan;
  chosen: ChosenItem[];
  current: string | null;
  action: keyof typeof ACTION;
  slim: boolean;
  onOpen: () => void;
  onAction: () => void;
}) {
  const t = planTotal(trip, chosen);
  const total = useTick(t.totalUsd);
  const steps = tripSteps(trip, chosen, current);
  const count = stepCount(trip, chosen, current);
  const done = new Set([...doneSteps(trip, chosen)].filter((k) => k !== current));
  const over = overBudget(trip, chosen);
  const draft = planStatus(trip, chosen);
  const partial = partialTotalNote(trip, chosen);
  return (
    <div className={`${s.tripBar} ${slim ? s.tripBarSlim : ''}`} data-testid="trip-bar">
      <button type="button" className={s.tripBarMain} onClick={onOpen} aria-label={`Open your trip: ${routeLine(trip)}, ${draft ?? `${count.done} of ${count.of} steps chosen`}`}>
        <span className={s.tripBarText}>
          <b>{routeLine(trip)}</b>
          <small>
            {`${dateLine(trip)} · ${partyLine(trip)}`}
          </small>
          {draft && <small className={`${s.warnText} ${s.tripBarDraft}`} data-testid="plan-draft">{draft}</small>}
        </span>
        <ol className={s.dots} aria-label="Planning steps">
          {steps.map((k) => (
            <li key={k} className={done.has(k) ? s.dotDone : k === current ? s.dotNow : ''} aria-current={k === current ? 'step' : undefined}>
              <i aria-hidden />
              <span>{STEP_SHORT[k]}</span>
            </li>
          ))}
        </ol>
      </button>
      <div className={s.tripBarTotal}>
        <strong className={s.total}>{t.totalUsd > 0 ? formatUsd(total) : '—'}</strong>
        <small>
          {`${totalKindLabel(planLiveSplit(trip, chosen), t.estimateUsd)}${current ? ` · next: ${(STEP_SHORT[current as StepKey] ?? current).toLowerCase()}` : ''}`}
        </small>
        {partial && t.totalUsd > 0 && (
          <small className={s.warnText} data-testid="total-partial">
            {partial}
          </small>
        )}
        {over && <small className={s.warnText}>{over}</small>}
      </div>
      <button type="button" className={s.barBtn} onClick={onAction}>
        {ACTION[action]}
      </button>
    </div>
  );
}
