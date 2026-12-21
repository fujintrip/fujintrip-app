// Shared server page for /sign-in and /sign-up (Dec 16, 2026).
// Three honest states, never a blank page:
//  1. no Clerk keys → "isn't set up yet";
//  2. keys, but this host isn't the production key's domain (the
//     DigitalOcean preview) → Clerk would refuse every request, so say
//     where sign-in works and link there;
//  3. otherwise → Clerk's prebuilt form (magic link when the Clerk
//     dashboard has "Email verification link" on), with a loading line
//     and a fallback if it fails to draw.
import { clerkKeyDomain, clerkUsableOnHost, isClerkConfigured } from '../../lib/auth';
import { requestHost } from '../../lib/owner';
import { ClerkAuthBox } from './ClerkAuthBox';

export function AuthPage({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const word = mode === 'sign-in' ? 'Sign in' : 'Sign up';
  const wrap = { maxWidth: 560, padding: '48px 16px', margin: '0 auto' } as const;
  if (!isClerkConfigured(pk)) {
    return (
      <main className="wrap" style={wrap}>
        <h1>{word} isn&apos;t available right now</h1>
        <p>
          Sign-in isn&apos;t switched on for this copy of FujinTrip yet. Downloading a PDF needs an account, so that has to wait. Your trip stays
          saved on this device, and planning works as normal.
        </p>
        <p>
          <a href="/">Back to FujinTrip</a>
        </p>
      </main>
    );
  }
  const domain = clerkKeyDomain(pk);
  const site = domain ? `https://${domain}` : 'https://fujintrip.com';
  if (!clerkUsableOnHost(pk, requestHost())) {
    return (
      <main className="wrap" style={wrap}>
        <h1>{word} works on {domain}</h1>
        <p>
          This is a test copy of FujinTrip, and accounts only work on {domain}. Downloading a PDF needs an account, so it isn&apos;t available
          here. You can plan without one, and your trip stays saved on this device. Trips made here don&apos;t move to the main site.
        </p>
        <p>
          <a href={`${site}/${mode}`}>{word} on {domain} →</a>
        </p>
        <p>
          <a href="/planner">Back to planning</a>
        </p>
      </main>
    );
  }
  return (
    <main className="wrap" style={{ display: 'flex', justifyContent: 'center', padding: '48px 16px' }}>
      <ClerkAuthBox mode={mode} siteUrl={site} />
    </main>
  );
}
