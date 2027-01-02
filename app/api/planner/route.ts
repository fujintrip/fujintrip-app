import { flightsForTrip } from '../../../lib/flightFit';
import { asksToChange, countedTurns, FREE_TAPS, isFlowTap, isNewDestination, nextStep, offerProblem, openStays, pruneChoices, wantsBuild, fitCards, ownPicks, wrongHome } from '../../../lib/offerGuard';
import { cachedSearch } from '../../../lib/searchCache';
import { namedNewPlace } from '../../../lib/newPlace';
import Anthropic from '@anthropic-ai/sdk';
import type { NextRequest } from 'next/server';
import {
  PLANNER_MODEL,
  plannerEffortFrom,
  supportsServerFallback,
  SYSTEM_PROMPT,
  TOOLS,
  parseDayOptions,
  parseOfferedOptions,
  parseSettled,
  runFindCommunityTrips,
  runFindTravelVideos,
  runGetLocalTips,
  runSearchFlights,
  runSearchHotels,
  runSearchActivities,
  toolResultText,
  type ActivitiesResult,
  type FlightsResult,
  type StaysResult,
} from '../../../lib/plannerAgent';
import { parseProfile, plannerProfileNote, type TravelerProfile } from '../../../lib/preferences';
import { carryDetails, chosenTotal, toldNotes, formatUsd, nightsText, sanitizeChosen, sanitizeTrip, staleLiveChoices, stayNights, tripNights, withChoice, type ChosenItem, type TripPlan } from '../../../lib/tripPlan';
import { clientIp, rateLimitOk, refundRateLimit } from '../../../lib/serverStore';
import { classifyPlannerError } from '../../../lib/plannerErrors';
import { IP_ALLOWANCE_MULTIPLIER, freeMessageLimit, plannerGate } from '../../../lib/plannerGate';
import { authConfigured as clerkReady, currentOwner, signedInUserId } from '../../../lib/owner';
import { saveShared } from '../../../lib/tripStore';
import { chosenNote } from '../../../lib/plannerAgent';
import { isTripId } from '../../../lib/tripLibrary';
import { resolveAirportCode } from '../../../lib/airportCodes';
import { chosenFrom, resolveOption } from '../../../lib/choices';
import { settleFromDraft, settledWhy } from '../../../lib/planAssembly';
import { fitDayOptions, openDays, thinDays, type DayOptions } from '../../../lib/dayPlan';
import { datedNights, namedDates, namedNights, namedOrigin, originOf, sentenceGate, STEP_LINE, withoutOldTotals, type Nights } from '../../../lib/sayGuard';
import { groundWay, railFor, withRail } from '../../../lib/railRoutes';
import { planStatusLine, planTotal, withLeg } from '../../../lib/tripLogic';
import { repriceForDeparture } from '../../../lib/planAssembly';
import { normPlace } from '../../../lib/normPlace';
import { partyLine, termsOf } from '../../../lib/plannerUi';

