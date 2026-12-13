// Free-message gate for the AI planner (Dec 12, 2026 — user direction:
// "the first two messages free, then sign up; sign up to get the full
// plan"). This replaces the Nov 14 rule that the chat is never gated:
// visitors now get PLANNER_FREE_MESSAGES (default 2) AI replies without
// an account, and see the first FREE_PLAN_DAYS days of the plan. A free
// account unlocks unlimited chat and the full plan.
//
// The gate is only active when Clerk sign-in is configured — without it
// nobody could sign up, so the planner stays open and /status says the
// gate is off. Pure logic here; the route and page apply it.

export const DEFAULT_FREE_MESSAGES = 2;
export const FREE_PLAN_DAYS = 2;
// A per-IP daily allowance on top of the per-conversation count, so a
// visitor can't reset the limit by clearing the chat. Generous (3×)
// because many people can share one IP (offices, mobile carriers).
export const IP_ALLOWANCE_MULTIPLIER = 3;

export function freeMessageLimit(raw: string | undefined = process.env.PLANNER_FREE_MESSAGES): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 50 ? n : DEFAULT_FREE_MESSAGES;
}

export type GateResult = 'ok' | 'signup';

export function plannerGate(opts: {
  authConfigured: boolean;
  signedIn: boolean;
  userTurns: number; // user messages in this conversation, including the new one
  ipAllowed: boolean; // per-IP daily allowance not yet used up
  free: number;
}): GateResult {
  if (!opts.authConfigured || opts.signedIn) return 'ok';
  if (opts.userTurns > opts.free || !opts.ipAllowed) return 'signup';
  return 'ok';
}

// Which days a visitor may read in full. Signed-in travelers (or any
// traveler while the gate is off) see every day.
export function isDayLocked(day: number, unlocked: boolean): boolean {
  return !unlocked && day > FREE_PLAN_DAYS;
}
