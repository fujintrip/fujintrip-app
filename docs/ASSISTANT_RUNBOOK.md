# FujinTrip launch runbook for the owner's AI assistant

*Written Dec 12, 2026. You are the owner's assistant. Your job is to sign up for the services below, put their keys into DigitalOcean, check that each one works, and tell the owner when the app is ready to publish and when each later milestone is reached. A developer (Claude Code, working in the repo) handles all code changes.*

## 1. What you are launching

- **FujinTrip** (fujintrip.com) is an AI travel planner. A traveler chats with "Fujin AI" (Claude by Anthropic). It builds a day-by-day plan with a map, three price tiers (Cheapest / Best value / Premium), live flight and hotel prices, and booking links that earn affiliate commission.
- New since Dec 12:
  - every plan is saved and shared anonymously in a public **trip library** (`/trips`), with one page per destination (`/trips/d/lisbon`), so search engines can rank them;
  - visitors are offered ready-made plans from earlier travelers, which costs no AI tokens;
  - after a trip ends, the traveler is asked for a review, which is published on the trip page.
- **Code:** GitHub `fujintrip/fujintrip-app`. The new work is on branch `rebuild/ai-planner`; it is **not** on `main` yet.
- **Hosting:** DigitalOcean App Platform (app "fujintrip"). Every push to `main` deploys automatically. The managed Postgres database is "fujintrip-db"; the Spaces bucket is "fujintrip-images".
- **Status page:** `https://fujintrip.com/status?key=<STATUS_KEY>` shows which services are connected (never the keys themselves). Use it to check your work.

## 2. Ground rules

1. **Never** paste an API key, secret or password into a chat, email, document, GitHub, or any file in the repo. Keys go in one place only: DigitalOcean → Apps → fujintrip → Settings → Environment Variables, with **Encrypt** ticked. Report "key added", never the key.
2. **Stop and hand over to the owner** for:
   - payment cards and billing;
   - identity or business verification (ID upload, company documents);
   - tax forms (W-8/W-9 and similar);
   - accepting legal agreements on the owner's behalf;
   - 2-factor codes;
   - anything that costs money beyond the limits in this runbook.
   Prepare everything up to that step, then tell the owner exactly what to click.
3. Sign up with the FujinTrip business email and accounts the owner chooses. Turn on 2-factor sign-in for every account and keep the recovery codes where the owner says.
4. Don't edit code, and don't merge to `main` until the go-live checklist in section 5 passes. Send code problems to the developer (section 9).
5. Use **test or sandbox** keys first where a service offers them. Switch to **live** only when this runbook says so.
6. Every change to environment variables triggers a redeploy (about 5–10 minutes). Batch your changes where you can.

### How to add an environment variable in DigitalOcean

1. Go to DigitalOcean → Apps → **fujintrip** → **Settings**.
2. Open the web service component (not the app-level section, unless told otherwise) → **Environment Variables** → **Edit**.
3. Add the key name exactly as written here and paste the value.
4. Tick **Encrypt** for secrets.
5. Set the scope: **Run time** is enough, *except* variables starting with `NEXT_PUBLIC_`, which need **Run and build time**.
6. Save.

## 3. Phase 0: safety first (15 min, before anything else)

The developer already made a full code backup on Dec 11. Do the parts that live only in DigitalOcean:

- [ ] DigitalOcean → Databases → fujintrip-db → **Backups**: confirm daily backups are on, and note the latest backup date.
- [ ] DigitalOcean → Apps → fujintrip → Settings → **App Spec** → Download. Save the file somewhere private. It lists the env var names; encrypted values aren't readable, so that's fine.
- [ ] Spaces → fujintrip-images: note the object count. If the owner wants a copy, download it.

Report: "Phase 0 done: DB backups on (latest: <date>), app spec saved."

## 4. Phase 1: what's required to go live (about 1–2 hours, plus the owner's clicks)

