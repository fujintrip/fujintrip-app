// Group poll — /poll/<id> (Dec 6 weekly learning #1, Dec 9, 2026).
//
// The link the traveler shares with their group. Voting needs no
// account: one vote per device (a random token in the voter's
// browser — not verified identity, and the page says so). Results
// are the real counts; a poll with no votes says so.
import { notFound } from 'next/navigation';
import { getPollStore } from '../../../lib/pollStore';
import { publicPoll } from '../../../lib/poll';
import PollVoteClient from './PollVoteClient';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: { id: string } }) {
  const poll = await (await getPollStore()).get(params.id);
  if (!poll) return { title: 'Poll not found — FujinTrip' };
  return {
    title: `${poll.question} — FujinTrip group vote`,
    description: `Vote on this FujinTrip plan${poll.context ? ` (${poll.context})` : ''} — no account needed.`,
  };
}

export default async function PollPage({ params }: { params: { id: string } }) {
  const store = await getPollStore();
  const poll = await store.get(params.id);
  if (!poll) notFound();
  return <PollVoteClient initial={publicPoll(poll)} />;
}
