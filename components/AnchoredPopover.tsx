'use client';

// A dropdown panel drawn in a fixed layer on <body> and placed against
// its field (see lib/popoverPlace.ts). No hero, card or overflow:hidden
// ancestor can clip it; it follows the field on scroll and resize.
// Used by the city autocomplete (PlaceField) and the flight fare
// calendar (FareCalendar).

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { placePopover, scrollToFit, type Placement } from '../lib/popoverPlace';

export default function AnchoredPopover({
  anchorRef,
  id,
  className,
  width,
  minWidth,
  children,
  onPointerDownOutside,
  role,
  ariaLabel,
  fitOnOpen = false,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  id?: string;
  className: string;
  width: number;
  minWidth?: number;
  children: ReactNode;
  onPointerDownOutside?: () => void;
  role?: string;
  ariaLabel?: string;
  // Scroll the page on open so the whole panel fits below its field.
  fitOnOpen?: boolean;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Placement | null>(null);

  useLayoutEffect(() => {
    const update = () => {
      const a = anchorRef.current;
      if (!a) return;
      const r = a.getBoundingClientRect();
      const h = panel.current ? panel.current.scrollHeight : 300;
      setPlace(placePopover(r, { width, height: h, minWidth }, { width: window.innerWidth, height: window.innerHeight }));
    };
    update();
    // Opening: if the panel would not fit below its field, scroll the
    // page (once) so it does, rather than covering the fields above.
    if (fitOnOpen && panel.current && anchorRef.current) {
      const r = anchorRef.current.getBoundingClientRect();
      const room = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      const by = scrollToFit(r, panel.current.scrollHeight, window.innerHeight, room);
      if (by > 0) {
        window.scrollBy({ top: by, behavior: 'auto' });
        update();
      }
    }
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (ro && panel.current) ro.observe(panel.current);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchorRef, width, minWidth]);

  useLayoutEffect(() => {
    if (!onPointerDownOutside) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (panel.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onPointerDownOutside();
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [onPointerDownOutside, anchorRef]);

  if (typeof document === 'undefined') return null;
  const style: CSSProperties = place
    ? { position: 'fixed', top: place.top, left: place.left, width: place.width, maxHeight: place.maxHeight, zIndex: 1000 }
    : { position: 'fixed', top: -9999, left: 0, width, visibility: 'hidden', zIndex: 1000 };
  return createPortal(
    <div ref={panel} id={id} className={`${className} popover-layer`} style={style} data-placement={place?.above ? 'above' : 'below'} role={role} aria-label={ariaLabel}>
      {children}
    </div>,
    document.body,
  );
}
