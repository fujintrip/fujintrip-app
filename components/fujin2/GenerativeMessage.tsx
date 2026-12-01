'use client';
// One AI message — Fujin AI 2.0 (Dec 1, 2026). Text + tips, rendered
// from the same small safe markdown renderer the old chat used (bold /
// italic / bullets / headings, React-escaped, no HTML parsing).
// Generative components (fare card, ranked options, comparison table)
// render BELOW the text in the canvas, never inside prose — and never
// from a partial stream: components appear only when the `done` result
// arrives with a validated priceAnchor.
import type { ReactNode } from 'react';

function inlineMd(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={`${keyPrefix}-${i}`}>{p.slice(2, -2)}</strong>;
    if (p.startsWith('*') && p.endsWith('*') && p.length > 2) return <em key={`${keyPrefix}-${i}`}>{p.slice(1, -1)}</em>;
    return <span key={`${keyPrefix}-${i}`}>{p}</span>;
  });
}

export function formatReply(text: string): ReactNode {
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  let bullets: string[] = [];
  const flushBullets = () => {
    if (!bullets.length) return;
    const items = bullets;
    bullets = [];
    out.push(
      <ul key={`ul-${out.length}`} style={{ margin: '6px 0', paddingLeft: 18 }}>
        {items.map((b, i) => (
          <li key={i}>{inlineMd(b, `b${out.length}-${i}`)}</li>
        ))}
      </ul>
    );
  };
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushBullets();
      return;
    }
    const bullet = trimmed.match(/^[-*•]\s+(.*)$/);
    if (bullet) {
      bullets.push(bullet[1]);
      return;
    }
    const heading = trimmed.match(/^#{1,3}\s+(.*)$/);
    if (heading) {
      flushBullets();
      out.push(
        <p key={i} style={{ margin: '8px 0 4px', fontWeight: 700 }}>
          {inlineMd(heading[1], `h${i}`)}
        </p>
      );
      return;
    }
    flushBullets();
    out.push(
      <p key={i} style={{ margin: '4px 0' }}>
        {inlineMd(trimmed, `p${i}`)}
      </p>
    );
  });
  flushBullets();
  return <>{out}</>;
}

export default function GenerativeMessage({
  text,
  tips,
  streaming,
}: {
  text: string;
  tips?: string[];
  streaming?: boolean;
}) {
  return (
    <div className="msg">
      <div className={`bubble ai${streaming ? ' f2-bubble-streaming' : ''}`}>{formatReply(text)}</div>
      {tips && tips.length > 0 && (
        <div className="f2-msg-tips">
          {tips.map((t, j) => (
            <p key={j}>{t}</p>
          ))}
        </div>
      )}
    </div>
  );
}
