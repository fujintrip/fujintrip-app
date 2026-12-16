# Supplier sign-up checklist — for Muse (Dec 16, 2026)

Every supplier below is already listed in `lib/linkSources.ts` as **pending**. The app shows **no link and makes no commission claim** until you finish the step in the "Send back" column. Each value goes into DigitalOcean only, as an encrypted environment variable, in **both** apps (preview and main). Never send these values in chat and never commit them to the repo.

## How to finish one supplier

1. Sign up as **FujinTrip** (fujintrip.com) and wait for approval.
2. In the partner dashboard, create a **tracked link** (deep link or homepage link).
3. Put that full `https://…` link in the env var named below.
4. Redeploy. `/status?key=…` shows the row as "Test mode" ("Slot filled — link shown; confirm approval").
   - **Omio:** the app already has a place for it (the trains and buses between cities), so the link starts showing right away.
   - **Everyone else (Mozio, Rail Europe, Cruisebound and the new suppliers in this list):** tell the developer, who adds the link to the right part of the plan (flights, stays, food, insurance…) and marks the source `live`.
5. Record the real commission rate and cookie length from the approval email. Copy never quotes a rate to travellers.

A bare ID with no link is **not enough** for slot-based suppliers: the app never builds tracking parameters it hasn't seen in a dashboard.

## Earning partners

| # | Supplier | Provides | Stage needed | Send back (env var) |
|---|---|---|---|---|
| 1 | **Aviasales** (via Travelpayouts) | Flight search with commission (flights may earn nothing today) | Join the Aviasales program inside the existing Travelpayouts account; generate a tracked link | `AVIASALES_AFFILIATE_LINK` (also make sure `TRAVELPAYOUTS_MARKER` is set) |
| 2 | **Kiwi.com** (via Travelpayouts) | Flights, including multi-airline itineraries | Join the program in Travelpayouts; tracked link | `KIWI_AFFILIATE_LINK` |
| 3 | **Trip.com** | Flights and hotels, strong in Asia | Trip.com affiliate program, or through Travelpayouts if offered there; tracked link | `TRIPCOM_AFFILIATE_LINK` |
| 4 | **Agoda** | Hotels, strong in Asia | Agoda Partners sign-up; tracked link from the dashboard | `AGODA_AFFILIATE_LINK` |
| 5 | **Hostelworld** | Hostels for budget travellers | Hostelworld affiliate sign-up; tracked link | `HOSTELWORLD_AFFILIATE_LINK` |
| 6 | **Vrbo** | Holiday homes for families and groups | Check whether the existing **Expedia Travel Creator** account covers Vrbo; otherwise the Expedia Group affiliate program; tracked link | `VRBO_AFFILIATE_LINK` |
| 7 | **TheFork** | Restaurant bookings in Europe | TheFork affiliate program; tracked link | `THEFORK_AFFILIATE_LINK` |
| 8 | **OpenTable** | Restaurant bookings in the US and UK | OpenTable affiliate program; tracked link | `OPENTABLE_AFFILIATE_LINK` |
| 9 | **Eatwith** | Dinners in locals' homes, food experiences | Eatwith affiliate program; tracked link | `EATWITH_AFFILIATE_LINK` |
| 10 | **Cookly** | Cooking classes | Cookly affiliate program; tracked link | `COOKLY_AFFILIATE_LINK` |
| 11 | **Ferryhopper** | Ferries (Greek islands, Mediterranean) | Ferryhopper affiliate program; tracked link | `FERRYHOPPER_AFFILIATE_LINK` |
| 12 | **12Go** | Trains, buses and ferries in Asia | 12Go affiliate program, or through Travelpayouts; tracked link | `TWELVEGO_AFFILIATE_LINK` |
| 13 | **SafetyWing** | Travel medical insurance | SafetyWing ambassador / affiliate program; tracked link | `SAFETYWING_AFFILIATE_LINK` |
| 14 | **VisitorsCoverage** | Travel insurance comparison | VisitorsCoverage affiliate program; tracked link | `VISITORSCOVERAGE_AFFILIATE_LINK` |
| 15 | **EKTA** (via Travelpayouts) | Travel insurance | Join the program in Travelpayouts; tracked link | `EKTA_AFFILIATE_LINK` |
| 16 | **Bounce** | Luggage storage | Bounce affiliate program; tracked link | `BOUNCE_AFFILIATE_LINK` |
| 17 | **Sherpa** | Visa and entry requirements | Sherpa affiliate (or API) program; tracked link. Copy always adds "check official sources". | `SHERPA_AFFILIATE_LINK` |

