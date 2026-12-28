/**
 * A short in-memory cache for the planner's live searches (review #18,
 * Dec 28 2026). The same route, dates and party asked again within a few
 * minutes (a second plan, a change, a retry) reuses the last answer instead
 * of waiting on the supplier again. Only answers with something in them are
 * kept, so an empty or failed search is always tried again.
 */
export const SEARCH_CACHE_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 200;

type Entry = { at: number; value: unknown };
const store = new Map<string, Entry>();

/** A stable key: the tool name plus its input with keys sorted and text trimmed and lower-cased. */
export function searchKey(tool: string, input: Record<string, unknown>): string {
  const norm = (v: unknown): unknown => {
    if (typeof v === 'string') return v.trim().toLowerCase();
    if (Array.isArray(v)) return v.map(norm);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v as Record<string, unknown>)
          .sort()
          .map((k) => [k, norm((v as Record<string, unknown>)[k])])
      );
    }
    return v;
  };
  return `${tool}:${JSON.stringify(norm(input))}`;
}

/** Runs `run` unless a kept answer for the same key is still fresh. */
export async function cachedSearch<T>(
  tool: string,
  input: Record<string, unknown>,
  run: () => Promise<T>,
  keep: (value: T) => boolean,
  now: () => number = Date.now
): Promise<T> {
  const key = searchKey(tool, input);
  const hit = store.get(key);
  if (hit && now() - hit.at < SEARCH_CACHE_MS) return hit.value as T;
  if (hit) store.delete(key);
  const value = await run();
  if (keep(value)) {
    if (store.size >= MAX_ENTRIES) {
      const oldest = store.keys().next().value;
      if (oldest !== undefined) store.delete(oldest);
    }
    store.set(key, { at: now(), value });
  }
  return value;
}

/** For tests. */
export function clearSearchCache(): void {
  store.clear();
}
