# PHLife Feature Status — v3 (16 Oct 2026)

## Polish pass (16 Oct 2026)

| Area | Status | Evidence |
|---|---|---|
| Phone: no balance on home (date and greeting instead; the HUD keeps money); 340 × 700 iPhone-like shell with island cutout and safe areas; full screen on phones; hidden scrollbars with wheel, PageDown and touch scrolling; one home bar; world gets no input while open | Done | G (1440 × 900, 1366 × 768, 390 × 844: no ₦ on home, scrollbar 0 px, wheel 0 → 160, chat sent), E |
| Cityboy: title, run, pause (button/P/Esc, auto on hide or blur), game over with Run again and Home, resume-paused after leaving, DOM-ref HUD, fixed-step sim, reduced-motion effects off | Done; touch emulated only | G (all three viewports, 60–61 fps), E |
| Avatar: runs forwards (removed double π flip), face and hair on the front, gait hysteresis | Done | G (foot/movement cos ≈ 1 in 4 directions × 2 camera angles) |
| Airport: original airliner, coherent apron and markings without z-fighting, parked aircraft at idle, server-clock schedule with test pin | Done | U (`flightPaths.test.ts`, 9), G (parked → pushback → taxi → line-up → take-off → climb → final → touchdown → taxi-in) |
| Flyover: ramps connect to roads, vehicles drive the deck lanes | Done | U (`traffic.test.ts` flyover suite), G |
| Island coast: water beyond every edge, mainland ring, four bridges with onshore roads | Done | G |
| Admin analytics `/admin` (role, audited read-only dashboard, event allow-list) | Done; data starts at migration 005 | S (`admin.test.ts`, 8), G (desktop and tablet sections, player denied) |
| REA study of lagoslife.app UI | Public logged-out homepage only | `REA_UI_POLISH_NOTES.md` |

Evidence: **U** shared unit tests · **S** server integration tests (real HTTP + WebSocket + PGlite) ·
**E** browser end-to-end (`npm run e2e`, software GL, two players, drawing suspended for flows plus one real
rendered-frame step) · **G** real-GPU visual check (Windows Chrome, Intel HD 615). Touch was tested only with
browser emulation (390 × 844, `hasTouch`); no physical phone was available.

| Area (v3 brief) | Status | Evidence |
|---|---|---|
| A. Road vehicles stay on roads (lanes, junction openings, eased lane changes, delta-time) | Done | U (`traffic.test.ts`: every route sampled on asphalt incl. vehicle sides, right-hand, continuity), G |
| A. Aircraft scale/orientation, credible airport, state-driven cycle every 150 s (configurable `EVENT_GAP_S`), suspended when far | Done | U (`flightPaths.test.ts`), G |
| A. Debug overlay for lanes, aircraft paths, airside (`?debug=routes`) | Done | G |
| B. Human-proportioned rigged avatars (CC0 Quaternius), skin/hair/face/outfit/accessory, walk/idle, cheaper classic option | Done; faces are simple (eyes/brows/mouth shapes), no facial animation | S (appearance validation), E (creator + mirror), G |
| C. New players start inside their home; returning players resume; invalid position → home | Done | S (3 tests), E |
| C. Furnishing loop: Buy catalogue (9 categories, 3D previews, price, size, mount, effect) → place/rotate/confirm → persists; appliances with tested effects | Done | U, S, E (home decoration) |
| D. Map = live 3D whole-city overview, search, filters, you-marker, route preview, walk/ride, camera restore | Done | E, G |
| E. iOS-inspired original phone (status bar, grid, dock, badges, home bar, sponsor strip); registry with live/soon status | Done; 21 live apps, 2 "Soon" | U, E |
| F. PHLife Bank transfers (game money only): validation, no self, atomic, ledger pair, idempotent, race-safe, rollback, receipts, history | Done | S (5 tests incl. concurrent overspend and injected-failure rollback), E (desktop → phone) |
| Top Up (Flutterwave TEST MODE, same wallet) | Implemented; **mocked provider only** (no keys configured) | S (17 billing tests), E (disabled state) |
| G. Cityboy runner (3 lanes, jump/slide, coins, ramp, pause, tutorial, fair patterns, server-validated capped rewards, best/leaderboard) | Done | U (5), S (1), E (start/pause/resume/game over) |
| H. Location sharing (place or one-off position, unguessable token, expiry, revoke, public preview, open in app) | Done | S (2), E (create → preview → open → walk → revoke) |
| I. Rotating ads (registry, billboards 20–45 s staggered, phone strip, fallback, no external content) | Done; no player/paid publishing (by design) | U (4), E (strip present), G |
| J. Companies, vacancies, CV, apply/withdraw, shortlist/reject/hire, hired shifts | Done | S (full hiring flow), E (CV save, fee rule) |
| K. Named places: Wenex Kitchen (address as supplied, unverified), Asia Town, The Blackbox (fictionalised), Pleasure Park | Done as door-service venues (tier C) with activities | U (labels, no invented hours), G |
| K. NAF Harmony, RivTaf Golf, Reef Court estates: gates, walls, distinct styles, 22 duplex listings, viewing, buy/rent, exclusive purchase | Done; interiors reuse the villa/flat templates (single floor — upstairs not modelled) | U (5), S (simultaneous buyers), G |
| L. Streetscape: Peter Odili Road, Woji Road, new junctions, district labels | Partly — new district only; older districts unchanged since v2 | G |
| Mirror (edit look any time) | Done | S, E |

