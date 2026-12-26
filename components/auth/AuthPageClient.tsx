'use client';
// /sign-in and /sign-up (and /sign-in/verify, where the emailed link
// lands): the same panel as the header modal, full page. The server
// decides whether sign-in can run here; this only draws.
import { useState } from 'react';
import { AuthPanel } from './AuthPanel';
import { ClerkEmailForm, VerifyEmailLink } from './AuthUi';
import { contextFromReturn, safeReturnTo, type AuthMode, type AuthStatus } from '../../lib/authPanel';
import s from './Auth.module.css';

export function AuthPageClient({
  mode,
  availability,
  domain,
  returnTo,
  verify,
}: {
  mode: AuthMode;
  availability: 'ok' | 'off' | 'wrong-host';
  domain: string | null;
  returnTo: string | null;
  verify: boolean;
}) {
  const [m, setM] = useState<AuthMode>(mode);
  const back = safeReturnTo(returnTo);
  const context = contextFromReturn(back);
  let inner;
  if (availability !== 'ok') {
    const status: AuthStatus = availability === 'off' ? { kind: 'off' } : { kind: 'wrong-host', domain: domain ?? 'fujintrip.com' };
    inner = <AuthPanel mode={m} context={context} status={status} onModeChange={setM} onSubmit={() => {}} onReset={() => {}} />;
  } else if (verify) {
    inner = <VerifyEmailLink returnTo={back} />;
  } else {
    inner = <ClerkEmailForm initialMode={mode} context={context} returnTo={back} />;
  }
  return (
    <main className={s.pageWrap}>
      <div className={s.pageCard}>
        {inner}
        {availability !== 'ok' && (
          <p style={{ textAlign: 'center', margin: '0 0 24px', fontSize: 14 }}>
            <a href={back === '/' ? '/planner' : back}>Back to planning</a>
          </p>
        )}
      </div>
    </main>
  );
}
