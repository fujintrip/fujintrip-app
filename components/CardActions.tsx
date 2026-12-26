'use client';
// CTA hierarchy on every card that sells something (owner, Dec 25 2026):
// the primary action is always Book wording ("Book", or "Book on {site}"
// when booking leaves Fujin). Saving is secondary: a heart icon button
// with the tooltip "Save", never a filled button and never in Book's
// place. A fare or estimate with no booking link says so plainly and
// has no Book button at all.
import { useState } from 'react';
import { Heart } from 'lucide-react';

export const PRICE_ONLY_LABEL = 'Price only — no booking link';
export const ESTIMATE_ONLY_LABEL = 'Planning estimate — no booking link';

/** "Book on Iberia" when the booking happens on another site; "Book" on Fujin. */
export function bookLabel(provider?: string | null): string {
  const p = (provider ?? '').trim();
  return p ? `Book on ${p}` : 'Book';
}

export function SaveIconButton({
  onSave,
  saved: savedProp,
  label = 'Save',
}: {
  onSave: () => void;
  /** Controlled saved state; left out, the button remembers its own click. */
  saved?: boolean;
  /** Screen-reader name, e.g. "Save this fare". The tooltip is always "Save". */
  label?: string;
}) {
  const [own, setOwn] = useState(false);
  const saved = savedProp ?? own;
  return (
    <button
      type="button"
      className="save-icon-btn"
      data-cta="save"
      title={saved ? 'Saved' : 'Save'}
      aria-label={saved ? 'Saved' : label}
      aria-pressed={saved}
      disabled={saved}
      onClick={() => {
        onSave();
        setOwn(true);
      }}
    >
      <Heart size={18} aria-hidden fill={saved ? 'currentColor' : 'none'} />
      {saved && <small>Saved</small>}
    </button>
  );
}

export function PriceOnly({ estimate = false }: { estimate?: boolean }) {
  return (
    <span className="price-only" data-price-only="true">
      {estimate ? ESTIMATE_ONLY_LABEL : PRICE_ONLY_LABEL}
    </span>
  );
}
