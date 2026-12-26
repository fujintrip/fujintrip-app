'use client';

// Free-account gate — the React side of lib/auth.ts (Clerk, email magic
// link, user chose Nov 14 2026). Two branches, never mixed:
//
//  - Keys set: <ClerkProvider> wraps the app; Clerk's prebuilt
//    sign-in / sign-up components do the work. No Google sign-in —
//    that is one toggle in the Clerk dashboard later if the user wants
//    it. The dashboard must have "Email verification link" enabled
//    (User & Authentication → Email, Phone, Username → Authentication
//    strategies) so the magic link is what travelers get.
//  - Keys absent: NO ClerkProvider is rendered at all (Clerk throws
//    without a publishable key), no Clerk component is ever mounted,
//    and useAccount() reports configured:false. The gate then shows
//    "sign-in isn't set up yet" and the rest of the app works exactly
//    as before — the chat, tabs and results never depend on Clerk.
//
// Sign-in must never gate the chat: these components only appear on
// the Save/Download path (the plan panel) and in My Trips.
import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  ClerkFailed,
  ClerkProvider,
  SignInButton,
  SignUpButton,
  UserButton,
  useUser,
} from '@clerk/nextjs';
import {
  CLERK_SIGN_IN_URL,
  CLERK_SIGN_UP_URL,
  clerkUsableOnHost,
  isClerkConfigured,
} from '../lib/auth';

export interface AccountState {
  configured: boolean;
  signedIn: boolean;
  userId: string | null;
  email: string | null;
}

const AccountContext = createContext<AccountState>({
  configured: false,
  signedIn: false,
  userId: null,
  email: null,
});

export function useAccount(): AccountState {
  return useContext(AccountContext);
}

/**
 * False on the server and in the browser's first paint. The server can't tell
 * which host it is seen on, so a sign-in link drawn there could differ from
 * the browser's and make React throw the page away (Dec 19, 2026, preview).
 */
export function useMounted(): boolean {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

// Brand rename (Dec 25 2026): Clerk's prebuilt form fills in the
// application name from the Clerk dashboard ("Sign in to {name}"). These
// overrides make every screen that names the app say Fujin, whatever the
// dashboard name is — no Clerk setting or key changes.
const CLERK_BRAND_TEXT = {
  signIn: {
    start: { title: 'Sign in to Fujin', subtitle: 'Welcome back! Please sign in to continue' },
    emailLink: { subtitle: 'to continue to Fujin' },
    emailCode: { subtitle: 'to continue to Fujin' },
  },
  signUp: {
    start: { title: 'Create your Fujin account', subtitle: 'Welcome! Please fill in the details to get started.' },
    emailLink: { subtitle: 'to continue to Fujin' },
    emailCode: { subtitle: 'to continue to Fujin' },
  },
};

// Inside <ClerkProvider>: read the real session. useUser() must only
// ever run under a ClerkProvider, so it lives in this branch alone.
function ClerkAccount({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn, user } = useUser();
  // If Clerk can't load (blocked, outage), sign-up can't work: lift the
  // free limits instead of locking days behind a form that won't draw.
  const [failed, setFailed] = useState(false);
  const state: AccountState = {
    configured: !failed,
    signedIn: isLoaded && !!isSignedIn,
    userId: user?.id ?? null,
    email: user?.primaryEmailAddress?.emailAddress ?? null,
  };
  return (
    <AccountContext.Provider value={state}>
      <ClerkFailed>
        <MarkFailed onFail={() => setFailed(true)} />
      </ClerkFailed>
      {children}
    </AccountContext.Provider>
  );
}

function MarkFailed({ onFail }: { onFail: () => void }) {
  useEffect(onFail, [onFail]);
  return null;
}

function NoClerkAccount({ children }: { children: ReactNode }) {
  return (
    <AccountContext.Provider
      value={{ configured: false, signedIn: false, userId: null, email: null }}
    >
      {children}
    </AccountContext.Provider>
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  // A production key only works on its own domain; elsewhere (the
  // DigitalOcean preview) Clerk refuses every call, so behave as if
  // sign-in isn't set up rather than show buttons that lead nowhere.
  const hostOk = typeof window === 'undefined' || clerkUsableOnHost(pk, window.location.hostname);
  if (!isClerkConfigured(pk) || !hostOk) {
    return <NoClerkAccount>{children}</NoClerkAccount>;
  }
  return (
    <ClerkProvider signInUrl={CLERK_SIGN_IN_URL} signUpUrl={CLERK_SIGN_UP_URL} localization={CLERK_BRAND_TEXT}>
      <ClerkAccount>{children}</ClerkAccount>
    </ClerkProvider>
  );
}

// Account control in every header: Sign in and Sign up while signed out,
// the account menu once signed in. Plain links, also where sign-in can't
// work (the preview): the page they open says so and what to do.
export function AccountButton() {
  const { signedIn } = useAccount();
  const mounted = useMounted();
  if (mounted && signedIn) return <UserButton />;
  return (
    <span className="account-links" style={{ display: 'inline-flex', gap: 12, alignItems: 'center', whiteSpace: 'nowrap' }}>
      <a href={CLERK_SIGN_IN_URL}>Sign in</a>
      <a href={CLERK_SIGN_UP_URL}>Sign up</a>
    </span>
  );
}

// The Save/Download gate notice for the plan panel: shown when an
// unsigned traveler taps "Save as PDF". After signing in (the modal
// closes on the same page) they tap Save as PDF again — the notice says
// so. When Clerk isn't wired yet, it says that plainly instead of
// offering a sign-in that cannot work.
export function SavePdfGateNotice({ onDismiss }: { onDismiss?: () => void }) {
  const { configured } = useAccount();
  if (!configured) {
    return (
      <div style={{ fontSize: 13, color: '#111', marginTop: 8 }}>
        <p style={{ margin: '4px 0' }}>
          Saving your plan as a PDF needs a free account — and sign-in
          isn&apos;t set up yet. The site owner connects Clerk first;
          until then your plan stays saved here and nothing is charged.
        </p>
        {onDismiss ? (
          <p style={{ margin: '4px 0' }}>
            <button type="button" className="ghost" onClick={onDismiss}>
              Dismiss
            </button>
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div style={{ fontSize: 13, color: '#111', marginTop: 8 }}>
      <p style={{ margin: '4px 0' }}>
        Saving your plan as a PDF needs a free account — sign in with a
        magic link (no password) and it&apos;s ready to download. The
        download itself is $1 unless you booked with us.
      </p>
      <p style={{ margin: '4px 0' }}>
        <SignInButton mode="modal">
          <button type="button" className="ghost">
            Sign in with a magic link
          </button>
        </SignInButton>{' '}
        <a href={CLERK_SIGN_UP_URL} className="ghost" style={{ textDecoration: 'none' }}>
          Create a free account
        </a>
        {onDismiss ? (
          <>
            {' '}
            <button type="button" className="ghost" onClick={onDismiss}>
              Dismiss
            </button>
          </>
        ) : null}
      </p>
    </div>
  );
}
