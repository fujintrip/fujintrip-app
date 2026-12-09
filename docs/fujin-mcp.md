# Fujin MCP — plan in ChatGPT/Claude, land in FujinTrip

The Fujin MCP is a [Model Context Protocol](https://modelcontextprotocol.io)
server on fujintrip.com. A traveller planning inside ChatGPT, Claude, or any
MCP client can ask for a FujinTrip plan or live flight fares, and the answer
carries a link that opens the same trip in the FujinTrip chat — where the
resources list (flights, stay, activities, car) and the book-on-provider
links live.

**Endpoint:** `https://fujintrip.com/api/mcp` (Streamable HTTP, stateless
JSON-RPC 2.0; protocol versions 2025-06-18, 2025-03-26, 2024-11-05)

## Connect

- **Claude:** Settings → Connectors → Add custom connector → paste
  `https://fujintrip.com/api/mcp`.
- **ChatGPT:** Settings → Connectors → Advanced → Developer mode → Create →
  paste `https://fujintrip.com/api/mcp` (no authentication, or bearer token
  if one is configured — see Auth).
- **Any MCP client:** point it at the URL above. No session is kept, so
  clients that take a bare URL work; there is no SSE stream (GET answers
  405).

## Tools (all read-only)

| Tool | What it does |
| --- | --- |
| `plan_trip` | Builds a plan for a destination/route (origin, nights or dates, travelers, tier) and returns Cheapest / Best value / Premium all-in totals plus a deep link that seeds the FujinTrip chat with the same trip. |
| `search_flights` | Live flight fares via Ignav for a route and dates, each labeled with source + checked time and a book-on-the-provider link. |
| `list_packages` | The ready-made trips: route, nights, per-traveler tier totals, link per trip. |

## Honest limits

- **Nothing books or takes payment through the MCP.** Booking is always the
  site's provider links; the traveller books and pays on the provider's
  site.
- **Prices are labeled.** Plan and package totals are *planning estimates*
  (the same planner arithmetic the site shows — the chat re-checks live
  flight fares when the plan opens). `search_flights` fares are *live*
  Ignav party totals, approximate until confirmed at booking, with the
  checked time on every fare.
- **FujinTrip earns nothing on Ignav links**, and the tool says so.
- A destination the planner does not price gets **no invented total** — the
  tool says so and lists what is priced.
- Stay/activity/car legs stay planning estimates until a live supplier is
  wired; no hotel names, ratings, or reviews are invented.

## Auth and rate limits

- Open while `FUJIN_MCP_TOKEN` is unset. Set it in DigitalOcean
  (SECRET, RUN_TIME) and every request must carry
  `Authorization: Bearer <token>`; unset it to reopen. The token is never
  in the client bundle.
- Per-IP rate limits (in-memory speed bump, reset on restart):
  240 MCP requests/hour overall; `search_flights` 30/hour because each call
  spends a billable Ignav search (identical queries are cached 10 minutes
  server-side). Over the limit answers an honest 429.

## Still owed (user steps, not code)

- **Directory listing:** submitting FujinTrip to the ChatGPT app directory /
  Claude connector directory is a separate submission by the account owner.
  Until then, travellers connect by pasting the URL above.
- The endpoint goes live with the next Deploy, like everything else.
