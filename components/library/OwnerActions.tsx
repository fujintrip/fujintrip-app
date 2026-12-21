'use client';
// The owner's controls on their trip page (hybrid sharing, Dec 20, 2026):
// make it private, share it anonymously, or delete it, at any time.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import s from './Library.module.css';

export default function OwnerActions({ id, visibility, ownerPrivate, complete }: { id: string; visibility: 'private' | 'public'; ownerPrivate: boolean; complete: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const share = async (to: 'private' | 'public') => {
    setBusy(true);
    setError('');
    const r = await fetch(`/api/trips/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ share: to }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setError('That did not work. Try again.');
    router.refresh();
  };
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
      <h3>Sharing</h3>
      <p className={s.muted} style={{ margin: '0 0 10px' }}>
        {visibility === 'public'
          ? 'Shared anonymously in the trip library: no name, contact details or home city.'
          : ownerPrivate
            ? 'Private: only you can see it.'
            : complete
              ? 'Private for now.'
              : 'Private while you build. It is shared anonymously once every day is planned, unless you keep it private.'}
      </p>
      <p style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: 0 }}>
        {visibility === 'public' || !ownerPrivate ? (
          <button type="button" className={s.ghost} disabled={busy} onClick={() => share('private')}>
            {visibility === 'public' ? 'Make private' : 'Keep private'}
          </button>
        ) : (
          <button type="button" className={s.ghost} disabled={busy} onClick={() => share('public')}>
            {complete ? 'Share anonymously' : 'Share anonymously when finished'}
          </button>
        )}
        <button type="button" className={s.ghost} disabled={busy} onClick={remove}>
          Delete trip
        </button>
      </p>
      {error && <p className={s.muted}>{error}</p>}
    </div>
  );
}
