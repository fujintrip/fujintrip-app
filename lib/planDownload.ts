// Plan download (Dec 15, 2026).
//
// Today: a traveller downloads THEIR OWN saved plan free, as one
// self-contained HTML file (opens offline, prints to PDF from any
// browser). Someone else's public plan is read on its public page.
//
// LATER (design hook only — no checkout exists): a paid, polished plan
// download at $2.99 via Stripe. PAID_PLAN_DOWNLOAD.enabled stays false
// until checkout is built and the owner approves; nothing in the app
// charges or shows a price for it today.
import type { TripPlan } from './tripPlan';
import { chosenTotal, formatUsd, tripNights } from './tripPlan';
import type { AffiliateConfig } from './bookLinks';
import { BOOK_STEP_TITLES, planBookings, type BookStep } from './planBookings';
import { PdfDoc } from './pdf';

export const PAID_PLAN_DOWNLOAD = {
  priceUsd: 2.99,
  enabled: false, // LATER: flip only when Stripe checkout for it exists
  note: 'Paid plan download (Stripe, $2.99) is planned — not built.',
} as const;

export type DownloadAccess =
  | { kind: 'free' } // own plan
  | { kind: 'sign_in' } // sign-in is set up and the traveller is signed out
  | { kind: 'not_available'; paidLater: typeof PAID_PLAN_DOWNLOAD }; // not their plan

export function downloadAccess(input: { isOwner: boolean; authConfigured: boolean; signedIn: boolean; isPublic?: boolean }): DownloadAccess {
  if (input.authConfigured && !input.signedIn) return { kind: 'sign_in' };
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
 * "Book it" partner link clickable (the same tracked list the page
 * shows, with disclosures), price estimates and tips.
 */
/** A licensed photo for the PDF, with its credit (Wikimedia Commons). */
export type PdfPhoto = { jpeg: Uint8Array; caption: string; credit: string; creditUrl: string | null };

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

  // The traveler's own picks, each priced and bookable, and the all-in
  // total of what they chose (live and estimated parts kept apart).
  const chosen = plan.chosen ?? [];
  if (chosen.length) {
    doc.heading('Your choices');
    const order = ['arrival', 'flights', 'stay', 'activities', 'food', 'ground'];
    const titles: Record<string, string> = { arrival: 'Airport transfer', flights: 'Flights', stay: 'Stay', activities: 'Activities', food: 'Food', ground: 'Getting around' };
    for (const c of [...chosen].sort((a, b) => order.indexOf(a.step) - order.indexOf(b.step))) {
      const what = c.own ? (c.label === 'Skipped' ? 'Skipped' : 'Arranging my own') : c.label;
      const price =
        c.own || c.usd === null
          ? ''
          : ` · ${c.priceKind === 'estimate' ? '~' : ''}${formatUsd(c.usd)} ${c.priceKind === 'live' ? `(live, ${c.source ?? 'partner'}${c.checkedAt ? `, checked ${c.checkedAt.slice(0, 10)}` : ''})` : '(estimate)'}`;
      doc.text(`${titles[c.step] ?? c.step}: ${what}${price}`, { indent: 10, gapAfter: 0 });
      const photo = c.place ? opts.photos?.[c.place] : undefined;
      if (photo && doc.image(photo.jpeg, { maxWidth: 220, maxHeight: 130 })) credit(photo);
      if (c.bookUrl && !c.own) doc.link('Book this ->', c.bookUrl, { indent: 22, size: 9.5 });
      doc.gap(3);
    }
    const tot = chosenTotal(chosen);
    if (tot.totalUsd > 0) {
      doc.text(
        `All-in for your choices: ${formatUsd(tot.totalUsd)}${tot.liveUsd && tot.estimateUsd ? ` (live ${formatUsd(tot.liveUsd)} + estimates ${formatUsd(tot.estimateUsd)})` : tot.liveUsd ? ' (live prices)' : ' (estimates)'}${tot.unpriced ? ` · ${tot.unpriced} choice${tot.unpriced === 1 ? '' : 's'} not priced` : ''}`,
        { bold: true, size: 11.5, gapAfter: 1 }
      );
      doc.text('Live prices are as checked and can change; estimates are Fujin AI’s. No hidden FujinTrip fees.', { size: 9, color: [0.42, 0.46, 0.52] });
    }
  }

  if (plan.stops.length) {
    doc.heading('Route');
    for (const st of plan.stops) {
      doc.text(`${st.city}, ${st.country} · ${st.nights} night${st.nights === 1 ? '' : 's'}${st.stayArea ? ` · stay in ${st.stayArea}` : ''}`, { indent: 10 });
    }
  }

  if (plan.days.length) {
    doc.heading('Day by day');
    for (const d of plan.days) {
      doc.text(`Day ${d.day}${d.date ? ` · ${d.date}` : ''} · ${d.city}: ${d.title}`, { bold: true, size: 11.5, gapAfter: 2 });
      if (d.summary) doc.text(d.summary, { size: 10, color: [0.36, 0.4, 0.45], gapAfter: 2 });
      for (const a of d.activities) {
        const cost = a.estCostUsd === null ? '' : a.estCostUsd === 0 ? ' · free' : ` · ~${formatUsd(a.estCostUsd)} pp`;
        doc.text(`${a.time}  ${a.title}${a.place && a.place !== a.title ? ` · ${a.place}` : ''}${cost}`, { indent: 10, gapAfter: 0 });
        if (a.description) doc.text(a.description, { indent: 22, size: 9.5, color: [0.36, 0.4, 0.45] });
      }
      doc.gap(4);
    }
  }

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

  const { items } = planBookings(plan, affiliates);
  if (items.length) {
    doc.heading('Book it');
    doc.text('Tap a link to book. You pay on the partner’s site; FujinTrip never takes payment.', { size: 9.5, color: [0.36, 0.4, 0.45], gapAfter: 4 });
    const steps = [...new Set(items.map((i) => i.step))] as BookStep[];
    for (const st of steps) {
      const here = items.filter((i) => i.step === st);
      doc.text(BOOK_STEP_TITLES[st], { bold: true, size: 11.5, gapAfter: 1 });
      for (const i of here) {
        doc.link(i.label.replace(/\s*↗$/, ''), i.url, { indent: 10, gapAfter: 0 });
        if (i.hint) doc.text(i.hint, { indent: 22, size: 9, color: [0.36, 0.4, 0.45], gapAfter: 0 });
      }
      for (const disc of new Set(here.map((i) => i.disclosure))) doc.text(disc, { indent: 10, size: 8.5, color: [0.42, 0.46, 0.52] });
      doc.gap(4);
    }
  }

  const tiers = plan.tiers.filter((t) => t.totalUsd !== null);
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
