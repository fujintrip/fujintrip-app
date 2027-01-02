'use client';
// "What's included" on a compact card (P2, Jan 2 2027, owner compact
// cards spec): the card shows the essentials; the inclusion list
// stays folded until the traveller asks for it. One button with
// aria-expanded and aria-controls; Escape folds it back. The list is
// not in the page until it is opened, so a collapsed card never shows
// it. No animation, so reduced-motion settings have nothing to stop.
import { useId, useRef, useState } from 'react';

export default function IncludedToggle({ items, label = 'What\u2019s included' }: { items: string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const btn = useRef<HTMLButtonElement>(null);
  const list = items.filter(Boolean);
  if (list.length === 0) return null;
  return (
    <div
      className="included"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          setOpen(false);
          btn.current?.focus();
        }
      }}
    >
      <button ref={btn} type="button" className="linklike included-toggle" aria-expanded={open} aria-controls={`${id}-list`} onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      <div id={`${id}-list`} hidden={!open}>
        {open && (
          <ul className="included-list">
            {list.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
