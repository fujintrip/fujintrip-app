'use client';
// A sideways card rail with previous / next buttons (Expedia-style
// carousel). Scrolls by one screen of cards; on a phone it is a swipe row.
import { useRef, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import s from './Home.module.css';

export default function Rail({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const go = (dir: 1 | -1) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth * 0.9, behavior: 'smooth' });
  return (
    <div className={s.railWrap}>
      <div className={s.rail} ref={ref} role="list" aria-label={label} data-scroll>
        {children}
      </div>
      <button type="button" className={`${s.railBtn} ${s.railPrev}`} onClick={() => go(-1)} aria-label={`Previous ${label.toLowerCase()}`}>
        <ChevronLeft size={20} aria-hidden />
      </button>
      <button type="button" className={`${s.railBtn} ${s.railNext}`} onClick={() => go(1)} aria-label={`More ${label.toLowerCase()}`}>
        <ChevronRight size={20} aria-hidden />
      </button>
    </div>
  );
}