Insurance copy must never give advice ("we recommend this policy"). It only offers the link and the disclosure.

## Data sources (no commission, need a key or approval)

| # | Source | Provides | Stage needed | Send back (env var) |
|---|---|---|---|---|
| 18 | **Tripadvisor Content API** | Ratings and review snippets, shown with Tripadvisor branding | Apply for the Content API; agree to its display rules | `TRIPADVISOR_API_KEY`, then the developer wires it |
| 19 | **Reddit Data API, commercial** | Traveller threads in local tips | Apply for **commercial** Data API access (an OAuth app alone is not enough for commercial use) | After written approval, set `REDDIT_TIPS_ENABLED=true`. It is **off** until then. |
| 20 | **Foursquare Places** | Restaurants and cafés near each landmark | Create a Foursquare developer account and a **Service API key** (the new Places API). Check the storage and caching terms and the Pro vs Premium pricing. | `FOURSQUARE_API_KEY` |
| 21 | **Ticketmaster Discovery** | Events on the trip dates | Create a developer account and an app (Consumer Key). **Confirm commercial use is allowed**: terms item 11 limits earning from the API. Joining Ticketmaster's affiliate program may be the right route. | `TICKETMASTER_API_KEY` |
| 22 | **Open-Meteo, commercial plan** | Weather forecast for trip dates (16 days ahead) | The free API is **non-commercial only**, and FujinTrip earns commission, so subscribe to the smallest commercial plan | `OPEN_METEO_API_KEY` |
| 23 | **OpenStreetMap (Overpass)** | Opening hours, official websites, restaurants and markets nearby | The public overpass-api.de server forbids commercial use. Choose one: (a) a paid Overpass provider, or (b) self-host Overpass on a DigitalOcean droplet. This needs an owner decision. | `OVERPASS_URL` (the `https://…/api/interpreter` address) |

## Already wired, waiting only on values

| Source | Env var | Status today |
|---|---|---|
| Welcome Pickups, Airalo, Priority Pass (Travelpayouts) | `TRAVELPAYOUTS_MARKER` | Links are plain (earn nothing) until the marker is set |
| Expedia stays | `EXPEDIA_AFFILIATE_ID`, `EXPEDIA_CREATIVE_REF` | Plain until set |
| Booking.com (CJ, pending) | `BOOKING_AFFILIATE_ID` | Plain link, disclosed as earning nothing |
| Omio (Impact) | `OMIO_AFFILIATE_LINK` | No link |
| Mozio | `MOZIO_AFFILIATE_LINK` | No link |
| Rail Europe (Travelpayouts) | `RAIL_EUROPE_AFFILIATE_LINK` | No link |
| Cruisebound (Impact) | `CRUISEBOUND_AFFILIATE_LINK` | No link |
| TourRadar | dashboard Share links → `lib/tourRadarLinks.ts` | Empty list |
| TikTok / Instagram picks | public post URLs → `lib/socialEmbeds.ts` | Empty list |
| LetsFG | `LETSFG_API_KEY` + balance; confirm commission terms | No commission claim until confirmed |

## Not possible (don't spend time on)

- **TikTok search and Instagram hashtag search** for a commercial app: no public API allows it. Use hand-picked posts in `lib/socialEmbeds.ts` instead.
- **YouTube video transcripts** of other creators: the API doesn't allow downloading them.
- **Storing Google ratings, reviews or photos**: Google's terms forbid it. The app fetches them fresh each time.
