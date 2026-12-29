// Recent activity on this device (home section 3, owner spec Dec 26 2026).
//
// What it is: a short list of what the traveller did with Fujin on this
// browser (searched, viewed a plan, saved, opened a partner), kept in
// localStorage under 'fujintrip-activity'. Nothing is sent to a server.
// The home section shows it with a Clear control; clearing also forgets
// the last search, which drives "Still looking for".
//
// Honesty: a price is kept only with the label it had when seen
// ("estimate", "live, checked Dec 26") so the card never upgrades it.

export const ACTIVITY_KEY = 'fujintrip-activity';
export const LAST_SEARCH_KEY = 'fujintrip-last-search';
export const ACTIVITY_MAX = 12;
export const ACTIVITY_EVENT = 'fujintrip-activity-change';

export type ActivityKind = 'searched' | 'viewed' | 'saved' | 'clicked';

export type ActivityItem = {
  kind: ActivityKind;
  title: string;
  sub?: string;
  href: string;
  /** Opens a partner site: the card button reads "Book it now" or "Search deals". */
  partner?: string;
  bookable?: boolean;
  photo?: string;
  rating?: { score: number; reviews?: number; source: string };
  price?: { amount: number; label: string };
  at: string; // ISO time
};

export const ACTIVITY_VERBS: Record<ActivityKind, string> = {
  searched: 'Searched',
  viewed: 'Viewed',
  saved: 'Saved',
  clicked: 'Opened',
};

function isItem(v: unknown): v is ActivityItem {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.title === 'string' &&
    typeof r.href === 'string' &&
    typeof r.at === 'string' &&
    (r.kind === 'searched' || r.kind === 'viewed' || r.kind === 'saved' || r.kind === 'clicked') &&
    // Only our own pages or https partner links: nothing else is ever rendered as a link.
    (r.href.startsWith('/') || r.href.startsWith('https://')) &&
    // A search remembered before Dec 29 2026 could name no place at all
    // ("Taxis: Anywhere → Anywhere"): it is dropped, not shown.
    !(r.kind === 'searched' && /:\s*Anywhere(\s*→\s*Anywhere)?$/.test(r.title))
  );
}

export function parseActivity(raw: string | null): ActivityItem[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter(isItem).slice(0, ACTIVITY_MAX) : [];
  } catch {
    return [];
  }
}

/** Newest first; one entry per link (the latest wins). */
export function addActivity(list: ActivityItem[], item: ActivityItem): ActivityItem[] {
  return [item, ...list.filter((x) => x.href !== item.href)].slice(0, ACTIVITY_MAX);
}

export function loadActivity(): ActivityItem[] {
  try {
    return parseActivity(localStorage.getItem(ACTIVITY_KEY));
  } catch {
    return [];
  }
}

export function recordActivity(item: Omit<ActivityItem, 'at'> & { at?: string }): void {
  try {
    const next = addActivity(loadActivity(), { ...item, at: item.at ?? new Date().toISOString() });
    localStorage.setItem(ACTIVITY_KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(ACTIVITY_EVENT));
  } catch {
    // Private mode or storage full: activity is a nicety, never an error.
  }
}

export function clearActivity(): void {
  try {
    localStorage.removeItem(ACTIVITY_KEY);
    localStorage.removeItem(LAST_SEARCH_KEY);
    window.dispatchEvent(new Event(ACTIVITY_EVENT));
  } catch {
    // ignore
  }
}

export function activityWhen(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const mins = Math.round((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
