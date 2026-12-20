// Group poll, client side — /poll/<id>. Vote without an account,
// see the real counts, change your vote if you like. One vote per
// device: the voter token is a random id in this browser, not a
// verified identity — the copy says so plainly.
'use client';
import { AccountButton } from '../../../components/AccountGate';
import { useEffect, useState } from 'react';
import type { PublicPoll } from '../../../lib/poll';

const TOKEN_KEY = 'fujintrip-voter-token';
const MY_VOTES_KEY = 'fujintrip-poll-votes';

function voterToken(): string {
  try {
    let token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      token = Math.random().toString(36).slice(2) + Date.now().toString(36);
      localStorage.setItem(TOKEN_KEY, token);
    }
    return token;
  } catch {
    return 'ephemeral-' + Math.random().toString(36).slice(2);
  }
}

function myVote(pollId: string): number | null {
  try {
    const map = JSON.parse(localStorage.getItem(MY_VOTES_KEY) ?? '{}') as Record<string, number>;
    return typeof map[pollId] === 'number' ? map[pollId] : null;
  } catch {
    return null;
  }
}

function rememberVote(pollId: string, optionIndex: number) {
  try {
    const map = JSON.parse(localStorage.getItem(MY_VOTES_KEY) ?? '{}') as Record<string, number>;
    map[pollId] = optionIndex;
    localStorage.setItem(MY_VOTES_KEY, JSON.stringify(map));
  } catch {}
}

export default function PollVoteClient({ initial }: { initial: PublicPoll }) {
  const [poll, setPoll] = useState<PublicPoll>(initial);
  const [mine, setMine] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setMine(myVote(initial.id));
    // Fresh counts on open — the server render may be a moment old.
    fetch(`/api/polls?id=${encodeURIComponent(initial.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.poll) setPoll(j.poll as PublicPoll);
      })
      .catch(() => {});
  }, [initial.id]);

  const vote = async (optionIndex: number) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/polls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'vote', id: poll.id, optionIndex, voterToken: voterToken() }),
      });
      const j = await res.json().catch(() => null);
      if (!res.ok || !j?.poll) {
        setError(j?.message ?? 'That vote did not go through — try again.');
        return;
      }
      setPoll(j.poll as PublicPoll);
      setMine(optionIndex);
      rememberVote(poll.id, optionIndex);
    } catch {
      setError('That vote did not go through — check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="wrap" style={{ paddingTop: 24, paddingBottom: 48, maxWidth: 640 }}>
      <header style={{ marginBottom: 16 }}>
        <span style={{ float: 'right' }}>
          <AccountButton />
        </span>
        <div className="logo">
          Fujin<span>Trip</span>
        </div>
        <p className="plan-muted">A group vote on a trip plan — no account needed.</p>
      </header>
      <h1 style={{ fontSize: 26 }}>{poll.question}</h1>
      {poll.context && <p className="plan-muted">{poll.context}</p>}

      <div className="f2-poll-options" role="group" aria-label="Vote options">
        {poll.options.map((option, i) => {
          const count = poll.counts[i] ?? 0;
          const pct = poll.totalVotes > 0 ? Math.round((count / poll.totalVotes) * 100) : 0;
          const isMine = mine === i;
          const isLeader = poll.leader === i;
          return (
            <button
              key={option.label}
              type="button"
              className={`f2-poll-option${isMine ? ' chosen' : ''}`}
              aria-pressed={isMine}
              disabled={busy}
              onClick={() => vote(i)}
            >
              <span className="f2-poll-option-main">
                <span className="f2-poll-option-label">
                  {option.label}
                  {isLeader && poll.totalVotes > 0 ? ' · leading' : ''}
                  {isMine ? ' · your vote' : ''}
                </span>
                {option.detail && <span className="f2-poll-option-detail">{option.detail}</span>}
              </span>
              <span className="f2-poll-option-count">
                {poll.totalVotes > 0 ? `${count} vote${count === 1 ? '' : 's'} · ${pct}%` : 'No votes yet'}
              </span>
              {poll.totalVotes > 0 && (
                <span className="f2-poll-bar" aria-hidden="true">
                  <span className="f2-poll-bar-fill" style={{ width: `${pct}%` }} />
                </span>
              )}
            </button>
          );
        })}
      </div>

      <p className="plan-muted" role="status">
        {poll.totalVotes === 0
          ? 'No votes yet — yours would be the first.'
          : `${poll.totalVotes} vote${poll.totalVotes === 1 ? '' : 's'} so far.`}{' '}
        One vote per device; tap another option to change yours.
      </p>
      {error && (
        <p className="f2-poll-error" role="alert">
          {error}
        </p>
      )}
      <p style={{ marginTop: 20 }}>
        <a className="hero-cta" href="/">
          Plan your own trip with Fujin AI
        </a>
      </p>
    </div>
  );
}
