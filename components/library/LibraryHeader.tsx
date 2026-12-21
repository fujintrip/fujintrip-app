// The trip library, trip pages and plain category pages use the one site
// header (Dec 21, 2026). The name stays so every page that imports it moves.
import SiteTop from '../site/SiteTop';

export default function LibraryHeader({ active }: { active?: 'library' | 'mine' | string }) {
  const href = active === 'library' ? '/trips' : active === 'mine' ? '/trips?tab=mine' : active;
  return <SiteTop active={href} />;
}
