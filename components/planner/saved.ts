// "Save for later" hearts, kept in this browser only. Names, not photos or
// ratings: those belong to their sources and are fetched fresh.
export type SavedPlace = { key: string; name: string; city: string; kind: string };
export const SAVED_KEY = 'fujin-saved-places-v1';
const MAX = 60;

export function readSaved(): SavedPlace[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as unknown;
    return (Array.isArray(raw) ? raw : [])
      .filter((x): x is SavedPlace => Boolean(x) && typeof x === 'object' && typeof (x as SavedPlace).key === 'string' && typeof (x as SavedPlace).name === 'string')
      .map((x) => ({ key: x.key, name: x.name.slice(0, 100), city: String(x.city ?? '').slice(0, 80), kind: String(x.kind ?? 'place') }))
      .slice(0, MAX);
  } catch {
    return [];
  }
}

export function toggleSaved(list: SavedPlace[], item: Omit<SavedPlace, 'key'>): SavedPlace[] {
  const key = `${item.name}|${item.city}`;
  return list.some((x) => x.key === key) ? list.filter((x) => x.key !== key) : [{ key, ...item }, ...list].slice(0, MAX);
}

export function writeSaved(list: SavedPlace[]): void {
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
  } catch {
    /* blocked storage: kept for this visit only */
  }
}
