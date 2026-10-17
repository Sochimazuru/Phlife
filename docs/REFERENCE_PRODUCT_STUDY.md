# LagosLife — Reference Product Study

Study date: 14–15 October 2026. Subject: <https://lagoslife.app/> (operator stated as "Vatar, Nigeria").
Purpose: understand the feature set of an existing Nigerian life-simulation game so that **PHLife** can be
designed as an original, Port Harcourt–focused product. Nothing in this repository copies LagosLife code,
text, art, data or branding.

## 1. Method and rules of engagement

| Step | Tooling | Scope |
|---|---|---|
| Headless browser on `127.0.0.1:9222`, temporary profile | Playwright Chromium 156 | Loopback only |
| Homepage load, accessibility snapshot, screenshot, console, network | REA `capture_browser_scenario`, `inspect_web_page`, `list_browser_targets` | Public homepage, no clicks |
| Legal pages | REA `capture_browser_scenario` (accessibility text) | `/privacy`, `/terms`, `/disclaimer` |
| JavaScript delivered to the browser | REA `analyze_web_bundle` (48 scripts, 0 parse failures), `export_web_scripts`, local string search | Read-only static analysis; code never executed |
| Public JSON feeds | Plain HTTP `GET` | Only `/api/homes?map=1`, `/api/gov`, `/api/ads`, `/api/sea` (already called by the public homepage) |

Not done, deliberately: no sign-up or login, no form submission, the cookie banner was not answered, no
POST/PUT/DELETE, no calls to any of the other 63 API paths found in the scripts, no source maps fetched,
no attempt to read private data. Usernames, candidate names, slogans and announcements seen in feeds are
**not** reproduced here.

Confidence labels used throughout:

* **Confirmed** — seen in the rendered page, a public response, or the legal text.
* **Code evidence** — present in delivered JavaScript (API client functions, ledger kinds, UI strings), but
  not exercised. A function in a bundle does not prove the server implements it or that users can reach it.
* **Inference** — reasoned from the above; could be wrong.
* **Unknown** — needs authenticated access.

## 2. What LagosLife is (confirmed)

* Title: "Lagos Life — live your Lagos story". Free-to-play browser game, installable web app
  (`manifest.webmanifest`, custom `beforeinstallprompt` handling).
