# Architecture

## Environment constraints that shaped the stack

Inspected on 15 Oct 2026: WSL2 Ubuntu 22.04, Node 24.22, npm 11.19, git 2.34, 4 CPUs, 7 GB RAM.
**No PostgreSQL server installed, `sudo` requires a password, and Docker Desktop's WSL integration is off.**

So the default local database is **PGlite**: the real PostgreSQL 17 engine compiled to WebAssembly and
installed as an npm package. It needs no system install and stores data in `./data/pglite`. The same SQL runs
against a normal PostgreSQL server: set `DATABASE_URL=postgres://…`, or use the provided
`docker-compose.yml` once Docker's WSL integration is enabled.

## Stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript 5.9 everywhere | One type system for rules, server and client |
| Web app / menus | Next.js 15 (App Router) + React 19 | Requested; stable major |
| Game world | **Three.js r186** (direct, imperative engine mounted by React); CC0 Kenney models + original procedural Port Harcourt props | Real 3D city with facades, lighting and a rotatable camera; see `RENDERING_ARCHITECTURE.md`. The old Phaser 2D view remains only as a no-WebGL fallback (`?renderer=2d`), deprecated |
| UI | React components, Plus Jakarta Sans (self-hosted), lucide icons | One design system for HUD, dock, panels and world markers |
| HTTP API | Express 5 on Node | Small, well understood |
| Realtime | `ws` 8, a custom authoritative room server (**not** Colyseus) | Colyseus 0.18 is a new major; a small server is fully testable and enough for rooms of ≤ 20. The room module has a narrow interface, so a later swap to Colyseus is contained. |
| Database | PostgreSQL via PGlite (local) or `pg` (server) behind one adapter | Real SQL, transactions, constraints |
| Migrations | Plain numbered `.sql` files plus a small migrator (`schema_migrations` table) | Transparent, works for both drivers |
| Validation | zod 4 | Request and realtime message validation |
| Auth | scrypt password hashes (Node `crypto`), random session tokens stored as SHA-256, httpOnly SameSite=Lax cookie; HMAC-signed 60-second tickets for WebSocket joins | No native deps; standard, maintainable |
| Tests | Vitest 3 (unit + integration with in-memory PGlite + live WebSocket tests) | Fast, TS-native |
| Server build | esbuild bundle → `apps/server/dist/index.js` | One file, shared package inlined |

## Layout

```
phlife/
├── packages/shared/        # Pure game rules — no I/O
│   └── src/{catalog,rules,map,protocol,chatFilter,types}.ts
│       └── world/          # district data (metres), geometry helpers, generated asset footprints
├── apps/server/            # Authoritative game server
│   ├── migrations/*.sql
│   └── src/
│       ├── db/             # adapter (PGlite | pg), migrator, seed
│       ├── auth/           # passwords, sessions, realtime tickets
│       ├── services/       # character, actions, ledger, missions, daily, transfers, council
│       ├── http/           # express app, routes, error handling, rate limits
│       └── realtime/       # WebSocket rooms (movement, chat, presence)
└── apps/web/               # Next.js client
    ├── app/                # / (entry), /create, /play
    ├── components/         # HUD, dock, panels, chat, forms, world-marker overlay
    ├── game/three/         # 3D renderer (WorldView, camera, ground, roads, water, city, avatars…)
    ├── game/legacy2d/      # deprecated Phaser fallback
    ├── game/               # movement (A* + prediction), network client
    ├── public/assets/      # built 3D kits (GLB) + manifest
    └── lib/                # API client, store
scripts/assets/             # fetch (pinned, checksummed) + build the 3D kits
```

## Responsibilities and trust boundaries

```
Browser (untrusted)                 Server (authoritative)                  Database
──────────────────                  ──────────────────────                  ────────
React UI ── fetch /api/* ──(Next rewrite)──► Express routes ─► services ─► SQL transaction
3D world ── WebSocket /ws ─────────────────► Room server ──► position/chat validation
```

