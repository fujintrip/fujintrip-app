// The one site footer (Dec 21, 2026): book, company, help, popular routes,
// account, and the partner disclosure. Pages may add a row (children).
import type { ReactNode } from 'react';
import { BOOK_MENU } from '../../lib/siteMenu';
import { popularRoutePages } from '../../lib/routePages';
import { BrandLogo } from '../brand/BrandArt';

export default function SiteFooter({ children }: { children?: ReactNode }) {
  return (
    <footer className="site-footer">
      <div className="wrap">
        <a href="/" className="site-footer-logo" aria-label="Fujin home">
          <span className="site-footer-mark"><BrandLogo size={64} alt="" lazy /></span>
          <span>
            Fujin
          </span>
        </a>
        <div className="footer-cols">
          <div className="footer-col">
            <h3>Book</h3>
            <ul>
              {BOOK_MENU.map((m) => (
                <li key={m.href}>
                  <a href={m.href}>{m.label}</a>
                </li>
              ))}
            </ul>
          </div>
          <div className="footer-col">
            <h3>Plan</h3>
            <ul>
              <li>
                <a href="/planner">AI Planner</a>
              </li>
              <li>
                <a href="/search">Search everything</a>
              </li>
              <li>
                <a href="/trips?tab=mine">My trips</a>
              </li>
              <li>
                <a href="/account">Account and preferences</a>
              </li>
            </ul>
          </div>
          <div className="footer-col">
            <h3>Company</h3>
            <ul>
              <li>
                <a href="/about">About</a>
              </li>
              <li>
                <a href="/community">Community</a>
              </li>
              <li>
                <a href="/reels">Reels</a>
              </li>
              <li>
                <a href="/contact">Contact</a>
              </li>
            </ul>
          </div>
          <div className="footer-col">
            <h3>Help</h3>
            <ul>
              <li>
                <a href="/faq">FAQ</a>
              </li>
              <li>
                <a href="/faq#cancellation">Cancellation</a>
              </li>
              <li>
                <a href="/faq#pricing">How pricing works</a>
              </li>
              <li>
                <a href="/privacy">Privacy Policy</a>
              </li>
            </ul>
          </div>
          <div className="footer-col">
            <h3>Popular routes</h3>
            <ul>
              {popularRoutePages().map((p) => (
                <li key={p.slug}>
                  <a href={`/routes/${p.slug}`}>
                    {p.from} to {p.to}
                  </a>
                </li>
              ))}
              <li>
                <a href="/routes">All routes</a>
              </li>
            </ul>
          </div>
        </div>
        {children}
        <p>
          <strong>Fujin</strong> — Ride the wind. Pay less. Travel globally, act locally.
        </p>
        <p>You book and pay on each partner&apos;s site. Fujin may earn a commission on some partner links; it costs you nothing extra. Prices are planning estimates unless marked live.</p>
        <p>
          Contact: <a href="mailto:info@fujintrip.com">info@fujintrip.com</a>
        </p>
        <p>Photo credits are on each photo (Wikimedia Commons / Unsplash).</p>
        <p className="site-footer-legal">© {new Date().getFullYear()} Fujin. All rights reserved. Fujin is operated by Car Source LLC. Fujin is not a travel agent of record: you book with each partner.</p>
      </div>
    </footer>
  );
}
