# Competitors and the trip library (Dec 12, 2026)

## What the competition does

| App | Strength | Gap FujinTrip targets |
|---|---|---|
| Mindtrip | Most often ranked best overall; strong trip output, maps, bookings in chat; builds plans from a TikTok/YouTube link; creator program | Sources behind a plan aren't shown; no "did this plan work?" signal |
| Layla | Conversational planning, live prices, booking help; newer creator videos, multi-destination and road-trip maps | Mixed Trustpilot reviews on billing; no library of plans real travelers took |
| Wanderlog | Best for organizing, maps, group trips; community guides | AI generation weaker than Mindtrip/Layla; export behind Pro |
| Tripadvisor / Google | Huge review databases | Reviews rate places, not whole itineraries; their APIs limit reuse (see below) |

Sources: roundups such as [usefulai.com](https://usefulai.com/tools/ai-travel-assistants), [lindy.ai](https://www.lindy.ai/blog/trip-planner-app), [voyaige.to](https://voyaige.to/blog/best-ai-travel-planner-2026); [TechCrunch on Mindtrip "start anywhere"](https://techcrunch.com/2024/07/31/travel-startup-mindtrips-new-feature-lets-you-build-an-itinerary-from-a-screenshot-youtube-or-tiktok-video); [Layla on Trustpilot](https://www.trustpilot.com/review/layla.ai?page=2); [Wanderlog](https://wanderlog.com/trip-planner-mobile-app). These are third-party write-ups and can be out of date.

## FujinTrip's answer: plans built on trips people actually took

1. **Trip library** (`/trips`): travelers save plans and can publish them. Anyone can read and reuse a published trip free ("Use this trip free" opens it in the planner).
2. **Post-trip reviews**: after a trip's end date, the planner asks the traveler how it went. The review covers an overall score, how closely they followed the plan (1–5), the budget outcome (under, on or over), what they actually spent, what they loved, and what they would change.
   - Only the traveler who saved a trip can review it, and only after it ends.
   - Reviews of reused copies count toward the original trip.
3. **The AI reads that evidence**: the planner calls `find_community_trips` before drafting, builds on what worked, and fixes what travelers said to change. It never invents quotes.
4. **Every source shown**: the "Where this plan comes from" panel lists earlier trips and their ratings, Wikivoyage tips, YouTube videos, and live fare and hotel sources.
5. **Google ratings** on the places for the day a traveler opens. They are fetched live and never stored, per Google's terms.

## Social media and review sources: what is allowed

| Source | Used? | Why |
|---|---|---|
| Our own post-trip reviews | Yes, fed to the AI | Our data; the strongest signal |
| Wikivoyage | Yes, fed to the AI | Open content (CC BY-SA), traveler-written |
| YouTube Data API | Yes, videos shown and titles given to the AI | Official API. About 100 searches a day free; an app must link YouTube's Terms ([policies](https://developers.google.com/youtube/terms/developer-policies)) |
| Google Places | Ratings shown to the user only, not fed to the AI | Up to 5 reviews per place; no caching except the place ID; attribution required ([policies](https://developers.google.com/maps/documentation/places/web-service/policies)) |
| Tripadvisor Content API | Not yet | Partner sign-up; at most 5 reviews per request; storage restricted ([terms](https://tripadvisor-content-api.readme.io/reference/terms-of-use)) |
| Reddit | No | API needs a commercial agreement; the site blocks servers |
| TikTok / Instagram | No | No public content search API; scraping breaks their terms |

## Moderation default

Reviews publish right away if they pass the automatic checks: a length minimum, and no links, emails or phone numbers. The admin can hide a trip or a review:

```
curl -X POST https://fujintrip.com/api/admin/moderate \
  -H 'Content-Type: application/json' \
  -d '{"key":"<STATUS_KEY>","kind":"review","id":"<review id>","hidden":true}'
```

## Storage

Postgres via `DATABASE_URL`. Tables `fj_trips` and `fj_trip_reviews` are created automatically on first use. Without `DATABASE_URL` the app writes to `data/library.json`, and a redeploy wipes that file. `/status` shows which storage is active.
