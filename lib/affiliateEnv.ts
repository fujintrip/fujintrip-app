// The public affiliate configuration, read from env per request
// (Dec 16, 2026). Shared by GET /api/sources-config (the page) and the
// PDF download (server), so both build the same tracked links. No
// secret is ever included: these IDs ride in the links themselves.
import type { AffiliateConfig } from './bookLinks';
import { LINK_SOURCES } from './linkSources';
import { omioPromoEnabledFromEnv } from './omioPromo';

export function affiliatesFromEnv(env: Record<string, string | undefined> = process.env): AffiliateConfig {
  const clean = (name: string) => {
    const v = (env[name] ?? '').trim();
    return v ? v : undefined;
  };
  return {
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
      aviasales: clean('TRAVELPAYOUTS_PROGRAM_AVIASALES'),
    },
    aviasalesTemplate: clean('AVIASALES_LINK_TEMPLATE'),
    omioPromo: omioPromoEnabledFromEnv(env),
    tiqetsLink: clean('TIQETS_AFFILIATE_LINK'),
    cruiseboundLink: clean('CRUISEBOUND_AFFILIATE_LINK'),
    slots: Object.fromEntries(LINK_SOURCES.filter((s) => s.slotEnv).map((s) => [s.slotEnv as string, clean(s.slotEnv as string)])),
  };
}
