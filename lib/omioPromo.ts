// Omio FIRSTTRIP10 (Dec 18, 2026): 10% off a first eligible booking, up
// to €80, valid Dec 25, 2026 – Mar 31, 2027 only. The owner listed this
// promo as "not in this batch" AND asked for it in the same prompt, so it
// ships OFF: it shows only when OMIO_PROMO_FIRSTTRIP10=on is set AND
// today is inside the window AND the Omio link is tracked. Outside the
// window it is hidden whatever the setting.
export const OMIO_PROMO = {
  code: 'FIRSTTRIP10',
  from: '2026-12-25',
  to: '2027-03-31', // inclusive
  text: 'Omio offer: code FIRSTTRIP10 takes 10% off your first eligible Omio booking (up to €80), valid Dec 25, 2026 – Mar 31, 2027. Omio’s conditions apply.',
} as const;

export function omioPromoActive(enabled: boolean, now: Date = new Date()): boolean {
  if (!enabled) return false;
  const day = now.toISOString().slice(0, 10);
  return day >= OMIO_PROMO.from && day <= OMIO_PROMO.to;
}

export function omioPromoEnabledFromEnv(env: Record<string, string | undefined> = process.env): boolean {
  return (env.OMIO_PROMO_FIRSTTRIP10 ?? '').trim().toLowerCase() === 'on';
}
