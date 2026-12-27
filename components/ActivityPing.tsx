'use client';
// Notes one thing the traveller looked at in this device's Recent activity
// (home section 3, Dec 26 2026). Nothing leaves the browser.
import { useEffect } from 'react';
import { recordActivity, type ActivityItem } from '../lib/activity';

export default function ActivityPing({ item }: { item: Omit<ActivityItem, 'at'> }) {
  const key = JSON.stringify(item);
  useEffect(() => {
    recordActivity(JSON.parse(key) as Omit<ActivityItem, 'at'>);
  }, [key]);
  return null;
}