Bugs found and fixed during v3 verification: the phone shell had no stylesheet (apps rendered across the
whole screen); the `?debug=1` overlay intercepted clicks on the Leave button (this was the "indoor freeze"
seen in earlier e2e runs); players from before home-first were sent home instead of their saved street spot;
Cityboy drew objects behind the runner at near-zero depth (huge shapes, very slow on software GPUs); the 3D
character preview could start a render loop after being closed while models were still loading; the furniture
thumbnail renderer kept a second WebGL context alive; full-screen `backdrop-filter` blurs behind the phone
were removed (expensive on software compositing and low-end phones); the whole-city map ignored the docked
Map panel and hid the eastern district behind it (the fit now uses the free screen area).

Last full e2e run (16 Oct 2026, headless Chromium + SwiftShader, two players): **20 of 21 steps pass**,
including the real rendered-frame step. The failing step is Cityboy, run late on a freshly reloaded tab under
heavy software-GL load; it passed in three earlier full runs when placed early, and the same flow passes on
the real GPU. `npm run check`: typecheck, lint and 156 unit/integration tests pass.

Known test-environment limitation: in headless Chromium with SwiftShader, a page that has opened the 3D map
can stop producing frames while the Cityboy canvas animates (main thread idle). The same sequence runs at
62–65 fps on the real GPU, so the e2e suite runs Cityboy and the Mirror before the desktop player first
opens the map.

Still not done: a real Flutterwave sandbox payment (needs test keys), two-storey interiors, sound, real
phone measurements, densifying the older districts, friend lists/DMs.

---

# PHLife Feature Status — city expansion (15 Oct 2026)

Evidence: **U** shared unit tests · **S** server integration tests (real HTTP + WebSocket + PGlite;
`apps/server/test/city.test.ts`, `billing.test.ts`) · **E** browser end-to-end (`npm run e2e`, software GL,
two players) · **G** real-GPU visual check (Windows Chrome, Intel HD 615).

| Area | Status | Evidence |
|---|---|---|
| Expanded world (520 × 440 m): airport, Choba-inspired campus, Aba Road, civic quarter, Rumuola, Garden Crest Estate, New Creek | Done; still sparse between landmarks | U (doors reachable, no building/road overlap, one road network), G |
| Flyover, bridges, roundabout | Done (cosmetic structures; ramps block walking) | U, G |
| Spaces: enter/exit with door validation, per-space movement validation, persisted city position | Done | S, E |
| 3D interiors (cut-away walls, furniture, activity spots) | 23 templates; tier A/B enterable, tier C door-services (labelled) | U (spots reachable), E (home, gym), G |
| Venue activities (gym, salon, viewing, church, mosque, clinic, police, integrity commission, hotel, club, arena, radio, campus, mechanic, park) | Done, server-priced, cooldowns, skills, mood | S, E (gym) |
| Mini-games (rhythm dance, taps, scam-awareness quiz) | Done; scores clamped and lightly weighted | S (clamp) |
| Mood (HUD meter, −10% pay below 25) | Done | S |
| Ground transport: keke, okada, bus, taxi, premium, airport transfer; quote → confirm → ride → skip → arrive | Done; charged once per request id | U (routes on roads), S, E (keke) |
| VIP helicopter between helipads | Done | S, G |
| Flights PHC ↔ Abuja/Lagos: 4 cabins, baggage insurance (tested payout), fare breakdown, departures, board, take-off/landing animation, arrivals hall, history, cancel | Done | U, S (full trip both ways), E (board UI), G |
| Private jets: buy, fly, trip history | Done | S, G |
| Housing: mid/luxury listings, viewing, buy vs rent, renew, set home, enter home | Done | S |
| Furniture: buy, place (walls/doorway/overlap validated server-side), move, store; persists | Done | U, S |
| Creator streaming from home (gear setup, server outcome, followers, tips) | Done | S |
| Onboarding life paths (transparent scoring, editable) + first path missions | Done | U, S, E |
| Phone with 15 live apps + 2 marked "Soon" | Done | U, E |
| Map app (pins, search, filters, walk/ride) | Done | E, G |
| Wallet top-up, Flutterwave TEST MODE | Implemented; **only mocked-provider tests** — no keys configured, no real test checkout run | S (17 tests), E (disabled state) |
| Quality tiers low/medium/high + auto-downgrade | Done | G |
| 2D fallback | City walking and door services only; no interiors | — |

Not done: a real Flutterwave sandbox payment, densifying the outer districts, interiors for tier-C places,
measurements on real phones.
