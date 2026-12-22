// Google Tag Manager (Dec 21, 2026) — DORMANT unless NEXT_PUBLIC_GTM_ID
// holds a real container id (GTM-XXXXXXX). With no id nothing loads and
// no dataLayer exists. The container itself (tags, triggers, consent)
// is configured in GTM by the owner; this file only loads it.
import PartnerClickTracker from './PartnerClickTracker';

// Read as process.env.NEXT_PUBLIC_GTM_ID literally: Next.js bakes in
// NEXT_PUBLIC_ values only where they are written that way.
export function gtmId(raw: string | undefined = process.env.NEXT_PUBLIC_GTM_ID): string | null {
  const v = (raw ?? '').trim();
  return /^GTM-[A-Z0-9]{4,12}$/.test(v) ? v : null;
}

// Google's standard container snippet; the id is validated above, so it
// is safe to inline.
export function gtmSnippet(id: string): string {
  return `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');`;
}

export function GtmHead() {
  const id = gtmId();
  if (!id) return null;
  return <script id="gtm" dangerouslySetInnerHTML={{ __html: gtmSnippet(id) }} />;
}

export function GtmBody() {
  const id = gtmId();
  if (!id) return null;
  return (
    <>
      <noscript>
        <iframe
          src={`https://www.googletagmanager.com/ns.html?id=${id}`}
          height="0"
          width="0"
          style={{ display: 'none', visibility: 'hidden' }}
          title="Google Tag Manager"
        />
      </noscript>
      <PartnerClickTracker />
    </>
  );
}
