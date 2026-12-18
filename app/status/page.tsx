import Anthropic from '@anthropic-ai/sdk';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PLANNER_MODEL } from '../../lib/plannerAgent';
import { freeMessageLimit } from '../../lib/plannerGate';
import { liteApiEnv } from '../../lib/liteapi';
import { duffelMode } from '../../lib/duffel';
import { LINK_SOURCES, sourceStatusRows } from '../../lib/linkSources';
import { tripadvisorConfigured } from '../../lib/tripadvisor';
import { viatorDiagnose } from '../../lib/viator';
import { TOURRADAR_SHARE_LINKS } from '../../lib/tourRadarLinks';
import { storeHealth } from '../../lib/tripStore';
import { checkClerk, checkLiteApi, checkPlaces, checkYouTube } from '../../lib/statusChecks';
import { googlePlacesQuotaState } from '../../lib/googlePlaces';

/**
 * /status?key=… — system wiring checklist for the site owner (Dec 12,
 * 2026). Shows which services are connected — never a key or secret,
 * only yes/no and test/live. Hidden (404) unless STATUS_KEY is set in
 * DigitalOcean and the ?key= matches it.
 */
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'System status — FujinTrip', robots: { index: false, follow: false } };

type State = 'ok' | 'test' | 'missing' | 'error' | 'pending' | 'info';
type Row = { name: string; role: string; state: State; detail: string; env: string; signup: string; priority: 'Required' | 'Revenue' | 'Recommended' | 'Optional' };

const has = (k: string) => Boolean((process.env[k] ?? '').trim());

async function anthropicCheck(): Promise<{ state: State; detail: string }> {
  if (!has('ANTHROPIC_API_KEY')) return { state: 'missing', detail: 'Planner chat answers "not connected".' };
  try {
    // Free call: confirms the key works and the model is available.
    await new Anthropic().models.retrieve(PLANNER_MODEL);
    return { state: 'ok', detail: `Key works · model ${PLANNER_MODEL}` };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { state: 'error', detail: 'Key rejected — check it in the Anthropic Console.' };
    if (e instanceof Anthropic.NotFoundError) return { state: 'error', detail: `Model ${PLANNER_MODEL} not available to this key.` };
    if (e instanceof Anthropic.APIError) return { state: 'error', detail: `API error ${e.status}` };
    return { state: 'error', detail: 'Could not reach the Anthropic API.' };
  }
}

