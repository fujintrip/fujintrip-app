'use client';
// Sign-in UI plumbing (owner, Dec 25 2026):
//  - AuthUiProvider: one modal for the whole site. Anything can open it
//    with useAuthUi().open({ mode, context, returnTo }): the header pill,
//    the planner's sign-up gate, the PDF download.
//  - AuthModal: role=dialog, focus trapped, Escape closes, focus returns
//    to the opener; a full-screen sheet on phones.
//  - ClerkEmailForm: Clerk's email magic link (the configured method),
//    only ever mounted under <ClerkProvider>. Where sign-in isn't set up
//    (no keys, or the preview's foreign key) the panel says so instead.
//  - VerifyEmailLink: the page the emailed link opens; finishes sign-in
//    and returns the traveller to where they were.
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useClerk, useSignIn, useSignUp } from '@clerk/nextjs';
import { EmailLinkErrorCodeStatus, isEmailLinkError } from '@clerk/nextjs/errors';
import { AuthPanel } from './AuthPanel';
import { authErrorMessage, safeReturnTo, verifyUrl, type AuthContext, type AuthMode, type AuthStatus } from '../../lib/authPanel';
import { clerkKeyDomain, clerkUsableOnHost, isClerkConfigured } from '../../lib/auth';
import s from './Auth.module.css';

export interface AuthOpenOptions {
  mode?: AuthMode;
  context?: AuthContext;
  /** Same-site path to land on once signed in (default: this page). */
  returnTo?: string;
}

const AuthUiContext = createContext<{ open: (o?: AuthOpenOptions) => void }>({
  open: () => {
    window.location.assign('/sign-in');
  },
});

export function useAuthUi() {
  return useContext(AuthUiContext);
}

/** Why sign-in can't work here, if it can't (client side). */
export function unavailableStatus(): AuthStatus | null {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  if (!isClerkConfigured(pk)) return { kind: 'off' };
  if (typeof window !== 'undefined' && !clerkUsableOnHost(pk, window.location.hostname)) return { kind: 'wrong-host', domain: clerkKeyDomain(pk) ?? 'fujintrip.com' };
  return null;
}

function here(): string {
  return typeof window === 'undefined' ? '/' : `${window.location.pathname}${window.location.search}`;
}

export function AuthUiProvider({ clerk, children }: { clerk: boolean; children: ReactNode }) {
  const [state, setState] = useState<Required<AuthOpenOptions> | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((o: AuthOpenOptions = {}) => {
    opener.current = (document.activeElement as HTMLElement) ?? null;
    setState({ mode: o.mode ?? 'sign-in', context: o.context ?? 'default', returnTo: safeReturnTo(o.returnTo ?? here()) });
  }, []);
  const close = useCallback(() => {
    setState(null);
    requestAnimationFrame(() => opener.current?.focus?.());
  }, []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <AuthUiContext.Provider value={value}>
      {children}
      {state && (
        <AuthModal onClose={close}>
          {(titleId) =>
            clerk ? (
              <ClerkEmailForm initialMode={state.mode} context={state.context} returnTo={state.returnTo} onClose={close} titleId={titleId} />
            ) : (
              <StaticPanel initialMode={state.mode} context={state.context} onClose={close} titleId={titleId} />
            )
          }
        </AuthModal>
      )}
    </AuthUiContext.Provider>
  );
}

