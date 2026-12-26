import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth/AuthPage';

// Sign-in: the Fujin email-link panel (Dec 25 2026), or an honest
// message where it can't work — never a blank page. See AuthPage.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fujin — Sign in' };

type Props = { params?: { 'sign-in'?: string[] }; searchParams?: Record<string, string | string[] | undefined> };

export default function SignInPage({ params, searchParams }: Props) {
  const r = searchParams?.redirect_url;
  return <AuthPage mode="sign-in" returnTo={Array.isArray(r) ? r[0] : r ?? null} verify={params?.['sign-in']?.[0] === 'verify'} />;
}
