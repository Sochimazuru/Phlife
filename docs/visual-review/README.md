# Visual review

Screenshots used to judge the 3D upgrade. All "after" images were rendered on the development laptop's
**Intel HD Graphics 615** (Windows headless Chrome, Direct3D 11) on 15 October 2026.

## before/ — the previous Phaser 2D prototype

`phlife-1440x900.png`, `phlife-1366x768.png`, `phlife-390x844.png`: flat tile map, dotted grass, rectangular
blocks for buildings, a pixel sprite for the player, emoji navigation.

## after/ — the 3D world and redesigned interface

| File | What it shows | Source |
|---|---|---|
| `entry-1440x900.jpg`, `entry-390x844.jpg` | Entry screen in the new design system | real app |
| `creator-1440x900.jpg` | Character creator with the live 3D preview | real app |
| `play-1440x900.jpg`, `play-1366x768.jpg`, `play-390x844.jpg` | First gameplay screen after sign-in at the three target sizes | real app |
| `places-1440x900.jpg`, `places-390x844.jpg` | Places panel (side card / bottom sheet) with walking distances | real app |
| `at-hub-1440x900.jpg`, `at-hub-390x844.jpg` | After auto-walking to the Co-Work Hub: venue marker, name tag, context card | real app |
| `venue-1440x900.jpg`, `venue-390x844.jpg` | Venue panel opened with **E** / Enter | real app |
| `overview-1440x900.jpg`, `overview-390x844.jpg` | Zoomed out with the camera buttons: icon-only markers | real app |
| `scene-overview-1440x900.jpg` | District overview (no UI) | scene harness |
| `scene-gra-1440x900.jpg` | GRA-style walled compounds, gates, water tanks, power lines | scene harness |
| `scene-market-1440x900.jpg` | Creek Market sheds, arch, kiosks | scene harness |
| `scene-waterfront-stilts-1440x900.jpg` | Laterite bank, stilt houses, walkways, canoes | scene harness |
| `scene-night-avenue-1440x900.jpg` | Night: lit windows, lamp light pools | scene harness (clock shifted) |
| `dev-avatar-recolour-check.jpg` | Debug render used to verify skin/hair/outfit recolouring on all 12 models | scene harness |

"Scene harness" = `apps/web/game/three/harness.dev.ts`, the same renderer without the server or UI.

## Acceptance check (honest)

| Criterion | Result |
|---|---|
| Genuinely 3D with facades, depth, lighting, variation | Yes — perspective camera, shadows, recoloured facades, varied heights/roofs |
| Not a tile map / cube collection | Yes for buildings, roads, water and props. The stylised characters and some Kenney trees are deliberately chunky low-poly; broadleaf trees were replaced with original faceted ones |
| Coherent detailed city | Yes — roads with kerbs/drains/markings, compounds, market, industry, waterfront, pedestrians, traffic |
| First screen more polished than before | Yes (compare `before/` with `after/play-*`) |
| Unified UI design system | Yes — tokens, one font, one icon set, consistent panels |
| Camera, movement, destinations, multiplayer | Verified (see `docs/FEATURE_STATUS.md`) |
| Desktop and mobile usable | Verified at 1440×900, 1366×768, 390×844 |

Known visual limitations: large paved areas (keke park, backlots) are still plain; the character models are
Kenney's chibi style rather than realistic proportions; there is no ambient occlusion pass beyond baked
contact shading; night is a lighting change, not real light sources.
