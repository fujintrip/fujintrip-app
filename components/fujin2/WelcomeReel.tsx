// S0 welcome reel — Layla Phase 1 (Dec 1, 2026). The first traveler
// video in the public feed, played in place in the welcome canvas.
// Video only: when the pool has no video reel, this renders nothing —
// never a stock clip, never a photo dressed up as a video. (The plan
// header already shows one video per destination through ReelsStrip,
// which renders the same video-capable ReelCard.)
'use client';
import { useEffect, useState } from 'react';
import ReelCard, { type PublicReelPost } from '../ReelCard';
import { firstVideoPost } from '../../lib/reels';

export default function WelcomeReel() {
  const [post, setPost] = useState<PublicReelPost | null>(null);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/reels?view=feed&limit=20');
        const json = (await res.json().catch(() => ({}))) as { posts?: unknown };
        const posts = Array.isArray(json.posts) ? (json.posts as PublicReelPost[]) : [];
        if (!cancelled) setPost(firstVideoPost(posts));
      } catch {
        if (!cancelled) setPost(null);
      }
      if (!cancelled) setTried(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  if (!tried || !post) return null;
  return (
    <div className="f2-welcome-reel">
      <h3>Travelers’ reels</h3>
      <ReelCard post={post} compact onRemoved={() => setPost(null)} />
    </div>
  );
}
