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
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ClerkFailed, ClerkProvider, useClerk, useUser } from '@clerk/nextjs';
import { FolderHeart, LogOut, Map, Settings } from 'lucide-react';
import {
  CLERK_SIGN_IN_URL,
  CLERK_SIGN_UP_URL,
  clerkUsableOnHost,
  isClerkConfigured,
} from '../lib/auth';
import { avatarInitial } from '../lib/authPanel';
import { AuthUiProvider, useAuthUi } from './auth/AuthUi';
import authStyles from './auth/Auth.module.css';

export interface AccountState {
  configured: boolean;
  signedIn: boolean;
  userId: string | null;
  email: string | null;
  name?: string | null;
  signOut?: () => Promise<void>;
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
  const clerk = useClerk();
  // If Clerk can't load (blocked, outage), sign-up can't work: lift the
  // free limits instead of locking days behind a form that won't draw.
  const [failed, setFailed] = useState(false);
  const state: AccountState = {
    configured: !failed,
    signedIn: isLoaded && !!isSignedIn,
    userId: user?.id ?? null,
    email: user?.primaryEmailAddress?.emailAddress ?? null,
    name: user?.fullName ?? user?.firstName ?? null,
    signOut: () => clerk.signOut({ redirectUrl: '/' }),
  };
  return (
    <AccountContext.Provider value={state}>
      <ClerkFailed>
        <MarkFailed onFail={() => setFailed(true)} />
      </ClerkFailed>
      <AuthUiProvider clerk={!failed}>{children}</AuthUiProvider>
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
      <AuthUiProvider clerk={false}>{children}</AuthUiProvider>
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

// Account control in every header (owner, Dec 25 2026): signed out, ONE
// "Sign in" pill that opens the sign-in panel (a real link to /sign-in
// without JavaScript); the panel itself toggles to "Create account".
// Signed in: an initial-circle button with a small menu.
export function AccountButton() {
  const { signedIn } = useAccount();
  const mounted = useMounted();
  const { open } = useAuthUi();
  if (mounted && signedIn) return <AccountMenu />;
  return (
    <a
      href={CLERK_SIGN_IN_URL}
      className={authStyles.signInPill}
      data-testid="header-sign-in"
      onClick={(e) => {
        e.preventDefault();
        open({ mode: 'sign-in' });
      }}
    >
      Sign in
    </a>
  );
}

export function AccountMenu() {
  const { name, email, signOut } = useAccount();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const close = useCallback((refocus: boolean) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
  }, []);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => wrap.current && !wrap.current.contains(e.target as Node) && close(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close(true);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
    };
  }, [open, close]);
  return (
    <div className={authStyles.avatarWrap} ref={wrap}>
      <button
        ref={btn}
        type="button"
        className={authStyles.avatar}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu${email ? ` for ${email}` : ''}`}
        data-testid="account-avatar"
        onClick={() => setOpen((o) => !o)}
      >
        {avatarInitial(name, email)}
      </button>
      <div className={authStyles.menu} role="menu" aria-label="Account" hidden={!open}>
        <div className={authStyles.menuWho}>
          {name && <strong>{name}</strong>}
          {email && <small>{email}</small>}
        </div>
        <a role="menuitem" className={authStyles.menuItem} href="/trips?tab=mine">
          <FolderHeart size={16} aria-hidden /> My trips
        </a>
        <a role="menuitem" className={authStyles.menuItem} href="/trips">
          <Map size={16} aria-hidden /> Public trip plans
        </a>
        <a role="menuitem" className={authStyles.menuItem} href="/account">
          <Settings size={16} aria-hidden /> Account and preferences
        </a>
        <button role="menuitem" type="button" className={authStyles.menuItem} onClick={() => void signOut?.()}>
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );
}

// The Save/Download gate notice for the plan panel: shown when an
// unsigned traveler taps "Save as PDF". After signing in (the modal
// closes on the same page) they tap Save as PDF again — the notice says
// so. When Clerk isn't wired yet, it says that plainly instead of
// offering a sign-in that cannot work.
export function SavePdfGateNotice({ onDismiss, returnTo }: { onDismiss?: () => void; returnTo?: string }) {
  const { open } = useAuthUi();
  return (
    <div className={authStyles.gate} style={{ marginTop: 8 }} data-testid="pdf-gate">
      <b>Sign in to download your plan</b>
      <p>Downloading your plan as a PDF needs a free account. We email you a sign-in link — no password.</p>
      <div className={authStyles.gateBtns}>
        <button type="button" className={authStyles.primary} onClick={() => open({ mode: 'sign-in', context: 'pdf', returnTo })}>
          Sign in
        </button>
        <button type="button" className={authStyles.secondary} onClick={() => open({ mode: 'sign-up', context: 'pdf', returnTo })}>
          Create free account
        </button>
        {onDismiss ? (
          <button type="button" className={authStyles.secondary} onClick={onDismiss}>
            Not now
          </button>
        ) : null}
      </div>
    </div>
  );
}
