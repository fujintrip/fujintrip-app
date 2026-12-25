'use client';

// Flight price calendar, opened from the flight booking bar's date
// fields (owner request, Dec 25 2026: "show minimum price per day in
// the calendar like Google Flights", green / yellow / red like
// Skyscanner). It used to sit behind a separate "Price calendar:
// cheapest days" link under the bar, which appeared only after both
// cities were typed, so it went unseen; now clicking the Depart or
// Return field opens it.
//
// Data: /api/fare-calendar (see lib/fareCalendar.ts): cached
// Aviasales fares (plus Ignav fares searched here in the last few
// minutes), labelled with the check date. A day with no cached fare
// shows no price and no colour. Nothing is estimated.

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { FareCalendar as FareCalendarData, FareCalendarDay } from '../lib/fareCalendar';
import {
  cachedFaresNote,
  cheapestDay,
  dayBandClass,
  daysForView,
  fareCalendarKey,
  FARE_LEGEND,
  monthCells,
  shiftMonth,
} from '../lib/fareCalendarGrid';
import AnchoredPopover from './AnchoredPopover';

export type FareLeg = 'out' | 'back';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function todayLocal(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function money(n: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `${currency} ${n}`;
  }
}

// The cell's short price: "$420", "$1.4k" — the exact price is in the
// day's tooltip and accessible name.
export function shortMoney(n: number, currency: string): string {
  if (n < 1000) return money(n, currency);
  const k = Math.round(n / 100) / 10;
  return money(0, currency).replace(/0(\.0+)?/, `${k}k`);
}

function checkedText(d: FareCalendarDay): string {
  if (d.source === 'ignav') {
    const t = new Date(d.checkedAt);
    const when = Number.isNaN(t.getTime())
      ? d.checkedAt
      : t.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
    return `Ignav, searched here ${when}`;
  }
  return `Aviasales cache, checked ${d.checkedAt}`;
}

function dayTitle(d: FareCalendarDay, cheapest: boolean): string {
  const stops = typeof d.stops === 'number' ? (d.stops === 0 ? 'nonstop' : `${d.stops} stop${d.stops > 1 ? 's' : ''}`) : '';
  const band = d.band === 'low' ? 'cheaper for this month' : d.band === 'high' ? 'pricier for this month' : d.band === 'typical' ? 'mid-range for this month' : '';
  return [
    `From ${money(d.price, d.currency)} one-way per traveler (cached)`,
    cheapest ? 'cheapest day shown' : '',
    band,
    stops,
    d.airline ? `airline ${d.airline}` : '',
    checkedText(d),
  ]
    .filter(Boolean)
    .join(' · ');
}

