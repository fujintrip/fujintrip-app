'use client';
// The one sign-in / sign-up panel (owner, Dec 25 2026). Presentational:
// it draws whatever state it is given (idle, loading, link sent, error,
// expired link, success, not available) and reports the email typed. The
// Clerk email-link work lives in ClerkEmailForm; the modal and the
// /sign-in page both render this same panel.
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, Download, Heart, Mail, Repeat, X } from 'lucide-react';
import {
  AUTH_BENEFITS,
  AUTH_SUBMIT_LABEL,
  AUTH_TOGGLE,
  SOCIAL_PROVIDERS,
  authHeadline,
  authSubline,
  isEmail,
  type AuthContext,
  type AuthMode,
  type AuthStatus,
} from '../../lib/authPanel';
import s from './Auth.module.css';
import { BrandEmblem, BrandHead } from '../brand/BrandArt';

const BENEFIT_ICONS = [Heart, Download, Repeat];

export function AuthPanel({
  mode,
  context = 'default',
  status,
  onModeChange,
  onSubmit,
  onReset,
  onClose,
  titleId,
}: {
  mode: AuthMode;
  context?: AuthContext;
  status: AuthStatus;
  onModeChange: (m: AuthMode) => void;
  onSubmit: (email: string) => void;
  /** Back from "link sent" / "expired" to the email field. */
  onReset: () => void;
  onClose?: () => void;
  titleId?: string;
}) {
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const valid = isEmail(email);
  const busy = status.kind === 'loading';
  const toggle = AUTH_TOGGLE[mode];
  const other: AuthMode = mode === 'sign-in' ? 'sign-up' : 'sign-in';

  useEffect(() => {
    if (status.kind === 'idle' || status.kind === 'error') inputRef.current?.focus();
  }, [mode, status.kind]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!valid || busy) return;
    onSubmit(email.trim());
  };

  const head = (title: string, sub?: string) => (
    <div className={s.head}>
      <BrandEmblem size={88} className={s.emblem} lazy={false} />
      <div className={s.wordmark} aria-hidden>
        <span className={s.mark}><BrandHead size={30} /></span> Fujin
      </div>
      <h2 id={titleId} className={s.title}>
        {title}
      </h2>
      {sub && <p className={s.sub}>{sub}</p>}
    </div>
  );

  let body;
  if (status.kind === 'off' || status.kind === 'wrong-host') {
    body = (
      <>
        {head(status.kind === 'off' ? 'Sign-in isn’t available yet' : `Sign-in works on ${status.domain}`)}
        <p className={s.note} role="status">
          {status.kind === 'off'
            ? 'Accounts aren’t switched on for this copy of Fujin yet. You can keep planning: your trip stays saved on this device.'
            : `This is a test copy of Fujin, and accounts only work on ${status.domain}. You can keep planning here; your trip stays saved on this device.`}
        </p>
        {status.kind === 'wrong-host' && (
          <a className={s.primary} href={`https://${status.domain}/${mode}`}>
            {mode === 'sign-in' ? 'Sign in' : 'Create account'} on {status.domain}
          </a>
        )}
        {onClose && (
          <button type="button" className={s.secondary} onClick={onClose}>
            Keep planning
          </button>
        )}
      </>
    );
  } else if (status.kind === 'sent') {
    body = (
      <div className={s.stateBox} role="status" aria-live="polite" data-auth-state="sent">
        <span className={s.stateIcon}>
          <Mail size={26} aria-hidden />
        </span>
        {head('Check your email', undefined)}
        <p className={s.note}>
          We sent a sign-in link to <strong>{status.email}</strong>. Open it on this device to finish — this window updates by itself. The link
          expires after a short time.
        </p>
        <p className={s.small}>No email? Check spam, or try again.</p>
        <button type="button" className={s.secondary} onClick={onReset}>
          <ArrowLeft size={15} aria-hidden /> Use a different email
        </button>
      </div>
    );
  } else if (status.kind === 'expired') {
    body = (
      <div className={s.stateBox} role="alert" data-auth-state="expired">
        {head('That link has expired', 'Sign-in links only work for a short time. Send yourself a fresh one.')}
        <button type="button" className={s.primary} onClick={onReset}>
          Send a new link
        </button>
      </div>
    );
  } else if (status.kind === 'success') {
    body = (
      <div className={s.stateBox} role="status" aria-live="polite" data-auth-state="success">
        <span className={`${s.stateIcon} ${s.ok}`}>
          <CheckCircle2 size={26} aria-hidden />
        </span>
        {head('You’re signed in', 'Taking you back…')}
      </div>
    );
  } else {
    const showError = (touched && !valid && email.length > 0) || status.kind === 'error';
    const errorText = status.kind === 'error' ? status.message : 'Enter a valid email address.';
    body = (
      <>
        {head(authHeadline(mode, context), authSubline(mode))}
        <form className={s.form} onSubmit={submit} noValidate data-auth-mode={mode}>
          <label className={s.label} htmlFor="auth-email">
            Email
          </label>
          <input
            ref={inputRef}
            id="auth-email"
            className={s.input}
            type="email"
            name="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched(true)}
            aria-invalid={showError || undefined}
            aria-describedby={showError ? 'auth-error' : undefined}
            disabled={busy}
            required
          />
          {showError && (
            <p id="auth-error" className={s.error} role="alert">
              {errorText}{' '}
              {status.kind === 'error' && status.switchTo && (
                <button type="button" className={s.inlineLink} onClick={() => onModeChange(status.switchTo as AuthMode)}>
                  {status.switchTo === 'sign-up' ? 'Create an account' : 'Sign in instead'}
                </button>
              )}
            </p>
          )}
          <button type="submit" className={s.primary} disabled={busy} aria-busy={busy || undefined}>
            {busy ? (
              <>
                <span className={s.spinner} aria-hidden /> Sending your link…
              </>
            ) : (
              AUTH_SUBMIT_LABEL
            )}
          </button>
        </form>
        {SOCIAL_PROVIDERS.length > 0 && <div className={s.divider}>or</div>}
        <ul className={s.benefits} aria-label="With a free account">
          {AUTH_BENEFITS.map((b, i) => {
            const Icon = BENEFIT_ICONS[i];
            return (
              <li key={b}>
                <Icon size={15} aria-hidden /> {b}
              </li>
            );
          })}
        </ul>
        <p className={s.toggle}>
          {toggle.prompt}{' '}
          <button type="button" className={s.inlineLink} onClick={() => onModeChange(other)} data-auth-toggle={other}>
            {toggle.action}
          </button>
        </p>
        {mode === 'sign-up' && (
          <p className={s.legal}>
            By creating an account you agree to how we handle your data in our <a href="/privacy">Privacy Policy</a>. Fujin is operated by Car
            Source LLC.
          </p>
        )}
      </>
    );
  }

  return (
    <div className={s.panel} data-auth-panel={mode} data-auth-context={context}>
      {onClose && (
        <button type="button" className={s.close} onClick={onClose} aria-label="Close">
          <X size={18} aria-hidden />
        </button>
      )}
      {body}
    </div>
  );
}
