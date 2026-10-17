# PHLife

A multiplayer life-simulation game inspired by Port Harcourt, Rivers State. You arrive at the New Creek
jetty with ₦15,000 (fictional game money) and a rented self-con room, then build a life through three
hustles: a **logistics-yard job**, **freelance gigs** from a co-work hub, and your own **bole & fish stand**.

* Real-time shared neighbourhood (WebSocket rooms of up to 20 players) with movement, chat, block and report.
* Server-authoritative economy with a transaction ledger, cooldowns, missions, a daily streak, rent, food,
  homes, outfits, decorations, player-to-player transfers and an elected community council whose policies
  change prices.
* A **3D Port Harcourt-inspired district** (Three.js): walled GRA compounds, a dual-carriageway commercial
  avenue, an open waterfront market, a logistics yard across the creek and a stilt-house waterfront, with
  pedestrians, kekes, day/night lighting and an elevated, rotatable city camera.
* One design system for the HUD, dock and panels (Next.js/React), on desktop and phones.

Docs: `docs/` (start with `PHLIFE_PRODUCT_SPEC.md`, `ARCHITECTURE.md`, `RENDERING_ARCHITECTURE.md`,
`FEATURE_STATUS.md`). Screenshots: `docs/visual-review/`.

## Requirements

* Node.js 20 or newer (developed on Node 24, npm 11)
* No database server needed: PHLife uses **PGlite** (embedded PostgreSQL) by default.
  Optional: a PostgreSQL 14+ server, or Docker (see below).

## Quick start (WSL / Linux / macOS)

```bash
cd ~/phlife
npm install                 # install dependencies (first time only)
cp .env.example .env        # then set SESSION_SECRET (command is in the file)
npm run db:seed             # create tables + demo data; prints the demo login
npm run dev                 # starts game server (:2567) and web app (:3000)
```

Open **http://localhost:3000** in your browser. On Windows with WSL2, open it in your normal Windows
browser (Edge or Chrome); WSL forwards `localhost` automatically.

Stop with `Ctrl+C`.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Apply migrations, then run the server (`tsx watch`) and Next.js dev server together |
| `npm run db:migrate` | Apply pending SQL migrations |
| `npm run db:seed` | Migrate and add demo neighbours, a council election and a `demo` login (skips if already seeded) |
| `npm run db:demo-password` | Set the `demo` account's password (hidden prompt). Add `-- --generate` for a random one saved to `~/.config/phlife/demo-password`. Keeps all game data |
| `npm run db:reset` | **Delete** the local PGlite data in `./data/pglite`, then migrate and seed again |
| `npm test` | Run all automated tests (rules, API, economy tampering/concurrency, realtime) |
| `npm run typecheck` | TypeScript checks for every workspace |
| `npm run lint` | ESLint |
| `npm run check` | typecheck + lint + tests |
| `npm run e2e` | Browser end-to-end test (needs the app running; uses the Playwright Chromium in `~/.cache/ms-playwright` or `CHROMIUM_PATH`) |
| `npm run build` | Production build (server bundle + Next.js) |
| `npm run assets:fetch` | Download the pinned CC0 model packs into `.asset-cache/` (checksummed). Only needed to rebuild assets |
| `npm run assets:build` | Rebuild `apps/web/public/assets/models/*.glb` and the shared footprints from the cached packs |
| `npm start` | Run the production build (after `npm run build`) |

### Demo account

`npm run db:seed` prints `username: demo` and a generated password once. Set `DEMO_PASSWORD` in `.env`
before seeding if you want to choose it. You can also simply create a new account on the entry screen.

Forgot it, or want to change it? **Stop the server first** (Ctrl+C), then:

```bash
npm run db:demo-password                 # type a new password (hidden), twice
npm run db:demo-password -- --generate   # or: random password, saved to ~/.config/phlife/demo-password (mode 600)
cat ~/.config/phlife/demo-password       # show it in your terminal
```

This changes only the `demo` user's password hash (it fails if there is no single `demo` user), signs out
old demo sessions, and keeps every character, balance and setting. On the entry screen choose **Sign in**,
not *Create account*.

