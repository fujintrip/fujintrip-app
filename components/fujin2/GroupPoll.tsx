'use client';
// Ask your group — group vote cheap slice (Dec 9, 2026; Dec 6
// learning #1). On the stay card: one tap creates a poll from the
// plan's own tier stay legs, a shareable /poll/<id> link goes to
// the group, votes come back here as real counts. No account for
// voters; one vote per device. A poll with no votes says so.
//
// The poll id is remembered in this browser (keyed by destination +
// city) so returning to the plan shows the results. If the stored
// poll is gone server-side (file-store redeploy), the card says so
// and offers a fresh poll — never invented counts.
import { useCallback, useEffect, useState } from 'react';
import { stayPollInput, type PublicPoll } from '../../lib/poll';

function storageKey(destination: string, city: string): string {
  return `fujintrip-poll:${destination}:${city}`;
}

export default function GroupPoll({
  city,
  destination,
  tiers,
}: {
  city: string;
  destination: string;
  tiers: Array<{ name: string; hotel: number }>;
}) {
  const [poll, setPoll] = useState<PublicPoll | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [gone, setGone] = useState(false);

  const load = useCallback(
    async (id: string) => {
      try {
        const res = await fetch(`/api/polls?id=${encodeURIComponent(id)}`);
        const j = await res.json().catch(() => null);
        if (res.ok && j?.poll) {
          setPoll(j.poll as PublicPoll);
          setGone(false);
        } else if (res.status === 404) {
          setGone(true);
          setPoll(null);
        }
      } catch {
        // Offline / transient — keep whatever we already show.
      }
    },
    []
  );

  useEffect(() => {
    try {
      const id = localStorage.getItem(storageKey(destination, city));
      if (id) load(id);
    } catch {}
  }, [destination, city, load]);

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    setGone(false);
    try {
      const input = stayPollInput({ city, destination, tiers });
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', ...input }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.poll) {
        setError(j?.message ?? 'The poll could not be created — try again.');
        return;
      }
      setPoll(j.poll as PublicPoll);
      try {
        localStorage.setItem(storageKey(destination, city), (j.poll as PublicPoll).id);
      } catch {}
    } catch {
      setError('The poll could not be created — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const shareUrl = poll ? `${typeof window !== 'undefined' ? window.location.origin : ''}/poll/${poll.id}` : '';

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  if (!poll) {
    return (
      <div className="f2-group-poll">
        <button type="button" className="ghost f2-poll-create" onClick={create} disabled={busy}>
          {busy ? 'Creating poll…' : `Ask your group about the stay in ${city}`}
        </button>
        <p className="f2-poll-hint">
          {gone
            ? 'The earlier poll link no longer exists on the server — create a fresh one to share again.'
            : 'Creates a shareable vote link — your group picks the stay level, no account needed.'}
        </p>
        {error && (
          <p className="f2-poll-error" role="alert">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="f2-group-poll">
      <h5>Group vote — {poll.question}</h5>
      {poll.totalVotes === 0 ? (
        <p className="f2-poll-hint">No votes yet — share the link and your group can vote without an account.</p>
      ) : (
        <ul className="f2-poll-results">
          {poll.options.map((option, i) => {
            const count = poll.counts[i] ?? 0;
            const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
            return (
              <li key={option.label} className={poll.leader === i ? 'leading' : undefined}>
                <span>
                  {option.label}
                  {poll.leader === i ? ' · leading' : ''}
                </span>
                <span>
                  {count} vote{count === 1 ? '' : 's'} · {pct}%
                </span>
                <span className="f2-poll-bar" aria-hidden="true">
                  <span className="f2-poll-bar-fill" style={{ width: `${pct}%` }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className="f2-poll-share">
        <a href={shareUrl} target="_blank" rel="noreferrer">
          {shareUrl.replace(/^https?:\/\//, '')}
        </a>{' '}
        <button type="button" className="ghost f2-poll-copy" onClick={copyLink}>
          {copied ? 'Copied ✓' : 'Copy link'}
        </button>{' '}
        <button type="button" className="ghost f2-poll-refresh" onClick={() => load(poll.id)}>
          Refresh results
        </button>
      </p>
      <p className="f2-poll-hint">
        {poll.totalVotes} vote{poll.totalVotes === 1 ? '' : 's'} so far · one vote per device.
      </p>
      {error && (
        <p className="f2-poll-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
