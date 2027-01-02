// Compact cards (P2, Jan 2 2027, owner compact-cards spec): what a
// package, hotel or activity card shows folded, and what sits behind
// "What's included". Only fields the source already gives are used;
// an item with no data is left out, never filled in. Prices and their
// labels are untouched: they stay on the card exactly as before.
import type { Package } from './packages';

export function packageIncluded(pkg: Pick<Package, 'includes' | 'nights' | 'experiences' | 'stops'>): string[] {
  const out: string[] = [];
  if (pkg.includes.flight > 0) out.push('Flights');
  if (pkg.includes.hotel > 0) out.push(`Hotel, ${pkg.nights} night${pkg.nights === 1 ? '' : 's'}`);
  if (pkg.includes.car > 0) out.push('Car rental');
  if (pkg.experiences > 0) out.push(`${pkg.experiences} experience${pkg.experiences === 1 ? '' : 's'}`);
  if (pkg.stops.length > 1) out.push(`Route: ${pkg.stops.join(' → ')}`);
  return out;
}

export function hotelIncluded(h: { roomName?: string; boardName?: string }, rooms: number): string[] {
  return [h.roomName ?? '', h.boardName ?? '', `${rooms} room${rooms > 1 ? 's' : ''}`].filter(Boolean);
}

export function activityIncluded(a: { modalityName?: string; summary?: string }): string[] {
  return [a.modalityName ?? '', a.summary ?? ''].filter(Boolean);
}

// One highlight line: the first sentence, cut at a word under 90
// characters. Empty when there is no text.
export function highlightLine(text?: string | null, max = 90): string {
  const t = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const first = t.split(/(?<=[.!?])\s/)[0];
  if (first.length <= max) return first;
  const cut = first.slice(0, max);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : max).replace(/[,;:]$/, '')}…`;
}
