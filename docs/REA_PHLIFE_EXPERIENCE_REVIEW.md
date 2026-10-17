# PHLife experience review (17 Oct 2026)

Scope: world interaction, camera and home views, phone settings, help/support, map discovery, travel
(PH Live Air) and Port Harcourt identity. This file separates what was **observed** from what was
**decided**, so nothing below is presented as knowledge of another product's internals.

## 1. What was available for reference

| Source | Status |
|---|---|
| User-supplied screenshots/video of the reference game (map, airport, joystick, house controls, profile editor, map filters) | **Not attached** to the messages in this session. The briefs describe them in words; those descriptions are the only input used. |
| REA 6.5.0 tools | Available (MCP). A headless Chromium on 127.0.0.1:9222 was available. |
| Authorised logged-in session for the reference game | **Not available.** No account or session was provided, so no logged-in screen was inspected. Earlier passes observed only the public logged-out homepage (`REA_UI_POLISH_NOTES.md`). |

No login was attempted, no access control was bypassed and no private API was probed.

## 2. Directly observed (this session)

Nothing new from the reference product (see above). Interaction concepts were taken from the briefs' written
descriptions: a full-city map with filters and labels, flights between Lagos, Port Harcourt and Abuja, an
on-screen joystick, three house views, a profile/avatar editor, compact needs HUD, billboards with an ad
flow, neighbours' homes and opening hours.

## 3. Existing PHLife behaviour verified in code and the browser (before this pass)

- One elevated orbit camera (drag pans, wheel zoom, right-drag rotate, recentre); WASD and tap-to-walk.
- Interiors as separate spaces with spots; homes with furniture placement validated server-side.
- A map mode that turned the 3D world into a whole-city map with a Places drawer.
- Flights PHC↔ABV/LOS with idempotent bookings, cancellation, insurance with a real effect, arrival scenes.
- Public room chat only (no friends, no private messages); a "Friends — soon" tile.
- Graphics tiers chosen by URL and an **automatic silent downgrade** (removed in this pass).
- Light theme only.

## 4. Design decisions (original to PHLife)

- **Views:** *Above* (overview, drag pans), *Follow* (behind the character; drag turns, settles behind you as
  you walk), *Eyes* (first person, own avatar hidden). Camera collision against walls/buildings by a grid march.
  Labels chosen to be literal rather than branded.
- **Camera behaviour setting:** "Follow me" (eases back 2.5 s after you look around) vs "Stay put" (stays
  where you leave it). This is our interpretation of "camera stays where you leave it".
- **Touch:** fixed joystick bottom-left with dead zone 18 %, speed 35–100 % of normal walking speed (never
  above what the server accepts), pointer capture; on touch screens a drag elsewhere turns the camera.
- **Theme:** Night mode Auto/On/Off. Auto follows the game's WAT clock (`daylight()`), not the device clock.
  The interface theme changes the UI everywhere; in the **map view only** it also gives the map a night or
  day look. The street-level world keeps its own day/night lighting.
- **Phone layout contract:** every app has one scrolling body and a fixed header; container queries adapt
  desktop-written panels to the phone width; scrollbars hidden but scrolling preserved.
- **Help:** curated FAQ registry (`packages/shared/src/help.ts`) with exact app links, and a 4-step tour on
  real HUD controls. No AI replies, no live agent.
- **Support:** support@phlife.app; public /report form (no login) with honeypot, timing check, per-IP and
  global limits; security reports visible only to admins with security access.
- **Travel:** one airline name, *PH Live Air*. Lagos/Abuja are labelled "arrival scene only" before booking.
- **Map:** the panel never moves the camera (closing it only reveals the map). Billboards and Neighbours are
  filters; opening hours are labelled "game-world hours".

## 5. Unknowns needing observation or clarification

- **"Freewheel" audio toggle**: not defined anywhere in the codebase or briefs; not implemented. Needs a
  definition from the owner.
- How the reference game lays out its phone settings, map filters and flight booking (no screenshots and no
  logged-in access).
- Exact real locations of Government House, Obi Wali Centre and Abonnema Wharf (see the location research).

## 6. Findings applied to PHLife

All items in §4 were implemented and checked in Chrome (Intel HD 615) at 375×667, 390×844, 430×932,
820×1180 and 1440×900 where noted in `FEATURE_STATUS.md`. Real touch devices were not available.