* `packages/shared` holds pure functions (prices, pay, levels, walkability). The client uses them **only for
  display and prediction**. The server re-runs them on every action.
* The client sends **intents** (`work_shift`, `buy {item}`), never amounts. Any extra fields such as `cash`
  are rejected by strict zod schemas.
* Every economic action runs in **one database transaction** that:
  1. locks the character row (`SELECT … FOR UPDATE`);
  2. applies passive energy regeneration from timestamps;
  3. checks cooldowns, needs, inventory, ownership and policy modifiers;
  4. updates the character, inventory and cooldowns;
  5. writes one `ledger` row per money movement (`delta`, `balance_after`, `kind`, `ref`).
* Duplicate rewards are blocked by **unique keys**: `mission_claims (user_id, mission_id)`,
  `daily_claims (user_id, day)`, `ledger (user_id, kind, ref)`. A `CHECK (cash >= 0)` is the final backstop.
* Transfers lock both character rows in user-id order (no deadlocks) and write two ledger rows atomically.

## Realtime

* `GET /api/realtime/ticket` (needs a session) returns a ticket signed with `SESSION_SECRET`
  (`userId.expiry.hmac`, valid for 60 s). The client opens `ws://<host>:2567/ws?ticket=…`.
* Rooms hold up to 20 players (`creek-1`, `creek-2`, …). A second connection for the same user replaces
  the first.
* The client sends `move {x, y}` up to 20 times a second. The server accepts a move only if it stays in
  bounds, lands on walkable ground, and fits a **movement budget** that refills at 1.35 × `MOVE_SPEED`
  (capped at one second of travel). The budget absorbs network jitter that bunches messages together while
  still rejecting teleports and sustained over-speed. Otherwise it sends a `correct` message.
* The collision grid is 1 m per tile, rasterised from the shared district data (`packages/shared/src/map.ts`).
* The server broadcasts `snap` messages at 10 Hz to clients when anything changed, plus `join`, `leave` and
  `chat` events.
* Chat: up to 140 characters; 5 messages per 10 seconds; word filter; blocked users' messages are not
  delivered to the blocker.
* Character appearance changes made through the API are pushed to the room through an in-process event bus.

## Data model (summary)

`users`, `sessions`, `characters` (needs, cash, path XP, home, stand tier, data credits, counters),
`inventory`, `home_decor`, `cooldowns`, `ledger` (daily transfer limits are counted from it),
`mission_claims`, `daily_claims`, `blocks`, `reports`, `council_terms`, `council_candidates`, `council_votes`,
`schema_migrations`. Full DDL: `apps/server/migrations/`.

## Configuration

All configuration comes from environment variables (`.env`, see `.env.example`). The server refuses to start
in production with the placeholder `SESSION_SECRET`. No secrets are shipped to the browser. The only
`NEXT_PUBLIC_*` variable is the WebSocket URL override.

## Feature flags

`FEATURE_TRANSFERS`, `FEATURE_COUNCIL` (on by default) and `PAYMENTS_ENABLED` (off; no payment code
exists yet). Flags are checked server-side and exposed read-only to the client via `/api/config`.

## Client performance notes

* See `RENDERING_ARCHITECTURE.md`: instancing per model/material/chunk, static shadow map, quality tiers
  (`?quality=high|low`, automatic downgrade), paused rendering in hidden tabs, DOM markers updated only on change.
* Movement uses wall-clock time in ≤50 ms collision-checked sub-steps (`apps/web/game/movement.ts`, unit-tested
  at 60/20/2 fps) with 8-way A* path-finding and string-pulled paths.
* 3D kits: ≈5.6 MB of GLB (≈1.2 MB gzip), loaded in parallel at start; `/play` first-load JS ≈161 kB plus
  the lazily loaded renderer chunk.

## Scaling path (not built)

* Swap PGlite → managed PostgreSQL (no code change; `DATABASE_URL`).
* Run several realtime processes behind sticky routing by room id. Room ownership could later move to
  Colyseus or Redis-backed presence.
* Serve Next.js statically (`next build`) behind a CDN; the game server stays separate.
