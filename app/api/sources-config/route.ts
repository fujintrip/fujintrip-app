import { NextResponse } from 'next/server';
import type { AffiliateConfig } from '../../../lib/bookLinks';
import { liteApiConfigured, liteApiEnv } from '../../../lib/liteapi';
import { googlePlacesConfigured } from '../../../lib/googlePlaces';
import { affiliatesFromEnv } from '../../../lib/affiliateEnv';

/**
 * GET /api/sources-config — which planning sources are connected
 * (connect-sources build, Dec 9, 2026).
 *
 * Returns the PUBLIC affiliate configuration (IDs that ride in the
 * outbound links themselves) plus configured flags for the keyed
 * sources. No API key or secret is ever included: LITEAPI_API_KEY
 * and GOOGLE_PLACES_API_KEY stay server-side; the client only
 * learns whether stays/ratings will answer and whether LiteAPI is
 * sandbox (test data) or production.
 *
 * Env vars (user sets in DigitalOcean after free signups — see
 * files/connect-sources-user-steps.md):
 *  EXPEDIA_AFFILIATE_ID, FAREHARBOR_AFFILIATE_LINK (dashboard link
 *  template, {city} placeholder), CIVITATIS_AFFILIATE_ID,
 *  KLOOK_AFFILIATE_ID (optional override; AID 148236 built in),
 *  GETYOURGUIDE_PARTNER_ID (optional override; OAG9JIZ built in),
 *  DISCOVERCARS_AFFILIATE_ID (optional override; fujintrip built in),
 *  WALKS_DEVOUR_AFFILIATE_LINK (template), TRAVELPAYOUTS_MARKER,
 *  TRAVELPAYOUTS_PROGRAM_AIRALO / _WELCOMEPICKUPS / _PRIORITYPASS.
 *  Pending-source slots (lib/linkSources.ts): OMIO_AFFILIATE_LINK,
 *  MOZIO_AFFILIATE_LINK, RAIL_EUROPE_AFFILIATE_LINK,
 *  CRUISEBOUND_AFFILIATE_LINK, ETRAVELI_AFFILIATE_LINK,
 *  TIQETS_AFFILIATE_LINK — tracked links pasted after approval;
 *  empty = no link shown.
 */

// Env is read per request: DigitalOcean RUN_TIME variables must
// apply without a rebuild.
export const dynamic = 'force-dynamic';

export async function GET() {
  const affiliates: AffiliateConfig = affiliatesFromEnv();
  return NextResponse.json({
    affiliates,
    stays: { configured: liteApiConfigured(), env: liteApiEnv() },
    ratings: { configured: googlePlacesConfigured() },
  });
}
