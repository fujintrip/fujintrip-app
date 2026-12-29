'use client';
// Quick answers for the one detail Fujin AI asked for: month chips and
// exact dates, travelers, each child's age, the start city, and (Dec 29,
// 2026) budget, pace and interests as taps.
import { useState } from 'react';
import type { Ask } from '../../lib/plannerAgent';
import s from './Planner.module.css';
import { datePickerProps } from '../../lib/datePicker';
import { BUDGETS, INTERESTS, PACES, budgetAmountAnswer, interestsAnswer } from '../../lib/quickAnswers';

function months(now = new Date()): string[] {
  return [1, 2, 3, 4].map((n) => new Date(now.getFullYear(), now.getMonth() + n, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));
}
const nice = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <span className={s.stepper} role="group" aria-label={label}>
      <span>{label}</span>
      <button type="button" aria-label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
        −
      </button>
      <b aria-live="polite">{value}</b>
      <button type="button" aria-label={`More ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  );
}

export function QuickAnswers({ ask, adults, children, busy, onAnswer }: { ask: Ask; adults: number; children: number; busy: boolean; onAnswer: (text: string) => void }) {
  const [a, setA] = useState(adults);
  const [c, setC] = useState(children);
  const [ages, setAges] = useState<string[]>(() => Array.from({ length: children }, () => ''));
  const [from, setFrom] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [amount, setAmount] = useState('');
  const [likes, setLikes] = useState<string[]>([]);
  const today = new Date().toISOString().slice(0, 10);

  if (ask === 'budget') {
    const said = budgetAmountAnswer(amount);
    return (
      <div className={s.quick} role="group" aria-label="What budget?">
        {BUDGETS.map(([label, text]) => (
          <button key={label} type="button" className={s.chipSm} disabled={busy} onClick={() => onAnswer(text)}>
            {label}
          </button>
        ))}
        <details className={s.quickMore}>
          <summary className={s.chipSm}>An amount</summary>
          <span className={s.quickForm}>
            <input className={s.quickInput} inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Total in USD" aria-label="Total budget in US dollars" maxLength={10} />
            <button type="button" className={s.smallBtn} disabled={busy || !said} onClick={() => said && onAnswer(said)}>
              Use this
            </button>
          </span>
        </details>
      </div>
    );
  }
  if (ask === 'pace') {
    return (
      <div className={s.quick} role="group" aria-label="What pace?">
        {PACES.map(([label, text]) => (
          <button key={label} type="button" className={s.chipSm} disabled={busy} onClick={() => onAnswer(text)}>
            {label}
          </button>
        ))}
      </div>
    );
  }
  if (ask === 'interests') {
    return (
      <div className={s.quick} role="group" aria-label="What do you enjoy?">
        {INTERESTS.map((x) => (
          <button key={x} type="button" className={s.chipSm} aria-pressed={likes.includes(x)} disabled={busy} onClick={() => setLikes(likes.includes(x) ? likes.filter((y) => y !== x) : [...likes, x])}>
            {likes.includes(x) ? `✓ ${x}` : x}
          </button>
        ))}
        <button type="button" className={s.smallBtn} disabled={busy || !likes.length} onClick={() => onAnswer(interestsAnswer(likes))}>
          Done
        </button>
      </div>
    );
  }

  if (ask === 'dates') {
    return (
      <div className={s.quick} role="group" aria-label="When are you going?">
        {months().map((m) => (
          <button key={m} type="button" className={s.chipSm} disabled={busy} onClick={() => onAnswer(`My dates: flexible, in ${m}`)}>
            {m.split(' ')[0]}
          </button>
        ))}
        <details className={s.quickMore}>
          <summary className={s.chipSm}>Exact dates</summary>
          <span className={s.quickForm}>
            <label>
              Leave <input type="date" {...datePickerProps()} aria-label="Leave date" min={today} value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label>
              Return <input type="date" {...datePickerProps()} aria-label="Return date" min={start || today} value={end} onChange={(e) => setEnd(e.target.value)} />
            </label>
            <button type="button" className={s.smallBtn} disabled={busy || !start || !end || end < start} onClick={() => onAnswer(`My dates: ${nice(start)} to ${nice(end)}`)}>
              Use these
            </button>
          </span>
        </details>
      </div>
    );
  }
  if (ask === 'travelers') {
    return (
      <div className={s.quick} role="group" aria-label="Who is going?">
        <Stepper label="Adults" value={a} min={1} max={9} onChange={setA} />
        <Stepper label="Kids" value={c} min={0} max={8} onChange={setC} />
        <button type="button" className={s.smallBtn} disabled={busy} onClick={() => onAnswer(`Travelers: ${a} adult${a === 1 ? '' : 's'}${c ? ` and ${c} kid${c === 1 ? '' : 's'}` : ', no kids'}`)}>
          Done
        </button>
      </div>
    );
  }
  if (ask === 'child_ages') {
    const n = Math.max(1, children);
    const filled = Array.from({ length: n }, (_, i) => ages[i] ?? '');
    return (
      <div className={s.quick} role="group" aria-label="How old are the kids?">
        {filled.map((v, i) => (
          <label key={i} className={s.ageBox}>{`Kid ${i + 1}`}
            <select value={v} onChange={(e) => setAges(filled.map((x, k) => (k === i ? e.target.value : x)))}>
              <option value="">Age</option>
              {Array.from({ length: 18 }, (_, y) => (
                <option key={y} value={y}>
                  {y === 0 ? 'Under 1' : y}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="button" className={s.smallBtn} disabled={busy || filled.some((v) => v === '')} onClick={() => onAnswer(`Kids' ages: ${filled.join(', ')}`)}>
          Done
        </button>
      </div>
    );
  }
  return (
    <form
      className={s.quick}
      aria-label="Where do you start from?"
      onSubmit={(e) => {
        e.preventDefault();
        if (from.trim() && !busy) onAnswer(`Flying from: ${from.trim().slice(0, 60)}`);
      }}
    >
      <input className={s.quickInput} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Your start city" aria-label="Your start city" maxLength={60} />
      <button type="submit" className={s.smallBtn} disabled={busy || !from.trim()}>
        Set
      </button>
    </form>
  );
}