### 4.1 Anthropic: powers Fujin AI. REQUIRED.
1. Go to https://console.anthropic.com and create an organization named "FujinTrip".
2. **Owner step:** add a card or buy prepaid credits under Billing.
3. Under Settings → Limits, set a **monthly spend limit**; suggest $50 to start. Testing runs on Claude Haiku 5.5, which costs about $0.10 per million input tokens and $0.50 per million output tokens, so a plan typically costs a fraction of a cent.
4. Create an API key named `fujintrip-production`.
5. In DigitalOcean, add:
   - `ANTHROPIC_API_KEY` = the key (Encrypt)
   - `PLANNER_MODEL` = `claude-haiku-5-5` (not secret; this is the testing model)
6. Optional: `PLANNER_FREE_MESSAGES` = `2` (the default is already 2).

### 4.2 Clerk: free accounts after 2 messages. REQUIRED.
1. Go to https://clerk.com and create an application named "FujinTrip". Sign-in method: **Email**, with **magic link** (passwordless). Google sign-in can be added too.
2. Start with the **Development** instance to test. For launch, create the **Production** instance for `fujintrip.com`. Clerk will show DNS records (CNAMEs); **owner step:** add them at the domain registrar (or DigitalOcean → Networking → Domains if the DNS is there), then wait for Clerk to show them as verified.
3. Copy the two keys from the **Production** instance and add them in DigitalOcean:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = `pk_live_…` (scope **Run and build time**)
   - `CLERK_SECRET_KEY` = `sk_live_…` (Encrypt, Run time)
4. The app already has `/sign-in` and `/sign-up` pages. Leave Clerk's redirect settings at their defaults.

### 4.3 Status page key. REQUIRED.
Generate a random 32-character string, for example with a password manager. Add `STATUS_KEY` = that string (Encrypt). Give it to the owner privately; it also unlocks the review-moderation tool.

### 4.4 Database connection. REQUIRED (saved trips, library, reviews).
1. In DigitalOcean → Apps → fujintrip → Settings, check that the database **fujintrip-db** is attached to the app. If not: **Add Resource → Database → fujintrip-db**.
2. Set these env vars using DigitalOcean's bindable variables, typed exactly as shown:
   - `DATABASE_URL` = `${fujintrip-db.DATABASE_URL}`
   - `DATABASE_CA_CERT` = `${fujintrip-db.CA_CERT}`
3. The app creates its tables on the first request. You don't need to set anything up in the database itself.
4. Check: after deploy, `/status` must show **Postgres: Connected**. If it shows "Not bound" or an error, saved trips would be lost on every deploy, so **do not launch**. Send the error text to the developer.

### 4.5 Deploy

As of Dec 12, the new version exists only on the owner's Mac, on branch `rebuild/ai-planner`. The live site keeps running the old version until this branch is merged into `main`.

**Step A: put the branch on GitHub (owner, 2 minutes, does not change the live site).** The Mac has no saved GitHub login, so the owner signs in once:
1. In VS Code, open the folder `~/claude_code/fujintrip-app`.
2. Open the **Source Control** panel (the branch icon in the left bar) and click **Publish Branch** (or **Sync Changes**).
3. When VS Code asks, choose **Sign in with GitHub**, approve in the browser, and come back.
4. Check: https://github.com/fujintrip/fujintrip-app/branches lists `rebuild/ai-planner`.

The terminal alternative is `git push -u origin rebuild/ai-planner`. It asks for a GitHub username and a **personal access token** (not the password). Create the token at GitHub → Settings → Developer settings → Fine-grained tokens, with Contents: read and write on this repo only.

**Step B (recommended): check the new version safely on a preview app first.** About $5/month; delete it after launch.
1. In DigitalOcean, go to Apps → **Create App** → GitHub → `fujintrip/fujintrip-app` → branch **`rebuild/ai-planner`**, with autodeploy on.
2. Choose the smallest instance. Name it `fujintrip-preview`.
3. Add at least `ANTHROPIC_API_KEY`, `PLANNER_MODEL=claude-haiku-5-5` and `STATUS_KEY`.
   - Skip the Clerk keys: without them there is no sign-up limit, so all features can be tried.
   - Skip `DATABASE_URL`: the preview then stores trips in a temporary file, and test trips stay out of the real library.
4. Open the preview URL DigitalOcean gives (`…ondigitalocean.app`) and run the checks in section 5. Ignore the Clerk and Postgres items.

