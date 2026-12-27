'use client';
// The owner's controls on their trip page (private by default, Dec 27,
// 2026): the visibility switch (VisibilityToggle → PATCH /api/trips/:id
// { visibility }) and Delete. A plan is private until its owner shares
// it; only a finished plan can be shared.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import VisibilityToggle from './VisibilityToggle';
import s from './Library.module.css';

export default function OwnerActions({ id, visibility, complete }: { id: string; visibility: 'private' | 'public'; ownerPrivate?: boolean; complete: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async () => {
    if (!window.confirm('Delete this trip? Its public page and reviews go too.')) return;
    setBusy(true);
    const r = await fetch(`/api/trips/${id}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError('That did not work. Try again.');
    router.push('/trips?tab=mine');
  };
  return (
    <div className={s.box} data-owner-actions>
      <h3>Who can see this plan</h3>
      <div className="fj-visibility">
        <VisibilityToggle tripId={id} initial={visibility} finished={complete} onChange={() => router.refresh()} />
      </div>
      <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0 0' }}>
        <button type="button" className={s.ghost} disabled={busy} onClick={remove}>
          Delete trip
        </button>
      </p>
      {error && <p className={s.muted}>{error}</p>}
    </div>
  );
}
