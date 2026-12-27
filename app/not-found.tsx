import type { Metadata } from 'next';
import SiteTop from '../components/site/SiteTop';
import SiteFooter from '../components/site/SiteFooter';

// A branded page for any address that doesn't exist (review, Dec 27 2026:
// /terms showed Next.js's plain 404). It says so and offers the two ways on.
export const metadata: Metadata = {
  title: 'Page not found | Fujin',
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div>
      <SiteTop />
      <main className="wrap" data-testid="not-found">
        <section>
          <h1>We couldn&rsquo;t find that page</h1>
          <p className="sub">The link may be old, or the page may have moved.</p>
          <p>
            <a className="primary" href="/search">
              Search flights and stays
            </a>{' '}
            <a className="ghost" href="/planner">
              Plan a trip with Fujin AI
            </a>
          </p>
          <p>
            Or go to the <a href="/">home page</a>, read the <a href="/faq">FAQ</a> or <a href="/contact">contact us</a>.
          </p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