**Step C: go live.**
1. On GitHub, open a pull request from `rebuild/ai-planner` into `main`, titled "AI planner + trip library".
2. **Do not merge until 4.1–4.4 are done on the main app "fujintrip".** Merging replaces the homepage with the AI planner. Without `ANTHROPIC_API_KEY`, visitors would see "Fujin AI is not connected".
3. When the owner says go, **merge**. DigitalOcean deploys automatically. Watch Apps → fujintrip → **Activity** until the deploy shows "Live". If it fails, copy the build log's error lines to the developer.
4. To undo: in Apps → fujintrip → Activity, pick the previous deployment and **Rollback**.

## 5. Go-live checklist: report "ready to publish" only when every box is ticked

After the deploy is Live:

- [ ] `/status?key=…` shows Anthropic, Clerk, and Postgres all **Connected**.
- [ ] On the home page, in a private browser window, send "5 days in Lisbon on a budget". You should see:
  - a reply streaming in;
  - a plan with days, a map and three prices;
  - "✓ Saved · Shared anonymously in the trip library".
- [ ] Send a second message: it works. The third message shows the sign-up card. Sign up with a test email: the magic link arrives, and after sign-in, planning continues and all days unlock.
- [ ] `/trips` lists the plan you just made. `/trips/d/lisbon` shows it. "Use free" opens it in the planner.
- [ ] Start a new chat with "4 days in Lisbon". A "⚡ Ready now" box offers the earlier plan.
- [ ] `/sitemap.xml` lists `/trips/d/lisbon`.
- [ ] `/privacy` says "Last updated: December 12, 2026". Ask the owner to read it (it describes public sharing).
- [ ] Test on a phone: the Chat and Your trip tabs both work.

Then tell the owner: **"FujinTrip is live and working. These parts work: … These are waiting for sign-ups: …"**

## 6. Phase 2: real prices and income (start the same day; approvals take days to weeks)

Do these in order. After each one, add the key, wait for the deploy, and check `/status`.

| # | Service | What it does | Sign up | Env vars | Notes |
|---|---|---|---|---|---|
| 1 | Booking.com Affiliate Partner Programme | Commission on hotel bookings | Booking.com affiliate site | `BOOKING_AFFILIATE_ID` (the "aid") | Approval can take days or weeks. Owner step: payout and tax details. |
| 2 | Travelpayouts | Flight, hotel and other affiliate links and data | https://www.travelpayouts.com | `TRAVELPAYOUTS_TOKEN`, `TRAVELPAYOUTS_MARKER` | Join the programs inside it (Aviasales, etc.) |
| 3 | LiteAPI | Live hotel rates (and possible margin) | https://liteapi.travel | `LITEAPI_API_KEY`, `LITEAPI_ENV` (`sandbox` first, then `production`), `LITEAPI_MARGIN_PERCENT` (ask the owner; e.g. `0`) | Production needs their review. Until then, sandbox rates are labelled "test". |
| 4 | Ignav | Live flight fares (first choice) | https://ignav.com/api | `IGNAV_API_KEY` | |
| 5 | Duffel | Live flight fares (backup) | https://duffel.com | `DUFFEL_API_KEY` (`duffel_test_…` first; `duffel_live_…` after their verification) | Leave `DUFFEL_LIVE_BOOKING_ENABLED` **unset**. |
| 6 | Viator | Tours commission | Viator Partner Programme | (already in code: PID `P00333805`) | **Check that this PID belongs to the owner's account.** If not, send the correct PID to the developer. |
| 7 | Google Places API (New) | Google ratings on places | https://console.cloud.google.com | `GOOGLE_PLACES_API_KEY` | Create project "FujinTrip". Owner step: billing. Enable "Places API (New)". Restrict the key to that API. Set a quota cap of 100 requests/day in Google Cloud. The app also caps itself at 1,000/month (the free tier). |
| 8 | YouTube Data API v3 | Recent travel videos in plans | Same Google Cloud project → enable "YouTube Data API v3" | `YOUTUBE_API_KEY` | Free (10,000 units/day ≈ 100 searches). Restrict the key to this API. |
| 9 | Expedia Group Affiliate | Optional extra commission | Expedia affiliate site | `EXPEDIA_AFFILIATE_ID` | Optional |
| 10 | Stripe | Payments (paid PDF; future subscriptions) | https://dashboard.stripe.com/register | `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (Run and build time), `STRIPE_WEBHOOK_SECRET` | Optional for launch. Owner step: business verification. |