/**
 * POST /api/planner — Fujin AI planner (Dec 11, 2026 rebuild).
 *
 * Body: { messages: [{ role: 'user'|'assistant', content: string }], trip: TripPlan | null }
 * Response: Server-Sent Events, one JSON object per `data:` line:
 *   { type: 'text', delta }            reply text as it is written
 *   { type: 'status', label }          "Searching flights…" etc.
 *   { type: 'new', place }             the message asks for another trip: the open one is closed
 *   { type: 'trip', trip }             the full, sanitized plan
 *   { type: 'days', options }          cards per plan day: what to do, where to eat
 *   { type: 'picks', chosen }          "Just build it": every step now decided
 *   { type: 'flights', result }        live fare results
 *   { type: 'stays', result }          live hotel results
 *   { type: 'community', result }      earlier travelers' published trips
 *   { type: 'tips', result }           Wikivoyage tips found (or not) for a city
 *   { type: 'videos', result }         YouTube travel videos
 *   { type: 'saved', id, visibility, ownerPrivate } the plan was auto-saved (private by default; only the owner's switch makes it public)
 *   { type: 'gate', free }            free replies used up: sign up to continue
 *   { type: 'error', message, category, retry, detail, model }
 *                                    an honest reason category; the page
 *                                    offers Retry (detail: safe diagnostic)
 *   { type: 'done' }
 * ANTHROPIC_API_KEY never leaves the server.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_TURNS = 8;
// Past this, the next model turn answers without tools, so a reply never
// stalls on searches (the page gives up after 5 min).
const REPLY_BUDGET_MS = Number(process.env.PLANNER_REPLY_BUDGET_MS) || 150_000;
const MAX_HISTORY = 24;
// A search tool (LetsFG polls up to ~45 s, then Ignav) must not hold the
// reply hostage: past this the model is told to carry on without it.
const TOOL_DEADLINE_MS = Number(process.env.PLANNER_TOOL_DEADLINE_MS) || 55_000;
// SSE comment every few seconds so proxies don't drop a quiet stream
// while a search runs.
const HEARTBEAT_MS = 15_000;

class ToolDeadline extends Error {}

function withDeadline<T>(p: Promise<T>, ms: number): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<T>((_, reject) => {
      t = setTimeout(() => reject(new ToolDeadline(`tool took longer than ${ms} ms`)), ms);
    }),
  ]).finally(() => clearTimeout(t));
}

type ChatTurn = { role: 'user' | 'assistant'; content: string };

function parseHistory(v: unknown): ChatTurn[] {
  const list = Array.isArray(v) ? v : [];
  const turns = list
    .map((m) => (m && typeof m === 'object' ? (m as Record<string, unknown>) : {}))
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role as ChatTurn['role'], content: (m.content as string).slice(0, 4000) }))
    .slice(-MAX_HISTORY);
  while (turns.length && turns[0].role !== 'user') turns.shift();
  // A message whose reply failed stays in the chat; the next one follows
  // it directly. Consecutive user messages are one turn: one request, one
  // free message, and the model reads both.
  const merged: ChatTurn[] = [];
  for (const t of turns) {
    const last = merged[merged.length - 1];
    if (last && last.role === t.role) last.content = `${last.content}\n\n${t.content}`.slice(-8000);
    else merged.push({ ...t });
  }
  return merged;
}

/** Airport codes for the plan's links, looked up here so the browser never guesses. */
function withAirports(trip: TripPlan): TripPlan {
  const from = trip.origin ? resolveAirportCode(trip.origin) : null;
  const to = trip.stops[0] ? resolveAirportCode(trip.stops[0].city) : null;
  return from || to ? { ...trip, airports: { from, to } } : trip;
}

