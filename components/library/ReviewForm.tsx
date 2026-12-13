'use client';
// Post-trip review (Dec 12, 2026): how did the plan go in real life?
import { useState } from 'react';
import s from './Library.module.css';

export default function ReviewForm({ tripId, isPublic }: { tripId: string; isPublic: boolean }) {
  const [overall, setOverall] = useState(0);
  const [asPlanned, setAsPlanned] = useState(0);
  const [budget, setBudget] = useState<'under' | 'on' | 'over' | ''>('');
  const [spend, setSpend] = useState('');
  const [highlight, setHighlight] = useState('');
  const [change, setChange] = useState('');
  const [name, setName] = useState('');
  const [publish, setPublish] = useState(true);
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  const [published, setPublished] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    setError('');
    const res = await fetch(`/api/trips/${tripId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        overall,
        asPlanned,
        budget,
        actualSpendUsd: spend ? Number(spend) : null,
        highlight,
        change,
        authorName: name,
        publish,
      }),
    }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) as { ok?: boolean; error?: string; published?: boolean };
    if (!res || !res.ok || !j.ok) {
      setError(j?.error ?? 'Sending failed — please try again.');
      setState('idle');
      return;
    }
    setPublished(Boolean(j.published));
    setState('done');
  }

  if (state === 'done') {
    return (
      <div className={s.ok}>
        Thank you! {published ? 'Your review is live on this trip — the next traveler starts from what you learned.' : 'Your review is saved privately.'}
      </div>
    );
  }

  const Rate = ({ value, set, label }: { value: number; set: (n: number) => void; label: string }) => (
    <div className={s.rate} role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} className={value >= n ? s.on : ''} onClick={() => set(n)}>
          {n}
        </button>
      ))}
    </div>
  );

  return (
    <form className={s.form} onSubmit={submit}>
      <label>
        Overall, how was the trip?
        <Rate value={overall} set={setOverall} label="Overall rating" />
      </label>
      <label>
        How closely did you follow the plan? <small className={s.muted}>1 = barely, 5 = almost exactly</small>
        <Rate value={asPlanned} set={setAsPlanned} label="Went as planned" />
      </label>
      <label>
        Budget compared with the plan
        <div className={s.seg}>
          {(
            [
              ['under', 'Spent less'],
              ['on', 'About right'],
              ['over', 'Spent more'],
            ] as const
          ).map(([v, t]) => (
            <button key={v} type="button" className={budget === v ? s.on : ''} onClick={() => setBudget(v)}>
              {t}
            </button>
          ))}
        </div>
      </label>
      <label>
        What you actually spent, whole group, USD <small className={s.muted}>(optional)</small>
        <input type="number" min={0} inputMode="numeric" value={spend} onChange={(e) => setSpend(e.target.value)} />
      </label>
      <label>
        Best part — what should the next traveler not miss?
        <textarea value={highlight} onChange={(e) => setHighlight(e.target.value)} maxLength={1500} />
      </label>
      <label>
        What would you change or skip?
        <textarea value={change} onChange={(e) => setChange(e.target.value)} maxLength={1500} />
      </label>
      <label>
        Display name <small className={s.muted}>(optional)</small>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Sam from Toronto" />
      </label>
      <label className={s.check}>
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
        {isPublic ? 'Publish my review on this trip' : 'Publish my review (shows once the trip is shared to the library)'}
      </label>
      {error && <p className={s.err}>{error}</p>}
      <button className={s.cta} disabled={state === 'sending' || !overall || !asPlanned || !budget}>
        {state === 'sending' ? 'Sending…' : 'Send review'}
      </button>
      <p className={s.muted}>No links, emails or phone numbers please. Reviews can be removed if they break the rules.</p>
    </form>
  );
}
