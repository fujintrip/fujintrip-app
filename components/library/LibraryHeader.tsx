import Link from 'next/link';
import { AccountButton } from '../AccountGate';
import s from './Library.module.css';
import { BOOK_MENU } from '../../lib/siteMenu';

export default function LibraryHeader({ active }: { active?: 'library' | 'mine' }) {
  return (
    <header className={s.top}>
      <Link href="/" className={s.logo} aria-label="FujinTrip home">
        <span className={s.logoMark}>風</span>
        <span>
          Fujin<b>Trip</b>
        </span>
      </Link>
      <nav className={s.topNav} aria-label="Book by category">
        {BOOK_MENU.filter((m) => m.href !== '/trips').map((m) => (
          <Link key={m.href} href={m.href} className={s.menuItem}>
            {m.label}
          </Link>
        ))}
        <Link href="/trips" className={active === 'library' ? s.on : ''}>
          Trips
        </Link>
        <Link href="/trips?tab=mine" className={active === 'mine' ? s.on : ''}>
          My trips
        </Link>
        <Link href="/community">Community</Link>
      </nav>
      <AccountButton />
      <Link href="/" className={s.cta}>
        <span className={s.wide}>Plan with Fujin AI</span>
        <span className={s.narrow}>Plan</span>
      </Link>
    </header>
  );
}
