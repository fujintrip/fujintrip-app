// The one sign-in / sign-up panel (owner, Dec 25 2026): copy, contexts
// and the small rules the panel follows, kept free of React so the tests
// can check them. Sign-in is Clerk's email magic link (the configured
// method); no password, and no social buttons — Google/Apple are not
// switched on in this Clerk setup, so a button for them would be dead.

export type AuthMode = 'sign-in' | 'sign-up';
/** Where the panel was opened from: changes the headline only. */
export type AuthContext = 'default' | 'pdf' | 'planner';

export const AUTH_BENEFITS = ['Save trips', 'Download PDF plans', 'Reuse ready-made plans'] as const;

/** Social sign-in buttons shown. Empty: none is configured, so none is drawn. */
export const SOCIAL_PROVIDERS: readonly string[] = [];

export function authHeadline(mode: AuthMode, context: AuthContext = 'default'): string {
  if (context === 'pdf') return mode === 'sign-in' ? 'Sign in to download your plan' : 'Create a free account to download your plan';
  if (context === 'planner') return mode === 'sign-up' ? 'Create free account to continue planning' : 'Sign in to continue planning';
  return mode === 'sign-in' ? 'Welcome to Fujin' : 'Create your Fujin account';
}

export function authSubline(mode: AuthMode): string {
  return mode === 'sign-in'
    ? 'Enter your email and we’ll send you a one-tap sign-in link — no password.'
    : 'It’s free. Enter your email and we’ll send you a link to finish — no password.';
}

export const AUTH_SUBMIT_LABEL = 'Email me a sign-in link';
export const AUTH_TOGGLE = {
  'sign-in': { prompt: 'New to Fujin?', action: 'Create account' },
  'sign-up': { prompt: 'Already have an account?', action: 'Sign in' },
} as const;

export type AuthStatus =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'sent'; email: string }
  | { kind: 'error'; message: string; switchTo?: AuthMode }
  | { kind: 'expired' }
  | { kind: 'success' }
  /** Sign-in is not switched on for this copy of the site. */
  | { kind: 'off' }
  /** The Clerk key belongs to another domain (the preview). */
  | { kind: 'wrong-host'; domain: string };

/**
 * Why there is no sign-in here, in the same words everywhere (review
 * #15, Dec 27 2026): the sign-in panel said "Sign-in works on
 * fujintrip.com" while My Trips said "sign-in isn't set up yet".
 */
export function unavailableCopy(status: { kind: 'off' } | { kind: 'wrong-host'; domain: string }): { title: string; text: string } {
  if (status.kind === 'off') {
    return {
      title: 'Sign-in isn’t available yet',
      text: 'Accounts aren’t switched on for this copy of Fujin yet. You can keep planning: your trips stay saved on this device.',
    };
  }
  return {
    title: `Sign-in works on ${status.domain}`,
    text: `This is a test copy of Fujin, and accounts only work on ${status.domain}. You can keep planning here; your trips stay saved on this device.`,
  };
}

export function isEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

/** Only a same-site path may be returned to; anything else goes home. */
export function safeReturnTo(raw: string | null | undefined): string {
  const v = (raw ?? '').trim();
  if (!v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return '/';
  return v;
}

/** The URL the email link opens: it finishes sign-in, then returns. */
export function verifyUrl(origin: string, returnTo: string): string {
  return `${origin.replace(/\/$/, '')}/sign-in/verify?redirect_url=${encodeURIComponent(safeReturnTo(returnTo))}`;
}

/** The PDF gate returns to the download action (the planner's ?pdf= link). */
export function contextFromReturn(returnTo: string | null | undefined): AuthContext {
  const v = safeReturnTo(returnTo);
  if (/[?&]pdf=/.test(v)) return 'pdf';
  if (v.startsWith('/planner')) return 'planner';
  return 'default';
}

/** A Clerk error in plain words; some offer the other mode instead. */
export function authErrorMessage(err: unknown, mode: AuthMode): { message: string; switchTo?: AuthMode } {
  const codes: string[] = [];
  const e = err as { errors?: { code?: string; longMessage?: string; message?: string }[]; message?: string } | null;
  for (const x of e?.errors ?? []) if (x?.code) codes.push(x.code);
  if (codes.includes('form_identifier_not_found')) return { message: 'No Fujin account uses that email yet.', switchTo: 'sign-up' };
  if (codes.includes('form_identifier_exists')) return { message: 'That email already has a Fujin account.', switchTo: 'sign-in' };
  if (codes.includes('form_param_format_invalid') || codes.includes('form_param_nil')) return { message: 'That doesn’t look like an email address.' };
  if (codes.includes('too_many_requests')) return { message: 'Too many tries. Wait a minute, then try again.' };
  if (codes.includes('strategy_for_user_invalid')) return { message: 'Email links aren’t switched on for this account. Contact us and we’ll sort it out.' };
  void mode;
  return { message: 'Something went wrong sending your link. Try again in a moment.' };
}

/** The initial shown in the signed-in avatar button. */
export function avatarInitial(name: string | null | undefined, email: string | null | undefined): string {
  const src = (name ?? '').trim() || (email ?? '').trim();
  const ch = src.match(/[\p{L}\p{N}]/u)?.[0];
  return ch ? ch.toUpperCase() : '?';
}
