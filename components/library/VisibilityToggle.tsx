'use client';
// components/library/VisibilityToggle.tsx
// New file. Owner-only switch: Private (default) <-> Public with personal details hidden.
// Calls the existing PATCH /api/trips/[id] with { visibility }.

import { useState } from 'react';

type Visibility = 'private' | 'public';

export interface VisibilityToggleProps {
  tripId: string;
  initial: Visibility;
  /** Only finished plans can be public. Pass false to show the switch disabled with a hint. */
  finished: boolean;
  onChange?: (v: Visibility) => void;
}

export default function VisibilityToggle({ tripId, initial, finished, onChange }: VisibilityToggleProps) {
  const [visibility, setVisibility] = useState<Visibility>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function save(next: Visibility) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/trips/${encodeURIComponent(tripId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ visibility: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Could not save (${res.status})`);
      const saved: Visibility = data?.visibility === 'public' ? 'public' : 'private';
      setVisibility(saved);
      onChange?.(saved);
      if (next === 'public' && saved !== 'public') {
        setError('Only finished plans can be public. Pick every step and day first.');
      }
    } catch (e: any) {
      setError(e?.message || 'Could not save');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  const isPublic = visibility === 'public';

  return (
    <div role="group" aria-label="Who can see this plan" style={{ display: 'grid', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <strong>{isPublic ? 'Public' : 'Private'}</strong>
        <span style={{ opacity: 0.8 }}>
          {isPublic
            ? 'Shown in the trip library. Names, contact details, exact dates, addresses and booking numbers are hidden.'
            : 'Only you can see this plan.'}
        </span>
      </div>

      {!confirming && (
        <button
          type="button"
          disabled={busy || (!isPublic && !finished)}
          onClick={() => (isPublic ? save('private') : setConfirming(true))}
          aria-describedby={!isPublic && !finished ? `vis-hint-${tripId}` : undefined}
        >
          {busy ? 'Saving…' : isPublic ? 'Make private' : 'Share in the trip library'}
        </button>
      )}

      {!isPublic && !finished && (
        <small id={`vis-hint-${tripId}`}>Finish every step and day to share this plan.</small>
      )}

      {confirming && (
        <div role="alertdialog" aria-label="Share this plan" style={{ display: 'grid', gap: 8 }}>
          <span>
            Other travellers will see the places, days and prices. We hide names, emails, phone numbers,
            your home city, exact dates (shown as month and length), addresses, booking numbers and notes.
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" disabled={busy} onClick={() => save('public')}>
              {busy ? 'Saving…' : 'Share it'}
            </button>
            <button type="button" disabled={busy} onClick={() => setConfirming(false)}>
              Keep private
            </button>
          </div>
        </div>
      )}

      {error && <small role="alert" style={{ color: 'var(--danger, #b3261e)' }}>{error}</small>}
    </div>
  );
}
