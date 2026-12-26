// Shared server page for /sign-in, /sign-up and /sign-in/verify (Dec 25
// 2026 redesign; honest states kept from Dec 16): no Clerk keys → "isn't
// available yet"; a key for another domain (the DigitalOcean preview) →
// where sign-in works; otherwise the Fujin email-link panel. The header,
// the PDF gate and the planner gate open the very same panel as a modal.
import { clerkKeyDomain, clerkUsableOnHost, isClerkConfigured } from '../../lib/auth';
import { requestHost } from '../../lib/owner';
import SiteTop from '../site/SiteTop';
import { AuthPageClient } from './AuthPageClient';

export function AuthPage({ mode, returnTo, verify = false }: { mode: 'sign-in' | 'sign-up'; returnTo?: string | null; verify?: boolean }) {
  const pk = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const availability = !isClerkConfigured(pk) ? 'off' : !clerkUsableOnHost(pk, requestHost()) ? 'wrong-host' : 'ok';
  return (
    <>
      <SiteTop />
      <AuthPageClient mode={mode} availability={availability} domain={clerkKeyDomain(pk)} returnTo={returnTo ?? null} verify={verify} />
    </>
  );
}
