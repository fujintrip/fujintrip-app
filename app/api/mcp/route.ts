import { NextRequest, NextResponse } from 'next/server';
import { handleMcpMessage, mcpAuthorized } from '../../../lib/mcp';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';

/**
 * POST /api/mcp — the Fujin MCP (Dec 6 weekly learning #3, picked
 * Dec 9, 2026): Streamable HTTP MCP endpoint so a plan made inside
 * ChatGPT/Claude lands in FujinTrip. Stateless JSON-RPC 2.0 —
 * initialize, ping, tools/list, tools/call (plan_trip,
 * search_flights, list_packages). Read-only: nothing books or takes
 * payment here; booking is the site's provider links.
 *
 * Auth: open while FUJIN_MCP_TOKEN is unset; when set, every request
 * needs `Authorization: Bearer <token>`. Rate limits per IP:
 * 240 requests/hour overall, and search_flights (a billable Ignav
 * search per call, cached 10 min in lib/ignav.ts) 30/hour. The
 * limiter is the in-memory speed bump from lib/serverStore.ts — a
 * restart resets it; it is not abuse-proofing.
 *
 * GET/DELETE answer 405: this server offers no SSE stream and keeps
 * no session to terminate. Docs: docs/fujin-mcp.md.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Mcp-Protocol-Version, Mcp-Session-Id',
  'Access-Control-Expose-Headers': 'Mcp-Protocol-Version',
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET() {
  return NextResponse.json(
    { message: 'FujinTrip MCP is POST-only (stateless Streamable HTTP). See docs/fujin-mcp.md.' },
    { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } }
  );
}

export async function DELETE() {
  return NextResponse.json(
    { message: 'No session to terminate — the FujinTrip MCP is stateless.' },
    { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } }
  );
}

export async function POST(req: NextRequest) {
  if (!mcpAuthorized(req.headers.get('authorization'), process.env.FUJIN_MCP_TOKEN)) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'Unauthorized — a bearer token is required.' },
      },
      { status: 401, headers: { ...CORS, 'WWW-Authenticate': 'Bearer' } }
    );
  }

  const ip = clientIp(req);
  if (!rateLimitOk(`mcp:${ip}`, 240, 60 * 60 * 1000)) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32000, message: 'Too many MCP requests from this address — try again in a little while.' },
      },
      { status: 429, headers: CORS }
    );
  }

  const body = await req.json().catch(() => null);
  if (body === null) {
    return NextResponse.json(
      { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } },
      { status: 400, headers: CORS }
    );
  }

  // search_flights spends a billable Ignav search (cached 10 minutes
  // per identical query) — a tighter cap than the planning tools.
  const calls = Array.isArray(body) ? body : [body];
  const wantsFlightSearch = calls.some(
    (m) =>
      m &&
      typeof m === 'object' &&
      (m as { method?: unknown }).method === 'tools/call' &&
      (m as { params?: { name?: unknown } }).params?.name === 'search_flights'
  );
  if (wantsFlightSearch && !rateLimitOk(`mcp-flights:${ip}`, 30, 60 * 60 * 1000)) {
    return NextResponse.json(
      {
        jsonrpc: '2.0',
        id: null,
        error: {
          code: -32000,
          message: 'Too many live fare searches from this address — try again in a little while, or search on fujintrip.com.',
        },
      },
      { status: 429, headers: CORS }
    );
  }

  const { status, body: out } = await handleMcpMessage(body);
  if (out === null) return new NextResponse(null, { status, headers: CORS });
  return NextResponse.json(out, { status, headers: CORS });
}
