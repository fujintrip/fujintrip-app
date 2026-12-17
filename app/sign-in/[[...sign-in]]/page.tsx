import { AuthPage } from '../../../components/auth/AuthPage';

// Sign-in: Clerk's prebuilt form (email magic link), or an honest
// message where it can't work — never a blank page. See AuthPage.
export const dynamic = 'force-dynamic';

export default function SignInPage() {
  return <AuthPage mode="sign-in" />;
}
