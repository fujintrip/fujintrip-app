import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth/AuthPage';

// Sign-up: the Fujin email-link panel (Dec 25 2026), or an honest
// message where it can't work — never a blank page. See AuthPage.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fujin — Create an account' };

type Props = { params?: { 'sign-up'?: string[] }; searchParams?: Record<string, string | string[] | undefined> };

export default function SignUpPage({ searchParams }: Props) {
  const r = searchParams?.redirect_url;
  return <AuthPage mode="sign-up" returnTo={Array.isArray(r) ? r[0] : r ?? null} verify={false} />;
}
