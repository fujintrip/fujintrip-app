import Anthropic from '@anthropic-ai/sdk';
import type { NextRequest } from 'next/server';
import {
  PLANNER_MODEL,
  supportsServerFallback,
  SYSTEM_PROMPT,
  TOOLS,
  parseOfferedOptions,
  runFindCommunityTrips,
  runFindTravelVideos,
  runGetLocalTips,
  runSearchFlights,
  runSearchHotels,
  toolResultText,
} from '../../../lib/plannerAgent';
import { sanitizeTrip, type TripPlan } from '../../../lib/tripPlan';
import { clientIp, rateLimitOk } from '../../../lib/serverStore';
import { IP_ALLOWANCE_MULTIPLIER, freeMessageLimit, plannerGate } from '../../../lib/plannerGate';
import { authConfigured as clerkReady, currentOwner, signedInUserId } from '../../../lib/owner';
import { NotOwnerError, saveTrip } from '../../../lib/tripStore';
import { isTripId } from '../../../lib/tripLibrary';

/**
 * POST /api/planner — Fujin AI planner (Dec 11, 2026 rebuild).
 *
 * Body: { messages: [{ role: 'user'|'assistant', content: string }], trip: TripPlan | null }
 * Response: Server-Sent Events, one JSON object per `data:` line:
 *   { type: 'text', delta }            reply text as it is written
 *   { type: 'status', label }          "Searching flights…" etc.
 *   { type: 'trip', trip }             the full, sanitized plan
 *   { type: 'flights', result }        live fare results
 *   { type: 'stays', result }          live hotel results
 *   { type: 'community', result }      earlier travelers' published trips
 *   { type: 'tips', result }           Wikivoyage tips found (or not) for a city
 *   { type: 'videos', result }         YouTube travel videos
 *   { type: 'saved', id, visibility } the plan was auto-saved (public by default)
 *   { type: 'gate', free }            free replies used up: sign up to continue
 *   { type: 'error', message }
 *   { type: 'done' }
 * ANTHROPIC_API_KEY never leaves the server.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_TURNS = 6;
const MAX_HISTORY = 24;

type ChatTurn = { role: 'user' | 'assistant'; content: string };

function parseHistory(v: unknown): ChatTurn[] {
  const list = Array.isArray(v) ? v : [];
  const turns = list
    .map((m) => (m && typeof m === 'object' ? (m as Record<string, unknown>) : {}))
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role as ChatTurn['role'], content: (m.content as string).slice(0, 4000) }))
    .slice(-MAX_HISTORY);
  while (turns.length && turns[0].role !== 'user') turns.shift();
  return turns;
}

function contextNote(trip: TripPlan | null): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    `Today is ${today}.`,
    trip
      ? `Current trip (JSON, edit it with update_trip). Treat origin, dates, travelers, budget and pace here as already settled unless the conversation shows they were only your defaults:\n${JSON.stringify(trip)}`
      : 'The trip panel is empty — no plan yet.',
  ].join('\n');
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const history = parseHistory(body.messages);
  const currentTrip = body.trip ? sanitizeTrip(body.trip) : null;
  // Auto-save target: the conversation's saved trip, its visibility and
  // the library trip it was reused from. New plans are public by default.
  const saveIn = (body.save && typeof body.save === 'object' ? body.save : {}) as Record<string, unknown>;
  const save = {
    id: isTripId(saveIn.id) ? saveIn.id : null,
    visibility: saveIn.visibility === 'private' ? ('private' as const) : ('public' as const),
    forkedFrom: isTripId(saveIn.forkedFrom) ? saveIn.forkedFrom : null,
  };
  // Resolve (and if needed create) the owner cookie before streaming
  // starts: cookies can't be set once the response has begun.
  const owner = await currentOwner({ create: true, allowAnon: true }).catch(() => ({ ownerId: null }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };
      const finish = () => {
        send({ type: 'done' });
        controller.close();
      };

      if (!history.length || history[history.length - 1].role !== 'user') {
        send({ type: 'error', message: 'Send a message to start planning.' });
        return finish();
      }
      if (!process.env.ANTHROPIC_API_KEY) {
        send({ type: 'error', message: 'Fujin AI is not connected yet (ANTHROPIC_API_KEY is not set on the server).' });
        return finish();
      }
      const ip = clientIp(req);
      const authConfigured = clerkReady();
      const userId = authConfigured ? await signedInUserId() : null;
      const free = freeMessageLimit();
      const userTurns = history.filter((m) => m.role === 'user').length;
      // Only anonymous requests that would otherwise pass spend the IP allowance.
      const ipAllowed =
        !authConfigured || userId !== null || userTurns > free
          ? true
          : rateLimitOk(`planner-anon:${ip}`, free * IP_ALLOWANCE_MULTIPLIER, 24 * 60 * 60 * 1000);
      if (plannerGate({ authConfigured, signedIn: userId !== null, userTurns, ipAllowed, free }) === 'signup') {
        send({ type: 'gate', free });
        return finish();
      }
      if (!rateLimitOk(`planner:${userId ?? ip}`, 60, 60 * 60 * 1000)) {
        send({ type: 'error', message: 'You have sent a lot of messages this hour — please try again in a little while.' });
        return finish();
      }

      const client = new Anthropic();
      const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
      // Volatile context goes in a mid-conversation system note after the
      // latest user message, so the system prompt + tools stay cacheable.
      messages.push({ role: 'system', content: contextNote(currentTrip) } as unknown as Anthropic.Beta.BetaMessageParam);

      let latestTrip: TripPlan | null = null;
      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          if (turn > 0) send({ type: 'text', delta: '\n\n' });
          const s = client.beta.messages.stream(
            {
              model: PLANNER_MODEL,
              max_tokens: 32000,
              ...(supportsServerFallback(PLANNER_MODEL)
                ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
                : {}),
              output_config: { effort: (process.env.PLANNER_EFFORT as 'low' | 'medium' | 'high') || 'low' },
              cache_control: { type: 'ephemeral' },
              system: SYSTEM_PROMPT,
              tools: TOOLS as Anthropic.Beta.BetaTool[],
              messages,
            } as Anthropic.Beta.MessageCreateParamsStreaming,
            { signal: req.signal }
          );

          for await (const event of s) {
            if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
              send({ type: 'text', delta: event.delta.text });
            } else if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
              const name = event.content_block.name;
              const labels: Record<string, string> = {
                update_trip: 'Building your itinerary…',
                offer_options: 'Lining up options…',
                search_flights: 'Checking live flight prices…',
                search_hotels: 'Checking hotel rates…',
                find_community_trips: 'Reading trips past travelers took…',
                get_local_tips: 'Reading traveler guides…',
                find_travel_videos: 'Finding recent travel videos…',
              };
              send({ type: 'status', label: labels[name] ?? 'Working…' });
            }
          }

          const message = await s.finalMessage();
          if (message.stop_reason === 'refusal') {
            send({ type: 'text', delta: "Sorry — I can't help with that one. Where would you like to travel?" });
            break;
          }
          const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
          if (message.stop_reason !== 'tool_use' || toolUses.length === 0) break;

          messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });

          const results = await Promise.all(
            toolUses.map(async (tu): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
              const input = (tu.input && typeof tu.input === 'object' ? tu.input : {}) as Record<string, unknown>;
              try {
                if (tu.name === 'update_trip') {
                  const trip = sanitizeTrip(input);
                  if (!trip) {
                    return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Invalid plan: it needs a title and at least one stop with coordinates, or one day. Send the complete plan again.' };
                  }
                  send({ type: 'trip', trip });
                  latestTrip = trip;
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Trip panel updated.' };
                }
                if (tu.name === 'offer_options') {
                  const offered = parseOfferedOptions(input);
                  if (!offered) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Give 2–4 options, each with a label and a one-line detail.' };
                  send({ type: 'options', result: offered });
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Options shown to the traveler as cards. Wait for their pick.' };
                }
                if (tu.name === 'search_flights') {
                  const r = await runSearchFlights(input);
                  send({ type: 'flights', result: r });
                  return { type: 'tool_result', tool_use_id: tu.id, content: toolResultText(r) };
                }
                if (tu.name === 'search_hotels') {
                  const r = await runSearchHotels(input);
                  send({ type: 'stays', result: r });
                  return { type: 'tool_result', tool_use_id: tu.id, content: toolResultText(r) };
                }
                if (tu.name === 'find_community_trips') {
                  const { result, text } = await runFindCommunityTrips(input);
                  send({ type: 'community', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                if (tu.name === 'get_local_tips') {
                  const { result, text } = await runGetLocalTips(input);
                  send({ type: 'tips', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                if (tu.name === 'find_travel_videos') {
                  const { result, text } = await runFindTravelVideos(input);
                  send({ type: 'videos', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `Unknown tool ${tu.name}` };
              } catch (e) {
                console.error('[planner] tool failed', tu.name, e);
                return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'The tool failed; continue without it.' };
              }
            })
          );
          messages.push({ role: 'user', content: results });
        }
      } catch (e) {
        if (req.signal.aborted) return controller.close();
        let message = 'Fujin AI hit a problem — please try again.';
        // A short, safe diagnostic code for the owner's checks (status,
        // error type, the API's own message — never the key or the
        // traveler's text). The page doesn't show it; the eval script does.
        let detail = '';
        if (e instanceof Anthropic.RateLimitError) message = 'Fujin AI is busy right now — please try again in a minute.';
        else if (e instanceof Anthropic.AuthenticationError) message = 'Fujin AI is not configured correctly (API key rejected).';
        else if (e instanceof Anthropic.NotFoundError) message = `Fujin AI is not configured correctly (model ${PLANNER_MODEL} not available).`;
        if (e instanceof Anthropic.APIError) {
          const body = (e.error ?? {}) as { error?: { type?: string; message?: string } };
          detail = `api ${e.status ?? '?'} ${body.error?.type ?? ''}: ${(body.error?.message ?? e.message ?? '').slice(0, 300)}`.replace(/sk-ant-[\w-]+/g, '[key]');
          console.error('[planner] API error', detail);
        } else {
          detail = `${e instanceof Error ? e.name : 'error'}: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`.replace(/sk-ant-[\w-]+/g, '[key]');
          console.error('[planner] error', e);
        }
        send({ type: 'error', message, detail, model: PLANNER_MODEL });
      }
      if (latestTrip && owner.ownerId) {
        const input = { ownerId: owner.ownerId, plan: latestTrip, visibility: save.visibility, authorName: '', forkedFrom: save.forkedFrom };
        try {
          const saved = await saveTrip({ ...input, id: save.id }).catch((e) => {
            if (e instanceof NotOwnerError) return saveTrip({ ...input, id: null });
            throw e;
          });
          send({ type: 'saved', id: saved.id, visibility: saved.visibility });
        } catch (e) {
          console.error('[planner] auto-save failed', e);
        }
      }
      finish();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
