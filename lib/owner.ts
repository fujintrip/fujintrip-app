// Who owns a saved trip — server-only (Dec 12, 2026).
//
// Signed in with Clerk → the Clerk user id. When Clerk is set up but
// the traveler is signed out, saving needs an account (returns null and
// the route answers "sign up"). When Clerk is not set up at all (local
// development, or before the keys are added), a random private cookie
// stands in so saving still works on that one browser.
import { cookies } from 'next/headers';
import { randomBytes } from 'crypto';
import { isClerkConfigured } from './auth';

const COOKIE = 'fj_owner';

export function authConfigured(): boolean {
  return isClerkConfigured(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) && Boolean(process.env.CLERK_SECRET_KEY);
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

// create: set the cookie when there is none (only for actions that save).
export async function currentOwner(opts: { create: boolean }): Promise<{ ownerId: string | null; needsSignIn: boolean }> {
  if (authConfigured()) {
    const userId = await signedInUserId();
    return userId ? { ownerId: `user:${userId}`, needsSignIn: false } : { ownerId: null, needsSignIn: true };
  }
  const jar = cookies();
  const existing = jar.get(COOKIE)?.value;
  if (existing && /^[A-Za-z0-9_-]{16,64}$/.test(existing)) return { ownerId: `anon:${existing}`, needsSignIn: false };
  if (!opts.create) return { ownerId: null, needsSignIn: false };
  const token = randomBytes(18).toString('base64url');
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 365 * 2,
  });
  return { ownerId: `anon:${token}`, needsSignIn: false };
}
