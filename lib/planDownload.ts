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
import { formatUsd } from './tripPlan';

export const PAID_PLAN_DOWNLOAD = {
  priceUsd: 2.99,
  enabled: false, // LATER: flip only when Stripe checkout for it exists
  note: 'Paid plan download (Stripe, $2.99) is planned — not built.',
} as const;

export type DownloadAccess =
  | { kind: 'free' } // own plan
  | { kind: 'sign_in' } // sign-in is set up and the traveller is signed out
  | { kind: 'not_available'; paidLater: typeof PAID_PLAN_DOWNLOAD }; // not their plan

export function downloadAccess(input: { isOwner: boolean; authConfigured: boolean; signedIn: boolean }): DownloadAccess {
  if (input.authConfigured && !input.signedIn) return { kind: 'sign_in' };
  if (input.isOwner) return { kind: 'free' };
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
  return `fujintrip-${slug || 'trip'}.html`;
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