* Logged-out homepage renders a **3D map of Lagos** (Three.js/WebGL) with the lagoon, buildings, cars,
  boats, billboards, a grid of player houses, and 34 labelled venue buttons (e.g. a shrine-style music
  venue, viewing centre, amala spot, tech hub, market, park, gym, office tower, nightclub, canopy walk,
  mall, library, beach, hospital, salon, rooftop bar, police station, church, mosque, radio, polling unit,
  hotel, car dealer, boat cruise, golf club, high court, university, casino, wellbeing centre, stadium,
  snooker spot, a partner's HQ, pizza restaurant, motor park) and one "Coming soon" item.
* Header claims "69k online" and "42007k visits"; CTA "69k Lagosians playing right now · free".
  These are the site's own numbers; the public homes feed showed only 42 of 400 house-owners online.
* Pills: "Gov @<player>", "Sea Plots", "400 homes"; a governor announcement ticker; Sign up / Log in.
* Legal: 18+ only; "Game Naira" is fictional, **can be bought with real money**, cannot be withdrawn or
  redeemed, has no exchange rate; player-to-player transfers allowed inside the game; selling Game Naira for
  cash is prohibited; purchases generally final; chargebacks may reverse virtual transactions.

## 3. Feature inventory by area

Each entry: purpose · observable behaviour · evidence · confidence · studyable logged-out?
The PHLife equivalent, complexity and priority for each feature are in `FEATURE_MATRIX.md`.

### A. World and navigation

| Feature | Observation | Evidence | Confidence | Logged-out |
|---|---|---|---|---|
| 3D city map | Lagoon, roads, buildings, vehicles, palms, boats, billboards rendered in WebGL | Screenshot; `.glb` models under `/models/world/{commercial,suburban,car,pirate,nature}`; Three.js console warnings | Confirmed | Yes |
| Venue list / quick travel | 34 emoji venue buttons on the map | Accessibility tree | Confirmed (buttons exist; destination behaviour not exercised) | Partly |
| Neighbourhoods | Home areas incl. Banana Island, Yaba, Lekki, Ikoyi, Mushin, Magodo; plus Abuja (Asokoro) and PH (Old GRA) | `/api/homes` `home` field; location catalogue in scripts (47 Lagos venues across ~17 areas) | Confirmed (data) | Yes |
| Multiple cities | Lagos, Abuja, Port Harcourt with welcome lines and hubs; ~215 PH-specific content ids, ~370 Abuja ids | Script strings | Code evidence | No |
| Intercity travel | Flights (Economy/Premium classes), "chopper", bus routes with waypoint towns; `/api/jets` | Script strings, ledger kinds `travel.flight/chopper/bus` | Code evidence | No |
| Character movement in world | Not observed logged-out | — | Unknown | No |
| Day/night | `ll-night` localStorage key | Storage key inventory | Inference (likely a night-mode toggle) | — |
| Weather/events | Strings for flood, harmattan, storm, rain; ledger `event.cost/city/campus` | Script strings | Code evidence | No |
| PWA / mobile | Web manifest, install prompt handled, responsive overlay | Manifest request, console | Confirmed | Yes |

### B. Characters and homes

| Feature | Observation | Evidence | Confidence |
|---|---|---|---|
| Account | Email + password, username, recovery, password reset, email change, PIN for transfers, Cloudflare Turnstile captcha, age appeal, terms acceptance, logout-all | `/api/auth/*` client functions; privacy policy; Turnstile loader | Code evidence + policy |
| Avatar | Body m/f, skin tone, hair (lowcut, afro, bonestraight, braids …), style, outfit (plain, ankara, adire, aso-oke, jersey), colours, bag, shoes, per-context outfits (work, gym, party, date, home, sleep) | `/api/homes` & `/api/gov` look objects | Confirmed (data model) |
| Homes | 400 homes shown on map; home tiers in catalogue (self-contain, mini-flat, face-me-I-face-you, terrace duplex, family duplex, mansion); `items` count per home | Feeds, script catalogue | Confirmed (data) / Code evidence |
| Furnishing | Ledger `buy.decor`, `buy.layout`, `buy.object`; `srv.decor` | Ledger kinds | Code evidence |
| Inventory | No explicit "inventory" string; item counts per home | Feeds | Unknown |
| Profiles/progression | Skills: charisma, fitness, hustle, coding, music, comedy, cooking, dance; careers with ranked titles | Script strings | Code evidence |

### C. Economy and progression

139 distinct ledger kinds were found in one module, grouped by prefix (examples, not exhaustive):
`job.pay`, `gig.pay/pitch`, `campus.allowance`, `rent.pay/weekly`, `bills.weekly`, `tax.paye`,
`loan.lapo/repay`, `risk.premium/loss/fixHome/fixCar` (insurance), `buy.car/fashion/land/home/biz/groceries/snack`,
`sell.*`, `build.stage/materials/crew`, `staff.hire/wages`, `bus.*` (a full bus-line business: buy, fuel,
wages, insurance, tax, takings, write-off), `mission.reward/bonus/streak`, `goal.reward`, `gift.claim`,
`family.feed/pay/wedding/dna`, `health.admit/drugs`, `travel.*`, `jail.*`, `efcc.*`, `crime.take`,
`lotto.win`, `bet.slip/slipWin`, `venue.haggle/prize`, `gov.allowance/runFee/subsidy`, plus `srv.*` kinds
(top-up, transfer, gem, casino chips/cash-out, court, spray, charity, robbery…).

* Careers (code evidence): banking, civil service, oil & gas, law, medicine, tech, chef, music, aviation,
  real estate, broadcast, trading; ranked titles such as Field Technician → Drilling Engineer → Asset Manager →
  General Manager → Country MD, and a waterways ladder (Ferry Hand → Boat Driver → Jetty Supervisor → …).
* Player transfers with optional PIN (`/api/send`, `/api/send-pin`) — code evidence; permitted by Terms.
* Daily (`/api/daily`), missions/streaks (ledger), referrals (`/api/referrals`, `/api/invite`), gem hunt
  (`/api/hunt`) — code evidence.
* Business directory `/api/shops` (filter by city, district, industry) — code evidence.

### D. Social and multiplayer

| Feature | Evidence | Confidence |
|---|---|---|
| Direct messages, read receipts, message requests, voice messages with per-contact allow | `/api/messages*` functions | Code evidence |
| Venue chat / public "say" | `/api/say`, `/api/venue` | Code evidence |
| Friends/social graph, invites to homes ("invite over", "knock") | `/api/social`, `/api/invite`, `/api/knock`, `/api/room?host=&since=` | Code evidence |
| Block, report | `/api/block`, `/api/report` | Code evidence; privacy policy mentions blocks, reports, moderation |
| Dating → engaged → married, heartbreak, weddings, paternity test, family money | Script state machine strings, ledger `family.*` | Code evidence |
| Owambe events with aso-ebi costs | Event text in scripts | Code evidence |
| Presence | `online`/`atHome` booleans in homes feed; "N online" header | Confirmed |
| Realtime transport | **No WebSocket/EventSource in homepage bundle**; feeds refetched on intervals; `since=` parameters | Inference: polling-based multiplayer |

### E. Transport and city systems

* Local travel: danfo, keke, okada, BRT strings; `work.fare` ledger kind (commuting cost) — code evidence.
* Transport business: bus line ownership with operating costs — code evidence.
* Venues: markets, buka/food, nightlife, church/mosque, hospital (`health.admit/drugs`), university
  (campus allowance), police, high court (`srv.courtFee`), polling unit — catalogue + ledger.
* **Governance — confirmed publicly**: `/api/gov` returns the current governor (look, slogan, short policy
  code, announcement + timestamps, vote count), a term with an end time, and an election (200 candidates with
  votes, closing time, paused flag with a reason string, `canRun`/`canVote` prompts). Write endpoints exist
  in code (`/api/gov/run|vote|policy|announce`). Effects of a policy on gameplay: **unknown**; code shows
  `gov.subsidy` and `gov.allowance` ledger kinds only.
* Crime and law: jail with bail/lawyer/fine, an anti-fraud agency (`efcc.*`), `crime.take`, bail requests to
  friends (`/api/bail`) — code evidence.

### F. Monetisation and community

| Feature | Evidence | Confidence |
|---|---|---|
| Wallet top-up (real money → Game Naira) | `/api/wallet/checkout` (pack, currency), `/api/wallet/verify?checkout_id=flw_…`, `/api/wallet/pending`; toast "Top-up cancelled"; Terms §6 | Confirmed by Terms; flow is code evidence |
| Payment processor | Flutterwave (code + policy); Bachs before 6 Oct 2026 (policy only) | Confirmed (policy) |
| Billboards | `/api/ads`: 62 slots, `days: 7`, `price: 250000` (unit not stated; client labels it `.ngn`), queues of 16–24 bookings per slot; "Billboard booking cancelled" toast | Confirmed (feed) |
| Sea Plots | `/api/sea`: 423 placed ads on a lagoon grid (1×1 to 12×12 cells), 51 holds, `days: 7`, `price: 500` (unit not stated) | Confirmed (feed) |
| Music promotion | "Song promotion cancelled" toast; partner artwork; music links in ad feeds | Code evidence + feed |
| Brand partnerships | Partner images (fintech, music label), Flutterwave IPO campaign UTM link, real brand list in scripts | Confirmed (assets/strings) |
| Referrals | `/api/referrals`, `/api/invite` | Code evidence |
| Gambling-style mechanics | Casino venue ("slot machines, a blackjack table and poker … Lagos Life money only, just for fun"), blackjack and hold'em rules, casino chips, `bet.slip`, `lotto.win`, `/api/bet?day=` seed | Code evidence |
| Safeguards for gambling | Terms say Game Naira is non-redeemable; no age-gate beyond 18+ account rule observed; no spend limits observed | Partly confirmed / Unknown |

**Assessment (inference):** purchasable currency that can be staked in casino/betting mechanics, with no
cash-out, is the "social casino" model. It carries regulatory, app-store and reputational risk.
PHLife excludes it (see `PHLIFE_PRODUCT_SPEC.md`).

### G. Platform and operations

| Aspect | Observation | Confidence |
|---|---|---|
| Frontend | Next.js (Turbopack chunks, `x-nextjs-*` headers), React (REA fingerprint), Three.js/WebGL, self-hosted fonts, Base UI docs links | Confirmed |
| Hosting | Cloudflare (`cf-ray`, `cf-placement`) running Next.js via OpenNext (`x-opennext`); privacy policy names DigitalOcean (possibly the backend/database) | Confirmed headers; relationship inferred |
| Security headers | CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy present (values not captured) | Confirmed (names) |
| Bot defence | Cloudflare Turnstile loader; device fingerprinting stated in policy | Confirmed |
| Client state | localStorage: `lagos-life-save`, `ll-visit-seen`, `ll-visit-at`, `ll-night`, `ll_dev`; `/api/save` endpoint | Confirmed keys; save semantics inferred |
| API style | ~67 JSON endpoints under `/api/*` on the same origin; errors beaconed to `/api/client-error` | Code evidence |
| Assets | ~4 MB JavaScript on first load, 40 `.glb` models, 400+ ad images on first view | Confirmed |
| Accessibility | Venue buttons have accessible names; cookie dialog is a labelled dialog; 3D canvas has no text alternative | Confirmed |
| Privacy | Soft-delete only; economy records retained after deletion; DMs not end-to-end encrypted; no fixed retention periods; NDPC complaint route | Confirmed (policy claims; not independently verifiable) |

## 4. Most important systems (summary)

1. A large **life-sim economy** with a central ledger (139 transaction kinds) covering jobs, rent, bills,
   tax, loans, insurance, property, businesses, family and travel.
2. **Player-visible world state**: homes on a shared map, presence, player-elected governor.
3. **Monetisation**: real-money top-ups for game currency, paid in-world billboards and sea plots, music
   promotion and brand integrations.
4. **Social systems**: DMs incl. voice, friends, home visits, relationships and family.
5. **Multi-city scope** including an existing Port Harcourt city — so PHLife must differentiate on depth,
   originality and systems design rather than on setting alone.

## 5. Implications for PHLife

* Do not compete on breadth on day one; compete on **depth of a single, authentic Port Harcourt
  neighbourhood**, a fair, transparent economy and real-time multiplayer.
* **No gambling-style mechanics with purchasable currency.** Cosmetic-only monetisation, disabled by default.
* Server-authoritative economy from the start (LagosLife's local save key suggests some client-side state).
* Fictional businesses and characters only; no real brand names or logos.
* Light 2D client for low-end Android and patchy data instead of multi-MB 3D on first load.

Sources for the cultural research used in PHLife are listed in `PORT_HARCOURT_WORLD_GUIDE.md`.
