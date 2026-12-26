// The one sign-in / sign-up panel (owner, Dec 25 2026).
// Run: node --no-warnings --import ./tests/register-loader.mjs --test tests/auth-panel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { register } from 'node:module';
import {
  AUTH_BENEFITS,
  SOCIAL_PROVIDERS,
  authErrorMessage,
  authHeadline,
  avatarInitial,
  contextFromReturn,
  isEmail,
  safeReturnTo,
  verifyUrl,
} from '../lib/authPanel.ts';

register('./tsx-hooks.mjs', import.meta.url);
const { AuthPanel } = await import('../components/auth/AuthPanel.tsx');
const { AccountButton } = await import('../components/AccountGate.tsx');

const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noop = () => {};
const panel = (props) => renderToString(h(AuthPanel, { mode: 'sign-in', status: { kind: 'idle' }, onModeChange: noop, onSubmit: noop, onReset: noop, ...props })).replace(/<!-- -->/g, '');

test('headlines: default, PDF gate and planner gate', () => {
  assert.equal(authHeadline('sign-in'), 'Welcome to Fujin');
  assert.equal(authHeadline('sign-up'), 'Create your Fujin account');
  assert.equal(authHeadline('sign-in', 'pdf'), 'Sign in to download your plan');
  assert.equal(authHeadline('sign-up', 'planner'), 'Create free account to continue planning');
  assert.equal(contextFromReturn('/?pdf=abc'), 'pdf');
  assert.equal(contextFromReturn('/planner'), 'planner');
  assert.equal(contextFromReturn('https://evil.example/?pdf=1'), 'default');
});

test('sign-in mode: wordmark, headline, email field, magic-link button, benefits, toggle to create account', () => {
  const html = panel({});
  assert.match(html, /Fujin/);
  assert.match(html, /<h2[^>]*>Welcome to Fujin<\/h2>/);
  assert.match(html, /<label[^>]*for="auth-email"[^>]*>Email<\/label>/);
  assert.match(html, /<input[^>]*type="email"[^>]*autoComplete="email"|<input[^>]*autocomplete="email"[^>]*type="email"|<input[^>]*type="email"/);
  assert.match(html, /<button type="submit"[^>]*>Email me a sign-in link<\/button>/);
  for (const b of AUTH_BENEFITS) assert.ok(html.includes(b), b);
  assert.deepEqual([...AUTH_BENEFITS], ['Save trips', 'Download PDF plans', 'Reuse ready-made plans']);
  assert.match(html, /New to Fujin\? <button[^>]*data-auth-toggle="sign-up"[^>]*>Create account<\/button>/);
  assert.ok(!html.includes('Privacy Policy'), 'legal line only when creating an account');
});

test('sign-up mode: own headline, toggle back to sign in, privacy link and operator', () => {
  const html = panel({ mode: 'sign-up' });
  assert.match(html, /<h2[^>]*>Create your Fujin account<\/h2>/);
  assert.match(html, /Already have an account\? <button[^>]*data-auth-toggle="sign-in"[^>]*>Sign in<\/button>/);
  assert.match(html, /<a href="\/privacy">Privacy Policy<\/a>/);
  assert.match(html, /Fujin is operated by Car\s+Source LLC/);
});

test('no dead social buttons: none configured, none drawn', () => {
  assert.deepEqual([...SOCIAL_PROVIDERS], []);
  for (const mode of ['sign-in', 'sign-up']) {
    const html = panel({ mode });
    assert.ok(!/Google|Apple|Facebook|GitHub|Continue with/i.test(html), mode);
    assert.ok(!html.includes('>or<'), 'no divider without social buttons');
  }
});

test('states: loading, link sent, error with switch, expired, success, not available, wrong host', () => {
  assert.match(panel({ status: { kind: 'loading' } }), /aria-busy="true"[^>]*><span[^>]*><\/span> Sending your link…/);
  const sent = panel({ status: { kind: 'sent', email: 'a@b.co' } });
  assert.match(sent, /data-auth-state="sent"/);
  assert.match(sent, /Check your email/);
  assert.match(sent, /<strong>a@b\.co<\/strong>/);
  const err = panel({ status: { kind: 'error', message: 'No Fujin account uses that email yet.', switchTo: 'sign-up' } });
  assert.match(err, /role="alert"[^>]*>No Fujin account uses that email yet\. <button[^>]*>Create an account<\/button>/);
  assert.match(err, /aria-invalid="true"/);
  assert.match(panel({ status: { kind: 'expired' } }), /data-auth-state="expired"[\s\S]*That link has expired[\s\S]*Send a new link/);
  assert.match(panel({ status: { kind: 'success' } }), /data-auth-state="success"[\s\S]*You’re signed in/);
  const off = panel({ status: { kind: 'off' } });
  assert.match(off, /Sign-in isn’t available yet/);
  assert.ok(!off.includes('type="submit"'), 'no form that cannot work');
  assert.match(panel({ status: { kind: 'wrong-host', domain: 'fujintrip.com' } }), /href="https:\/\/fujintrip\.com\/sign-in"/);
  assert.match(panel({ onClose: noop }), /<button type="button"[^>]*aria-label="Close"/);
});

