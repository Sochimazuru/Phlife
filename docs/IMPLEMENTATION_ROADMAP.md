# Implementation Roadmap

Progress is tracked in `FEATURE_STATUS.md`. Stages are cut so that each one ends with a runnable,
tested build.

## Stage 0 — Research and design ✅
- [x] Reference product study, feature matrix, research gaps
- [x] Product spec, gameplay & economy, PH world guide, architecture

## Stage 1 — Vertical slice (MVP) ✅
- [x] Monorepo, scripts, `.env.example`, migrations, seed
- [x] Auth: register, login, logout, session cookie
- [x] Character creation and appearance
- [x] Shared rules: catalog, pay, levels, needs, map walkability
- [x] Actions: eat, rest, work shift, buy data, gig, buy stock, run stand, pay rent, buy/equip outfit,
      buy/place decor, upgrade stand, move home
- [x] Ledger, cooldowns, idempotent missions and daily check-in
- [x] Realtime room: join, move validation, snapshots, chat, block, report
- [x] Phaser neighbourhood, movement, venue interaction
- [x] Responsive React UI: HUD, venue panels, home, wardrobe, missions, chat
- [x] Tests: rules, API integration, tampering, concurrency, realtime

## Stage 2 — Next release modules ✅
- [x] Transfers between players (atomic, daily limits)
- [x] Community council: election, chair policy with effects
- [x] Day/night tint, PWA manifest
- [x] Public profile card on tap
- [x] Browser E2E suite (two players, desktop + phone)

## Stage 3 — Later
- Friends and home visits; keke commute cost; achievements; second district (industrial zone) with
  new jobs; hiring an assistant for the stand; seasonal events (Bole weekend, December carnival);
  moderation dashboard; password reset via email; captcha; account deletion; optional cosmetic
  payments behind `PAYMENTS_ENABLED`.

## Explicitly excluded
Casino/betting/lotto, crime/jail, dating/marriage (v1), selling game currency, real brands.
