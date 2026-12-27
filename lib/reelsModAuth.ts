/**
 * Moderation auth for /api/reels/review (review fix, Dec 27 2026).
 *
 * Before this, the queue and its approve/reject actions were open to
 * anyone whenever REELS_MOD_TOKEN was unset. Now the route fails
 * closed on a deployed build:
 *   - token set: the request must carry it as x-reels-mod-token;
 *   - token unset on a production build (preview and live): refused;
 *   - token unset in local development: allowed, labelled not_configured,
 *     so `next dev` and the dev-server tests keep working.
 */
export type ModAuth = 'ok' | 'not_configured' | 'denied' | 'closed';

export function reelsModAuth(
  given: string | null,
  envToken: string | undefined,
  nodeEnv: string | undefined
): ModAuth {
  const token = (envToken ?? '').trim();
  if (!token) return nodeEnv === 'production' ? 'closed' : 'not_configured';
  const g = (given ?? '').trim();
  if (g.length !== token.length) return 'denied';
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= g.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0 ? 'ok' : 'denied';
}

export const MOD_CLOSED_MESSAGE =
  'Moderation is switched off on this server until the team sets REELS_MOD_TOKEN.';
export const MOD_DENIED_MESSAGE = 'Review actions need the team token.';
