'use client';

// Clerk's prebuilt sign-in / sign-up, never a blank page (Dec 16, 2026).
// While Clerk's script loads: a visible "Loading…" line. If Clerk fails
// (blocked script, wrong domain, outage) or hasn't drawn after 12 s: an
// honest message with a way forward instead of an empty beige page.
import { ClerkFailed, ClerkLoaded, ClerkLoading, SignIn, SignUp } from '@clerk/nextjs';
import { useEffect, useState } from 'react';

export function ClerkAuthBox({ mode, siteUrl }: { mode: 'sign-in' | 'sign-up'; siteUrl: string }) {
  const [slow, setSlow] = useState(false);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => {
      // The prebuilt form draws inside .cl-rootBox once Clerk is ready.
      if (!document.querySelector('.cl-rootBox, .cl-signIn-root, .cl-signUp-root')) setSlow(true);
      else setDrawn(true);
    }, 12_000);
    return () => clearTimeout(t);
  }, []);
  const fallback = (
    <div style={{ maxWidth: 480 }} role="alert">
      <h1 style={{ fontSize: 22 }}>{mode === 'sign-in' ? 'Sign-in' : 'Sign-up'} didn&apos;t load</h1>
      <p>
        The secure sign-in form from our account provider (Clerk) couldn&apos;t load here. Reload the page, or open it on{' '}
        <a href={`${siteUrl}/${mode}`}>{siteUrl.replace(/^https?:\/\//, '')}</a>. Your trips stay saved on this device meanwhile.
      </p>
      <p>
        <a href="/planner">Back to planning</a>
      </p>
    </div>
  );
  return (
    <>
      <ClerkLoading>
        <p aria-live="polite">Loading secure {mode === 'sign-in' ? 'sign-in' : 'sign-up'}…</p>
      </ClerkLoading>
      <ClerkLoaded>{mode === 'sign-in' ? <SignIn /> : <SignUp />}</ClerkLoaded>
      <ClerkFailed>{fallback}</ClerkFailed>
      {slow && !drawn && fallback}
    </>
  );
}
