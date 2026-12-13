import Link from 'next/link';
import s from './Library.module.css';

export default function LibraryHeader({ active }: { active?: 'library' | 'mine' }) {
  return (
    <header className={s.top}>
      <Link href="/" className={s.logo} aria-label="FujinTrip home">
        <span className={s.logoMark}>風</span>
        <span>
          Fujin<b>Trip</b>
        </span>
      </Link>
      <nav className={s.topNav}>
        <Link href="/trips" className={active === 'library' ? s.on : ''}>
          Trip library
        </Link>
        <Link href="/trips?tab=mine" className={active === 'mine' ? s.on : ''}>
          My trips
        </Link>
        <Link href="/community">Community</Link>
      </nav>
      <Link href="/" className={s.cta}>
        Plan with Fujin AI
      </Link>
    </header>
  );
}
