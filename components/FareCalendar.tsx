'use client';

// Flight price calendar (Dec 21, 2026): one month of cached cheapest
// one-way fares, green / yellow / red against the rest of that month,
// like Google Flights' and Skyscanner's date grids. Picking a day sets
// that date and runs the real search. Data: /api/fare-calendar (see
// lib/fareCalendar.ts): cached, labelled with its check date, never a
// live quote and never filled in for a day with no cached fare.

import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import type { FareCalendar as FareCalendarData, FareCalendarDay } from '../lib/fareCalendar';
import { monthCells, shiftMonth } from '../lib/fareCalendarGrid';

type Leg = 'out' | 'back';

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

function money(n: number, currency: string): string {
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

function dayTitle(d: FareCalendarDay): string {
  const stops = typeof d.stops === 'number' ? (d.stops === 0 ? 'nonstop' : `${d.stops} stop${d.stops > 1 ? 's' : ''}`) : '';
  const band = d.band === 'low' ? 'low for this month' : d.band === 'high' ? 'high for this month' : d.band === 'typical' ? 'typical for this month' : '';
  return [`From ${money(d.price, d.currency)} one-way per traveler`, band, stops, d.airline ? `airline ${d.airline}` : '', checkedText(d)]
    .filter(Boolean)
    .join(' · ');
}

export default function FareCalendar({
  from,
  to,
  fromIata,
  toIata,
  roundTrip,
  depart,
  ret,
  onPick,
}: {
  from: string;
  to: string;
  fromIata?: string;
  toIata?: string;
  roundTrip: boolean;
  depart: string;
  ret: string;
  // Sets the date and runs the search.
  onPick: (leg: Leg, date: string) => void;
}) {
  const today = todayLocal();
  const thisMonth = today.slice(0, 7);
  const [open, setOpen] = useState(false);
  const [leg, setLeg] = useState<Leg>('out');
  const [month, setMonth] = useState(() => (depart && depart >= today ? depart.slice(0, 7) : thisMonth));
  const [data, setData] = useState<FareCalendarData | null>(null);
  const [loading, setLoading] = useState(false);

  const legFrom = leg === 'out' ? from : to;
  const legTo = leg === 'out' ? to : from;
  const legFromIata = leg === 'out' ? fromIata : toIata;
  const legToIata = leg === 'out' ? toIata : fromIata;
  const ready = Boolean(from.trim() && to.trim() && to.trim().toLowerCase() !== 'everywhere');
  const lastMonth = shiftMonth(thisMonth, 11);

  useEffect(() => {
    if (!roundTrip && leg === 'back') setLeg('out');
  }, [roundTrip, leg]);

  useEffect(() => {
    if (!open || !ready) return;
    const ctrl = new AbortController();
    const params = new URLSearchParams({ from: legFrom.trim(), to: legTo.trim(), month });
    if (legFromIata) params.set('fromIata', legFromIata);
    if (legToIata) params.set('toIata', legToIata);
    setLoading(true);
    fetch(`/api/fare-calendar?${params}`, { signal: ctrl.signal })
      .then((r) => r.json())
      .then((j: FareCalendarData) => setData(j))
      .catch((e) => {
        if ((e as Error).name !== 'AbortError') setData(null);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [open, ready, legFrom, legTo, legFromIata, legToIata, month]);

  const byDay = useMemo(() => {
    const m = new Map<string, FareCalendarDay>();
    for (const d of data?.month === month ? data.days : []) m.set(d.date, d);
    return m;
  }, [data, month]);

  if (!ready) return null;

  const selected = leg === 'out' ? depart : ret;
  const pickLeg = (l: Leg) => {
    setLeg(l);
    const anchor = l === 'out' ? depart : ret || depart;
    if (anchor && anchor >= today) setMonth(anchor.slice(0, 7));
  };

  return (
    <div className="fare-cal" data-testid="fare-calendar">
      <button
        type="button"
        className="fare-cal-toggle"
        aria-expanded={open}
        aria-controls="fare-cal-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <CalendarDays size={16} aria-hidden /> {open ? 'Hide price calendar' : 'Price calendar: cheapest days'}
      </button>
      {open && (
        <div className="fare-cal-panel" id="fare-cal-panel">
          {roundTrip && (
            <div className="fare-cal-legs" role="tablist" aria-label="Which flight">
              <button type="button" role="tab" aria-selected={leg === 'out'} onClick={() => pickLeg('out')}>
                Departure: {from}
              </button>
              <button type="button" role="tab" aria-selected={leg === 'back'} onClick={() => pickLeg('back')}>
                Return: {to}
              </button>
            </div>
          )}
          <div className="fare-cal-head">
            <button
              type="button"
              className="fare-cal-nav"
              aria-label="Previous month"
              disabled={month <= thisMonth}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <strong aria-live="polite">
              {monthName(month)} · {legFrom} → {legTo}
            </strong>
            <button
              type="button"
              className="fare-cal-nav"
              aria-label="Next month"
              disabled={month >= lastMonth}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <div className="fare-cal-grid" role="grid" aria-busy={loading} aria-label={`Cheapest cached fares, ${monthName(month)}`}>
            {WEEKDAYS.map((w) => (
              <span key={w} className="fare-cal-wd" role="columnheader">
                {w}
              </span>
            ))}
            {monthCells(month).map((date, i) => {
              if (!date) return <span key={`b${i}`} className="fare-cal-blank" />;
              const d = byDay.get(date);
              const past = date < today;
              const beforeOut = leg === 'back' && depart && date < depart;
              const disabled = past || Boolean(beforeOut);
              const cls = ['fare-cal-day', d?.band ? `band-${d.band}` : d ? 'band-none' : 'no-price', date === selected ? 'selected' : '']
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={date}
                  type="button"
                  role="gridcell"
                  className={cls}
                  disabled={disabled}
                  aria-selected={date === selected}
                  title={disabled ? undefined : d ? dayTitle(d) : 'No cached price for this day. Pick it to search live.'}
                  aria-label={`${date}${d ? `, ${dayTitle(d)}` : ', no cached price'}. Search this day.`}
                  onClick={() => onPick(leg, date)}
                >
                  <span className="fare-cal-num">{Number(date.slice(8))}</span>
                  <span className="fare-cal-price">{d && !disabled ? shortMoney(d.price, d.currency) : loading ? '…' : ''}</span>
                </button>
              );
            })}
          </div>
          <div className="fare-cal-legend" aria-hidden="true">
            <span><i className="band-low" /> Low</span>
            <span><i className="band-typical" /> Typical</span>
            <span><i className="band-high" /> High</span>
            <span><i className="no-price" /> No cached price</span>
          </div>
          <p className="fare-cal-note" role="status">
            {loading && !data ? 'Checking cached fares…' : data?.label || 'Cached fares are unavailable right now. You can still pick any day to search.'}
            {data?.available ? ' Colours compare days in this month only.' : ''}
          </p>
        </div>
      )}
    </div>
  );
}
