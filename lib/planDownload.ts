// Plan download (Dec 15, 2026).
//
// Today: a signed-in traveller downloads THEIR OWN saved plan free, as a
// PDF with the same lines and tracked links as the page. Someone else's public plan is read on its public page.
//
// LATER (design hook only — no checkout exists): a paid, polished plan
// download at $2.99 via Stripe. PAID_PLAN_DOWNLOAD.enabled stays false
// until checkout is built and the owner approves; nothing in the app
// charges or shows a price for it today.
import { planLiveSplit, planTotal } from './tripLogic';
import type { TripPlan } from './tripPlan';
import { chosenTotal, formatUsd, stayNights, tripNights } from './tripPlan';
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

// Airline stopover programs that may include a hotel night (named, with
// "check current terms": conditions change).
const STOPOVERS: { re: RegExp; airline: string; program: string }[] = [
  { re: /\bturkish\b/i, airline: 'Turkish Airlines', program: 'Stopover in Istanbul' },
  { re: /\bemirates\b/i, airline: 'Emirates', program: 'Dubai Connect' },
];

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
  opts: { pageUrl?: string; generatedAt?: Date; cover?: PdfPhoto | null; photos?: Record<string, PdfPhoto>; emblem?: Uint8Array | null } = {}
): Uint8Array {
  const when = (opts.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const doc = new PdfDoc(`Planned with Fujin · ${when}`);
  const nights = tripNights(plan);
  const party = `${plan.adults} adult${plan.adults === 1 ? '' : 's'}${plan.children ? `, ${plan.children} child${plan.children === 1 ? '' : 'ren'}` : ''}`;
  const dates = plan.startDate ? `${plan.startDate}${plan.endDate ? ` to ${plan.endDate}` : ''}` : plan.travelMonth ? `${plan.travelMonth} · ${plan.lengthDays ?? plan.days.length} days` : 'Dates to be decided';
  const credit = (p: PdfPhoto) => {
    const line = `Photo: ${p.caption} · ${p.credit}`;
    if (p.creditUrl) doc.link(line, p.creditUrl, { size: 8 });
    else doc.text(line, { size: 8, color: [0.42, 0.46, 0.52] });
  };
  // Cover: the Fujin logo (owner's logo with the FUJIN text, Dec 26 2026; the emblem before), the hero photo, the title, the facts of the trip.
  if (opts.emblem && doc.image(opts.emblem, { maxWidth: 56, maxHeight: 56 })) doc.text('Fujin', { size: 11, bold: true, gapAfter: 6 });
  if (opts.cover && doc.image(opts.cover.jpeg, { maxHeight: 250 })) credit(opts.cover);
  doc.text(plan.title, { size: 22, bold: true, gapAfter: 4 });
  doc.text(`${dates} · ${nights} night${nights === 1 ? '' : 's'} · ${party} · ${plan.pace} pace`, { size: 10.5, color: [0.36, 0.4, 0.45], gapAfter: 8 });
  if (plan.summary) doc.text(plan.summary, { gapAfter: 6 });
  doc.box([
    { text: 'Nothing is booked yet.', bold: true },
    { text: `This is a plan. Prices are as checked on the dates shown (this PDF: ${when}); they change, so refresh each one on the partner's site before you pay. You book and pay on each partner's site; Fujin never takes payment.`, size: 9.5 },
  ], [1, 0.96, 0.9]);

  // The same lines as the page: what the traveler picked, each with its
  // price label and its own clickable tracked link.
  const chosen = plan.chosen ?? [];
  const view = assemblePlan(plan, chosen, affiliates);
  const grey: [number, number, number] = [0.36, 0.4, 0.45];
  const tot = planTotal(plan, chosen);
  const ages = planLiveSplit(plan, chosen);
  const people = Math.max(1, plan.adults + plan.children);
  const W = doc.contentWidth;
  const checked = (c: { priceKind: string; checkedAt: string | null }) => (c.priceKind === 'live' ? (c.checkedAt ? `live, ${c.checkedAt.slice(0, 10)}` : 'live') : c.priceKind === 'estimate' ? 'estimate' : '-');
  const money = (c: { usd: number | null; priceKind: string }) => (c.usd === null ? 'no price' : c.usd === 0 ? 'free' : `${c.priceKind === 'estimate' ? '~' : ''}${formatUsd(c.usd)}`);
  if (view.fromPicks) {
    // The verdict: what it costs, how sure that number is, what it covers.
    const covers = coverage(chosen, coveredNights(plan, chosen));
    const each = perDayLine(plan, chosen);
    const livePart = tot.totalUsd ? Math.round((tot.liveUsd / tot.totalUsd) * 100) : 0;
    const over = plan.budgetUsd && tot.totalUsd ? tot.totalUsd - plan.budgetUsd : null;
    doc.heading('The verdict');
    doc.box([
      ...(tot.totalUsd > 0 ? [{ text: `${formatUsd(tot.totalUsd)} all-in for ${party} · about ${formatUsd(Math.round(tot.totalUsd / people))} per person · ${formatUsd(Math.round(tot.totalUsd / Math.max(1, plan.days.length)))} per day`, bold: true, size: 12 }] : []),
      ...(tot.totalUsd > 0 ? [{ text: `${ages.cachedUsd > 0 ? (ages.liveUsd > 0 ? `${livePart}% of it is partner prices (${formatUsd(ages.liveUsd)} live, ${formatUsd(ages.cachedUsd)} cached and may have changed)` : `${livePart}% of it is cached partner prices (${formatUsd(ages.cachedUsd)}, may have changed)`) : `${livePart}% of it is live prices (${formatUsd(tot.liveUsd)})`}, the rest Fujin estimates (${formatUsd(tot.estimateUsd)})${tot.unpriced - view.extras.length > 0 ? `; ${tot.unpriced - view.extras.length} item(s) have no price yet` : ''}.`, size: 9.5 }] : []),
      ...(over !== null ? [{ text: over > 0 ? `Over your budget of ${formatUsd(plan.budgetUsd as number)} by ${formatUsd(over)}.` : `Within your budget of ${formatUsd(plan.budgetUsd as number)}, ${formatUsd(-over)} to spare.`, bold: true, size: 10 }] : []),
      { text: `Covered: ${covers.covered}. Not covered: ${covers.not}.`, size: 9.5 },
      ...(each ? [{ text: `${each}.`, size: 9.5 }] : []),
    ]);
  }

  // Step by step: the whole trip on one page, a line a day.
  if (view.days.length) {
    doc.heading('Step by step');
    for (const d of view.days) {
      const names = d.lines.map((l) => l.title);
      const shown = names.slice(0, 4).join(' -> ') + (names.length > 4 ? ` (+${names.length - 4} more)` : '');
      doc.row([
        { text: `Day ${d.day}`, width: 44, bold: true },
        { text: d.date ?? '', width: 66, color: grey },
        { text: d.city, width: 80 },
        { text: shown || (d.free ? 'Free day' : 'Nothing chosen yet'), width: W - 190 },
      ]);
    }
    doc.gap(4);
  }

  // Flights and stays: each pick with its price, how sure it is, when checked.
  const flightsPicked = chosen.filter((c) => c.step === 'flights' && !c.own);
  if (flightsPicked.length) {
    doc.heading('Flights');
    doc.row([{ text: 'Flight', width: W - 250 }, { text: 'Price', width: 80 }, { text: 'Price is', width: 100 }, { text: 'Per person', width: 70 }], { header: true });
    for (const c of flightsPicked) doc.row([{ text: c.label, width: W - 250 }, { text: money(c), width: 80, bold: true }, { text: checked(c), width: 100 }, { text: c.usd ? formatUsd(Math.round(c.usd / people)) : '-', width: 70 }]);
    doc.gap(3);
    const terms = flightsPicked.map((c) => c.terms).filter(Boolean).join(' ');
    doc.text(`Bags: ${terms || 'the fare above may not include a checked bag or seat choice.'} Check the airline's bag rules for your fare before you pay; a checked bag can add a lot on low-cost fares.`, { size: 9.5, color: grey });
  }
  const staysPicked = chosen.filter((c) => c.step === 'stay' && !c.own);
  if (staysPicked.length) {
    doc.heading('Stays');
    doc.row([{ text: 'Stay', width: W - 300 }, { text: 'City', width: 80 }, { text: 'Nights', width: 50 }, { text: 'Price', width: 75 }, { text: 'Price is', width: 95 }], { header: true });
    for (const c of staysPicked) {
      const n = stayNights(plan, c.city);
      doc.row([{ text: c.label, width: W - 300 }, { text: c.city ?? '', width: 80 }, { text: n ? String(n) : '-', width: 50 }, { text: money(c), width: 75, bold: true }, { text: checked(c), width: 95 }]);
    }
    doc.gap(4);
  }
  const line = (l: PlanLine) => {
    const c = l.item;
    const price = c ? (c.usd === null ? (c.step === 'extras' ? '' : ' · no price yet') : ` · ${c.priceKind === 'estimate' && c.usd > 0 ? '~' : ''}${c.usd === 0 ? 'free' : formatUsd(c.usd)}`) : l.estPerPerson === null ? '' : l.estPerPerson === 0 ? ' · free' : ` · ~${formatUsd(l.estPerPerson)} pp`;
    // "Fly" before "Fly home to Boston" would say it twice.
    const lead = l.time && !l.title.toLowerCase().startsWith(`${l.time.toLowerCase()} `) ? `${l.time}  ` : '';
    doc.text(`${lead}${l.title}${l.place && l.place !== l.title ? ` · ${l.place}` : ''}${price}`, { indent: 10, gapAfter: 0 });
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

  // Getting around: the transfer and between-city picks, and the legs.
  const moves = chosen.filter((c) => (c.step === 'arrival' || c.step === 'ground') && !(c.own && c.label === 'Skipped'));
  if (moves.length || plan.stops.length > 1) {
    doc.heading('Local transport and getting around');
    for (const c of moves) doc.text(`${c.step === 'arrival' ? 'From the airport' : 'Between cities'}: ${c.label}${c.own ? ' (you arrange it)' : ` · ${money(c)}`}`, { indent: 10, gapAfter: 0 });
    for (let i = 1; i < plan.stops.length; i++) {
      const a = plan.stops[i - 1].city;
      const b = plan.stops[i].city;
      if (a !== b) doc.text(`${a} -> ${b}${chosen.some((c) => c.step === 'ground') ? '' : ': not chosen yet'}`, { indent: 10, size: 9.5, color: grey, gapAfter: 0 });
    }
    doc.text('In town: public transport and walking cover most days; buy tickets from the local operator.', { size: 9.5, color: grey });
  }

  // Budget breakdown: by kind, then the whole.
  const rows = costRows(chosen);
  if (rows.length) {
    doc.heading('Budget breakdown');
    doc.row([{ text: 'What', width: W - 280 }, { text: 'Total', width: 90 }, { text: 'Per person', width: 90 }, { text: 'Price is', width: 100 }], { header: true });
    for (const r of rows) doc.row([{ text: `${r.name}${r.count > 1 ? ` (${r.count})` : ''}`, width: W - 280 }, { text: formatUsd(r.usd), width: 90, bold: true }, { text: formatUsd(Math.round(r.usd / people)), width: 90 }, { text: r.estimate ? (r.live ? 'part estimate' : 'estimate') : 'live', width: 100 }]);
    doc.row([{ text: 'All-in', width: W - 280, bold: true }, { text: formatUsd(tot.totalUsd), width: 90, bold: true }, { text: formatUsd(Math.round(tot.totalUsd / people)), width: 90, bold: true }, { text: tot.estimateUsd ? 'live + estimates' : 'live', width: 100 }]);
    doc.text('Not in the total: what is listed as not covered above, extras, and anything you pay on the spot.', { size: 9, color: grey });
  }

  // Smart moves: what follows from this plan's own picks and prices.
  const smart: string[] = [];
  const live = chosen.filter((c) => c.priceKind === 'live' && !c.own);
  if (live.length) smart.push(`Book the live-priced items first (${live.slice(0, 3).map((c) => c.label).join(', ')}${live.length > 3 ? ', ...' : ''}): they are the ones that move.`);
  const fl = flightsPicked[0];
  if (fl && plan.startDate) smart.push(`Flexible dates: the fare is for ${plan.startDate}${plan.endDate ? ` to ${plan.endDate}` : ''}. Leaving a day or two earlier or later can change it; the flight search link on your flight line opens these dates, so compare the days around them there.`);
  if (fl?.usd) smart.push(`Points vs cash: this fare is ${formatUsd(fl.usd)} cash. If an airline or card asks N points for it, each point is worth ${formatUsd(fl.usd)} / N. Use points only when that beats what a point is worth to you, and add any taxes the points booking still charges.`);
  const hub = fl ? STOPOVERS.find((x) => x.re.test(fl.label)) : undefined;
  if (fl && hub && !/non.?stop|direct/i.test(fl.label)) smart.push(`Free stopover hotel: ${hub.airline} runs ${hub.program}, which may include a free hotel night on eligible connecting tickets. Check the airline's current terms before you book.`);
  if (smart.length) {
    doc.heading('Smart moves');
    for (const t of smart) doc.text(`• ${t}`, { indent: 10 });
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
  doc.box([
    { text: 'Before you go', bold: true },
    { text: `Nothing in this plan is booked. Refresh every price before you pay: prices were checked on the dates shown and this PDF was made on ${when}. Check opening times, entry and visa rules, and bag rules for your fares.`, size: 9.5 },
  ], [1, 0.96, 0.9]);
  if (opts.pageUrl) doc.link(`Open this plan online: ${opts.pageUrl}`, opts.pageUrl, { size: 9 });
  return doc.bytes();
}

export function planToHtml(plan: TripPlan, opts: { pageUrl?: string; generatedAt?: Date } = {}): string {
  const when = (opts.generatedAt ?? new Date()).toISOString().slice(0, 10);
  const dates = plan.startDate ? `${plan.startDate}${plan.endDate ? ` → ${plan.endDate}` : ''}` : plan.travelMonth ? `${plan.travelMonth} · ${plan.lengthDays ?? plan.days.length} days` : 'Dates to be decided';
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
<title>Fujin — ${esc(plan.title)}</title>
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
<footer>Planned with Fujin on ${esc(when)}${opts.pageUrl ? ` · <a href="${esc(opts.pageUrl)}">${esc(opts.pageUrl)}</a>` : ''}. Prices are planning estimates; check opening times, prices and entry rules before you go.</footer>
</body></html>`;
}
