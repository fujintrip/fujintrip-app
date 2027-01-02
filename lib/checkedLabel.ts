// "checked 14:05" / "checked Dec 14" — when a price, rating or tip was
// fetched. Never invented: no timestamp → empty string.
export function checkedLabel(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? `checked ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
    : `checked ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

/**
 * "checked today 9:05 AM" / "checked Dec 27, 3:00 PM": a price's check
 * time with its date and clock time (P0, Jan 2 2027), so a cached fare
 * always says exactly when it was true. No timestamp → empty string.
 */
export function checkedAtLabel(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `checked today ${time}`;
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return `checked ${date}, ${time}`;
}
