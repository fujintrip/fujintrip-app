// Plan download (Dec 15, 2026).
//
// Today: a signed-in traveller downloads THEIR OWN saved plan free, as a
// PDF with the same lines and tracked links as the page. Someone else's public plan is read on its public page.
//
// LATER (design hook only — no checkout exists): a paid, polished plan
// download at $2.99 via Stripe. PAID_PLAN_DOWNLOAD.enabled stays false
// until checkout is built and the owner approves; nothing in the app
// charges or shows a price for it today.
import type { TripPlan } from './tripPlan';
import { chosenTotal, formatUsd, tripNights } from './tripPlan';
import { coveredNights } from './offerGuard';
import type { AffiliateConfig } from './bookLinks';
import { assemblePlan, type PlanLine } from './planAssembly';
import { coverage, sourceLine } from './priceLabel';
import { perDayLine } from './dayPlan';
import { PdfDoc } from './pdf';
import { STEP_SHORT, type StepKey } from './plannerUi';

export const PAID_PLAN_DOWNLOAD = {
  priceUsd: 2.99,
  enabled: false, // LATER: flip only when Stripe checkout for it exists
  note: 'Paid plan download (Stripe, $2.99) is planned — not built.',
} as const;

export type DownloadAccess =
  | { kind: 'free' } // own plan
  | { kind: 'sign_in' } // signed out, or sign-in can't work here
  | { kind: 'not_available'; paidLater: typeof PAID_PLAN_DOWNLOAD }; // not their plan

