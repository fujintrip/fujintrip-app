'use client';
// One dialog for the trip card and the full-screen map: the browser's own
// modal dialog (Esc closes, focus stays inside), with the page behind it
// held still.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import s from './Planner.module.css';

export function Dialog({ label, className, onClose, children }: { label: string; className?: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // Before paint, and before anything inside measures itself.
  useLayoutEffect(() => {
    const el = ref.current;
    const back = document.activeElement as HTMLElement | null;
    if (el && !el.open) el.showModal();
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = before;
      el?.close();
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`${s.dialog} ${className ?? ''}`}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        if (e.target === ref.current) close.current();
      }}
      onClick={(e) => e.target === ref.current && close.current()}
    >
      <div className={s.dialogIn}>
        <button type="button" className={s.dialogClose} onClick={() => close.current()} aria-label="Close">
          <X size={18} aria-hidden />
        </button>
        {children}
      </div>
    </dialog>
  );
}
