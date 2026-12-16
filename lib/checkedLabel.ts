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
