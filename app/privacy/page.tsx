import SiteTop from '../../components/site/SiteTop';
import SiteFooter from '../../components/site/SiteFooter';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Fujin — Privacy Policy',
  description: 'How Fujin handles your searches, saved trips, cookies and advertising.',
};

export default function Privacy() {
  return (
    <div>
      <SiteTop />
      <main className="wrap">
        <section>
          <h1>Privacy Policy</h1>
          <p className="sub">Last updated: December 27, 2026.</p>
          <p>Fujin is a travel planning and booking site at fujintrip.com. Fujin is operated by Car Source LLC. This policy explains, in plain words, what we collect and what we do with it. We do not sell your personal information.</p>

          <h2 style={{ marginTop: 28 }}>What we collect</h2>
          <p><strong>Searches.</strong> When you search for flights, hotels, cars or other trips, we use the details you entered (where, when, how many travellers) to look up options. Flight searches are sent to our flight supplier (Duffel) to look up fares — only the trip details you entered, nothing else about you.</p>
          <p><strong>Fujin AI chat.</strong> What you type to Fujin AI, and the trip it is working on, is sent to our AI provider (Anthropic) to write the reply. Your conversation is kept in your own browser; we do not keep a copy of the chat on our servers.</p>
          <p><strong>Trip plans and the public trip library.</strong> Each trip plan Fujin AI writes is saved on our servers so you can come back to it. <strong>Your plans are private unless you share them.</strong> Nothing is shared automatically: a plan appears in the public trip library (fujintrip.com/trips), where other travellers and search engines can see and reuse it, only after you finish it and choose &ldquo;Share in the trip library&rdquo;. Plans you start from someone else&rsquo;s shared trip stay private. You can make a shared plan private again at any time with &ldquo;Make private&rdquo;, or delete it from My trips; it then disappears from the library and its page is no longer available to others.</p>
          <p><strong>What a shared plan hides.</strong> A shared plan shows the itinerary only: places, days, timings, tips, food and price estimates. We hide, on our servers, before anything is shown, listed, indexed, reused or printed:</p>
          <ul>
            <li>names (yours and anyone you mention) and the name on your account &mdash; a shared plan says &ldquo;A Fujin traveller&rdquo;;</li>
            <li>email addresses, phone numbers and other contact details;</li>
            <li>your home city and departure airport;</li>
            <li>exact travel dates &mdash; shown only as the month and the trip&rsquo;s length, for example &ldquo;May 2027 &middot; 5 days&rdquo;;</li>
            <li>street addresses and room or apartment numbers;</li>
            <li>booking, confirmation, order, ticket and reservation numbers, and passport or visa numbers;</li>
            <li>children&rsquo;s ages, health, diet and accessibility notes, your exact budget, and any private notes;</li>
            <li>links that carry your dates, airports, account or booking details.</li>
          </ul>
          <p><strong>Trip reviews.</strong> After a trip ends we may ask how it went. If you write a review, it is stored with the trip and, if you choose, published on the trip&rsquo;s page with the display name you pick (or &ldquo;A Fujin traveller&rdquo;). Reviews with links, emails or phone numbers are refused, and we may remove reviews that break our rules.</p>
          <p><strong>Accounts.</strong> If you create an account, our sign-in provider (Clerk) handles your email address and sign-in; we receive an account ID to link your saved trips to you.</p>
          <p><strong>Location.</strong> Only if you tap &ldquo;Use my location&rdquo; do we ask your browser for your location, and only to show trips near you. We do not store it or send it anywhere.</p>
          <p><strong>Contact.</strong> If you contact us, we keep only what you send us, to answer you.</p>

          <h2 style={{ marginTop: 28 }}>Cookies and local storage</h2>
          <p>Your Fujin AI conversation is kept in your browser&rsquo;s local storage. We set one functional cookie (<code>fj_owner</code>, a random ID) so the trips you plan without an account stay yours; when you sign in, those trips move to your account. Signing in uses our sign-in provider&rsquo;s cookies. We do not set advertising cookies while advertising is off (see below). If we add analytics later, this policy will say so.</p>

          <h2 style={{ marginTop: 28 }}>Third-party advertising (Google AdSense)</h2>
          <p>Advertising on Fujin is currently <strong>off</strong>. No advertising cookies are set and no ad network receives your data from this site.</p>
          <p>When advertising is switched on, we plan to show ads through Google AdSense. Google and its partners may then use cookies to show ads based on your visits to this and other sites. You can opt out of personalised advertising at any time in your <a href="https://adssettings.google.com">Google Ads Settings</a> or at <a href="https://optout.aboutads.info">aboutads.info/choices</a>. Google&rsquo;s own handling of that data is covered by <a href="https://policies.google.com/privacy">Google&rsquo;s Privacy Policy</a>.</p>

          <h2 style={{ marginTop: 28 }}>Booking with suppliers</h2>
          <p>When you book through a supplier (an airline, hotel, car rental company or activity provider), only the details needed for that booking are shared with that supplier, so they can fulfil it. Each supplier has its own privacy policy for what it does with those details.</p>

          <h2 style={{ marginTop: 28 }}>Place, weather and event information</h2>
          <p>To show opening hours, ratings, photos, weather, events and nearby places in your plan, our server looks up the place names and map positions from your plan with these services: Google Maps Platform, Wikipedia and Wikimedia Commons, Open-Meteo, Ticketmaster, Foursquare and OpenStreetMap. We send them only place names, coordinates and dates — never your name, email or account details. Videos and posts from YouTube or TikTok load from those sites when you open them, under their own privacy policies.</p>

          <h2 style={{ marginTop: 28 }}>Your choices</h2>
          <p>Your plans are private unless you share them. You can make a shared plan private, or delete saved trips, at any time from My trips (fujintrip.com/trips?tab=mine). Clearing your browser&rsquo;s storage for fujintrip.com removes your local chat history. You can opt out of personalised ads using the links above. Browsing and reusing shared trips needs no account; continuing a Fujin AI conversation past the free messages needs a free account. To have anything removed, contact us.</p>

          <h2 style={{ marginTop: 28 }}>Changes to this policy</h2>
          <p>If we start collecting anything new — for example, accounts, payments or analytics — we will update this page and change the date above before it takes effect.</p>

          <h2 style={{ marginTop: 28 }}>Contact</h2>
          <p>Fujin — fujintrip.com, operated by Car Source LLC. Contact us at <a href="mailto:info@fujintrip.com">info@fujintrip.com</a> — see also our <a href="/contact">contact page</a>.</p>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
