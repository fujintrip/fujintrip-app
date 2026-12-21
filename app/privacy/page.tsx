import { AccountButton } from '../../components/AccountGate';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy — FujinTrip',
  description: 'How FujinTrip handles your searches, saved trips, cookies and advertising.',
};

export default function Privacy() {
  return (
    <div>
      <header><div className="wrap topbar"><div><div className="logo">Fujin<span>Trip</span></div><div className="tag">Ride the wind. Pay less. · fujintrip.com</div></div><AccountButton /></div></header>
      <main className="wrap">
        <section>
          <h1>Privacy Policy</h1>
          <p className="sub">Last updated: December 16, 2026.</p>
          <p>FujinTrip is a travel planning and booking site at fujintrip.com. This policy explains, in plain words, what we collect and what we do with it. We do not sell your personal information.</p>

          <h2 style={{ marginTop: 28 }}>What we collect</h2>
          <p><strong>Searches.</strong> When you search for flights, hotels, cars or other trips, we use the details you entered (where, when, how many travellers) to look up options. Flight searches are sent to our flight supplier (Duffel) to look up fares — only the trip details you entered, nothing else about you.</p>
          <p><strong>Fujin AI chat.</strong> What you type to Fujin AI, and the trip it is working on, is sent to our AI provider (Anthropic) to write the reply. Your conversation is kept in your own browser; we do not keep a copy of the chat on our servers.</p>
          <p><strong>Trip plans and the public trip library.</strong> Each trip plan Fujin AI writes is saved on our servers so you can come back to it. It stays private while you build it. Once every step and day is planned it is <strong>shared anonymously in the public trip library</strong> (fujintrip.com/trips), where other travelers and search engines can see and reuse it, unless you tap &ldquo;Keep private&rdquo;. A shared plan shows the itinerary only: no name, email, phone, home city or address, account or booking references, passport or visa details, health or diet notes, or children&rsquo;s names. We remove these on our servers before anything is shown, listed, indexed, reused or printed. You can make any plan private at any time with &ldquo;Make private&rdquo;, or delete it from My trips. Plans you start from someone else&rsquo;s shared trip stay private unless you share them.</p>
          <p><strong>Trip reviews.</strong> After a trip ends we may ask how it went. If you write a review, it is stored with the trip and, if you choose, published on the trip&rsquo;s page with the display name you pick (or &ldquo;A FujinTrip traveler&rdquo;). Reviews with links, emails or phone numbers are refused, and we may remove reviews that break our rules.</p>
          <p><strong>Accounts.</strong> If you create an account, our sign-in provider (Clerk) handles your email address and sign-in; we receive an account ID to link your saved trips to you.</p>
          <p><strong>Location.</strong> Only if you tap &ldquo;Use my location&rdquo; do we ask your browser for your location, and only to show trips near you. We do not store it or send it anywhere.</p>
          <p><strong>Contact.</strong> If you contact us, we keep only what you send us, to answer you.</p>

          <h2 style={{ marginTop: 28 }}>Cookies and local storage</h2>
          <p>Your Fujin AI conversation is kept in your browser&rsquo;s local storage. We set one functional cookie (<code>fj_owner</code>, a random ID) so the trips you plan without an account stay yours; when you sign in, those trips move to your account. Signing in uses our sign-in provider&rsquo;s cookies. We do not set advertising cookies while advertising is off (see below). If we add analytics later, this policy will say so.</p>

          <h2 style={{ marginTop: 28 }}>Third-party advertising (Google AdSense)</h2>
          <p>Advertising on FujinTrip is currently <strong>off</strong>. No advertising cookies are set and no ad network receives your data from this site.</p>
          <p>When advertising is switched on, we plan to show ads through Google AdSense. Google and its partners may then use cookies to show ads based on your visits to this and other sites. You can opt out of personalised advertising at any time in your <a href="https://adssettings.google.com">Google Ads Settings</a> or at <a href="https://optout.aboutads.info">aboutads.info/choices</a>. Google&rsquo;s own handling of that data is covered by <a href="https://policies.google.com/privacy">Google&rsquo;s Privacy Policy</a>.</p>

          <h2 style={{ marginTop: 28 }}>Booking with suppliers</h2>
          <p>When you book through a supplier (an airline, hotel, car rental company or activity provider), only the details needed for that booking are shared with that supplier, so they can fulfil it. Each supplier has its own privacy policy for what it does with those details.</p>

          <h2 style={{ marginTop: 28 }}>Place, weather and event information</h2>
          <p>To show opening hours, ratings, photos, weather, events and nearby places in your plan, our server looks up the place names and map positions from your plan with these services: Google Maps Platform, Wikipedia and Wikimedia Commons, Open-Meteo, Ticketmaster, Foursquare and OpenStreetMap. We send them only place names, coordinates and dates — never your name, email or account details. Videos and posts from YouTube or TikTok load from those sites when you open them, under their own privacy policies.</p>

          <h2 style={{ marginTop: 28 }}>Your choices</h2>
          <p>You can make a shared plan private, or delete saved trips, at any time from My trips (fujintrip.com/trips?tab=mine). Clearing your browser&rsquo;s storage for fujintrip.com removes your local chat history. You can opt out of personalised ads using the links above. Browsing and reusing shared trips needs no account; continuing a Fujin AI conversation past the free messages needs a free account. To have anything removed, contact us.</p>

          <h2 style={{ marginTop: 28 }}>Changes to this policy</h2>
          <p>If we start collecting anything new — for example, accounts, payments or analytics — we will update this page and change the date above before it takes effect.</p>

          <h2 style={{ marginTop: 28 }}>Contact</h2>
          <p>FujinTrip — fujintrip.com. Contact us at <a href="mailto:fujintrip@gmail.com">fujintrip@gmail.com</a> — see also our <a href="/contact">contact page</a>.</p>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <p><strong>FujinTrip</strong> — Ride the wind. Pay less. Named for Fujin, Japan&rsquo;s wind god.</p>
          <p><a href="/">Back to FujinTrip</a> · <a href="/privacy">Privacy Policy</a></p>
          <p>Prices on this site are planning estimates unless marked live. fujintrip.com</p>
        </div>
      </footer>
    </div>
  );
}
