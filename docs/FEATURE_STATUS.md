# Feature Status

> World, settings & travel pass (17 Oct 2026); welcome city, floating phone and tablet graphics (18 Oct 2026). States: ✅ implemented and tested end to end ·
> 🟨 implemented, not fully tested · 🟧 partial · ⏳ under construction / coming soon · ⛔ blocked.
> "E2E" = checked in real Chrome (Intel HD 615) with scripted interactions; "A" = server tests; "U" = unit tests.
>
> | Feature | State | Evidence |
> |---|---|---|
> | Human characters: male and female bodies (Quaternius CC0 base characters) on the shared 65-bone rig, all 11 game clips | ✅ | Renders at close range and street distance; E2E (both players see each other); `debugPeople()` two-player check on staging |
> | Body builds Slim / Regular / Broad (bone proportions), skin tones as a multiply of the painted skin | ✅ | Renders of all builds × both bodies; creator E2E picks Broad |
> | Clothing: 5 tops, 2 shorts, 3 trousers/jeans/joggers, colours, shop outfits over created clothes; one mesh per outfit | ✅ | Renders of every garment; U (wardrobe rules); A (validation, persistence, restyle) |
> | Hair: 10 styles fitted to either head, brows ×3, beard | ✅ | Thumbnails rendered from the real heads; close-up renders |
> | Accessories one per slot (glasses, sunglasses, cap, studs, hoops, chain, watch); no cap over full hair | ✅ | Renders; U + A |
> | Appearance persists (refresh, sign-in, reconnect) and other players see it | ✅ | A; staging two-player check before/after reconnect |
> | Creator: body → hair → clothes → extras with real-render thumbnails, framed stage, draft survives refresh, questions resumable, back to the look | ✅ | E2E at 1440 / 768 / 390 on staging |
> | Welcome page: the live 3D city (WorldView preview mode: no player, no connection, ≤ Medium, 6 pedestrians, 8 vehicles) with drag / pinch / Ctrl+wheel / two-finger turn, zoom and turn buttons, public place labels, Day/Night relighting, real online count; in-game render underneath as the fallback (no WebGL, Save-Data, < 2 GB, init failure, context loss); stops drawing off screen | ✅ | E2E on real GPU at 390 / 430 / 768 / 1024 / 1440: ready in ~12 s, drag and zoom change the view, no horizontal scroll |
> | Notifications: one persistent inbox (money received with the ledger amount and bank reference, friend requests and acceptances, messages collapsed per sender, paid shifts, job application decisions, Cityboy rewards, arrivals); written in the event's own transaction, unique per event (retries can't duplicate, failures leave nothing); pushed live over the realtime connection; HUD bell and phone app with unread counts; Messages badge restored on reload | ✅ | A (5 tests: exact amount, retry, failed transfer, friend lifecycle, DM collapse/read, shift); E2E bell "2 new" and inbox in Chrome |
> | Map: "You" marker at the character's real position (pixel-exact) with heading, kept on screen at the edge, tap to centre; pins grouped by importance with counts (tap zooms in), no overlapping pins; picked pin shows its full name and is framed above the card; closing the Places list reframes (no green band); drag, pinch and wheel work on the map (camera input used to be off in map mode, and drags starting on a pin were cancelled) | ✅ | E2E 390×844 touch: pan 224 m from a pin, pinch 2453→1115, cluster tap 1115→468 |
> | Phone Close centred above the handset (sideways phones: beside it); compact place cards (52 px desktop, ~88 px phone, one line where there is one action); smaller joystick (112 px, 136 px touch area); camera toolbar measured to sit under the HUD's right column (never over the wallet), no overlaps at seven sizes | ✅ | E2E: Close centre = phone centre at 390 and 1440; overlap probe at 390×844, 844×390, 768×1024, 1024×768, 1024×600, 1280×800, 1440×900 |
> | Starter home: built-in bed plus a gas cooker (the real Cook action), toilet and basin (fixtures: no hygiene mechanic exists), dining table and chair, placed by the normal rules, once per character (existing players get them on their next visit) | ✅ | A: kit present, every piece passes placement rules, cooking works, not given twice |
> | Collisions: buildings block every cell they cover (walkable building area 1.6% → 0%); moving vehicles are solid to the walking player; traffic keeps gaps, stops for players and vehicles, honks at a blocking player (10 s per vehicle, one at a time), resolves junction waits after 6 s | ✅ / 🟨 | U (no walkable building interior; can't walk into a vehicle, can walk out); E2E: 0 overlapping vehicles, held by the player, horns, all moving again after stepping aside. Traffic is client-side, so vehicle blocking isn't server-authoritative |
> | Top-up packages renamed with new game-money awards: JJC ₦70,000, Hot cake ₦350,000, Senior man ₦800,000, Idan ₦1,750,000 (real prices unchanged; orders keep the award they were created with) | ✅ | A: names/awards, order award = ledger credit (Senior man credits ₦800,000 once) |
> | Port Harcourt talk: one dictionary of the 32 supplied terms and meanings, situational dialogue, used in NPC greetings and venue lines; Help → glossary with examples; system, money, legal and safety text stays plain | ✅ | U (terms and meanings preserved) |
> | Email-less admin player: operator tool (PHLIFE_ADMIN_BOOTSTRAP=yes) creates the account with a random password and two one-time recovery codes (hashes only), admin role via the audited setRole; recovery-code route and sign-in form | ✅ | A: login, server-side admin access, no email, no plaintext stored, code works once and signs out other devices, generic errors |
> | Homepage is the city hero only: "Your first week", "Places to go", the footer and their two nav links removed. Your first week now lives in Goals (room and rent date, path-suggested first work, keke fare, balance; ticks from real data; gone once you've worked and ridden); places are found in the in-game Map's Places list (48); legal links in sign-up (Terms, Privacy, Disclaimer) and Settings | ✅ | Real-GPU checks at 1440 / 1280 / 1024 / 768 / 430 / 390: no extra page height on desktop, no scrollbar anywhere; Goals and Map checked in game |
> | Homepage Liquid Glass: title, account, logo and city toolbar are translucent blurred surfaces (denser at night; lighter blur on touch; solid with reduced transparency, more contrast or no backdrop-filter); the city toolbar is one toggle that opens a connected strip (aria-expanded), anchored to the city's right edge under the navigation | ✅ | Toggle never moves the camera; zoom/turn/reset/fullscreen work; dragging on the toolbar doesn't pan; resize/rotation keeps it in place (all seven sizes) |
> | Phone floats over the world on every screen (≈82% × 74% upright phone; side-on phone height-limited); Close outside the handset; camera unchanged after closing (follow recentre clock held while a panel has the input) | ✅ | E2E 390 / 768 / 1440 + rotation: camera identical before/after, inner scroll only |
> | Occupation vs life path: the title is work actually done (yard rank, freelancer, stand owner; "New in PH · <Path> path" before any work), never the yard's first rung by default; the life path is an aim; Jobs lists path-fitting starter work first ("Suggested for your … path"), all work stays open; CV record lists only work done | ✅ | U (6 answer sets → 6 paths, occupation rules); A (profile before/after a shift, path persists through a new sign-in, CV) |
> | Night mode On/Off/Auto (one saved preference) drives the interface theme and this player's city lighting (sun, sky, fog, environment light, water, lamps, windows); the shared game clock is untouched | ✅ | E2E via phone Settings: night 0 → 0.92, dark HUD/dock/phone, survives reload, Off restores |
> | Above view stays where you pan it (it used to spring back to the player after 2.5 s); camera controls never covered | ✅ | E2E probe at 390 / 768 / 1440, controls shown and hidden, after map and phone: every canvas region pans, 0 transparent blockers, camera unchanged |
> | Bottom cards (nearby place, door, spot, life-path and tour prompts) share one stack: no overlaps, above the joystick on touch; Show controls sits in the phone gutter | ✅ | E2E overlap check at 390 and 1440: none |
> | Roads end at the shore (trimmed in the shared world; renderer-only bridges to an unreachable mainland removed); every shore end gets a barrier and chevron board | ✅ | U (no road starts/ends over water, creek bridges kept, shore ends); map + four-edge renders |
> | Scrollbars hidden on every game/onboarding scroller (one shared rule), scrolling unchanged; the welcome account board no longer scrolls inside itself | ✅ | Screens at 390 / 1024 / 1440 |
> | Tablet graphics: touch-first devices start on Medium; every tier has a pixel budget (High 4.2 MP, Medium 1.6, Low 0.75), re-applied on rotation; graphics faults report tier, GPU family, density, canvas MP (the interrupted-load report carries the previous visit's values); /diagnostics shows what a device reports | 🟨 | U + A; emulated tablet canvas 1280×960 (was 2048×1536); **not yet run on the owner's tablet** |
> | Settings app: Display (night mode Auto/On/Off, wallpaper, fullscreen), Gameplay (Low/Medium/High live, camera Follow/Stay put, life path), Sound (music, effects, ambience, volumes), Privacy & notifications, Security, Help, Support, Legal | ✅ | E2E 1440×900; persistence across reload (local + account); A (settings API) |
> | Night mode across HUD, phone, every phone app, map UI; map view turns night/day with the theme; world lighting unchanged | ✅ | E2E: theme attribute, 23 apps × light/dark × 5 sizes, map screenshots |
> | Graphics tiers applied live, never lowered silently (a one-time suggestion instead) | ✅ | E2E (debug overlay shows tier change) |
> | Camera views Above / Follow / Eyes, wall/building collision, own avatar hidden in Eyes | ✅ | E2E screenshots, walk in Follow view |
> | Touch joystick (dead zone, variable speed, pointer capture) and touch-drag camera turn | 🟨 | Logic unit-sized; shown under touch emulation; **no real touch device** |
> | Photo of the view, hide/show controls, turn room 90°, Go outside / Go inside / Visit at doors, home name label | 🟨 | Implemented; photo + hide verified visually; door cards not driven by a script |
> | Phone layout contract (no overflow, internal scroll, hidden scrollbars), 23 live apps | ✅ | E2E audit at 375×667, 390×844, 430×932, 820×1180, 1440×900, light + dark |
> | Map: Places scrollbar hidden; drawer/search/filters/theme switches never move the camera | ✅ | E2E: 0.000 m camera movement at all five sizes |
> | Map: search, categories, Billboards and Neighbours filters, labels toggle, game-world hours, Fly for the airport | ✅ | E2E |
> | Friends, private messages, Everyone/Friends-only enforced server-side, blocks | ✅ | A (12 tests); DM UI built, not driven by a two-browser script |
> | Home visits (owner's rule, owner must be home, visitors shown out) and Neighbours directory | ✅ | A + realtime tests (3) |
> | Change password, sign out other devices, wallet PIN (scrypt, lockout 5 tries/15 min, required for transfers) | ✅ | A |
> | Help & Guide (curated FAQ with links), guided tour (skip/replay) | ✅ | E2E search + tour |
> | Public report form /report (no login; honeypot, timing, limits), admin review, security reports restricted | ✅ | A (4 tests); page renders |
> | Support email support@phlife.app everywhere; recovery fallback points to it | ✅ | code search; outbound email provider **not configured** (see DEPLOYMENT_READINESS) |
> | Terms / Privacy / Disclaimer pages (drafts marked for legal review) | ✅ | pages build |
> | My Ads: rent a billboard with game money, reviewed by admins, rotates on boards, safe links | ✅ | A (charge once, refunds, link validation); board card E2E |
> | PH Live Air: flight numbers, references, fare breakdown, shortfall, booking idempotency | ✅ | A + E2E (real booking, charged once) |
> | Flight cinematic (stand, taxi, take-off roll, climb, cruise with clouds and nav lights, descent, approach, touchdown, roll-out, taxi-in); reload mid-flight resumes; skip | ✅ PHC→LOS real flight · 🟨 LOS→PHC (client preview of every phase; landing on runway 03 checked) | E2E real flight; debug preview of every phase both ways |
> | Southern belt with 15 landmarks (RSU, Mile One, Abonnema Wharf, Isaac Boro Park, Government House, Golf Club, Obi Wali Centre, PH Mall, Corpus Christi Cathedral, Yakubu Gowon Stadium, Waterlines, Refinery, Onne Port, Okrika Jetty, UPTH) + Uniport rename | ✅ | U (doors reachable, roads connected, no overlaps); E2E screenshots and map search |
> | Profile tabs (Profile, Needs, Goals, Skills, People, Career, Settings), 360° avatar drag + Face me | ✅ | E2E |
> | Hairstyles: crown covered for all; new Locs and Curls | ✅ | E2E: Mirror screenshots (Locs, Curls, Braids, Afro) |
> | Lagos and Abuja | ⏳ arrival scenes only (labelled before booking) | |
> | Boat rides (Abonnema, Okrika), port jobs, cars, savings, invest, family | ⏳ Coming soon (labelled) | |
> | "Freewheel" audio toggle | ⛔ needs a definition from the owner | |
> | Real phones/tablets | ⛔ no device available; touch only emulated | |


> Audio (17 Oct 2026): background music with a top-left mute button, original sound effects and ambience,
> Sound settings. See `AUDIO.md` (verified in the browser; real phones not tested).

> Pre-launch pass (16 Oct 2026): accounts with private email, recovery (provider pending), ambitions, escrowed
> community tasks, new map and HUD, wallet statement, five new interiors, PostgreSQL rehearsal. See
> `PRELAUNCH_AUDIT.md`, `SECURITY_REVIEW.md`, `DEPLOYMENT_READINESS.md`, `PHLIFE_STORY_AND_ONBOARDING.md`.

> Polish pass (16 Oct 2026): see `PHLIFE_FEATURE_STATUS.md` (top table) and `ADMIN_ANALYTICS.md`.

> v3 (16 Oct 2026): see `PHLIFE_FEATURE_STATUS.md` (top table) for home-first start, human avatars, 3D map,
> phone apps, PHLife Bank, location sharing, companies/CVs, Cityboy, rotating ads and the three estates.

> City expansion (15 Oct 2026): see `PHLIFE_FEATURE_STATUS.md` for interiors, transport, flights, housing,
> furniture, streaming, onboarding, phone apps and test-mode billing.

Last verified: 15 October 2026 (3D upgrade), on WSL2 Ubuntu 22.04 / Node 24.22 with the embedded PGlite
database; real-GPU checks in Windows Chrome on an Intel HD Graphics 615.

Evidence keys:
**U** unit tests (`packages/shared/test`, `apps/web/game/movement.test.ts`) ·
**A** API/integration tests against a real server + database (`apps/server/test/api.test.ts`, `council-persistence.test.ts`) ·
**R** realtime WebSocket tests (`apps/server/test/realtime.test.ts`) ·
**E** browser end-to-end test, two players at 1280×800 and 390×844 running the 3D client
(software WebGL; gameplay steps run with drawing suspended, plus one full-render step) (`apps/web/e2e/smoke.e2e.mjs`) ·
**G** scripted check on the real GPU (Windows Chrome, Intel HD 615) with screenshots in `docs/visual-review/after/` ·
**M** manual/REA browser check (screenshots).

## ✅ Implemented and tested

| Feature | Evidence |
|---|---|
| **3D world** (Three.js): New Creek Layout with GRA compounds, Garden Avenue, Creek Market, Amadi industrial yard, waterfront and stilt houses; builds and draws under software and hardware WebGL | E, G |
| 3D buildings with Port Harcourt facade/roof palettes, signs, awnings, walls & gates, water tanks, power lines, billboards (fictional ads) | G |
| Roads with kerbs, sidewalks, drains, markings, zebras, median, bridge; water with shallows, quay, decks | G |
| Rigged 3D avatars with skin/hair/outfit recolouring, idle/walk/run animation; remote players interpolated | E (name tags), G |
| Elevated camera: follow with look-ahead, drag-pan, wheel zoom, rotate, recentre | G (wheel zoom, buttons) |
| Tap the ground to walk; tap a venue building to walk to its door | G |
| Venue markers, name tags and chat bubbles anchored in the 3D world | E (name tags, bubble), G |
| Redesigned HUD (identity, cash, needs, place, online, WAT clock), dock, context card, panels, toasts | E, G |
| Character creator with live 3D preview | G |
| Ambient pedestrians and traffic (client-only, cosmetic) | G |
| Day/night lighting with lit windows and lamp light pools | G (clock-shifted harness) |
| Quality tiers and automatic downgrade; paused rendering in hidden tabs | G (tier observed switching) |
| Movement validation tolerant of bunched network messages, still rejecting teleports/over-speed | R |
| Entry screen with PHLife branding, server-down and session states | E, M |
| Account creation, sign-in, sign-out, session cookie, password hashing (scrypt), session revocation | A, E |
| Character creation with body, skin tone, hair style/colour; name validation and filtering | A, E |
| New Creek Layout collision grid (1 m tiles, rasterised from shared district data); every door reachable | U |
| Movement: keyboard/WASD (camera-relative), Places auto-walk with 8-way A* and straight-line smoothing, frame-rate-independent stepping, collision | U, E |
| Venue interaction: Enter button and **E** key | E |
| Home: rest (needs paid rent), rent with 2-week prepay cap, overdue blocking | A |
| Home decoration slots: buy, place, remove; decorations kept when moving house | A, E |
| Home tiers: move house (self-con → room & parlour → 2-bed flat) | A |
| Employee path: shifts, rank ladder, cooldowns | U, A |
| Freelancer path: data bundles, gig levels, cooldowns | U, A |
| Small-business path: market stock, stand sessions, stand → kiosk upgrade | U, A |
| Food, energy and fullness (incl. hunger pay penalty), passive energy regeneration | U, A |
| Game currency with server-side validation; ledger matches the balance | A |
| Tamper resistance: extra fields rejected, foreign Origin rejected, non-JSON rejected, unknown actions 404 | A, E |
| No overdraw or duplicate rewards under concurrent requests | A |
| Persistence across server restart (file-backed DB) and page reload | A, E |
| Shared multiplayer room: join, see others, movement snapshots, leave on disconnect, one connection per user | R, E |
| Server-authoritative movement: teleports and moves into water/buildings are corrected | R |
| Text chat: delivery, profanity masking, link/phone-number blocking, rate limit, block filtering | U, R, E |
| Block and report players (API + chat + profile card) | A, R, E |
| Public profile card (public fields only) | A, E |
| Cosmetic outfits (buy, wear, broadcast to others) | A, R |
| Starter missions (7) and daily check-in with WAT streak | U, A, E |
| Player-to-player transfers: atomic, min/max, 5 per day, no self-transfer | A |
| Community council: stand (fee), vote once, weekly rollover, chair sets policy, **policy changes prices/pay** | A |
| Responsive layout: bottom sheets on phones, side drawers on desktop | E, M |
| Production build (`npm run build`) and start (`npm start`) | M |
| Reachable from the Windows host via `http://localhost:3000` and `:2567` | M (HTTP checked from PowerShell) |

## 🟨 Implemented but not verified by an automated test

| Feature | Notes |
|---|---|
| Tapping another player's avatar to open their profile | Ray-sphere picking implemented; profiles are tested via the chat menu (E), not via a 3D tap |
| Pinch-zoom and two-finger rotate on touch screens | Implemented in `camera.ts`; not exercised on a real touch device |
| WebGL context-loss recovery | Shows a reload prompt; not forced in a test |
| 3D performance beyond the test laptop | Only an Intel HD 615 was available; no phone or discrete-GPU measurements |
| Legacy 2D renderer (`?renderer=2d`, automatic without WebGL) | Adapted to the new map; not covered by the E2E run |
| Transfers and council screens in the browser | Server logic tested (A); UI not in the E2E run |
| PostgreSQL server driver (`pg`) and `docker-compose.yml` | No PostgreSQL or Docker available in this WSL environment; code path not executed |
| WebSocket from the Windows browser | HTTP to both ports verified from Windows; WebSocket uses the same forwarding but wasn't separately tested |
| PWA manifest / installability | Manifest served (200); install flow not tested |
| `?debug=1` diagnostics overlay | Developer aid |

## 🟧 Partially implemented

| Feature | What exists | What's missing |
|---|---|---|
| Bot/abuse defence | Rate limits on auth, actions, chat, reports | Captcha (e.g. Turnstile) behind config |
| Keke park | A 3D keke park with parked kekes, shelter and vendors; "Planned" in Places | Commute fares and routes |
| Bills | Data bundles as a recurring cost | Electricity/NEPA-style bills |
| Moderation | Reports are stored | No moderator dashboard or actions yet |

## ⏳ Planned (see `NEXT_STEPS.md` and `IMPLEMENTATION_ROADMAP.md`)

Friends and home visits · keke commute · achievements · second district (industrial zone) and new jobs ·
hiring an assistant for the stand · savings circle (esusu) · seasonal events (bole weekend, December
carnival) · password reset and account deletion · direct messages (with safety tooling) · optional cosmetic
payments behind `PAYMENTS_ENABLED`.

## ⛔ Blocked / excluded

| Item | Reason |
|---|---|
| Testing against a real PostgreSQL server | `sudo` needs a password; Docker Desktop WSL integration is off. Enable either to test `DATABASE_URL=postgres://…` |
| Casino, betting, lotto; selling game currency | Excluded by design (no gambling with purchasable value) |
| Crime/jail, dating/marriage | Excluded from v1 (age-appropriateness, moderation cost) |
| Real-money payments | Not implemented; flag defaults to off |

## Known limitations

* Cold start with PGlite takes about 5–20 s (WebAssembly compile; slower when the machine is busy). A
  PostgreSQL server avoids this.
* One server process; rooms and rate limits are in memory (no horizontal scaling yet).
* Headless/software-rendered browsers run the canvas at low FPS; movement stays real-time, but animation is choppy.
