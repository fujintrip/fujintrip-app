'use client';
// Home section 2 (owner order, Dec 26 2026): the Fujin AI entry. A prompt
// box, example asks that fill it (nothing is sent, no AI spent until the
// traveller taps Plan), and the Plan button, which opens the planner and
// sends the request once (go=1). No mascot here: owner art lives in the bottom guide bands.
import { useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import s from './HomeSections.module.css';

export const AI_EXAMPLES = [
  '10 days in Japan in April, two adults, mid budget',
  'A week in Italy for a family of four in July',
  'Long weekend in Lisbon from New York, under $1,500 each',
  'Egypt and a Nile cruise, 9 nights, in March',
];

export default function AiPlanner() {
  const [q, setQ] = useState('');
  const box = useRef<HTMLTextAreaElement | null>(null);
  return (
    <section className={s.ai} aria-labelledby="ai-plan-h" data-testid="home-ai">
      <div className={s.aiHead}>
        <span className={s.kicker}>
          <Sparkles size={14} strokeWidth={1.75} aria-hidden /> Fujin AI
        </span>
        <h2 id="ai-plan-h">Plan the whole trip with Fujin AI</h2>
        <p>Say where, when and who. You get every day, flights, stays and getting around, with live prices where we have them and estimates labelled as estimates.</p>
      </div>
      <form action="/planner" method="get" className={s.aiForm} role="search" aria-label="Plan with Fujin AI">
        <textarea
          ref={box}
          name="q"
          required
          maxLength={300}
          rows={2}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && q.trim()) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder="Describe your trip: “10 days in Japan in April, two adults, mid budget”"
          aria-label="Describe your trip to Fujin AI"
        />
        {/* Tapping Plan is the send: the planner sends it once (go=1). The examples only fill the box. */}
        <input type="hidden" name="go" value="1" />
        <button type="submit" className={s.plan}>
          <Sparkles size={16} strokeWidth={1.75} aria-hidden /> Plan
        </button>
      </form>
      <div className={s.examples} role="group" aria-label="Examples">
        <span>Try:</span>
        {AI_EXAMPLES.map((x) => (
          <button
            key={x}
            type="button"
            className={s.example}
            onClick={() => {
              setQ(x);
              box.current?.focus();
            }}
          >
            {x}
          </button>
        ))}
      </div>
    </section>
  );
}
