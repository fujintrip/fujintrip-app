import SiteTop from '../../components/site/SiteTop';
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Contact — FujinTrip',
  description: 'How to reach the FujinTrip team.',
};

export default function Contact() {
  return (
    <div>
      <SiteTop />
      <main className="wrap">
        <section>
          <h1>Contact us</h1>
          <p className="sub">Email is the fastest way to reach us.</p>
          <p>
            Email us at <a href="mailto:fujintrip@gmail.com">fujintrip@gmail.com</a>.
          </p>
          <p>If your question is about a trip, include your destination and dates so we can answer it properly. For questions about prices, accounts or the plan PDF, our <a href="/faq">FAQ</a> may already have the answer.</p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
