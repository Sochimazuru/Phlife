# REA Reference Analysis — lagoslife.app (public, logged-out)

Date: 15 October 2026. Tool: REA (`rea-agents` 6.5.0, MCP) — `capture_browser_scenario`, logged-out,
1440×900, timezone Africa/Lagos, network/console/WebSocket *events only* (no response bodies stored).
Evidence id: `ev_74ecc935afaaf9c1e57b5904db948a4a8253f1f099026f2968aa42974f509faa`.

**Scope and limits.** Public observation only: one homepage visit, no login, no forms, no state changes,
no undocumented endpoint probing, no private data. A scripted click on the cookie banner timed out (8 s) and
was not retried. The phone, home, wallet and profile screens require an account and were **not observed**;
no user screenshots of them were provided in this session, so nothing below describes them.

## What was observed

| Area | Observation | Confidence |
|---|---|---|
| Traffic | 258 requests, all first-party (lagoslife.app): 122 fetch, 86 images, 41 scripts; no WebSockets during the visit | Observed |
| 3D assets | Individually loaded GLB files with Kenney kit naming: `/models/world/commercial/building-a.glb`, `skyscraper-a…e`, suburban `building-type-*`, cars (sedan, SUV, taxi, van, delivery), nature palms, pirate-kit dock/boat pieces, an external `Textures/colormap.png` | Strongly supported: Kenney CC0 kits |
| Characters | `models/chars/f_party.glb`, `m_casual.glb`, `m_casual2.glb`, `m_party.glb` | Observed (file names only) |
| Engine | Console messages "THREE.Clock: This module has been deprecated. Please use THREE.Timer instead", "THREE.Material: parameter 'map' has value of undefined", "GPU stall due to ReadPixels" | Recent Three.js (≥ r168-era deprecations) |
| Public API surface (names only) | `/api/ads`, `/api/ads/<id>/image`, `/api/auth/me`, `/api/daily`, `/api/gov`, `/api/homes`, `/api/sea`, `/api/verified`, `/api/version`, `/api/visit` | Observed paths; not called directly |
| Partners | Image paths `/partners/flutterwave/*.webp`, `/partners/zuko/*` | Observed paths |

## How it informed PHLife (and what we did not copy)

* Confirms the general approach PHLife already uses: Three.js + Kenney CC0 kits, a light procedural layer, a
  JSON API with an auth check and daily rewards. PHLife loads one merged GLB per kit (8 requests) instead of
  dozens of individual files.
* A Flutterwave relationship is visible on the reference site; PHLife's own top-up is an independent,
  test-mode-only implementation from Flutterwave's public documentation.
* **Not copied:** source code, artwork, branding, copy, endpoints, data or private implementation details.
  PHLife's world, buildings, prefabs, UI, text and economy are original; Port Harcourt geography comes from
  public sources (see `PORT_HARCOURT_LOCATION_RESEARCH.md`).
* Top-up prices: the product owner supplied reference amounts from the reference product; PHLife's packs are
  set 20–25% below those amounts and are labelled provisional. These were not independently verified.

## v3 note (16 Oct 2026)

No new observation of lagoslife.app was made for v3. The REA MCP server was available (its tools
responded), but the loopback debugging browser from the earlier session (127.0.0.1:9222) was no longer
running, so `list_browser_targets` reported the endpoint unreachable. The v3 features (bank transfers,
location sharing, companies/CVs, Cityboy, rotating ads, estates) were designed from the brief and generic
genre conventions, not from LagosLife's implementation; no LagosLife code, assets, branding or artwork is used.
