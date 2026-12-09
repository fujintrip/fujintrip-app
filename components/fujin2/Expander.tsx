'use client';
// Progressive-reveal expander — chat column rebuild (Dec 9, 2026).
// The split screen stacked everything open at once; the single
// column reveals one thing at a time. Day-by-day, comparison, deal
// check and Q&A sit behind these, collapsed by default, expand on
// tap. Nothing giant is ever stacked open.
import { useState, type ReactNode } from 'react';

export default function Expander({
  title,
  subtitle,
  defaultOpen = false,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="f2-expander">
      <button type="button" className="f2-expander-head" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="f2-expander-title">{title}</span>
        {subtitle ? <span className="f2-expander-sub">{subtitle}</span> : null}
        <span className="f2-expander-chevron" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && <div className="f2-expander-body">{children}</div>}
    </section>
  );
}
