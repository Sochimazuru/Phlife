# REA UI polish notes: public LagosLife homepage (2026-10-16)

Purpose: see how a comparable public web life-sim presents its world and overlays, so PHLife's polish pass rests on observed behaviour rather than guesses. **Nothing was copied.** No code, assets, artwork, branding or text from that site is used in PHLife.

## Scope and method

- **Tool:** REA 6.5.0 (`list_browser_targets`, `inspect_web_page` passive CDP inspection, `capture_browser_scenario`) against a localhost-only headless Chromium (127.0.0.1:9222, temporary profile). I also took one extra pair of screenshots of the same public URL in Windows Chrome with the real GPU, because the GPU-less headless shell could not render the WebGL canvas: the REA screenshot came back as an essentially empty 5.8 KB PNG.
- **What was visited:** `https://lagoslife.app/` only, logged out. Ordinary page load, no clicks, no form input, no cookie-consent choice, no login, no API calls of my own, no script sources requested (REA policy also filtered them).
- **Not observed:** everything behind sign-up or login, which includes the in-game phone, its apps and sheets, the HUD while playing, venue interiors and transitions, airport, aircraft and transport behaviour, and in-game map zoom. The task suggested studying these, but I did not, because that would mean creating an account or going past access controls. No user screenshots of those areas were supplied either.
- **Privacy:** visible player handles (for example the account named in the banner) are deliberately left out of these notes.

## Direct observations (logged-out homepage)

| # | Observation | Source |
|---|---|---|
| O1 | The page title is a short tagline-style name. The document has about 616 DOM nodes and about 399 accessibility nodes. | REA inspect_web_page |
| O2 | The live 3-D city fills the whole viewport behind every UI element: one full-viewport `<canvas>` (1440×900 desktop, 390×844 mobile) plus a small 160×160 canvas. | Real-GPU screenshot plus DOM query |
| O3 | The marketing UI is floating rounded white "cards" layered over the world: a top pill bar (logo, online count, visit count, Sign up / Log in), a row of small chips, a full-width announcement banner, and a bottom call-to-action sheet with one large primary button and a secondary button. | Screenshots plus accessibility tree |
| O4 | On mobile the same cards stack inside about 12 px side gutters. The bottom sheet holds the primary action within thumb reach, and the top bar wraps to two rows. | 390×844 screenshot |
| O5 | The cookie notice is a `dialog` labelled "Cookies" with two equal-weight choices ("Essential only", "Accept") and a Privacy link. It sits above the city without blocking the call to action. | Accessibility tree, screenshots |
| O6 | Every landmark in the world has a matching accessible `button` (about 34, for example a hospital, a stadium, a bus park and a "Coming soon" entry). The 3-D scene therefore has a parallel, keyboard and screen-reader reachable list of places. | Accessibility tree |
| O7 | The map uses an orthographic or high-angle camera with simple low-poly blocks, floating circular emoji/icon markers above buildings, and water channels separating districts. In-world billboards advertise ad space. | Screenshots |
| O8 | One colour family is used throughout: one green primary, white surfaces, dark text and large corner radii (about 20–28 px). There is no visible backdrop blur. | Screenshots |
| O9 | A region is labelled "Notifications alt+T", meaning a toast region with a keyboard shortcut. | Accessibility tree |
| O10 | A service worker is registered (`/sw.js?v=…`). | CDP target list |

## Hypotheses (not verified)

- H1: The logged-in phone probably reuses the same floating-card language (white sheets, large radii, one accent colour) over a live world. This is inferred from O3/O8 only; the phone was not seen.
- H2: The parallel button list (O6) probably doubles as the venue picker or search source in game.
- H3: The small 160×160 canvas is probably an avatar or emblem preview. Unknown.

## What PHLife took from this (behaviour, not design)

1. **The world stays visible behind overlays** (O2/O3). PHLife's phone is now a compact 340×700 device floating over the world on desktop instead of a near-full-viewport panel, and the world beneath no longer receives keys, wheel or pointer input while it is open.
2. **One primary action per sheet, within thumb reach on mobile** (O4). The Cityboy title/game-over cards and phone app headers follow this.
3. **No blur** (O8). PHLife already avoided `backdrop-filter` for the Intel HD 615 target, and the polish pass keeps opaque or translucent solid surfaces.
4. **Accessible place list parallel to the canvas** (O6). PHLife's Map app already exposes a searchable list of places. That was kept, and the map now frames the city in the area not covered by the panel.
5. **Toasts in a labelled live region** (O9). PHLife already had this. No change.

PHLife keeps its own identity: the teal/cream Port Harcourt palette, original prefabs, fictional businesses, and its own layout and wording.
