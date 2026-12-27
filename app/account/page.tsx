import type { Metadata } from 'next';
import FujinApp from '../../components/FujinApp';
import { ACCOUNT_TITLE } from '../../lib/pageTitles';

export const metadata: Metadata = { title: ACCOUNT_TITLE };

// My Trips lives here now (UX direction, Nov 19 2026 — P1-1): the
// trips, preferences, emergency contact, embassy number and price
// watches are an account page, not a homepage band. Everything is
// still on this device until sign-in lands — the page says so.
export default function AccountPage() {
  return <FujinApp variant="account" />;
}
