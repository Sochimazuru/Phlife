# Next Steps

## Before public launch (16 Oct 2026)

* Finish the **staging** setup: fill in `.env.staging.local`, then `db:staging:check` → `db:staging:migrate -- --apply` → `db:staging:verify`.
* Choose and implement an **email provider**, and add email verification (recovery currently shows "not set up yet").
* Choose **hosting** for the long-lived game service with WebSockets, plus domains and TLS (`DEPLOYMENT_READINESS.md`).
* **Upgrade Next.js to 16** (postcss advisory) and Vitest to 5, each in its own tested change.
* **Approve or reject the test-account cleanup list** (`npm run admin -- test-accounts`) before any data move.
* Moderator UI for reports. Shared rate-limit and realtime stores before running more than one game instance.

## After the polish pass (16 Oct 2026)

* **Touch on a real phone:** the phone shell, Cityboy swipes/taps and the admin tablet layout were only checked with browser touch emulation (390 × 844); no touchscreen device was available.
* **REA study of logged-in UI:** only the public, logged-out lagoslife.app homepage was observed (`REA_UI_POLISH_NOTES.md`). Phone, venue and transport behaviour there was not studied, because that needs an account.
* **Admin analytics:** event data only starts at migration 005 (no backfill). Next would be daily rollup tables if the event table grows, CSV export, and a retention policy for `analytics_events` (for example 180 days).
* **Airport:** a second ambient movement pattern (arrivals from the other runway end), and pushback tugs.
* **Mainland:** the ring beyond the creeks is plain land with shore woods. The bridges' onshore roads end 700 m inland without junctions.

## After v3 (16 Oct 2026)

* **Real Flutterwave sandbox payment.** Still only mocked: put test keys in the repository-root `.env`
  (`FLW_MODE=test`, `FLW_PUBLIC_KEY`, `FLW_SECRET_KEY`, `FLW_SECRET_HASH`, `BILLING_ENABLED=true`), expose
  `/api/billing/webhook` over HTTPS, and run one payment with Flutterwave's published test card.
* **Two-storey estate interiors.** Duplex listings reuse single-floor villa/flat templates; add an upstairs
  level (stairs, bedrooms) for the estate homes.
* **Real phones.** Measure the 760 m city, Cityboy and the phone UI on a mid-range Android and an iPhone;
  touch has only been browser-emulated.
* **Densify older districts** (Aba Road, civic quarter) like the eastern district; more junction furniture.
* **Faces.** The human avatars have simple procedural faces; a small set of hand-made CC0 face textures or
  blend shapes would read better close up.
* **E2E on CPU-only runners:** headless SwiftShader stops producing frames after the Cityboy canvas or a second
  WebGL context has been used; a GPU-enabled CI runner (or splitting the suite per player) would make the
  Cityboy step reliable. The map overview on `medium` quality shows faint shadow banding at full zoom-out.
* **Cityboy:** sound, a daily seed challenge and a couple of cosmetic runner styles.
* **Companies:** owner-defined tasks for hired staff beyond the standard shift; company pages for visitors.


## After the city expansion (15 Oct 2026)

* **Real Flutterwave test checkout:** add test keys to `.env` (see `.env.example`), set `BILLING_ENABLED=true`,
  point the dashboard webhook at `/api/billing/webhook` (needs a public HTTPS tunnel), and run one payment
  with Flutterwave's published test card. Only mocked-provider tests have run so far.
* **Densify the expansion:** Aba Road and the civic quarter are still sparse between landmarks; add
  infill buildings, vendors and bus stops.
* **More Tier-A interiors:** hospital, police and hotel use compact service rooms; the integrity commission,
  mechanic, park and estate office are door-service only (labelled).
* **Ride presence for others:** other players see your vehicle; a seated-avatar pose would read better than
  hiding the avatar.
* **Phone performance pass** on real devices for the larger world (only an Intel HD 615 laptop was used).


## After the 3D upgrade (15 Oct 2026)

* **Retire the 2D renderer**: once a no-WebGL message is acceptable, delete `apps/web/game/legacy2d/` and the
  `phaser` dependency.
* **Measure on real phones** (mid-range Android, iPhone) and tune the `low` tier; only an Intel HD 615 laptop
  was available here.
* **Visual polish**: break up the large paved plazas (planters, markings, vendors), add real light sources for
  a few landmarks at night, and an optional ambient-occlusion pass on the `high` tier.
* **Interiors**: entering a venue still opens a panel; a small 3D interior for the player's room would show
  placed decorations.

## Three concrete next tasks

1. **Verify on a real PostgreSQL server and add a CI pipeline.**
   Enable Docker Desktop's WSL integration (or install PostgreSQL), run `docker compose up -d db`, set
   `DATABASE_URL`, and run `npm test` with a `TEST_DATABASE_URL` variant of the integration suite. Then add a
   GitHub Actions workflow running `npm run check`, `npm run build` and `npm run e2e`.
   *Done when:* the same 59 tests pass on both PGlite and PostgreSQL in CI.

2. **Keke commute and a second district (industrial zone).**
   Add a keke park venue with fares between the neighbourhood and a new Trans-Amadi–inspired district
   (separate map and room set), and move the Logistics Yard there with two new jobs (forklift operator, HSE
   assistant). Server: `travel.keke` ledger kind, a district field on presence, rooms keyed by district.
   *Done when:* players can ride a keke to the district (paying the fare), see others there, and work new
   jobs; covered by API + realtime tests.

3. **Friends and home visits.**
   Friend requests (send/accept/remove), an online-friends list, and "visit home" (read-only view of a
   friend's decorated room). Respect blocks everywhere; rate-limit requests.
   *Done when:* two E2E players can befriend each other and one can view the other's room.

## Then

* Moderation dashboard (review reports, mute/ban, audit log) before growing the player base.
* Captcha on registration (`TURNSTILE_SECRET` behind a flag) and password reset by email.
* Account deletion (hard delete of personal data; ledger rows pseudonymised).
* Achievements and a weekly community event (e.g. bole weekend boosting stand sales).
* Native-speaker review of local-language greetings (Ikwerre, Kalabari, Okrika) before adding any.
* Cosmetic-only purchases behind `PAYMENTS_ENABLED`, using the provider's official API, with server-side
  verification and webhook idempotency.

## Engineering debt to watch

* Rooms, rate limits and the event bus are in-process. A second server instance needs Redis (or similar)
  for presence and pub/sub.
* `ACTIONS` input types are cast at the call site in `runAction`. A typed registry helper would remove the cast.
* PGlite is single-connection: fine for development and small servers, not for production load.

## After the world, settings & travel pass (17 Oct 2026)

* Apply migration 008 to staging (dry run first), then re-run `db:staging:verify`.
* Choose an outbound email provider (password reset); server-side env vars only.
* Test the joystick, touch camera and phone on a real Android phone and an iPhone/iPad.
* Return flights to Port Harcourt were checked with the client preview; fly one for real when a test
  account has the fare.
* Lagos and Abuja beyond their arrival halls; boat rides from Abonnema Wharf and Okrika Jetty; port jobs.
* Define the "Freewheel" audio toggle (or drop it).
* Player ads: image creatives (currently text-only); more than 4 boards showing player ads at once share
  4 atlas slots (rare, but a board may briefly show another board's player ad).
* Map at full zoom-out draws ~1,250 calls on High (≈26 fps on the HD 615); consider merging the southern
  belt's static props per district.
