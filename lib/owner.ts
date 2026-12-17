// Who owns a saved trip — server-only (Dec 12, 2026).
//
// Signed in with Clerk → the Clerk user id. When Clerk is set up but
// the traveler is signed out, saving needs an account (returns null and
// the route answers "sign up"). When Clerk is not set up at all (local
// development, or before the keys are added), a random private cookie
// stands in so saving still works on that one browser.
import { cookies, headers } from 'next/headers';
import { randomBytes } from 'crypto';
import { clerkUsableOnHost, isClerkConfigured } from './auth';

const COOKIE = 'fj_owner';

/** The host the request came in on (behind DigitalOcean's proxy too). */
export function requestHost(): string | null {
  try {
    const h = headers();
    return (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].trim() || null;
  } catch {
    return null; // outside a request
  }
}

// Sign-in is "configured" only where it can actually work: keys set AND
// this host is the production key's domain. On the DigitalOcean preview
// (production keys, other domain) Clerk can't sign anyone in, so the
// site behaves as if sign-in isn't set up: no sign-up wall, no gate that
// leads to a blank page, trips saved on this browser.
export function authConfigured(host: string | null = requestHost()): boolean {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return isClerkConfigured(pk) && Boolean(process.env.CLERK_SECRET_KEY) && clerkUsableOnHost(pk, host);
}

export async function signedInUserId(): Promise<string | null> {
  if (!process.env.CLERK_SECRET_KEY) return null;
  try {
    const { auth } = await import('@clerk/nextjs/server');
    const { userId } = await auth();
    return userId ?? null;
  } catch (e) {
    console.error('[owner] auth check failed', e);
    return null;
  }
}

function anonFromCookie(): string | null {
  const v = cookies().get(COOKIE)?.value;
  return v && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null;
}

function newAnonCookie(): string {
  const token = randomBytes(18).toString('base64url');
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365 * 2,
  });
  return token;
}

// create: set the cookie when there is none (only for actions that save).
// allowAnon: when sign-in is set up but the traveler is signed out, use
// the browser cookie instead of refusing (auto-saving AI plans, which
// happens before sign-up). Their trips move to the account at sign-in.
export async function currentOwner(opts: { create: boolean; allowAnon?: boolean }): Promise<{ ownerId: string | null; needsSignIn: boolean }> {
  if (authConfigured()) {
    const userId = await signedInUserId();
    if (userId) {
      const anon = anonFromCookie();
      if (anon) {
        try {
          const { claimTrips } = await import('./tripStore');
          await claimTrips(`anon:${anon}`, `user:${userId}`);
          cookies().delete(COOKIE); // throws in server components; harmless
        } catch {
          /* claim again next time */
        }
      }
      return { ownerId: `user:${userId}`, needsSignIn: false };
    }
    if (!opts.allowAnon) {
      const anon = anonFromCookie();
      // Reading/reviewing a trip saved signed-out still works by cookie.
      return anon && !opts.create ? { ownerId: `anon:${anon}`, needsSignIn: true } : { ownerId: null, needsSignIn: true };
    }
  }
  const existing = anonFromCookie();
  if (existing) return { ownerId: `anon:${existing}`, needsSignIn: false };
  if (!opts.create) return { ownerId: null, needsSignIn: false };
  return { ownerId: `anon:${newAnonCookie()}`, needsSignIn: false };
}