test('rules: email check, same-site return only, verify link, Clerk errors in plain words, initials', () => {
  assert.ok(isEmail('a@b.co') && !isEmail('a@b') && !isEmail('nope'));
  assert.equal(safeReturnTo('/planner?x=1'), '/planner?x=1');
  for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', '', null]) assert.equal(safeReturnTo(bad), '/');
  assert.equal(verifyUrl('https://fujintrip.com/', '/?pdf=abc'), 'https://fujintrip.com/sign-in/verify?redirect_url=%2F%3Fpdf%3Dabc');
  assert.deepEqual(authErrorMessage({ errors: [{ code: 'form_identifier_not_found' }] }, 'sign-in'), { message: 'No Fujin account uses that email yet.', switchTo: 'sign-up' });
  assert.deepEqual(authErrorMessage({ errors: [{ code: 'form_identifier_exists' }] }, 'sign-up'), { message: 'That email already has a Fujin account.', switchTo: 'sign-in' });
  assert.match(authErrorMessage(new Error('x'), 'sign-in').message, /Try again/);
  assert.equal(avatarInitial('ana lee', null), 'A');
  assert.equal(avatarInitial(null, 'zed@x.io'), 'Z');
  assert.equal(avatarInitial(null, null), '?');
});

test('header: one Sign in pill, no Sign up link; My trips only when signed in; avatar menu when signed in', () => {
  const html = renderToString(h(AccountButton));
  assert.equal((html.match(/>Sign in</g) || []).length, 1);
  assert.ok(!/Sign up/.test(html));
  const gate = src('../components/AccountGate.tsx');
  assert.match(gate, /if \(mounted && signedIn\) return <AccountMenu \/>;/);
  for (const s of ['My trips', 'Public trip plans', 'Account and preferences', 'Sign out', 'aria-haspopup="menu"', 'avatarInitial(name, email)']) assert.ok(gate.includes(s), s);
  const top = src('../components/site/SiteTop.tsx');
  assert.match(top, /\{mounted && signedIn && \(\s*<Link href=\{myTripsHref\}/);
});

test('modal: dialog, focus trap, Escape closes, focus returns, phone full-screen sheet', () => {
  const ui = src('../components/auth/AuthUi.tsx');
  assert.match(ui, /role="dialog" aria-modal="true" aria-labelledby=\{titleId\}/);
  assert.match(ui, /e\.key === 'Escape'[\s\S]{0,60}onClose\(\)/);
  assert.match(ui, /Focus trap: Tab and Shift\+Tab cycle inside the dialog/);
  assert.match(ui, /opener\.current\?\.focus/);
  assert.match(ui, /createEmailLinkFlow\(\)/);
  assert.match(ui, /strategy === 'email_link'/);
  assert.match(ui, /handleEmailLinkVerification\(\{ redirectUrlComplete: target, redirectUrl: target \}\)/);
  const css = src('../components/auth/Auth.module.css');
  const phone = css.slice(css.indexOf('@media (max-width: 640px)'));
  assert.match(phone, /\.dialog \{ width: 100%; max-height: none; height: 100dvh; border-radius: 0; \}/);
  assert.match(css, /\.dialog \{[^}]*background: #fff;/);
  assert.match(css, /:global\(\[data-theme='dark'\]\) \.dialog/);
});

test('gates open the same panel with their headline and come back to the action', () => {
  const planner = src('../components/planner/Planner.tsx');
  assert.match(planner, /<b>Create free account to continue planning<\/b>/);
  assert.match(planner, /open\(\{ mode: 'sign-up', context: 'planner', returnTo: '\/planner' \}\)/);
  assert.match(planner, /authUi\.open\(\{ mode: 'sign-in', context: 'pdf', returnTo: `\/\?pdf=\$\{at\}` \}\)/);
  const gate = src('../components/AccountGate.tsx');
  assert.match(gate, /<b>Sign in to download your plan<\/b>/);
  assert.match(gate, /open\(\{ mode: 'sign-in', context: 'pdf', returnTo \}\)/);
  assert.ok(!/SignInButton|SignUpButton|UserButton/.test(gate + planner + src('../components/FujinApp.tsx')), 'no Clerk prebuilt buttons left');
});
