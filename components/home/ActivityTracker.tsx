'use client';
// Listens for clicks on partner buttons that carry data-activity and notes
// them in this device's Recent activity (Dec 26, 2026). The link itself is
// untouched: the browser opens it exactly as written.
import { useEffect } from 'react';
import { recordActivity, type ActivityItem } from '../../lib/activity';

export default function ActivityTracker() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-activity]');
      const raw = el?.getAttribute('data-activity');
      if (!raw) return;
      try {
        recordActivity(JSON.parse(raw) as Omit<ActivityItem, 'at'>);
      } catch {}
    };
    document.addEventListener('click', onClick, true);
    document.addEventListener('auxclick', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('auxclick', onClick, true);
    };
  }, []);
  return null;
}