export default async function StatusPage({ searchParams }: { searchParams: { key?: string } }) {
  const expected = (process.env.STATUS_KEY ?? '').trim();
  if (!expected || searchParams.key !== expected) notFound();

  const lite = liteApiEnv();
  // Live checks run in parallel: each makes the cheapest real call.
  const [ai, clerkCheck, liteCheck, placesCheck, ytCheck] = await Promise.all([
    anthropicCheck(),
    checkClerk(),
    checkLiteApi(fetch, lite),
    checkPlaces(),
    checkYouTube(),
  ]);
  const placesQuota = googlePlacesQuotaState();
  const vd = await viatorDiagnose();
  const viator = !vd.configured ? 'not_configured' : vd.checks.find((c) => c.base === vd.configuredBase)?.ok ? 'ok' : vd.checks.some((c) => c.status === 401 || c.status === 403) ? 'unauthorized' : 'unavailable';
  const db = await storeHealth().catch((e) => ({ mode: 'postgres' as const, ok: false, trips: null, error: String(e).slice(0, 120) }));

  const rows: Row[] = [
    { name: 'Anthropic (Claude)', role: 'Fujin AI planner', ...ai, env: 'ANTHROPIC_API_KEY (+ PLANNER_MODEL)', signup: 'https://console.anthropic.com', priority: 'Required' },
    {
      name: 'Clerk',
      role: `Sign-up · free-message gate (${freeMessageLimit()} free)`,
      ...clerkCheck,
      env: 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY (Run AND build time), CLERK_SECRET_KEY',
      signup: 'https://clerk.com',
      priority: 'Required',
    },
    {
      name: 'LiteAPI',
      role: 'Live hotel rates + your margin',
      ...liteCheck,
      env: 'LITEAPI_API_KEY (+ optional LITEAPI_ENV, LITEAPI_MARGIN_PERCENT)',
      signup: 'https://liteapi.travel',
      priority: 'Revenue',
    },
    {
      name: 'Travelpayouts',
      role: 'Flight price data · eSIM/transfer commissions',
      state: has('TRAVELPAYOUTS_MARKER') && has('TRAVELPAYOUTS_TOKEN') ? 'ok' : has('TRAVELPAYOUTS_MARKER') || has('TRAVELPAYOUTS_TOKEN') ? 'test' : 'missing',
      detail: `token ${has('TRAVELPAYOUTS_TOKEN') ? '✓' : '✗'} · marker ${has('TRAVELPAYOUTS_MARKER') ? '✓' : '✗'}`,
      env: 'TRAVELPAYOUTS_TOKEN, TRAVELPAYOUTS_MARKER',
      signup: 'https://www.travelpayouts.com',
      priority: 'Revenue',
    },
    {
      name: 'Viator API',
      role: 'Live tours & tickets in the activities step (photo, rating, from-price, tracked PID P00333805)',
      state: viator === 'ok' ? 'ok' : viator === 'not_configured' ? 'missing' : 'error',
      detail:
        viator === 'ok'
          ? 'Key works · live activities on'
          : viator === 'not_configured'
            ? 'Absent · activities use tracked Viator search links'
            : viator === 'unauthorized'
              ? `${vd.verdict} (production ${vd.checks[0]?.status ?? '—'}, sandbox ${vd.checks[1]?.status ?? '—'}; key ${vd.key?.length ?? 0} chars${vd.key?.uuidLike ? ', UUID format' : ''}${vd.key?.hadWrapping ? ', had quotes/label around it' : ''}) · activities use tracked Viator search links`
              : 'Unreachable just now · activities use tracked Viator search links',
      env: 'VIATOR_API_KEY',
      signup: 'Viator Partner Platform',
      priority: 'Revenue',
    },
    {
      name: 'Google Places',
      role: 'Google rating + review count on places (not stored — Google terms)',
      state: placesCheck.state,
      detail:
        placesCheck.state === 'ok'
          ? `Key works · rating chips used today ${placesQuota.dayCount}/${placesQuota.dayCap}, this month ${placesQuota.monthCount}/${placesQuota.monthCap} (since last restart)`
          : placesCheck.detail,
      env: 'GOOGLE_PLACES_API_KEY (+ optional GOOGLE_PLACES_DAILY_CAP, GOOGLE_PLACES_MONTHLY_CAP)',
      signup: 'https://console.cloud.google.com',
      priority: 'Optional',
    },
    {
      name: 'Stripe',
      role: 'Payments (plan PDF, future subscriptions)',
      state: has('STRIPE_SECRET_KEY') ? ((process.env.STRIPE_SECRET_KEY ?? '').startsWith('sk_live_') ? 'ok' : 'test') : 'missing',
      detail: has('STRIPE_SECRET_KEY') ? 'Connected' : 'Not connected',
      env: 'STRIPE_SECRET_KEY',
      signup: 'https://dashboard.stripe.com/register',
      priority: 'Optional',
    },
    {
      name: 'YouTube Data API',
      role: 'Recent travel videos in each plan',
      ...ytCheck,
      env: 'YOUTUBE_API_KEY (+ optional YOUTUBE_DAILY_CAP)',
      signup: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
      priority: 'Recommended',
    },
    {
      name: 'Postgres',
      role: 'Saved trips, public library, reviews',
      state: db.mode === 'postgres' ? (db.ok ? 'ok' : 'error') : 'missing',
      detail:
        db.mode === 'postgres'
          ? db.ok
            ? `Connected · ${db.trips} saved trip${db.trips === 1 ? '' : 's'}`
            : `Error: ${'error' in db ? db.error : 'failed'}`
          : `Not bound — trips go to a local file that a redeploy wipes (${db.trips ?? 0} now)`,
      env: 'DATABASE_URL (+ DATABASE_CA_CERT)',
      signup: 'DigitalOcean → Databases',
      priority: 'Required',
    },
    // Every outbound link source, from the one list in lib/linkSources.ts
    // (live-checked keys above are not repeated).
    ...sourceStatusRows(process.env).filter((r) => !['LiteAPI', 'Google Places', 'YouTube'].includes(r.name)).map(
      (r): Row => {
        const src = LINK_SOURCES.find((x) => x.name === r.name)!;
        const extra =
          src.id === 'tourradar'
            ? ` · ${TOURRADAR_SHARE_LINKS.length} curated Share link${TOURRADAR_SHARE_LINKS.length === 1 ? '' : 's'} configured`
            : src.id === 'tripadvisor'
              ? tripadvisorConfigured()
                ? ' · present'
                : ' · absent'
              : '';
        return {
          name: r.name,
          role: `${r.category[0].toUpperCase()}${r.category.slice(1)} · ${src.role}`,
          state: r.state,
          detail: r.detail + extra,
          env: r.env,
          signup: src.via,
          priority: src.status === 'live' ? 'Revenue' : 'Optional',
        };
      }
    ),
  ];

  const badge: Record<State, { label: string; bg: string; fg: string }> = {
    ok: { label: 'Connected', bg: 'var(--success-soft)', fg: 'var(--success)' },
    test: { label: 'Test mode', bg: 'var(--warn-bg)', fg: 'var(--warn-ink)' },
    missing: { label: 'Not set', bg: 'var(--line-soft)', fg: 'var(--muted)' },
    error: { label: 'Error', bg: 'var(--danger-soft)', fg: 'var(--danger)' },
    pending: { label: 'Awaiting approval', bg: 'var(--line-soft)', fg: 'var(--ink, inherit)' },
    info: { label: 'Data only', bg: 'var(--line-soft)', fg: 'var(--muted)' },
  };
  const done = rows.filter((r) => r.state === 'ok').length;

  return (
    <main style={{ maxWidth: 1040, margin: '0 auto', padding: '40px 20px' }}>
      <h1 style={{ margin: '0 0 4px' }}>System status</h1>
      <p style={{ color: 'var(--muted)', marginTop: 0 }}>
        {done} of {rows.length} services connected · set keys in DigitalOcean → Apps → fujintrip → Settings → Environment Variables, then redeploy.
      </p>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '2px solid var(--line)' }}>
              {['Service', 'Used for', 'Priority', 'Status', 'Details', 'Env variable(s)', 'Sign up'].map((h) => (
                <th key={h} style={{ padding: '8px 10px' }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} style={{ borderBottom: '1px solid var(--line-soft)', verticalAlign: 'top' }}>
                <td style={{ padding: '10px', fontWeight: 700 }}>{r.name}</td>
                <td style={{ padding: '10px' }}>{r.role}</td>
                <td style={{ padding: '10px' }}>{r.priority}</td>
                <td style={{ padding: '10px' }}>
                  <span style={{ background: badge[r.state].bg, color: badge[r.state].fg, padding: '3px 9px', borderRadius: 999, fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap' }}>
                    {badge[r.state].label}
                  </span>
                </td>
                <td style={{ padding: '10px', color: 'var(--muted)' }}>{r.detail}</td>
                <td style={{ padding: '10px' }}>
                  <code style={{ fontSize: 12 }}>{r.env}</code>
                </td>
                <td style={{ padding: '10px' }}>
                  {r.signup.startsWith('http') ? (
                    <a href={r.signup} target="_blank" rel="noopener noreferrer">
                      Open ↗
                    </a>
                  ) : (
                    r.signup
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
