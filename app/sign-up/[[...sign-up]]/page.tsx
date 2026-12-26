import type { Metadata } from 'next';
import { AuthPage } from '../../../components/auth/AuthPage';

// Sign-up: Clerk's prebuilt form (email magic link), or an honest
// message where it can't work — never a blank page. See AuthPage.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Fujin — Create an account' };

export default function SignUpPage() {
  return <AuthPage mode="sign-up" />;
}
