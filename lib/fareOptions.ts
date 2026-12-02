// Fare options — Layla Phase 1 (Dec 1, 2026). The live fares behind
// the chat's headline pick, as one sortable list.
//
// What it does, and what it never does:
//  - one option per LIVE source (Ignav / LetsFG) with a live or stale
//    itinerary in the anchor. A Duffel test fare is never listed here:
//    a test fare is not a market price, so comparing it with a live
//    fare as if both were bookable would be a lie.
//  - sort: Cheapest by party total, Fastest by total travel time
//    (sum of leg durations). A fare with no duration sorts LAST on
//    Fastest, never on a guessed duration.
//  - the Ignav booking-link request mirrors lib/ignav.ts
//    ignavBookingContext field-for-field (same origin, destination,
//    dates and carrier/flight numbers). This file is client-safe: it
//    imports types only, never the server-side Ignav client.
import type { PriceAnchor } from './priceAnchor';
import type { IgnavItinerary } from './ignav';
import type { LetsfgItinerary } from './letsfg';

export type FareSort = 'cheapest' | 'fastest';

export type FareOption = {
  source: 'ignav' | 'letsfg';
  providerName: string;
  airline: string;
  // Party total for the whole round trip, as quoted by the source.
  price: number;
  // Total travel time in minutes (both legs), undefined when any leg
  // has no duration on record.
  durationMinutes?: number;
  checkedAt: string | null;
  status: 'live' | 'stale';
  // LetsFG's own booking link — absent when LetsFG gives none.
  bookingUrl?: string;
  // Ignav itinerary id — the booking links are fetched on demand
  // with it (each lookup is a billable Ignav request).
  ignavId?: string | null;
  itinerary: IgnavItinerary | LetsfgItinerary;
};

export type IgnavBookingRequest = {
  ignavId: string;
  origin?: string;
  destination?: string;
  departureDate?: string;
  returnDate?: string;
  outboundCarrierCode?: string;
  outboundFlightNumber?: string;
  inboundCarrierCode?: string;
  inboundFlightNumber?: string;
};

function totalDuration(itinerary: IgnavItinerary | LetsfgItinerary): number | undefined {
  const legs = (itinerary as { legs?: { durationMinutes?: number }[] }).legs ?? [];
  if (legs.length === 0) return undefined;
  if (legs.some((leg) => typeof leg.durationMinutes !== 'number')) return undefined;
  return legs.reduce((sum, leg) => sum + (leg.durationMinutes ?? 0), 0);
}

export function fareOptionsFromAnchor(anchor: PriceAnchor | null): FareOption[] {
  if (!anchor) return [];
  const options: FareOption[] = [];
  for (const s of anchor.sources) {
    if (s.source !== 'ignav' && s.source !== 'letsfg') continue;
    if (s.status !== 'live' && s.status !== 'stale') continue;
    if (!s.itinerary) continue;
    const itinerary = s.itinerary;
    options.push({
      source: s.source,
      providerName: s.source === 'ignav' ? 'Ignav' : 'LetsFG',
      airline: s.out[0]?.airline ?? '—',
      price: itinerary.price,
      durationMinutes: totalDuration(itinerary),
      checkedAt: s.observedAt,
      status: s.status,
      ...(s.source === 'letsfg' && s.bookingUrl ? { bookingUrl: s.bookingUrl } : {}),
      ...(s.source === 'ignav' ? { ignavId: (itinerary as IgnavItinerary).ignavId } : {}),
      itinerary,
    });
  }
  return options;
}

export function sortFareOptions(options: FareOption[], sort: FareSort): FareOption[] {
  const sorted = [...options];
  if (sort === 'cheapest') {
    sorted.sort((a, b) => a.price - b.price);
  } else {
    sorted.sort((a, b) => {
      const aDur = a.durationMinutes ?? Number.POSITIVE_INFINITY;
      const bDur = b.durationMinutes ?? Number.POSITIVE_INFINITY;
      return aDur - bDur || a.price - b.price;
    });
  }
  return sorted;
}

// The on-demand Ignav booking-link request for an itinerary — mirrors
// ignavBookingContext in lib/ignav.ts. Null when the itinerary has no
// Ignav id: no link can be fetched, so the UI shows no button at all
// instead of a dead one.
export function ignavBookingRequest(itinerary: IgnavItinerary): IgnavBookingRequest | null {
  if (!itinerary.ignavId) return null;
  const firstLeg = itinerary.legs[0];
  const lastLeg = itinerary.legs[itinerary.legs.length - 1];
  const firstSeg = firstLeg?.segments?.[0];
  const lastSeg = lastLeg?.segments?.[lastLeg.segments.length - 1];
  const secondLegFirstSeg = itinerary.legs[1]?.segments?.[0];
  return {
    ignavId: itinerary.ignavId,
    ...(firstSeg?.from ? { origin: firstSeg.from } : {}),
    ...(lastSeg?.to ? { destination: lastSeg.to } : {}),
    ...(firstSeg?.departIso ? { departureDate: firstSeg.departIso.slice(0, 10) } : {}),
    ...(itinerary.legs.length > 1 && secondLegFirstSeg?.departIso ? { returnDate: secondLegFirstSeg.departIso.slice(0, 10) } : {}),
    ...(firstSeg?.carrierCode ? { outboundCarrierCode: firstSeg.carrierCode } : {}),
    ...(firstSeg?.flightNumber ? { outboundFlightNumber: firstSeg.flightNumber } : {}),
    ...(secondLegFirstSeg?.carrierCode ? { inboundCarrierCode: secondLegFirstSeg.carrierCode } : {}),
    ...(secondLegFirstSeg?.flightNumber ? { inboundFlightNumber: secondLegFirstSeg.flightNumber } : {}),
  };
}