Report after each: "<service>: applied / approved / key added / /status shows Connected (live or test)".

## 7. Phase 3: search engines (right after go-live)

1. **Google Search Console** (https://search.google.com/search-console): add a **Domain** property for `fujintrip.com`. Verify with the DNS TXT record (owner step at the registrar). Submit the sitemap `https://fujintrip.com/sitemap.xml`.
2. **Bing Webmaster Tools**: import from Search Console.
3. What to expect, so you can tell the owner:
   - Google usually starts indexing within days to a few weeks.
   - Rankings build over months.
   - Each shared plan with at least 2 days, 6 activities and a summary gets its own indexable page. Thinner plans are kept out of search on purpose; large numbers of thin AI pages can hurt a site in Google.
   - Destination pages (`/trips/d/<city>`) are the main pages meant to rank. Plans with post-trip reviews are the most valuable, because nobody else has that content.
4. **Weekly:** check Search Console → Pages (indexed vs not indexed) and Performance (clicks, top queries). Send the owner a 3-line summary.

## 8. Ongoing operations

- **Costs, weekly:**
  - Anthropic console usage, against the spend limit.
  - Google Cloud billing, which should stay at $0 under the caps.
  - Tell the owner if a cost is heading over its limit.
- **Model choice, owner's decision:** `PLANNER_MODEL` = `claude-haiku-5-5` is the cheapest. For better plans at launch, the owner can switch to `claude-sonnet-5-5` or `claude-opus-5-5`. Changing the env var is enough; no code change is needed. Check the Anthropic spend after any switch.
- **Moderation, weekly:**
  - Read new reviews and shared trips on `/trips`.
  - To hide one, send this (replace the values; the review or trip ID is in its URL or ask the developer):
    ```
    curl -X POST https://fujintrip.com/api/admin/moderate \
      -H 'Content-Type: application/json' \
      -d '{"key":"<STATUS_KEY>","kind":"review","id":"<id>","hidden":true}'
    ```
    Use `"kind":"trip"` for a trip; `"hidden":false` restores it.
  - Hide anything with personal details, spam, hate, or a plan that is clearly fake.
- **Privacy requests:** if someone asks for their trip or review to be removed, hide it with the command above, then tell the developer so it can be deleted for good.
- **Backups:** check monthly that DigitalOcean database backups are still on.

## 9. When to call the developer (Claude Code)

Send the developer:
- any `/status` row showing **Error**;
- a failed deploy (paste the build log error lines);
- a broken page (URL plus what you saw);
- a wrong Viator PID;
- a request to change wording, prices or features;
- a need to permanently delete data.

Never send them keys.

## 10. Timeline to give the owner

| When | Milestone | Depends on |
|---|---|---|
| **Day 0 (today)** | Phase 0 and Phase 1 sign-ups, deploy, go-live checklist → **the app can be published today**, with the AI planner, accounts, library, reviews, and booking links that already exist | Owner: Anthropic billing, Clerk DNS records, the merge "go" |
| Day 0–1 | Google Places + YouTube connected (ratings, videos); Search Console verified; sitemap submitted | Owner: Google Cloud billing |
| Days 1–14 | Affiliate approvals (Booking.com, Travelpayouts, Expedia); LiteAPI / Duffel live access → real prices and commission | Partner review times |
| Weeks 1–4 | First pages indexed by Google | Google |
| Months 1–3 | Destination pages start ranking; first post-trip reviews arrive (the first travelers must finish their trips) | Traffic |

## 11. Status report template (send to the owner after each work session)

```
FujinTrip status — <date>
Done today: …
Waiting on you (owner): … (exact steps + links)
Waiting on partners: … (applied on <date>)
/status: <n> of <m> connected — missing: …
Ready to publish? YES / NO — because …
Next: …
```