function contextNote(trip: TripPlan | null, chosen: ChosenItem[], newPlace: string | null, before: TripPlan | null, toldOrigin: string | null = null, profile: TravelerProfile = {}): string {
  const today = new Date().toISOString().slice(0, 10);
  return [
    `Today is ${today}.`,
    // Parsed from the traveler's own words (Dec 25 audit: "from NY" was asked again).
    ...(toldOrigin && !trip?.origin ? [`The traveler departs from ${toldOrigin} (they said so). Put it in update_trip as origin. Never ask for the departure city.`] : []),
    trip
      ? `Current trip (JSON, edit it with update_trip). Treat origin, dates, travelers, budget and pace here as already settled unless the conversation shows they were only your defaults:\n${JSON.stringify({ ...trip, chosen: undefined, airports: undefined })}`
      : 'The trip panel is empty — no plan yet.',
    ...(trip && trip.stops.length ? [`Nights: ${tripNights(trip)} in all, ${trip.days.length} days: ${trip.stops.filter((s) => s.nights > 0).map((s) => `${s.city} ${s.nights}`).join(', ')}. Stay prices cover: ${[...new Set(trip.stops.filter((s) => s.nights > 0).map((s) => s.city))].map((c) => `${c} ${nightsText(stayNights(trip, c))}`).join(', ')}.`] : []),
    ...(trip?.childAges?.length ? [`Children's ages are known (${trip.childAges.join(', ')}): never ask for them again; pass them to every search.`] : []),
    ...(trip?.dietary ? [`Dietary needs are known (${trip.dietary}): every food option must suit them; never ask again.`] : []),
    ...(trip ? toldNotes(trip) : []),
    ...[plannerProfileNote(profile, !before || !!newPlace)].filter(Boolean),
    ...(trip?.budgetUsd ? [`The traveler's budget is $${trip.budgetUsd} for the whole party and trip. Their picks so far come to $${chosen.reduce((n, c) => n + (c.usd ?? 0), 0)}.`] : []),
    ...(newPlace
      ? [`The traveler just named a different destination: ${newPlace}. That is a NEW trip. Call update_trip with a fresh draft for ${newPlace} (keep only what is still true: from ${before?.origin ?? 'an unknown city'}, ${before ? partyLine(before) : 'party unknown'}${before?.budgetUsd ? `, budget $${before.budgetUsd}` : ''}${before?.dietary ? `, ${before.dietary}` : ''}, unless this message says otherwise), say in one line that you started a new trip, then offer its first step.`]
      : chosen.length
        ? [chosenNote(chosen), `Their picks add up to exactly $${planTotal(trip, chosen).totalUsd}. The page shows that total; don't state one.`, ...(trip && railFor(trip) ? [`Ground options: trip_type "${groundWay(trip)}", priced for the whole party.`] : []), ...(trip && chosen.some((c) => c.step === 'stay') && openStays(trip, chosen).length ? [`Stops still without a stay: ${openStays(trip, chosen).join(', ')}.`] : []), ...(openDays(trip, chosen).length ? [`Days still without a choice: ${openDays(trip, chosen).join(', ')}.`] : [])]
        : []),
  ].join('\n');
}

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const history = parseHistory(body.messages);
  const openTrip = body.trip ? sanitizeTrip(body.trip) : null;
  // Saved preferences from this device (lib/preferences): only stated ones, validated.
  const profileIn = parseProfile(body.profile);
  // The traveler's step-by-step picks: sent on their own (they can come
  // before the first draft plan exists), else carried on the trip.
  const chosenIn = Array.isArray(body.choices) ? ownPicks(openTrip, sanitizeChosen(body.choices)) : openTrip?.chosen ?? [];
  // Auto-save target: the conversation's saved trip and the library trip
  // it was reused from. Private by default (Dec 27, 2026): an auto-save
  // never asks for 'public' — a new trip is saved private and an existing
  // one keeps its visibility. Only the owner's switch (PATCH /api/trips/:id)
  // shares a plan.
  const saveIn = (body.save && typeof body.save === 'object' ? body.save : {}) as Record<string, unknown>;
  const save = {
    id: isTripId(saveIn.id) ? saveIn.id : null,
    share: saveIn.share === 'private' ? ('private' as const) : ('auto' as const),
    forkedFrom: isTripId(saveIn.forkedFrom) ? saveIn.forkedFrom : null,
  };
  // Resolve (and if needed create) the owner cookie before streaming
  // starts: cookies can't be set once the response has begun.
  const owner = await currentOwner({ create: true, allowAnon: true }).catch(() => ({ ownerId: null }));

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          closed = true; // the browser went away
        }
      };
      const send = (event: Record<string, unknown>) => write(`data: ${JSON.stringify(event)}\n\n`);
      const heartbeat = setInterval(() => write(': ping\n\n'), HEARTBEAT_MS);
      const finish = () => {
        clearInterval(heartbeat);
        send({ type: 'done' });
        if (!closed) {
          closed = true;
          controller.close();
        }
      };

      if (!history.length || history[history.length - 1].role !== 'user') {
        send({ type: 'error', message: 'Send a message to start planning.' });
        return finish();
      }
      if (!process.env.ANTHROPIC_API_KEY) {
        console.error('[planner] ANTHROPIC_API_KEY is not set');
        send({ type: 'error', category: 'setup', retry: true, message: "Fujin AI isn't switched on yet on our side. We've logged it.", detail: 'ANTHROPIC_API_KEY not set' });
        return finish();
      }
      const ip = clientIp(req);
      // Free-message limit only where sign-up actually works on this host.
      const authConfigured = clerkReady((req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '').split(',')[0].trim() || null);
      const userId = authConfigured ? await signedInUserId() : null;
      const free = freeMessageLimit();
      // Tapping through the steps is free (bounded); typed messages count.
      const userTexts = history.filter((m) => m.role === 'user').map((m) => m.content);
      const userTurns = countedTurns(userTexts, chosenIn);
      const tap = isFlowTap(userTexts[userTexts.length - 1] ?? '', chosenIn);
      // Only anonymous requests that would otherwise pass spend the IP allowance.
      const spendsIp = !(!authConfigured || userId !== null || userTurns > free);
      const ipKey = tap ? `planner-tap:${ip}` : `planner-anon:${ip}`;
      const ipAllowed = spendsIp ? rateLimitOk(ipKey, (tap ? FREE_TAPS : free) * IP_ALLOWANCE_MULTIPLIER, 24 * 60 * 60 * 1000) : true;
      if (plannerGate({ authConfigured, signedIn: userId !== null, userTurns, ipAllowed, free }) === 'signup') {
        send({ type: 'gate', free });
        return finish();
      }
      if (!rateLimitOk(`planner:${userId ?? ip}`, 60, 60 * 60 * 1000)) {
        if (spendsIp) refundRateLimit(ipKey);
        send({ type: 'error', category: 'limit', retry: true, message: 'You have sent a lot of messages this hour. Please try again in a little while.' });
        return finish();
      }
      // A failed reply costs the traveler nothing.
      const refund = () => {
        refundRateLimit(`planner:${userId ?? ip}`);
        if (spendsIp) refundRateLimit(ipKey);
      };

      const client = new Anthropic();
      // Volatile context goes in a mid-conversation system note after the
      // latest user message, so the system prompt + tools stay cacheable.
      const lastUser = history[history.length - 1]?.content ?? '';
      const newPlace = isFlowTap(lastUser, chosenIn) ? null : namedNewPlace(lastUser, openTrip);
      // Another trip: the open one is closed here and on the page, so neither
      // its bar nor its total can stand under the new conversation.
      const currentTrip = newPlace ? null : openTrip;
      if (newPlace) send({ type: 'new', place: newPlace });
      const oldSums = newPlace ? [] : [chosenTotal(chosenIn).totalUsd, ...(openTrip?.budgetUsd ? [openTrip.budgetUsd] : [])];
      const messages: Anthropic.Beta.BetaMessageParam[] = history.map((m) => ({ role: m.role, content: (m.role === 'assistant' ? withoutOldTotals(m.content, oldSums) : m.content) || 'Here are your options.' }));
      // The departure city from the traveler's words, unless it is one of the stops ("from Lisbon to Athens").
      const saidOrigin = [...userTexts].reverse().map(originOf).find(Boolean) ?? null;
      const toldOrigin = saidOrigin && !(openTrip?.stops ?? []).some((x) => normPlace(x.city) === normPlace(saidOrigin.replace(/\s*\(.*?\)\s*$/, ''))) ? saidOrigin : null;
      messages.push({ role: 'system', content: contextNote(currentTrip, chosenIn, newPlace, openTrip, toldOrigin, profileIn) } as unknown as Anthropic.Beta.BetaMessageParam);

      let latestTrip: TripPlan | null = null;
      // The traveler's picks that apply to this reply: dropped when the
      // plan moves to a new destination (a new trip starts clean).
      let chosenNow = newPlace ? [] : chosenIn;
      let freshTrip = Boolean(newPlace);
      // Live USD offers found in this reply, by the id a card points at.
      const liveRefs = new Set<string>();
      const shownSteps = new Set<string>();
      let offeredThisReply = false;
      let pricedRetries = 0;
      let misplaced = 0;
      let railRetries = 0;
      let homeRetries = 0;
      let fitRetries = 0;
      let dayRetries = 0;
      let dayCards: DayOptions = {}; // every day's cards shown in this reply
      let nudged = false;
      const said = new Set<string>(); // sentences already said in this reply
      let spoke = false; // anything said to the traveler in this reply
      let shownStep = '';
      let firstPlanMs: number | null = null;
      let flightNote = ''; // the flight estimate before and after a new departure city
      // "Just build it": no cards; every open step gets a pick instead.
      const build = wantsBuild(lastUser);
      const found: { flights: FlightsResult | null; stays: Record<string, StaysResult>; activities: Record<string, ActivitiesResult> } = { flights: null, stays: {}, activities: {} };
      const told = userTexts.join('\n');
      // How long the trip is, in the traveler's words: for a first draft from
      // anything they wrote, later only when they give new dates. Picking a
      // card never changes it.
      const saidNights = currentTrip ? (isFlowTap(lastUser, chosenIn) && !/^My dates: /.test(lastUser) ? tripNights(currentTrip) || null : datedNights(lastUser)) : newPlace ? namedNights(lastUser) : [...userTexts].reverse().map(namedNights).find((n) => n !== null) ?? null;
      const realNights = (): Nights | null => {
        const t = latestTrip ?? currentTrip;
        if (t?.stops.length) return { total: tripNights(t), stays: t.stops.flatMap((s) => [s.nights, stayNights(t, s.city)]) };
        return saidNights ? { total: saidNights, stays: null } : null;
      };
      const startedAt = Date.now();
      try {
        let retried = false;
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          // Last turn, or out of time: answer now, without more tools.
          const wrapUp = turn === MAX_TURNS - 1 || Date.now() - startedAt > REPLY_BUDGET_MS;
          let emitted = false; // anything of this turn already shown?
          let broke = turn === 0; // the gap before this turn's words
          const say = sentenceGate(
            () => [...(build ? [] : [chosenTotal(chosenNow).totalUsd]), ...((latestTrip ?? currentTrip)?.budgetUsd ? [(latestTrip ?? currentTrip)?.budgetUsd as number] : [])],
            (delta) => {
              if (!broke && spoke) send({ type: 'text', delta: '\n\n' });
              broke = true;
              emitted = true;
              spoke = true;
              send({ type: 'text', delta });
            },
            realNights,
            said,
            // The plan goes home from the city it lands in.
            // and the status is the validator's, never the model's ("everything is chosen").
            (sentence) => Boolean(wrongHome(sentence, latestTrip ?? currentTrip, told)) || /\b(everything|all)( is| are)? (now )?(chosen|booked|set|priced|done|sorted)\b/i.test(sentence)
          );
          const runTurn = async () => {
            say.reset();
            const s = client.beta.messages.stream(
              {
                model: PLANNER_MODEL,
                max_tokens: 32000,
                ...(supportsServerFallback(PLANNER_MODEL)
                  ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
                  : {}),
                output_config: { effort: plannerEffortFrom(process.env.PLANNER_EFFORT) },
                cache_control: { type: 'ephemeral' },
                system: SYSTEM_PROMPT,
                tools: TOOLS as Anthropic.Beta.BetaTool[],
                ...(wrapUp ? { tool_choice: { type: 'none' } } : {}),
                messages,
              } as Anthropic.Beta.MessageCreateParamsStreaming,
              { signal: req.signal }
            );

            for await (const event of s) {
              if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
                say.push(event.delta.text);
              } else if (event.type === 'content_block_start' && event.content_block.type === 'tool_use') {
                const name = event.content_block.name;
                const labels: Record<string, string> = {
                  update_trip: 'Building your itinerary…',
                  offer_options: 'Lining up options…',
                  offer_days: 'Lining up every day of your trip…',
                  settle_steps: 'Picking the rest for you…',
                  search_flights: 'Checking live flight prices…',
                  search_hotels: 'Checking hotel rates…',
                  search_activities: 'Finding tours and tickets…',
                  find_community_trips: 'Reading trips past travelers took…',
                  get_local_tips: 'Reading traveler guides…',
                  find_travel_videos: 'Finding recent travel videos…',
                };
                send({ type: 'status', label: labels[name] ?? 'Working…', elapsedMs: Date.now() - startedAt });
              }
            }

            say.flush();
            return s.finalMessage();
          };
          let message: Anthropic.Beta.BetaMessage;
          try {
            message = await runTurn();
          } catch (e) {
            // One automatic second try for a transient failure (busy,
            // timeout, network, 5xx, a garbled tool call), only if nothing
            // of this turn reached the page, so no text is shown twice.
            const f = classifyPlannerError(e, PLANNER_MODEL);
            if (retried || emitted || req.signal.aborted || !f.transient) throw e;
            retried = true;
            console.warn('[planner] retrying turn after', f.category, f.detail);
            await new Promise((r) => setTimeout(r, 1500));
            message = await runTurn();
          }
          if (message.stop_reason === 'refusal') {
            send({ type: 'text', delta: "Sorry — I can't help with that one. Where would you like to travel?" });
            break;
          }
          const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
          if (message.stop_reason !== 'tool_use' || toolUses.length === 0) {
            // Cards first: a planning reply that showed no cards before any
            // step was decided gets one more turn to show them.
            // So does a reply to a pick that stops before the next step (Saudi
            // Arabia stalled after the flight choice).
            const open = nextStep(chosenNow, latestTrip ?? currentTrip);
            const stalled = !build && Boolean(open) && isFlowTap(lastUser, chosenNow);
            const nextCity = open === 'stay' && (latestTrip ?? currentTrip) ? openStays((latestTrip ?? currentTrip) as TripPlan, chosenNow)[0] : undefined;
            if (build && !nudged && !latestTrip && !currentTrip && !wrapUp && message.stop_reason === 'end_turn') {
              nudged = true;
              if (message.content.length) messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
              messages.push({ role: 'user', content: '[Note from the Fujin page, not the traveler] The traveler asked for the whole plan at once. If the destination is known, call update_trip with the complete draft now, then settle_steps. If no destination is known, offer destination options.' } as unknown as Anthropic.Beta.BetaMessageParam);
              continue;
            }
            if (!build && !offeredThisReply && !nudged && (!chosenNow.length || stalled) && !wrapUp && message.stop_reason === 'end_turn' && process.env.PLANNER_CARDS_NUDGE !== 'off') {
              nudged = true;
              if (message.content.length) messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
              messages.push({
                role: 'user',
                content:
                  stalled && open
                    ? `[Note from the Fujin page, not the traveler] No choice cards were shown. The next step is ${open}${nextCity ? ` in ${nextCity}` : ''}: ${open === 'activities' ? 'now call offer_days with options for every open day' : `now call offer_options for ${open}`}${open === 'flights' || open === 'stay' || open === 'activities' ? ' (search live first; with no live results use est_usd)' : ''}. Write at most one short line of text.`
                    : '[Note from the Fujin page, not the traveler] No choice cards were shown. Now call offer_options for the first step not yet decided (if the destination is known and there is no plan yet, call update_trip with a draft first; with no destination yet, offer destination options). Write at most one short line of text.',
              } as unknown as Anthropic.Beta.BetaMessageParam);
              continue;
            }
            break;
          }

          messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });

          const results = await Promise.all(
            toolUses.map(async (tu): Promise<Anthropic.Beta.BetaToolResultBlockParam> => {
              const input = (tu.input && typeof tu.input === 'object' ? tu.input : {}) as Record<string, unknown>;
              // Ages told once are used in every search, even if the model forgets.
              const ages = (latestTrip ?? currentTrip)?.childAges;
              if (ages?.length && tu.name.startsWith('search_') && !(Array.isArray(input.child_ages) && input.child_ages.length)) input.child_ages = ages;
              try {
                if (tu.name === 'update_trip') {
                  const before = latestTrip ?? currentTrip ?? openTrip;
                  const raw = sanitizeTrip(input, saidNights);
                  const carried = raw ? carryDetails(before, raw) : null;
                  // The city they said they leave from, when the draft forgot it.
                  const homed = carried && !carried.origin && toldOrigin && !carried.stops.some((x) => normPlace(x.city) === normPlace(toldOrigin.replace(/\s*\(.*?\)\s*$/, ''))) ? { ...carried, origin: toldOrigin } : carried;
                  const drafted = homed ? withAirports(homed) : null;
                  // A different destination is a new trip: the earlier
                  // picks (prices, links) don't carry over.
                  if (drafted && !freshTrip && isNewDestination(before, drafted)) {
                    freshTrip = true;
                    chosenNow = [];
                  } else if (drafted && !freshTrip) {
                    // Same trip after all: the picks stay, but a live price
                    // for other dates or another party no longer counts as live.
                    chosenNow = staleLiveChoices(before, drafted, chosenNow.length ? chosenNow : chosenIn);
                    // A stop that left the trip takes its stay and activities with it.
                    chosenNow = pruneChoices(drafted, before, chosenNow).kept;
                    // A new departure city reprices the flights from the new draft, and says by how much.
                    if (before) {
                      const moved = repriceForDeparture(before, drafted, chosenNow);
                      chosenNow = moved.chosen;
                      if (moved.note) flightNote = moved.note;
                    }
                  }
                  // The traveler's step-by-step picks (with their live
                  // prices and tracked links) ride along with every plan.
                  const trip = drafted && chosenNow.length ? { ...drafted, chosen: chosenNow } : drafted;
                  if (!trip) {
                    return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Invalid plan: it needs a title and at least one stop with coordinates, or one day. Send the complete plan again.' };
                  }
                  send({ type: 'trip', trip, ...(freshTrip ? { fresh: true } : {}) });
                  if (firstPlanMs === null) {
                    firstPlanMs = Date.now() - startedAt;
                    send({ type: 'timing', firstPlanMs });
                  }
                  latestTrip = trip;
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Trip panel updated.' };
                }
                if (tu.name === 'offer_options') {
                  if (build && (latestTrip ?? currentTrip)) {
                    return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Not shown: the traveler asked you to build the plan without choosing. Call settle_steps with your Best value pick for each open step instead.' };
                  }
                  const offered = parseOfferedOptions(input);
                  if (!offered) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Give 2–8 options, each with a label and a one-line detail.' };
                  // Never ask for what the traveler already said.
                  const known = latestTrip ?? currentTrip;
                  if ((offered.ask === 'origin' && (known?.origin || namedOrigin(told))) || (offered.ask === 'child_ages' && known?.childAges?.length) || (offered.ask === 'dates' && (/^My dates: /m.test(told) || namedDates(told))) || (offered.ask === 'travelers' && /^Travelers: |\b\d+ (adults?|people|travell?ers)\b|\b(solo|couple|family of)\b/im.test(told))) delete offered.ask;
                  const problem = offerProblem(offered, { chosen: chosenNow, lastUser, shownSteps, pricedRetries, liveRefs, trip: known, misplaced, railRetries, told, homeRetries, fitRetries });
                  if (problem) {
                    if (problem.startsWith('Not shown')) pricedRetries++;
                    if (problem.startsWith('Wrong trip')) misplaced++;
                    if (problem.startsWith('Wrong way home')) homeRetries++;
                    if (/^Wrong (nights|food cards)/.test(problem)) fitRetries++;
                    if (problem.startsWith('No train card')) railRetries++;
                    return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: problem };
                  }
                  if (offered.step === 'ground') offered.options = withRail(offered.options, known);
                  const shown = fitCards(offered, known, told);
                  if (!shown.options.length) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Not one of these names a real restaurant, so no card was shown. Offer three named ones.' };
                  if (offered.step) shownSteps.add(offered.step);
                  offeredThisReply = true;
                  shownStep = offered.step ?? 'destination';
                  send({ type: 'options', result: shown });
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Options shown to the traveler as cards. Wait for their pick.' };
                }
                if (tu.name === 'offer_days') {
                  const plan = latestTrip ?? currentTrip;
                  if (!plan) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Call update_trip with the complete draft first.' };
                  if (build) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Not shown: the traveler asked you to build the plan without choosing. The days come from the draft.' };
                  const before = nextStep(chosenNow, plan);
                  if (before && before !== 'activities' && before !== 'ground' && !asksToChange(lastUser)) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `Not shown yet: the ${before} step comes first. Call offer_options for ${before}.` };
                  const got = fitDayOptions(plan, parseDayOptions(input), dayCards);
                  dayCards = { ...dayCards, ...got };
                  if (Object.keys(got).length) send({ type: 'days', options: got });
                  // One more try for days left thin; after that the page fills them from the draft.
                  const asked = Number(/\bday (\d+)\b/i.exec(lastUser)?.[1]);
                  const want = asked ? [asked] : openDays(plan, chosenNow);
                  const thin = thinDays(plan, dayCards, want).slice(0, 7);
                  if (thin.length && dayRetries < 2 && !asked) {
                    dayRetries++;
                    return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `The days with enough real places are shown. Still needed: day ${thin.join(', day ')} (things to do in ${[...new Set(plan.days.filter((d) => thin.includes(d.day)).map((d) => d.city))].join(' and ')}, and named restaurants for lunch and dinner there, none used on another day). Call offer_days for just those.` };
                  }
                  offeredThisReply = true;
                  shownStep = 'activities';
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Shown. The traveler now picks for each day on the page.' };
                }
                if (tu.name === 'settle_steps') {
                  const plan = latestTrip ?? currentTrip;
                  if (!build) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'The traveler wants to choose. Show the next step with offer_options.' };
                  if (!plan) return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'Call update_trip with the complete draft first.' };
                  for (const { step, option } of parseSettled(input)) {
                    const open = step === 'stay' ? openStays(plan, chosenNow).length > 0 : !chosenNow.some((c) => c.step === step);
                    if (!open) continue; // the traveler decided this one
                    const r = resolveOption(option, flightsForTrip(found.flights, plan), found.stays, found.activities);
                    // "At Best value" only for a pick with a price (review, Dec 27 2026: an unpriced taxi said it).
                    chosenNow = withChoice(chosenNow, withLeg(plan, chosenFrom(step, r, { why: settledWhy(r.usd), terms: termsOf(r) })));
                  }
                  return { type: 'tool_result', tool_use_id: tu.id, content: 'Recorded. The page now shows the finished plan with a booking link on each line.' };
                }
                if (tu.name === 'search_flights') {
                  const r = await withDeadline(cachedSearch('search_flights', input, () => runSearchFlights(input), (x) => x.offers.length > 0), TOOL_DEADLINE_MS);
                  if (r.live) r.offers.forEach((o) => o.id && o.currency === 'USD' && liveRefs.add(o.id));
                  found.flights = r;
                  send({ type: 'flights', result: r });
                  // P0 (Jan 2 2027): fares for another route or other dates never price the plan's flight step.
                  const plan = latestTrip ?? currentTrip;
                  const offLeg = plan && !flightsForTrip(r, plan) ? ` Note: these fares are for ${r.from} to ${r.to} on ${r.departDate}${r.returnDate ? `–${r.returnDate}` : ''}, not the plan's flight (${plan.origin ?? '?'} to ${plan.stops[0]?.city ?? '?'}${plan.startDate ? ` on ${plan.startDate}` : ''}). Don't offer them for the plan's flight step; search that leg instead.` : '';
                  return { type: 'tool_result', tool_use_id: tu.id, content: toolResultText(r) + offLeg };
                }
                if (tu.name === 'search_hotels') {
                  const r = await withDeadline(cachedSearch('search_hotels', input, () => runSearchHotels(input), (x) => x.stays.length > 0), TOOL_DEADLINE_MS);
                  if (r.live) r.stays.forEach((h) => h.id && h.currency === 'USD' && liveRefs.add(h.id));
                  found.stays[r.city] = r;
                  send({ type: 'stays', result: r });
                  return { type: 'tool_result', tool_use_id: tu.id, content: toolResultText(r) };
                }
                if (tu.name === 'search_activities') {
                  const r = await withDeadline(cachedSearch('search_activities', input, () => runSearchActivities(input), (x) => x.activities.length > 0), TOOL_DEADLINE_MS);
                  if (r.live) r.activities.forEach((a) => a.fromPriceUsd !== null && liveRefs.add(a.id));
                  found.activities[r.city] = r;
                  send({ type: 'activities', result: r });
                  return { type: 'tool_result', tool_use_id: tu.id, content: toolResultText(r) };
                }
                if (tu.name === 'find_community_trips') {
                  const { result, text } = await withDeadline(runFindCommunityTrips(input), TOOL_DEADLINE_MS);
                  send({ type: 'community', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                if (tu.name === 'get_local_tips') {
                  const { result, text } = await withDeadline(runGetLocalTips(input), TOOL_DEADLINE_MS);
                  send({ type: 'tips', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                if (tu.name === 'find_travel_videos') {
                  const { result, text } = await withDeadline(runFindTravelVideos(input), TOOL_DEADLINE_MS);
                  send({ type: 'videos', result });
                  return { type: 'tool_result', tool_use_id: tu.id, content: text };
                }
                return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: `Unknown tool ${tu.name}` };
              } catch (e) {
                console.error('[planner] tool failed', tu.name, e);
                if (e instanceof ToolDeadline) {
                  return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'This search took too long and was stopped. Continue without it, and tell the traveler live results were not available this time (never guess prices).' };
                }
                return { type: 'tool_result', tool_use_id: tu.id, is_error: true, content: 'The tool failed; continue without it.' };
              }
            })
          );
          messages.push({ role: 'user', content: results });
          // Cards are up and introduced: a second round of words would only repeat it.
          if (offeredThisReply && emitted) break;
        }
        // Whatever the model left open, the draft itself fills in.
        const plan = latestTrip ?? currentTrip;
        if (build && plan) {
          chosenNow = settleFromDraft(plan, chosenNow);
          latestTrip = { ...plan, chosen: chosenNow };
          send({ type: 'picks', chosen: chosenNow });
        }
        // The one status, from the validator the plan card uses (Dec 25 audit:
        // the chat said "Everything is chosen" while the card said Draft).
        const sum = chosenTotal(chosenNow);
        const final = latestTrip ?? plan;
        if (flightNote) {
          send({ type: 'text', delta: `${spoke ? '\n\n' : ''}${flightNote}` });
          spoke = true;
        }
        if (!offeredThisReply && final && chosenNow.length && sum.totalUsd > 0 && nextStep(chosenNow, final) === null) {
          const line = planStatusLine(final, chosenNow);
          send({ type: 'text', delta: `${spoke ? '\n\n' : ''}${line.text}` });
          send({ type: 'status-line', status: line.status, text: line.text });
        } else if (!spoke) send({ type: 'text', delta: offeredThisReply ? STEP_LINE[shownStep] ?? 'Which one suits you?' : latestTrip ? 'Your plan is updated.' : 'Tell me a little more and I will show you options.' });
      } catch (e) {
        if (req.signal.aborted) {
          clearInterval(heartbeat);
          closed = true;
          return controller.close();
        }
        // An honest reason category, Retry offered, and the safe
        // diagnostic code (status, error type, the API's own words —
        // never the key or the traveler's text) for the logs and the eval.
        const f = classifyPlannerError(e, PLANNER_MODEL);
        console.error('[planner] failed', f.category, f.detail, `model=${PLANNER_MODEL}`);
        if (!latestTrip) refund();
        send({ type: 'error', message: f.message, category: f.category, retry: f.retry, detail: f.detail, model: PLANNER_MODEL });
      }
      if (latestTrip && owner.ownerId) {
        const input = { ownerId: owner.ownerId, plan: latestTrip, share: save.share, authorName: '', forkedFrom: save.forkedFrom };
        try {
          const saved = await saveShared({ ...input, id: freshTrip ? null : save.id });
          send({ type: 'saved', id: saved.id, visibility: saved.visibility, ownerPrivate: saved.plan.ownerPrivate === true });
        } catch (e) {
          console.error('[planner] auto-save failed', e);
        }
      }
      console.log('[planner] timing', JSON.stringify({ firstPlanMs, totalMs: Date.now() - startedAt, model: PLANNER_MODEL }));
      send({ type: 'timing', firstPlanMs, totalMs: Date.now() - startedAt });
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
