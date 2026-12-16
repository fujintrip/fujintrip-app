import { NextResponse } from 'next/server';
import type { AffiliateConfig } from '../../../lib/bookLinks';
import { liteApiConfigured, liteApiEnv } from '../../../lib/liteapi';
import { googlePlacesConfigured } from '../../../lib/googlePlaces';
import { LINK_SOURCES } from '../../../lib/linkSources';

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
  const clean = (name: string) => {
    const v = (process.env[name] ?? '').trim();
    return v ? v : undefined;
  };
  const affiliates: AffiliateConfig = {
    bookingAid: clean('BOOKING_AFFILIATE_ID'),
    expediaId: clean('EXPEDIA_AFFILIATE_ID'),
    expediaCreativeRef: clean('EXPEDIA_CREATIVE_REF'),
    fareHarborLink: clean('FAREHARBOR_AFFILIATE_LINK'),
    civitatisId: clean('CIVITATIS_AFFILIATE_ID'),
    klookId: clean('KLOOK_AFFILIATE_ID'),
    getyourguideId: clean('GETYOURGUIDE_PARTNER_ID'),
    discovercarsId: clean('DISCOVERCARS_AFFILIATE_ID'),
    walksDevourLink: clean('WALKS_DEVOUR_AFFILIATE_LINK'),
    travelpayoutsMarker: clean('TRAVELPAYOUTS_MARKER'),
    travelpayoutsPrograms: {
      airalo: clean('TRAVELPAYOUTS_PROGRAM_AIRALO'),
      welcomepickups: clean('TRAVELPAYOUTS_PROGRAM_WELCOMEPICKUPS'),
      prioritypass: clean('TRAVELPAYOUTS_PROGRAM_PRIORITYPASS'),
    },
    slots: Object.fromEntries(
      LINK_SOURCES.filter((s) => s.slotEnv).map((s) => [s.slotEnv as string, clean(s.slotEnv as string)])
    ),
  };
  return NextResponse.json({
    affiliates,
    stays: { configured: liteApiConfigured(), env: liteApiEnv() },
    ratings: { configured: googlePlacesConfigured() },
  });
}