## How to play

* **Move:** arrow keys / WASD (relative to the screen), or tap/click the ground. Tap a venue building or its
  marker to walk to its door. *Places* walks you to any venue and shows the distance.
* **Camera:** drag to pan, mouse wheel / pinch to zoom, right-drag / two-finger twist or the rotate button to
  turn the view, and the locate button to centre on yourself again.
* **Enter a place:** stand at a door and press **E** or the *Enter* button.
* **Earn:** work shifts at the Logistics Yard, buy data and do gigs at the Co-Work Hub, or buy stock at Creek
  Market and run your stand at Mama Ibiere's Bole Spot.
* **Stay well:** actions cost energy and fullness. Eat at the Bole Spot, rest at home (rent must be paid).
* **Progress:** XP promotes you at the yard, unlocks better gigs, and lets you upgrade stand → kiosk → canteen.
* **Daily:** claim your check-in under *Missions* (streak up to ₦2,500).
* **Community:** chat (no links or phone numbers), block/report, vote or stand at the Community Hall.

## Using PostgreSQL instead of PGlite

```bash
# With Docker Desktop (enable WSL integration in Docker Desktop settings first):
docker compose up -d db
# then in .env:
DATABASE_URL=postgres://phlife:phlife@localhost:5432/phlife
npm run db:seed && npm run dev
```

## Project layout

```
packages/shared   pure game rules, catalogue, map, protocol (used by server + client)
apps/server       Express API + WebSocket rooms + SQL migrations (authoritative)
apps/web          Next.js menus + Phaser world
docs/             research, design, architecture, status
```

## Debugging

Add `?debug=1` to the play URL (`http://localhost:3000/play?debug=1`) to show FPS, position, path,
server-correction, draw-call and triangle counters. Other options:

| URL option | Effect |
|---|---|
| `?quality=low` / `?quality=high` | Force a graphics tier (otherwise PHLife drops to *low* automatically on slow devices) |
| `?renderer=2d` | The old 2D view (deprecated; also used automatically when WebGL is unavailable) |
| `?render=off` | Run the world without drawing (automated tests on software WebGL) |

Visual checks on a machine with a real GPU: `scripts/visual/capture.mjs` and `scripts/visual/interact.mjs`
(see the header of each file for the environment variables).

## Troubleshooting

* **"Can't reach the PHLife game server"** on the entry screen: the server isn't running. Use `npm run dev`
  and check the `[server]` lines for errors.
* **"PHLife looks like it is already running"** from `npm start`/`npm run dev`: a copy is already serving
  http://localhost:3000. Use it, or stop it with Ctrl+C in its terminal first. The message names the PID.
* **Port in use:** change `PORT` (server) or set `WEB_PORT=3001 npm run dev`, then update `ALLOWED_ORIGINS`.
* **Chat says "Connecting…" forever:** the browser must reach `ws://localhost:2567`. If you open the site from
  another device or hostname, set `NEXT_PUBLIC_WS_URL` and add the origin to `ALLOWED_ORIGINS`.
* **The game is slow or the fan spins up:** try `?quality=low`. PHLife needs WebGL; on very old browsers it
  falls back to the 2D view.
* **Slow first start:** PGlite compiles PostgreSQL (WebAssembly) at startup, which takes 5–20 s. Wait for
  `game server listening` before opening the page.
* **"data/pglite is already open in another process":** only one process may open `./data/pglite` at a time
  (PGlite has no multi-process locking: a second process's writes are lost when the first one shuts down).
  Stop the running server, then run the command again. The lock file is `data/pglite.lock`; a lock left by a
  crashed process is cleared automatically.

## Credits

3D models: City Kit (Commercial, Suburban, Industrial, Roads), Car Kit, Nature Kit and Mini Characters by
**Kenney** (www.kenney.nl), CC0. Port Harcourt props, trees, textures and signs are original to PHLife.
Interface font: Plus Jakarta Sans (OFL); icons: lucide (ISC). Details: `docs/ASSET_CATALOG.md`.
