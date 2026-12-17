// Free-account gate — Clerk sign-in (user chose Clerk + email magic
// link, Nov 14 2026; the full comparison lives in
// files/free-account-signin-options.md).
//
// The rule, from the Nov 13 homepage direction: browsing, the tabs, the
// results and the chat stay completely free — no sign-up wall for
// looking. ONLY saving / downloading a plan needs a free account, and
// the $1 PDF rule sits on top of the gate (free account to save; $1 to
// download unless booked — the plan-download route already returns
// pay_1/stripe_not_configured; this file changes no pricing).
//
// This module is pure logic — no Clerk imports — so the gate rule and
// the merge bookkeeping are unit-testable without keys. The React side
// lives in components/AccountGate.tsx.
//
// Graceful degradation (the user has NOT created the Clerk account yet):
// when the Clerk keys are absent, `isClerkConfigured` is false, the app
// renders no ClerkProvider at all, and the gate shows "sign-in isn't
// set up yet" instead of crashing or looping. Trips keep living in
// localStorage until the Postgres sync build lands — nothing here fakes
// server persistence.

export const CLERK_SIGN_IN_URL = '/sign-in';
export const CLERK_SIGN_UP_URL = '/sign-up';

// A Clerk publishable key looks like pk_test_… or pk_live_… — anything
// else (empty, a placeholder, a secret key pasted by mistake) means
// "not configured". The length check rejects a bare prefix.
export function isClerkConfigured(publishableKey?: string | null): boolean {
  if (typeof publishableKey !== 'string') return false;
  const k = publishableKey.trim();
  if (k.length < 20) return false;
  if (k.includes('REPLACE_ME')) return false;
  return k.startsWith('pk_test_') || k.startsWith('pk_live_');
}

// Where a Clerk key works (Dec 16, 2026). A production key (pk_live_)
// is bound to one domain: Clerk answers 400 "Production Keys are only
// allowed for domain fujintrip.com" anywhere else, and the prebuilt
// <SignIn />/<SignUp /> render nothing — the blank beige page seen on the
// DigitalOcean preview. The key itself says its domain: the part after
// pk_live_ is base64 of the Frontend API host ("clerk.fujintrip.com$").
// Development keys (pk_test_, *.accounts.dev) work on any host.
export function clerkKeyDomain(publishableKey?: string | null): string | null {
  if (!isClerkConfigured(publishableKey)) return null;
  const k = (publishableKey as string).trim();
  if (!k.startsWith('pk_live_')) return null; // dev instance: any host
  let host = '';
  try {
    const b64 = k.slice('pk_live_'.length);
    host = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('utf8');
  } catch {
    return null;
  }
  host = host.replace(/\$$/, '').trim().toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return null;
  // The Frontend API lives on clerk.<domain> (or a custom subdomain).
  const parts = host.split('.');
  return parts.length > 2 ? parts.slice(1).join('.') : host;
}

// True when sign-in can work on this host: a key is set and, for a
// production key, the host is its domain or a subdomain of it.
export function clerkUsableOnHost(publishableKey: string | null | undefined, host: string | null | undefined): boolean {
  if (!isClerkConfigured(publishableKey)) return false;
  const domain = clerkKeyDomain(publishableKey);
  if (!domain) return true;
  const h = (host ?? '').toLowerCase().replace(/:\d+$/, '').trim();
  if (!h) return true; // unknown host: assume the production site
  return h === domain || h.endsWith(`.${domain}`);
}

// The gate decision for a Save/Download action. One rule, three states:
// allowed (signed in), needs-signin (Clerk is wired but the traveler
// is signed out), not-configured (no Clerk keys yet — the site owner
// hasn't connected Clerk).
export type GateDecision = 'allowed' | 'needs-signin' | 'not-configured';

export function gateDecision(opts: {
  configured: boolean;
  signedIn: boolean;
}): GateDecision {
  if (!opts.configured) return 'not-configured';
  if (!opts.signedIn) return 'needs-signin';
  return 'allowed';
}

// --- One-tap merge (plan-sync-design.md §3) ---------------------------
// On first sign-in, My Trips offers to move the traveler's localStorage
// trips to their account. The server sync that makes those trips appear
// on other devices is the NEXT build, not this one — so the merge only
// records the link on this device: each trip is stamped with the
// account id, and a merge record is kept per account. The copy in the
// UI says so plainly ("they'll appear on your other devices once
// cross-device sync lands; for now they're still saved on this device").

export const ACCOUNT_MERGE_KEY_PREFIX = 'fujintrip-account-merge';

export interface MergeRecord {
  userId: string;
  movedAt: string; // ISO timestamp
  tripIds: string[];
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function mergeKeyFor(userId: string): string {
  return `${ACCOUNT_MERGE_KEY_PREFIX}:${userId}`;
}

// Read a merge record, validating shape — a corrupt or foreign record
// is treated as "no merge yet", never thrown on.
export function readMergeRecord(
  userId: string,
  storage: StorageLike
): MergeRecord | null {
  if (!userId) return null;
  try {
    const raw = storage.getItem(mergeKeyFor(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MergeRecord>;
    if (
      parsed.userId !== userId ||
      typeof parsed.movedAt !== 'string' ||
      !Array.isArray(parsed.tripIds) ||
      !parsed.tripIds.every((id) => typeof id === 'string')
    ) {
      return null;
    }
    return { userId: parsed.userId, movedAt: parsed.movedAt, tripIds: parsed.tripIds };
  } catch {
    return null;
  }
}

// Record that this account's local trips were moved to it. Returns the
// record written (so the caller can render the confirmation from it).
export function recordMerge(
  userId: string,
  tripIds: string[],
  storage: StorageLike,
  now: Date = new Date()
): MergeRecord {
  const record: MergeRecord = {
    userId,
    movedAt: now.toISOString(),
    tripIds: [...tripIds],
  };
  storage.setItem(mergeKeyFor(userId), JSON.stringify(record));
  return record;
}

// Show the merge offer only to a signed-in traveler who has local trips
// and has not merged them to this account yet.
export function mergeOfferNeeded(opts: {
  signedIn: boolean;
  userId: string | null;
  tripCount: number;
  merged: boolean;
}): boolean {
  return opts.signedIn && opts.userId !== null && opts.tripCount > 0 && !opts.merged;
}
