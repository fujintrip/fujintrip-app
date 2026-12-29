// The Community page (social/community, Nov 15 2026) — the in-app
// home of travelers' posts. The feed is the existing ReelsFeed
// (same posts, same moderation, same empty state — nothing is seeded
// here, and nothing is pulled in from Instagram, Facebook or X: only
// content travelers post from Fujin itself).
//
// The composer opens with the traveler's own My Trips (localStorage,
// same as the homepage) so a post can be attached to a trip they
// actually took — the verification hook for the "Verified trip"
// badge. The note below stays with the feed in plain words for
// visitors (Dec 29, 2026: posts are in the database now; flagged posts
// still go to a person; the verified badge is still device-local until
// accounts land).
'use client';
import { useEffect, useState } from 'react';
import ReelsFeed from './ReelsFeed';
import ReelComposer, { type ComposerTrip } from './ReelComposer';

function readTrips(): ComposerTrip[] {
  try {
    const raw = localStorage.getItem('fujintrip-trips');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ComposerTrip[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function CommunityPage() {
  const [trips, setTrips] = useState<ComposerTrip[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerDest, setComposerDest] = useState('');

  useEffect(() => {
    setTrips(readTrips());
  }, []);

  const openComposer = (destination?: string) => {
    setComposerDest(destination ?? '');
    setComposerOpen(true);
    document.getElementById('reel-composer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        <button type="button" className="primary" onClick={() => openComposer()}>
          Share your experience
        </button>
        <a className="ghost" href="/reels" style={{ textDecoration: 'none', display: 'inline-block' }}>
          Travelers&apos; reels →
        </a>
      </div>
      {composerOpen && (
        <div className="panel" id="reel-composer" style={{ marginBottom: 16 }}>
          <ReelComposer trips={trips} prefillDestination={composerDest} onPosted={() => {}} onClose={() => setComposerOpen(false)} />
        </div>
      )}
      <div className="box" style={{ marginBottom: 16 }}>
        <p className="plan-muted" style={{ margin: 0 }}>
          Posts here are from travelers who posted on Fujin. Nothing is pulled in from Instagram, Facebook or X, and nothing is
          invented. Posts that look off go to a person for review before they show. A &ldquo;Verified trip&rdquo; badge means the post is
          linked to a booked trip in the poster&apos;s My Trips.
        </p>
      </div>
      <ReelsFeed onPost={() => openComposer()} />
    </div>
  );
}