export function downloadAccess(input: { isOwner: boolean; authConfigured: boolean; signedIn: boolean; isPublic?: boolean }): DownloadAccess {
  // A PDF always needs an account (owner, Dec 20, 2026), also on a host
  // where nobody can sign in: no free copy there either.
  if (!input.authConfigured || !input.signedIn) return { kind: 'sign_in' };
  // Your own plan, or a plan its traveler shared in the library.
  if (input.isOwner || input.isPublic) return { kind: 'free' };
  return { kind: 'not_available', paidLater: PAID_PLAN_DOWNLOAD };
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

export function downloadFileName(plan: TripPlan): string {
  const slug = plan.title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .slice(0, 60);
  return `fujintrip-${slug || 'trip'}.pdf`;
}

/**
 * The plan as a PDF (Dec 16, 2026): route, day by day, food, every
 * booking link clickable on its own line (the same lines the page shows,
 * with disclosures), price estimates and tips.
 */
/** A licensed photo for the PDF, with its credit (Wikimedia Commons). */
export type PdfPhoto = { jpeg: Uint8Array; caption: string; credit: string; creditUrl: string | null };

const COST_NAMES: Record<string, string> = { flights: 'Flights', stay: 'Stays', arrival: 'Airport transfers', ground: 'Getting around', activities: 'Things to do', food: 'Food', cruise: 'Cruise' };

/** The picks' costs by kind, in plan order; only kinds with a price. */
export function costRows(chosen: { step: string; usd: number | null; priceKind: string; own: boolean }[]): { name: string; usd: number; count: number; live: boolean; estimate: boolean }[] {
  const out = new Map<string, { name: string; usd: number; count: number; live: boolean; estimate: boolean }>();
  for (const c of chosen) {
    if (c.own || c.usd === null || c.usd <= 0 || !COST_NAMES[c.step]) continue;
    const r = out.get(c.step) ?? { name: COST_NAMES[c.step], usd: 0, count: 0, live: false, estimate: false };
    r.usd += c.usd;
    r.count += 1;
    if (c.priceKind === 'live') r.live = true;
    else r.estimate = true;
    out.set(c.step, r);
  }
  return Object.keys(COST_NAMES).flatMap((k) => (out.has(k) ? [out.get(k) as { name: string; usd: number; count: number; live: boolean; estimate: boolean }] : []));
}

export function planToPdf(
  plan: TripPlan,
  affiliates: AffiliateConfig,
  opts: { pageUrl?: string; generatedAt?: Date; cover?: PdfPhoto | null; photos?: Record<string, PdfPhoto> } = {}
): Uint8Array {
  const when = (opts.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const doc = new PdfDoc(`Planned with FujinTrip · ${when}`);
  const nights = tripNights(plan);
  const party = `${plan.adults} adult${plan.adults === 1 ? '' : 's'}${plan.children ? `, ${plan.children} child${plan.children === 1 ? '' : 'ren'}` : ''}`;
  const dates = plan.startDate ? `${plan.startDate}${plan.endDate ? ` to ${plan.endDate}` : ''}` : 'Dates to be decided';
  doc.text(plan.title, { size: 20, bold: true, gapAfter: 4 });
  doc.text(`${dates} · ${nights} night${nights === 1 ? '' : 's'} · ${party} · ${plan.pace} pace`, { size: 10.5, color: [0.36, 0.4, 0.45], gapAfter: 8 });
  const credit = (p: PdfPhoto) => {
    const line = `Photo: ${p.caption} · ${p.credit}`;
    if (p.creditUrl) doc.link(line, p.creditUrl, { size: 8 });
    else doc.text(line, { size: 8, color: [0.42, 0.46, 0.52] });
  };
  if (opts.cover && doc.image(opts.cover.jpeg, { maxHeight: 200 })) credit(opts.cover);
  if (plan.summary) doc.text(plan.summary, { gapAfter: 6 });

  // The same lines as the page: what the traveler picked, each with its
  // price label and its own clickable tracked link.
  const chosen = plan.chosen ?? [];
  const view = assemblePlan(plan, chosen, affiliates);
  const grey: [number, number, number] = [0.36, 0.4, 0.45];
  if (view.fromPicks) {
    const tot = chosenTotal(chosen);
    doc.heading('Your choices');
    if (tot.totalUsd > 0) {
      doc.text(
        `All-in for your choices: ${formatUsd(tot.totalUsd)}${tot.liveUsd && tot.estimateUsd ? ` (live ${formatUsd(tot.liveUsd)} + estimates ${formatUsd(tot.estimateUsd)})` : tot.liveUsd ? ' (live prices)' : ' (estimates)'}${tot.unpriced - view.extras.length > 0 ? ` · ${tot.unpriced - view.extras.length} not priced` : ''}`,
        { bold: true, size: 11.5, gapAfter: 1 }
      );
    }
    const covers = coverage(chosen, coveredNights(plan, chosen));
    doc.text(`Covered: ${covers.covered}. Not covered: ${covers.not}.`, { size: 9.5, color: grey });
    const each = perDayLine(plan, chosen);
    if (each) doc.text(`${each}.`, { size: 9.5, color: grey });
    // Costs at a glance, by what they are for.
    const rows = costRows(chosen);
    if (rows.length > 1) {
      for (const r of rows) doc.text(`${r.name}: ${formatUsd(r.usd)}${r.estimate ? (r.live ? ' (part estimate)' : ' (estimate)') : ' (live)'}${r.count > 1 ? ` · ${r.count} items` : ''}`, { indent: 10, size: 10, gapAfter: 0 });
      doc.gap(3);
    }
    doc.text('Prices are as checked and can change. You book and pay on each partner’s site; FujinTrip never takes payment.', { size: 9, color: grey });
  }
  const line = (l: PlanLine) => {
    const c = l.item;
    const price = c ? (c.usd === null ? (c.step === 'extras' ? '' : ' · no price yet') : ` · ${c.priceKind === 'estimate' && c.usd > 0 ? '~' : ''}${c.usd === 0 ? 'free' : formatUsd(c.usd)}`) : l.estPerPerson === null ? '' : l.estPerPerson === 0 ? ' · free' : ` · ~${formatUsd(l.estPerPerson)} pp`;
    doc.text(`${l.time}  ${l.title}${l.place && l.place !== l.title ? ` · ${l.place}` : ''}${price}`, { indent: 10, gapAfter: 0 });
    if (c && c.usd !== null) doc.text(`${sourceLine(c)}${c.terms ? `. ${c.terms}` : ''}`, { indent: 22, size: 9, color: grey, gapAfter: 0 });
    if (l.description) doc.text(l.description, { indent: 22, size: 9.5, color: grey, gapAfter: 0 });
    const photo = l.place ? opts.photos?.[l.place] : undefined;
    if (photo && doc.image(photo.jpeg, { maxWidth: 220, maxHeight: 130 })) credit(photo);
    if (l.link) doc.link(`${l.link.label.replace(/\s*↗$/, '')} ->`, l.link.url, { indent: 22, size: 9.5 });
    if (l.note && (!l.link || l.derived)) doc.text(l.note, { indent: 22, size: 9, color: grey });
    doc.gap(3);
  };

  if (plan.stops.length) {
    doc.heading('Route and map');
    // The stops and every planned place that has a position, by day.
    const ok = (lat: number | null | undefined, lng: number | null | undefined) => typeof lat === 'number' && typeof lng === 'number' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0);
    const stops = plan.stops.filter((st) => ok(st.lat, st.lng)).map((st) => ({ label: st.city, lat: st.lat, lng: st.lng }));
    const places = view.days.flatMap((d) => d.lines.filter((l) => ok(l.lat, l.lng) && l.step !== 'flights').map((l) => ({ lat: l.lat as number, lng: l.lng as number, day: d.day })));
    if (stops.length) {
      doc.routeMap(stops, stops.length > 1 ? [] : places);
      doc.text(stops.length > 1 ? 'Numbered circles: your stops in order.' : 'The dots are your planned places, marked with their day.', { size: 8.5, color: grey });
    }
    for (const st of plan.stops) {
      doc.text(`${st.city}, ${st.country} · ${st.nights} night${st.nights === 1 ? '' : 's'}${st.stayArea ? ` · stay in ${st.stayArea}` : ''}`, { indent: 10 });
    }
    const route = plan.stops.length > 1 ? `https://www.google.com/maps/dir/${plan.stops.map((st) => encodeURIComponent(st.city)).join('/')}` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${plan.stops[0].city}, ${plan.stops[0].country}`)}`;
    doc.link(plan.stops.length > 1 ? 'The route on Google Maps ->' : 'Open on Google Maps ->', route, { indent: 10, size: 9.5 });
  }

  if (view.days.length) {
    doc.heading('Day by day');
    for (const d of view.days) {
      doc.text(`Day ${d.day}${d.date ? ` · ${d.date}` : ''} · ${d.city}: ${d.title}`, { bold: true, size: 11.5, gapAfter: 2 });
      if (d.summary) doc.text(d.summary, { size: 10, color: grey, gapAfter: 2 });
      d.lines.forEach(line);
      if (d.free) doc.text(d.lines.length ? 'The rest of this day is free, as you chose.' : 'A free day, as you chose.', { indent: 10, size: 10, color: grey });
      if (d.open) doc.text('Nothing chosen for this day yet.', { indent: 10, size: 10, color: grey });
      doc.gap(4);
    }
    if (view.own.length) doc.text(`You're arranging yourself: ${[...new Set(view.own.map((c) => STEP_SHORT[c.step as StepKey]?.toLowerCase() ?? c.step))].join(', ')}.`, { size: 10, color: grey });
  }
  if (view.extras.length) {
    doc.heading('Extras, not part of the total');
    view.extras.forEach(line);
  }
  const linked = [...view.days.flatMap((d) => d.lines), ...view.extras].flatMap((l) => (l.link ? [l.link.disclosure] : []));
  if (linked.length) for (const disc of new Set(linked)) doc.text(disc, { size: 8.5, color: [0.42, 0.46, 0.52], gapAfter: 0 });

  const food = plan.food ?? [];
  if (food.length) {
    doc.heading('Eat like a local');
    for (const f of food) {
      doc.text(f.city, { bold: true, size: 11.5 });
      if (f.dishes.length) doc.text(`Try: ${f.dishes.map((d) => (d.note ? `${d.name} (${d.note})` : d.name)).join('; ')}`, { indent: 10 });
      for (const r of f.restaurants) {
        doc.text(`${r.name}${r.area ? ` · ${r.area}` : ''}${r.dish ? ` · order ${r.dish}` : ''}${r.priceLevel ? ` · ${r.priceLevel}` : ''}`, { indent: 10, gapAfter: 0 });
      }
      doc.gap(4);
    }
  }

  // One total: the draft's three prices go once things are chosen.
  const tiers = view.fromPicks ? [] : plan.tiers.filter((t) => t.totalUsd !== null);
  if (tiers.length) {
    doc.heading('Price estimates (whole trip, whole party)');
    for (const t of tiers) doc.text(`${t.name}: ${formatUsd(t.totalUsd)}${t.note ? ` · ${t.note}` : ''}`, { indent: 10 });
    doc.text('Planning estimates, not quotes. Live prices are on the partner sites.', { size: 9, color: [0.42, 0.46, 0.52] });
  }

  if (plan.tips.length) {
    doc.heading('Good to know');
    for (const t of plan.tips) doc.text(`• ${t}`, { indent: 10 });
  }

  doc.rule();
  doc.text('Check opening times, prices and entry rules before you go.', { size: 9, color: [0.42, 0.46, 0.52] });
  if (opts.pageUrl) doc.link(`Open this plan online: ${opts.pageUrl}`, opts.pageUrl, { size: 9 });
  return doc.bytes();
}

export function planToHtml(plan: TripPlan, opts: { pageUrl?: string; generatedAt?: Date } = {}): string {
  const when = (opts.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const dates = plan.startDate ? `${plan.startDate}${plan.endDate ? ` → ${plan.endDate}` : ''}` : 'Dates to be decided';
  const party = `${plan.adults} adult${plan.adults === 1 ? '' : 's'}${plan.children ? `, ${plan.children} child${plan.children === 1 ? '' : 'ren'}` : ''}`;
  const stops = plan.stops
    .map((s) => `<li><b>${esc(s.city)}</b>, ${esc(s.country)} — ${s.nights} night${s.nights === 1 ? '' : 's'}${s.stayArea ? ` · stay in ${esc(s.stayArea)}` : ''}</li>`)
    .join('');
  const days = plan.days
    .map(
      (d) => `<section class="day"><h2>Day ${d.day}${d.date ? ` · ${esc(d.date)}` : ''} — ${esc(d.city)}: ${esc(d.title)}</h2>
${d.summary ? `<p>${esc(d.summary)}</p>` : ''}<ul>${d.activities
        .map(
          (a) =>
            `<li><span class="t">${esc(a.time)}</span> <b>${esc(a.title)}</b>${a.place ? ` · ${esc(a.place)}` : ''}${
              a.estCostUsd !== null ? ` · ≈ ${esc(formatUsd(a.estCostUsd))} pp` : ''
            }${a.description ? `<br><small>${esc(a.description)}</small>` : ''}</li>`
        )
        .join('')}</ul></section>`
    )
    .join('\n');
  const tiers = plan.tiers
    .map((t) => `<li><b>${esc(t.name)}</b>: ${t.totalUsd !== null ? esc(formatUsd(t.totalUsd)) : 'not estimated'} — ${esc(t.note)}</li>`)
    .join('');
  const tips = plan.tips.map((t) => `<li>${esc(t)}</li>`).join('');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(plan.title)} — FujinTrip</title>
<style>
body{font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d232b;max-width:760px;margin:32px auto;padding:0 20px}
h1{font-size:28px;margin:0 0 4px}h2{font-size:17px;margin:22px 0 6px}.meta{color:#5b6573;margin:0 0 18px}
ul{padding-left:20px}li{margin:4px 0}.t{display:inline-block;min-width:64px;color:#5b6573}small{color:#5b6573}
.day{break-inside:avoid;border-top:1px solid #e3e7ec;padding-top:4px}footer{margin-top:32px;color:#5b6573;font-size:12.5px;border-top:1px solid #e3e7ec;padding-top:10px}
</style></head><body>
<h1>${esc(plan.title)}</h1>
<p class="meta">${esc(dates)} · ${esc(party)} · ${esc(plan.pace)} pace · ${esc(plan.budget === 'mid' ? 'mid-range' : plan.budget)} budget</p>
${plan.summary ? `<p>${esc(plan.summary)}</p>` : ''}
${stops ? `<h2>Route</h2><ul>${stops}</ul>` : ''}
${days}
${tiers ? `<h2>Price estimates (whole trip, whole party)</h2><ul>${tiers}</ul>` : ''}
${tips ? `<h2>Good to know</h2><ul>${tips}</ul>` : ''}
<footer>Planned with FujinTrip on ${esc(when)}${opts.pageUrl ? ` · <a href="${esc(opts.pageUrl)}">${esc(opts.pageUrl)}</a>` : ''}. Prices are planning estimates; check opening times, prices and entry rules before you go.</footer>
</body></html>`;
}