function AuthModal({ onClose, children }: { onClose: () => void; children: (titleId: string) => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const first = ref.current?.querySelector<HTMLElement>('input, button[type="submit"], a[href]');
    (first ?? ref.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !ref.current) return;
      // Focus trap: Tab and Shift+Tab cycle inside the dialog.
      const f = Array.from(ref.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      const a = f[0];
      const z = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === a || !ref.current.contains(document.activeElement))) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return createPortal(
    <div className={s.backdrop} onPointerDown={(e) => e.target === e.currentTarget && onClose()} data-testid="auth-backdrop">
      <div ref={ref} className={s.dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-testid="auth-dialog">
        {children(titleId)}
      </div>
    </div>,
    document.body,
  );
}

/** The panel where sign-in can't run: same design, honest state. */
export function StaticPanel({ initialMode, context, onClose, titleId }: { initialMode: AuthMode; context: AuthContext; onClose?: () => void; titleId?: string }) {
  const [mode, setMode] = useState(initialMode);
  const status = unavailableStatus() ?? { kind: 'off' as const };
  return <AuthPanel mode={mode} context={context} status={status} onModeChange={setMode} onSubmit={() => {}} onReset={() => {}} onClose={onClose} titleId={titleId} />;
}

/** Clerk email magic link, sign-in or sign-up. Only under <ClerkProvider>. */
export function ClerkEmailForm({ initialMode, context, returnTo, onClose, titleId, initialStatus }: { initialMode: AuthMode; context: AuthContext; returnTo: string; onClose?: () => void; titleId?: string; initialStatus?: AuthStatus }) {
  const [mode, setMode] = useState(initialMode);
  const [status, setStatus] = useState<AuthStatus>(unavailableStatus() ?? initialStatus ?? { kind: 'idle' });
  const { isLoaded: inLoaded, signIn, setActive } = useSignIn();
  const { isLoaded: upLoaded, signUp } = useSignUp();
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const finish = async (sessionId: string | null) => {
    if (sessionId && setActive) await setActive({ session: sessionId });
    setStatus({ kind: 'success' });
    const target = safeReturnTo(returnTo);
    window.setTimeout(() => {
      if (target === here()) window.location.reload();
      else window.location.assign(target);
    }, 700);
  };

  const submit = async (email: string) => {
    if (!inLoaded || !upLoaded || !signIn || !signUp) return setStatus({ kind: 'error', message: 'Sign-in is still loading. Try again in a moment.' });
    setStatus({ kind: 'loading' });
    const redirectUrl = verifyUrl(window.location.origin, returnTo);
    try {
      if (mode === 'sign-in') {
        const flow = signIn.createEmailLinkFlow();
        cancel.current = flow.cancelEmailLinkFlow;
        const si = await signIn.create({ identifier: email });
        const factor = si.supportedFirstFactors?.find((f) => f.strategy === 'email_link') as { emailAddressId: string } | undefined;
        if (!factor) return setStatus({ kind: 'error', message: 'Email links aren’t switched on for this account. Contact us and we’ll sort it out.' });
        setStatus({ kind: 'sent', email });
        const res = await flow.startEmailLinkFlow({ emailAddressId: factor.emailAddressId, redirectUrl });
        const v = res.firstFactorVerification;
        if (v.status === 'expired') return setStatus({ kind: 'expired' });
        if (res.status === 'complete') return finish(res.createdSessionId);
      } else {
        const flow = signUp.createEmailLinkFlow();
        cancel.current = flow.cancelEmailLinkFlow;
        await signUp.create({ emailAddress: email });
        setStatus({ kind: 'sent', email });
        const res = await flow.startEmailLinkFlow({ redirectUrl });
        const v = res.verifications.emailAddress;
        if (v.status === 'expired') return setStatus({ kind: 'expired' });
        if (res.status === 'complete') return finish(res.createdSessionId);
      }
    } catch (err) {
      const { message, switchTo } = authErrorMessage(err, mode);
      setStatus({ kind: 'error', message, switchTo });
    }
  };

  return (
    <AuthPanel
      mode={mode}
      context={context}
      status={status}
      onModeChange={(m) => {
        cancel.current?.();
        setMode(m);
        setStatus({ kind: 'idle' });
      }}
      onSubmit={submit}
      onReset={() => {
        cancel.current?.();
        setStatus({ kind: 'idle' });
      }}
      onClose={onClose}
      titleId={titleId}
    />
  );
}

/** /sign-in/verify: the emailed link lands here, finishes, returns. */
export function VerifyEmailLink({ returnTo }: { returnTo: string }) {
  const { handleEmailLinkVerification, loaded } = useClerk();
  const [status, setStatus] = useState<AuthStatus>({ kind: 'loading' });
  const target = safeReturnTo(returnTo);
  useEffect(() => {
    if (!loaded) return;
    handleEmailLinkVerification({ redirectUrlComplete: target, redirectUrl: target })
      .then(() => setStatus({ kind: 'success' }))
      .catch((err) => {
        if (isEmailLinkError(err) && err.code === EmailLinkErrorCodeStatus.Expired) setStatus({ kind: 'expired' });
        else setStatus({ kind: 'error', message: 'That sign-in link didn’t work. Send yourself a new one below.' });
      });
  }, [loaded, handleEmailLinkVerification, target]);
  if (status.kind === 'loading') {
    return (
      <div className={s.panel} role="status" aria-live="polite">
        <p className={s.note}>Signing you in…</p>
      </div>
    );
  }
  if (status.kind === 'expired' || status.kind === 'error') {
    return <ClerkEmailForm initialMode="sign-in" context="default" returnTo={target} initialStatus={status} />;
  }
  return <AuthPanel mode="sign-in" status={status} onModeChange={() => {}} onSubmit={() => {}} onReset={() => {}} />;
}
