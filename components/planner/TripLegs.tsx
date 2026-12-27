'use client';
// Getting there and between cities (owner, Dec 25 2026): one card per leg
// on its travel day — open-jaw in to the first city, home from the last —
// with the mode the rule picks (train <4 h, compare 4–6 h, fly >6 h or no
// rail), the pick and its price, or "not priced yet" with the way to choose.
// Above it, the plan check: Draft until departure, dates and every required
// leg are there; then the warnings (pace, stays below the sourced floor).
import { Plane, TrainFront, Car, Scale, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { formatUsd, type ChosenItem, type TripPlan } from '../../lib/tripPlan';
import { effectiveChosen, legPick, tripLegs, totalSplit, validatePlan, type PlanIssue, type TripLeg } from '../../lib/tripLogic';
import s from './Planner.module.css';

const MODE = {
  fly: { icon: Plane, word: 'Fly' },
  train: { icon: TrainFront, word: 'Train' },
  compare: { icon: Scale, word: 'Train or fly' },
  drive: { icon: Car, word: 'Bus or car' },
} as const;

const h = (x: number | null) => {
  if (x === null) return '';
  const whole = Math.floor(x);
  const m = Math.round((x - whole) * 60);
  return m ? `${whole}h${String(m).padStart(2, '0')}` : `${whole}h`;
};
const day = (iso: string | null) => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : null);

export function PlanCheck({ trip, chosen, extra = [] }: { trip: TripPlan; chosen: ChosenItem[]; extra?: PlanIssue[] }) {
  const base = validatePlan(trip, chosen);
  // Lines the assembled plan got wrong are left out of it and named here.
  const check = extra.some((i) => i.severity === 'block') ? { ...base, status: 'draft' as const, draftReason: base.draftReason ?? 'Draft — the plan check found a problem', issues: [...base.issues, ...extra] } : { ...base, issues: [...base.issues, ...extra] };
  const blocks = check.issues.filter((i) => i.severity === 'block' && i.code !== 'unpriced-leg');
  // The title is corrected where it is shown (accurateTitle), so its warning isn't repeated here.
  const warns = check.issues.filter((i) => i.severity === 'warn' && i.code !== 'title');
  // Required picks with no price (an airport transfer, a stay): named here, never "every part is priced".
  const unpriced = totalSplit(trip, chosen).excluded.filter((m) => !blocks.some((b) => b.message === m));
  if (!check.draftReason && !warns.length && !unpriced.length) return null;
  return (
    <div className={s.planCheck} data-testid="plan-check" role="status">
      {check.draftReason ? (
        <p className={s.planCheckHead}>
          <AlertTriangle size={16} aria-hidden /> <b>{check.draftReason}</b>
        </p>
      ) : unpriced.length ? (
        <p className={s.planCheckHead}>
          <AlertTriangle size={16} aria-hidden /> <b>{`${unpriced.length} required part${unpriced.length === 1 ? '' : 's'} not priced yet`}</b>
        </p>
      ) : (
        <p className={s.planCheckHead}>
          <CheckCircle2 size={16} aria-hidden /> <b>Every required part is priced.</b>
        </p>
      )}
      {(blocks.length > 0 || warns.length > 0 || unpriced.length > 0) && (
        <ul>
          {[...blocks, ...warns].map((i, k) => (
            <li key={k} data-code={i.code}>
              {i.message}
            </li>
          ))}
          {unpriced.map((m) => (
            <li key={m} data-code="unpriced-pick">
              {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LegCard({ leg, pick, onChoose, shared }: { leg: TripLeg; pick: ChosenItem | null; onChoose: (step: string) => void; shared?: boolean }) {
  const M = MODE[leg.mode];
  const c = leg.choice;
  const title = leg.kind === 'flight-out' ? `Fly ${leg.from} → ${leg.to}` : leg.kind === 'flight-home' ? `Fly home ${leg.from} → ${leg.to}` : `${leg.from} → ${leg.to}`;
  const step = leg.kind === 'between' ? 'ground' : 'flights';
  return (
    <li className={s.legCard} data-testid="leg-card" data-leg={`${leg.from}>${leg.to}`} data-mode={leg.mode}>
      <span className={s.legIcon} aria-hidden>
        <M.icon size={18} strokeWidth={1.75} />
      </span>
      <div className={s.legBody}>
        <small className={s.legDay}>{`Day ${leg.day}${leg.date ? ` · ${day(leg.date)}` : ''}`}</small>
        <b>{title}</b>
        <small>
          {leg.kind === 'between' ? `${M.word}. ${c?.reason ?? ''}` : leg.kind === 'flight-home' ? 'Open-jaw: home from the last city, no trip back to the first.' : 'Into the first city.'}
          {c && c.mode === 'compare' && c.trainDoorHours !== null && c.flyDoorHours !== null ? ` Door to door: train ~${h(c.trainDoorHours)}, flight ~${h(c.flyDoorHours)}.` : ''}
        </small>
        {leg.kind !== 'between' && <small>Add an airport transfer at each end.</small>}
      </div>
      <div className={s.legPrice}>
        {shared && pick ? (
          // The flight home is on the same ticket: its price is shown once, on the flight out.
          <small data-testid="leg-shared">{pick.usd !== null ? 'In the flight price above' : 'Same ticket, not priced yet'}</small>
        ) : pick && pick.usd !== null ? (
          <>
            <strong>{formatUsd(pick.usd)}</strong>
            <small>{pick.priceKind === 'live' ? `live · ${pick.source}` : `estimate · ${pick.source}`}</small>
          </>
        ) : pick?.own ? (
          <small>Arranging your own</small>
        ) : (
          <>
            <small className={s.warnText}>Not priced yet</small>
            <button type="button" className={s.chipSm} onClick={() => onChoose(step)}>
              Choose
            </button>
          </>
        )}
      </div>
    </li>
  );
}

export function TripLegs({ trip, chosen, onChoose }: { trip: TripPlan; chosen: ChosenItem[]; onChoose: (step: string) => void }) {
  const legs = tripLegs(trip);
  const counted = effectiveChosen(trip, chosen).chosen;
  if (!legs.length || (trip.stops.length < 2 && !trip.origin)) return null;
  return (
    <div className={s.block} data-testid="trip-legs">
      <h3 className={s.blockTitle}>Getting there and between cities</h3>
      <ol className={s.legList}>
        {legs.map((l) => (
          <LegCard key={`${l.kind}-${l.from}-${l.to}`} leg={l} pick={legPick(l, counted, trip)} shared={l.kind === 'flight-home' && legs.some((x) => x.kind === 'flight-out')} onChoose={onChoose} />
        ))}
      </ol>
      <p className={s.muted}>Train times are the fastest scheduled service, approximate: check the operator for your date.</p>
    </div>
  );
}

/** Bookable now (live with a link) · Estimated · Excluded (required, not priced). */
export function TotalSplit({ trip, chosen }: { trip: TripPlan; chosen: ChosenItem[] }) {
  const t = totalSplit(trip, chosen);
  return (
    <dl className={s.totalSplit} data-testid="total-split">
      <div>
        <dt>Bookable now</dt>
        <dd>{formatUsd(t.bookableUsd)}</dd>
      </div>
      <div>
        <dt>Estimated</dt>
        <dd>{formatUsd(t.estimateUsd)}</dd>
      </div>
      <div>
        <dt>Excluded</dt>
        <dd>{t.excluded.length ? `${t.excluded.length} not priced` : 'nothing'}</dd>
      </div>
    </dl>
  );
}
