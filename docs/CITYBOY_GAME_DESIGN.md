# Cityboy — game design

Cityboy is a short, original three-lane runner on the PHLife phone (Phone → Cityboy). You run down a
Port Harcourt-style road (flyover pillars overhead, roadside buildings), dodging barriers, SLOW signs and
danfos and collecting coins. It is a side activity that pays a little game money, never a way to farm it.

Genre conventions only (three lanes, jump, slide, coins, a speed ramp). No characters, art, music, UI,
level layouts, names or logos from any existing runner game are used; everything is drawn in code.

## Rules

| Thing | Value |
|---|---|
| Lanes | 3 (left, middle, right), 2.4 m apart |
| Speed | 11 m/s at the start, +0.22 m/s every second, capped at 28 m/s (`speedAt`) |
| Jump | clears **barriers** (red-and-white, low); up/W/Space or swipe up; airtime ≈ 0.65 s, apex ≈ 1.35 m |
| Slide | gets under **SLOW signs** (green, high); down/S or swipe down; lasts 0.8 s; cancels a jump |
| Danfo | yellow minibus — full height; change lane |
| Coins | short lines of 4 in a free lane between obstacle rows |
| Score | `floor(distance) + coins × 10` (recomputed by the server) |
| Pause | P or Esc, or the pause button; the phone's own Esc is not triggered while a run is on |

Controls: keyboard (arrows / WASD / Space / P), swipes on the canvas, or taps (left third / right third
change lane, middle jumps). A first-run tutorial lists the controls; "How to play" shows it again.

## Course generation and fairness (`packages/shared/src/cityboy.ts`)

* Deterministic from a seed (mulberry32), so the server can re-derive the same course.
* Rows start at 40 m (a calm start). Gap between rows = `max(14 m, speed × 1.1 s) + random(0–10 m)`, so
  reaction time never drops below ~1.1 s as speed rises.
* Each row blocks 1 lane (65 %) or 2 lanes (35 %). At least one lane is always free of obstacles, and a row
  never holds two danfos, so there is always an answer (move, jump or slide).
* The client generates the course in 240 m chunks ahead of the runner and drops what is behind it
  (chunk reuse; memory stays flat on long runs).

Tests (`packages/shared/test/cityboy.test.ts`): determinism, every row leaves a free lane, row spacing vs.
speed, collision rules (jump clears barriers only, slide clears signs only, danfos always hit), the
reward cap, and that `coinsAvailable` matches the generated course.

## Server validation and rewards (`apps/server/src/services/cityboy.ts`)

* `POST /api/cityboy/start` issues a run id and seed and records the start time.
* `POST /api/cityboy/finish` takes the distance and coins the client reports and **clamps** them:
  distance ≤ `maxDistance(elapsed + 2 s)` (what full speed could cover), coins ≤ coins that exist on the
  course before that distance. The score is recomputed; a run can be finished once.
* Reward = ₦5 per coin + ₦10 per 100 m, at most **₦1,500 per run** and **₦6,000 per day** (game money,
  posted to the ledger). Best scores are stored server-side; the top-10 board shows public character names.
* If the server is unreachable the game still runs as a "practice run" with no reward.

Server tests (`apps/server/test/features.test.ts`): clamping of impossible distances and coins, single
finish per run, per-run and daily caps.

## Rendering and performance

A 2D canvas with a simple perspective projection (`apps/web/components/city/Cityboy.tsx`), independent of
the 3D city's quality setting. "Low graphics (game only)" halves device-pixel ratio and roadside detail.
Fixed 120 Hz simulation steps, drawn every animation frame; rAF stops in a hidden tab. Preference and
tutorial state are kept in `localStorage` (wrapped in try/catch).

## Not done

Sound, power-ups, multiple characters/skins, and a daily challenge seed. Touch control has been tested with
browser emulation only (no physical phone was available).

## Polish pass (16 Oct 2026)

* **States:** title (attract loop), running, paused, game over. Pause comes from P, Esc or the pause button, and happens automatically when the tab is hidden or the window loses focus. A run left by going Home is parked and resumes **paused** when Cityboy is reopened. The game-over card has **Run again** and **Home**.
* **Rendering:** the HUD (distance, coins) is written through DOM refs, so React doesn't re-render per frame. The runner is depth-sorted with obstacles, coins and roadside items, as is the horizon haze (only far items sit under it). The camera sits 7.5 m back with a 0.75 lane follow and a 2.5 m near clip. Screen shake, flash and speed lines are off with `prefers-reduced-motion`.
* **Layout:** the game fills the phone screen edge to edge with no stretching (the canvas is sized to its box and the device pixel ratio). The footer is hidden while playing.
* **Verified (real GPU, Intel HD 615):** 60–61 fps at 1440 × 900, 1366 × 768 (reduced motion) and 390 × 844. Pause on hide, crash → game over, restart, and resume-paused were all checked. Touch was checked only by emulation.