export default function FareCalendar({
  anchorRef,
  from,
  to,
  fromIata,
  toIata,
  roundTrip,
  depart,
  ret,
  leg,
  onLegChange,
  onPick,
  onClose,
  focusGrid,
}: {
  // The date fields' row: the panel opens against it.
  anchorRef: RefObject<HTMLElement | null>;
  from: string;
  to: string;
  fromIata?: string;
  toIata?: string;
  roundTrip: boolean;
  depart: string;
  ret: string;
  leg: FareLeg;
  onLegChange: (l: FareLeg) => void;
  // Fills the field; the parent decides whether to advance or close.
  onPick: (leg: FareLeg, date: string, day: FareCalendarDay | undefined) => void;
  onClose: () => void;
  // Opened from the keyboard: move focus into the grid.
  focusGrid?: boolean;
}) {
  const today = todayLocal();
  const thisMonth = today.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, 11);
  const selected = leg === 'out' ? depart : ret;
  const anchorDate = leg === 'back' ? ret || depart : depart;
  const [month, setMonth] = useState(() => (anchorDate && anchorDate >= today ? anchorDate.slice(0, 7) : thisMonth));
  const [loaded, setLoaded] = useState<{ key: string; data: FareCalendarData | null; days: FareCalendarDay[] } | null>(null);
  const [focusDate, setFocusDate] = useState<string>('');
  const grid = useRef<HTMLDivElement>(null);

  const legFrom = leg === 'out' ? from : to;
  const legTo = leg === 'out' ? to : from;
  const legFromIata = leg === 'out' ? fromIata : toIata;
  const legToIata = leg === 'out' ? toIata : fromIata;
  const ready = Boolean(from.trim() && to.trim() && to.trim().toLowerCase() !== 'everywhere');
  const viewKey = fareCalendarKey({ from: legFrom, to: legTo, fromIata: legFromIata, toIata: legToIata, month });
  const loading = ready && loaded?.key !== viewKey;

  // Switching leg jumps to that leg's month.
  useEffect(() => {
    if (anchorDate && anchorDate >= today) setMonth(anchorDate.slice(0, 7));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leg]);

  useEffect(() => {
    if (!ready) return;
    const ctrl = new AbortController();
    const params = new URLSearchParams({ from: legFrom.trim(), to: legTo.trim(), month });
    if (legFromIata) params.set('fromIata', legFromIata);
    if (legToIata) params.set('toIata', legToIata);
    const key = viewKey;
    fetch(`/api/fare-calendar?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((j: FareCalendarData) => setLoaded({ key, data: j, days: j?.month === month && Array.isArray(j.days) ? j.days : [] }))
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setLoaded({ key, data: null, days: [] });
      });
    return () => ctrl.abort();
  }, [ready, viewKey, legFrom, legTo, legFromIata, legToIata, month]);

  // Escape closes without clearing the field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isDisabled = useCallback(
    (date: string) => date < today || (leg === 'back' && Boolean(depart) && date < depart),
    [today, leg, depart],
  );
  const shownDays = useMemo(() => (ready ? daysForView(loaded, viewKey) : []), [ready, loaded, viewKey]);
  const byDay = useMemo(() => {
    const m = new Map<string, FareCalendarDay>();
    for (const d of shownDays) m.set(d.date, d);
    return m;
  }, [shownDays]);
  const cheapest = cheapestDay(shownDays, isDisabled);
  const data = ready && loaded?.key === viewKey ? loaded.data : null;
  const hasIgnav = shownDays.some((d) => d.source === 'ignav');

  // Keyboard: the grid keeps one focusable day (roving tabindex);
  // arrows move a day / a week, Enter or Space picks it.
  const cells = monthCells(month);
  const firstPickable = (cells.find((c) => c && !isDisabled(c)) as string | undefined) || '';
  const tabDate =
    focusDate && focusDate.slice(0, 7) === month
      ? focusDate
      : selected && selected.slice(0, 7) === month && !isDisabled(selected)
        ? selected
        : firstPickable;

  useEffect(() => {
    if (!focusGrid) return;
    const t = setTimeout(() => grid.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus(), 0);
    return () => clearTimeout(t);
  }, [focusGrid, leg]);

  const moveFocus = (date: string, by: number) => {
    const next = addDays(date, by);
    if (isDisabled(next)) return;
    const nm = next.slice(0, 7);
    if (nm > lastMonth) return;
    if (nm !== month) setMonth(nm);
    setFocusDate(next);
    setTimeout(() => grid.current?.querySelector<HTMLButtonElement>(`button[data-date="${next}"]`)?.focus(), 0);
  };

  let note: string;
  if (!ready) note = 'Type where you are flying from and to, and the cheapest cached fare for each day appears here. You can pick any day now.';
  else if (loading) note = `Loading cached fares for ${legFrom} → ${legTo}…`;
  else if (data?.available && data.checkedAt) {
    note = `${cachedFaresNote(data.checkedAt)}${hasIgnav ? ' Some days include Ignav fares searched on this site in the last few minutes.' : ''} Colours compare days in this month only.`;
  } else note = data?.label || 'Cached fares are unavailable right now. You can still pick any day to search.';

  return (
    <AnchoredPopover
      anchorRef={anchorRef}
      className="fare-cal-panel fare-cal-pop"
      id="fare-cal-panel"
      width={420}
      role="dialog"
      ariaLabel="Choose a date"
      onPointerDownOutside={onClose}
      fitOnOpen
    >
      <div className="fare-cal" data-testid="fare-calendar">
        <div className="fare-cal-top">
          {roundTrip ? (
            <div className="fare-cal-legs" role="tablist" aria-label="Which flight">
              <button type="button" role="tab" aria-selected={leg === 'out'} onClick={() => onLegChange('out')}>
                Depart{depart ? ` · ${depart.slice(5).replace('-', '/')}` : ''}
              </button>
              <button type="button" role="tab" aria-selected={leg === 'back'} onClick={() => onLegChange('back')}>
                Return{ret ? ` · ${ret.slice(5).replace('-', '/')}` : ''}
              </button>
            </div>
          ) : (
            <strong className="fare-cal-title">Depart</strong>
          )}
          <button type="button" className="fare-cal-close" aria-label="Close calendar" onClick={onClose}>
            <X size={16} aria-hidden />
          </button>
        </div>
        <div className="fare-cal-head">
          <button type="button" className="fare-cal-nav" aria-label="Previous month" disabled={month <= thisMonth} onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={18} aria-hidden />
          </button>
          <strong aria-live="polite">
            {monthName(month)}
            {ready ? (
              <small className="fare-cal-route">
                {legFrom} → {legTo} · one-way per traveler
              </small>
            ) : null}
          </strong>
          <button type="button" className="fare-cal-nav" aria-label="Next month" disabled={month >= lastMonth} onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={18} aria-hidden />
          </button>
        </div>
        <div
          ref={grid}
          className="fare-cal-grid"
          role="grid"
          aria-busy={loading}
          aria-label={`${monthName(month)}${ready ? `, cheapest cached fares ${legFrom} to ${legTo}` : ''}`}
        >
          {WEEKDAYS.map((w) => (
            <span key={w} className="fare-cal-wd" role="columnheader">
              {w}
            </span>
          ))}
          {cells.map((date, i) => {
            if (!date) return <span key={`b${i}`} className="fare-cal-blank" />;
            const d = byDay.get(date);
            const disabled = isDisabled(date);
            const isCheapest = Boolean(cheapest && cheapest.date === date);
            const cls = ['fare-cal-day', disabled ? 'no-price' : dayBandClass(d), date === selected ? 'selected' : '', isCheapest ? 'cheapest' : '']
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                data-date={date}
                data-price={d && !disabled ? d.price : undefined}
                className={cls}
                disabled={disabled}
                tabIndex={date === tabDate ? 0 : -1}
                aria-selected={date === selected}
                title={disabled ? undefined : d ? dayTitle(d, isCheapest) : 'No cached price for this day.'}
                aria-label={`${date}${d && !disabled ? `, ${dayTitle(d, isCheapest)}` : ', no cached price'}`}
                onClick={() => onPick(leg, date, d)}
                onKeyDown={(e) => {
                  const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' ? -7 : e.key === 'ArrowDown' ? 7 : 0;
                  if (step) {
                    e.preventDefault();
                    moveFocus(date, step);
                  }
                }}
              >
                <span className="fare-cal-num">{Number(date.slice(8))}</span>
                <span className="fare-cal-price">{d && !disabled ? shortMoney(d.price, d.currency) : loading && !disabled ? '…' : ''}</span>
                {isCheapest && <span className="fare-cal-cheapest">Cheapest</span>}
              </button>
            );
          })}
        </div>
        <div className="fare-cal-legend">
          <span>
            <i className="band-low" aria-hidden />
            <i className="band-typical" aria-hidden />
            <i className="band-high" aria-hidden /> {FARE_LEGEND}
          </span>
          <span>
            <i className="no-price" aria-hidden /> No cached price
          </span>
        </div>
        <p className="fare-cal-note" role="status">
          {note}
        </p>
        {roundTrip && leg === 'back' && ready && (
          <p className="fare-cal-note">
            Return prices are one-way fares {to} → {from}, not a round-trip total.
          </p>
        )}
      </div>
    </AnchoredPopover>
  );
}
