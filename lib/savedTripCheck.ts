// A planner trip whose saved copy is gone (page review, Dec 29 2026).
//
// The planner keeps its trip in this browser and remembers the id of the
// copy saved on the server. When that copy no longer exists (it was saved
// to a database the preview no longer uses, or the browser lost the cookie
// that owns it), every link the planner showed to it, its own page, the
// PDF and the share link, was a 404. On load the planner now asks the
// server for the copy; if the server says it isn't there, the plan is
// saved again as a new private copy and the planner uses the new id.
// Any other answer (offline, a server error) keeps things as they are.

export type SavedTripState = { id: string | null; visibility: 'private' | 'public'; forkedFrom: string | null; ownerPrivate?: boolean };

type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Returns the save state to use, or null to keep the current one.
 * `plan` is the trip with its picks, as the planner saves it.
 */
export async function recheckSavedTrip(save: SavedTripState, plan: unknown, fetchFn: FetchLike): Promise<SavedTripState | null> {
  if (!save.id || !plan) return null;
  let status: number;
  try {
    status = (await fetchFn(`/api/trips/${encodeURIComponent(save.id)}`)).status;
  } catch {
    return null;
  }
  if (status !== 404) return null;
  try {
    const r = await fetchFn('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Saved again PRIVATE: the copy that was shared is gone, so nothing
      // is shared until the owner shares it again.
      body: JSON.stringify({ plan, share: 'private', forkedFrom: save.forkedFrom }),
    });
    const j = (r.ok ? await r.json() : null) as { trip?: { id?: unknown; visibility?: unknown; ownerPrivate?: unknown } } | null;
    const id = typeof j?.trip?.id === 'string' ? j.trip.id : null;
    if (!id) return { id: null, visibility: 'private', forkedFrom: save.forkedFrom };
    return { id, visibility: j?.trip?.visibility === 'public' ? 'public' : 'private', forkedFrom: save.forkedFrom, ownerPrivate: j?.trip?.ownerPrivate === true };
  } catch {
    return { id: null, visibility: 'private', forkedFrom: save.forkedFrom };
  }
}
