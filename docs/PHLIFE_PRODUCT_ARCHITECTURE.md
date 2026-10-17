# PHLife Product Architecture (city expansion)

```
packages/shared   world data, rules, catalogues, protocol (used by server AND client)
  world/newCreek.ts      original New Creek district (local frame)  ─┐
  world/expansion.ts     airport, campus, Aba Road, civic, estate    ├─ world/portHarcourt.ts → WORLD (760×440 m)
  world/interiors.ts     23 interior templates (rooms, spots, items) ─┘
  map.ts                 walk grid (CITY_NAV), interiorNav(), venues
  activities.ts lifepaths.ts transport.ts aviation.ts property.ts furniture.ts billing.ts apps.ts missions.ts
apps/server       Express API + WebSocket world + PGlite/PostgreSQL
  realtime/world.ts      spaces, door-validated enter/exit, movement validation per space, journeys, presence
  services/              activities, home (property/furniture/stream/onboarding), travel (rides/chopper/flights/jets), billing
  migrations/002_city_expansion.sql  additive schema
apps/web          Next.js UI + Three.js renderer
  game/three/WorldView.ts   city ↔ interior scenes, journeys, vehicles, aviation, quality tiers
  components/city/          phone & apps, map, rides, flights, housing/furniture, stream, wallet, onboarding, mini-games
```

## Spaces

One player state, several spaces: `city`, `venue:<id>`, `home:<userId>`, `view:<propertyId>`,
`arrivals:<ABV|LOS>`. The server owns which space you're in. `enter` is accepted only within 1.5× the
interact radius of the right door (a venue door, your home's door, or a listing's door); each space has
its own walk grid (homes include placed furniture), so movement is validated identically indoors. Exiting
returns you to the door you came in by. The last city position is persisted (`characters.pos_x/pos_y`);
`characters.away` remembers that you're in Abuja/Lagos.

Interior tiers: **A** enterable 3D interior; **B** enterable, smaller service room; **C** door services
only (labelled "services at the door" in the UI and refused politely by the server).

## Journeys

Rides, helicopter hops and flights are **server-driven**: the server charges once (request-id idempotent,
plus a unique ledger ref), records the trip, moves the player along the road route (or straight line for
the helicopter) in its tick, broadcasts the vehicle in snapshots, and settles on arrival (or on skip, or —
after a restart — on the player's next connection). Clients only animate what the server says.

Routes come from a road graph built from the shared road rectangles; points are offset into the right-hand
lane (past the median on dual carriageways), so vehicles never drive through buildings.

## Economy rules (server-validated)

* Prices, pay, fares, cabin multipliers, insurance (8%; 3× payout if the seeded bag-delay roll hits),
  property prices/rents, furniture, stream outcomes and top-up awards are all computed on the server.
* Mood (0–100): leisure, faith, food and rest raise it; work lowers it; below 25 earnings drop 10%.
* Skills accrue from activities; some activities require skill levels.
* Mini-game scores are clamped 0–100 and only add small bonuses behind cooldowns.

## Billing (Flutterwave, TEST MODE only)

Pending order (server amount/currency/award, random `tx_ref`) → Standard checkout link → player pays on
Flutterwave → redirect and/or webhook → server verifies with `GET /v3/transactions/{id}/verify` (or
verify-by-reference) and checks status, tx_ref, currency, amount ≥ expected and owner → ledger credit with
`order:<id>` as the idempotency key inside a row-locked transaction. Live mode/keys are refused. The game
runs without keys and says billing is not configured.

## v3 additions (16 Oct 2026)

```
packages/shared   world/east.ts (Peter Odili Road district, estates, named places) · ads.ts (campaign registry,
                  rotation) · cityboy.ts (course, collisions, rewards) · apps.ts (phone registry incl. status)
apps/server       services/bank.ts · share.ts · jobs.ts · cityboy.ts · migrations/003_last_space.sql,
                  004_bank_share_jobs_cityboy.sql (additive)
apps/web          components/Phone (PhoneApps.tsx), city/BankPanel · Jobs (JobsHub, CvPanel) · Cityboy ·
                  Share (ShareBox) · MirrorPanel · app/meet/[token] (public preview page)
```

**Home-first start.** A brand-new character spawns inside their home interior. The server stores where
you left (`characters.last_space`: `home` or `city` + position); returning players continue there, players
from before this change (NULL + saved position) continue from their street position, and an invalid saved
position falls back to home.

**PHLife Bank** (game money only — never real bank transfers, no real account or card data accepted).
`POST /api/bank/transfer {to, amount, note?, requestId}`: authenticated; amount an integer in
[`TRANSFER.min`, `TRANSFER.max`]; recipient looked up by public character name; no self-transfers; daily
count limit. One transaction locks both character rows in a fixed order, re-checks the request id after
the locks (so concurrent duplicates send once), debits/credits, writes `transfer.out`/`transfer.in` ledger
rows sharing `xfer:<id>`, and stores a receipt (`PHB-XXXXXXXXXX`). Any failure rolls everything back.

**Location sharing.** `POST /api/share` creates a link for a public place, or a one-off snapshot of your
current street position (only when outside; homes are never shareable). 128-bit random base64url token,
1–72 h expiry, max 10 active, revocable; no live tracking. `GET /api/share/:token` is public and returns
only label, message (chat-filtered, rendered as text), sender's public name, target and expiry.
`/meet/<token>` previews it (noindex) and "Open in PHLife" goes to `/play?share=<token>` (remembered
through login in sessionStorage) where the player gets Walk/Ride options to the place.

**Companies, vacancies, CVs.** Register a company (unique name/slug, category, description, public-venue
base; ₦25,000 fee; max 2 per player), publish vacancies (title, description, requirements, type, pay
≤ ₦20,000/shift, 1–30-day deadline; max 5 open), apply with a CV snapshot plus a server-computed record
(skills, ranks, followers — not editable), withdraw, owner shortlist/reject/hire. Hired players work
shifts at the company's venue (presence-checked, 30-min cooldown, energy/fullness costs). Only owners see
applications; applicants see only their own.

**Ads.** `AD_CAMPAIGNS` in shared code is the only source of creatives (id, advertiser, creative text and
colours, placements, weight, optional active window, in-game click target, status). There is no ad network,
no tracking, no external images or HTML, no player-submitted or paid promotion; changing ads means a code
change and review. Each billboard (and the phone sponsor strip) rotates every 20–45 s on its own
wall-clock schedule (weighted round-robin, never the same creative twice in a row); billboards swap UVs in
one atlas, so nothing reloads or flickers.

**Cityboy.** See `CITYBOY_GAME_DESIGN.md`. The server issues the seed, clamps reported distance/coins to
what the course and elapsed time allow, recomputes score and pays capped game money.

**Estates.** NAF Harmony, RivTaf Golf and Reef Court estates have sales offices (venues `naf`, `rivtaf`,
`reef`) and duplex listings tied to world lots; buying/renting reuses the property service (exclusive,
atomic). See `PORT_HARCOURT_LOCATION_RESEARCH.md` for what is real and what is fictional.

**Mirror.** `restyle` action: change build, skin, hair, hair colour, face and accessory any time,
validated against the same lists as character creation.
