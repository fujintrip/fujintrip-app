// The public deep link (?plan=France&from=…&days=…&travelers=…&month=…&tier=…,
// made by planDeepLink for the MCP tool and the route pages) becomes the
// planner's filled-in request. Nothing is sent until the traveler taps send.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TIERS = ['cheapest', 'best value', 'premium'];
export function planLinkRequest(params: Record<string, string | string[] | undefined>): string | null {
  const one = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v[0] : v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  };
  const place = one('plan');
  if (!place) return null;
  const from = one('from');
  const days = Number(one('days'));
  const travelers = Number(one('travelers'));
  const month = Number(one('month'));
  const tier = one('tier') === '' ? NaN : Number(one('tier'));
  const parts = [`Plan a trip to ${place}`];
  if (from) parts.push(`from ${from}`);
  if (Number.isInteger(month) && month >= 1 && month <= 12) parts.push(`in ${MONTHS[month - 1]}`);
  if (Number.isInteger(days) && days >= 1 && days <= 60) parts.push(`for ${days} days`);
  const who = Number.isInteger(travelers) && travelers >= 1 && travelers <= 9 ? travelers : 2;
  let out = `${parts.join(' ')}, ${who} traveler${who === 1 ? '' : 's'}`;
  if (Number.isInteger(tier) && TIERS[tier]) out += `, ${TIERS[tier]}`;
  return out;
}
