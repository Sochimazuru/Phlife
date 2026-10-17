# Asset Catalog

Every visible asset in the 3D world is either **CC0 (public domain) by Kenney** or **original to PHLife**
(procedurally built in code or painted on canvas at load time). No other third-party models, textures, fonts
or images are used in the world. Fonts and icons used by the interface are listed at the end.

## Third-party packs (all CC0 1.0, by Kenney — www.kenney.nl)

Credit is not required by the licence; we credit Kenney here and in the README anyway.

| Pack (version) | Runtime kit | What we use | Source URL (pinned + SHA-256 in `scripts/assets/sources.json`) |
|---|---|---|---|
| City Kit Commercial (2.1) | `commercial.glb` | 14 buildings, 2 towers, awnings/overhangs, parasols | kenney.nl/assets/city-kit-commercial |
| City Kit Suburban (2.0) | `suburban.glb` | 21 houses, planter, stone paths | kenney.nl/assets/city-kit-suburban |
| City Kit Industrial (2.0) | `industrial.glb` | 15 industrial buildings, chimneys, tanks, water tower, solar group, shipping containers | kenney.nl/assets/city-kit-industrial |
| City Kit Roads | `street.glb` | Street lamps, electricity poles, traffic light, signs, dumpster, cones, barriers | kenney.nl/assets/city-kit-roads |
| Car Kit | `vehicles.glb` | 10 cars/vans/trucks, box, cone | kenney.nl/assets/car-kit |
| Nature Kit (2.1) | `nature.glb` | Palms, a broadleaf tree, bushes, grass tufts, flowers, bamboo, maize, lilies, canoe, rocks | kenney.nl/assets/nature-kit |
| Mini Characters (1.0) | `characters.glb` | 12 rigged characters + 7 animations (idle, walk, sprint, sit, interact, emote, pick-up) | kenney.nl/assets/mini-characters |

### Modifications we make

* **Scale** to metres (city kits ×7.5 so a road tile is 7.5 m and a storey ≈ 3.2 m; other models scaled to a
  target height — see `scripts/assets/catalog.mjs`).
* **Merge** each kit into one GLB with the texture embedded once; **quantise** vertex data (KHR_mesh_quantization).
* **Recolour** the shared swatch atlas at runtime: 8 PH palettes of wall plaster, trim and roofing-sheet colours
  per kit (`game/three/palette.ts`), nature-kit colours re-tuned to tropical greens, and per-player skin, hair,
  top and bottom colours on characters (`game/three/avatar.ts`).
* Characters: animations kept once and shared by all 12 models; the police-uniform model is not offered to players.

## Original assets (PHLife)

| Asset | Where | Notes |
|---|---|---|
| Keke (tricycle), container kiosk, umbrella stall, bole grill, overhead water tank, open market shed, church, community hall, stilt house, bench, keke shelter, market arch, plastic table set, bus stop, generator, quayside railing, planter | `game/three/prefabs.ts` | Procedural, vertex-coloured, instanced |
| Broad shade tree, flame tree (*Delonix regia*), plantain, croton shrub | `game/three/prefabs.ts` | Low-poly faceted vegetation |
| Compound walls with steel gates, sign boards, billboards, power lines, lamp light pools | `game/three/city.ts` | Procedural |
| Asphalt, pavers, painted kerbs, concrete, planks, roofing sheet, ground detail, water normals, blob shadow | `game/three/textures.ts` | Canvas-painted at load, tileable |
| District ground painting (grass/laterite/sand/paving, contact shading, worn verges), water shallows | `game/three/ground.ts`, `water.ts` | Painted from the shared surface grid |
| Shop signs, billboard adverts, district labels | `game/three/city.ts` | Text on canvas; **all names and adverts are fictional** |

## Interface assets

| Asset | Licence |
|---|---|
| Plus Jakarta Sans (variable) via `@fontsource-variable/plus-jakarta-sans` | SIL Open Font License 1.1 (self-hosted, no external requests) |
| Icons via `lucide-react` | ISC |

## Conventions

* **Units**: metres; models face **+z** (south) when unrotated; origin at the footprint centre on the ground.
* **Ids**: `<kit prefix>.<model>` — `com.`, `sub.`, `ind.`, `st.`, `veh.`, `nat.`, `chr.`; prefabs use `pf.`.
* **Budgets**: buildings ≤ ~5k triangles; props ≤ ~3k; one 512² swatch atlas per kit; canvas textures ≤ 512²
  except the district ground (1920×1408) and sign/advert atlases (2048 wide).
* **Loading**: all kits load in parallel at start (≈5.6 MB raw, ≈1.2 MB gzip as served by Next.js);
  the creator screen loads only `characters.glb`.

## Adding or changing assets

1. Add the pack to `scripts/assets/sources.json` (URL, version, SHA-256, licence) — only packs with a clear,
   permissive licence (CC0/CC-BY with attribution recorded here).
2. `node scripts/assets/fetch.mjs` downloads and verifies packs into `.asset-cache/` (gitignored).
3. List the models and their scale in `scripts/assets/catalog.mjs`.
4. `node scripts/assets/build.mjs` rewrites `apps/web/public/assets/models/*.glb`, `public/assets/manifest.json`
   and `packages/shared/src/world/assetDims.generated.ts` (footprints for collision).
   `--analyze` prints swatch-cell usage per model, used to find wall/roof/skin cells for recolouring.
5. Place the model in `packages/shared/src/world/newCreek.ts`; the collision grid updates automatically.
6. Record the asset in this file.

The game never fetches assets from third-party URLs at runtime; only the build scripts do.

## Added in the city expansion (15 Oct 2026)

| Kit | Source | Licence | Use |
|---|---|---|---|
| Kenney **Furniture Kit** 2.0 (`fur.*`, 45 models, 338 KB GLB) | kenney.nl/assets/furniture-kit (sha256 `e67652d0…46b0`, recorded in `scripts/assets/sources.json`) | CC0 1.0 | Home and venue interiors, player furniture. Models are rescaled per item to real-world sizes in `scripts/assets/catalog.mjs` because the kit isn't uniformly scaled |
| Vehicles kit additions: `veh.police`, `veh.ambulance` | Kenney Car Kit (already vendored) | CC0 1.0 | Civic dressing |

Original procedural models (no external assets): see `apps/web/game/three/prefabsCivic.ts` (buildings,
site props, okada, danfo, helicopter, airliner, business jet) and `prefabsInterior.ts` (interior fittings
and creator gear). The airline livery ("Garden Air") and all signage are fictional.

## Added in v3 (16 Oct 2026)

| Asset | Source | Licence | Use |
|---|---|---|---|
| **Quaternius — Universal Base Characters (Standard)**: male and female base bodies (modelled faces, eyes, hands and feet; 65-bone Unreal-style rig), hairstyles (buzzed, simple parted, long, buns), beard and eyebrows → `people-male.glb` 671 KB, `people-female.glb` 425 KB, `people-hair.glb` 588 KB (textures resized 2048 → 1024 WebP, unused UV/colour sets and roughness maps dropped) | https://quaternius.itch.io/universal-base-characters (free "Standard" download, `Universal Base Characters[Standard].zip`, sha256 `fdbf1804…455f40`, checked by `scripts/assets/build-people.mjs`; fetched by hand into `.asset-cache/ubc/`) | CC0 1.0 (stated on the itch.io page) | Default player and NPC bodies (`game/three/people.ts`). PHLife builds on them at runtime: body builds (bone proportions), garment meshes grown from the body (tees, polos, shirts, singlets, long sleeves, shorts, sport shorts, trousers, jeans, joggers, trainers), Afro-textured styles (afro, curls, twists, locs, cornrows) grown from the fitted scalp, and accessories (glasses, sunglasses, cap, studs, hoops, chain, watch). Wardrobe thumbnails in `public/assets/wardrobe/` are renders of these. |
| **Quaternius — Universal Animation Library (Standard), Unreal Engine variant**: the same clips on the same 65-bone rig as the base characters; 11 clips kept (idle, walk, jog, sprint, dance, sitting, talking, interact, pick-up, driving, formal walk), finger and root channels dropped, pelvis height stored per metre of leg → embedded in `people-male.glb` | https://opengameart.org/sites/default/files/universal_animation_librarystandard.zip (sha256 `18ff1a72…a3ac2`, pinned in `scripts/assets/sources.json`); bundled `License.txt` states CC0 1.0 | CC0 1.0 | Animation for every person. The Godot mannequin from the same pack (`humans.glb`) is no longer shipped. `?avatars=classic` switches to the Kenney mini characters. |
| Furniture catalogue additions: kettle, router, wall AC unit, standing fan | Original procedural (`game/three/prefabsInterior.ts`) | — | Home appliances |
| Two-storey duplex (6 styles), estate clubhouse with pool deck, children's playground, golf green with flag and bunker, Ferris wheel, small restaurant/lounge (3 looks) | Original procedural (`game/three/prefabsEstate.ts`) | — | NAF Harmony, RivTaf Golf and Reef Court estates; Pleasure Park; Woji Road eateries |
| Advert creatives (11 campaigns + fallback) | Original, drawn on canvas from `packages/shared/src/ads.ts` | — | Billboards (rotating) and the phone sponsor strip. All advertisers are fictional except PHLife's own and public-service messages |
| Cityboy runner graphics | Original, drawn on a 2D canvas (`components/city/Cityboy.tsx`) | — | Phone game |

Model total after the v3 build: ≈5.7 MB raw (`characters.glb` trimmed from 1.4 MB to 558 KB by dropping
unused animation data).

## Polish pass (16 Oct 2026)

| Asset | Source | Licence | Use |
|---|---|---|---|
| Airliner `pf.airliner` (3 liveries) rebuilt: lathe fuselage and nacelles, swept tapered wings, winglets, tailplane, fin, gear, window band | Original procedural (`game/three/prefabsCivic.ts`) | — | Ambient, parked and player-flight aircraft |
| Mainland bridges, shore woods, mainland ground ring | Original procedural (`structures.ts`, `ground.ts`, `city.ts`) | — | Coastline around the island city |
| Runway shoulders, taxiway/stand markings, stop bars | Original procedural (`airport3d.ts`) | — | Airport |
| Cityboy runner world (skyline, buildings, palms, flyover, danfo, barriers, coins, effects) | Original, drawn on canvas | — | Phone game |

No third-party models or images were added. The design skills installed under `.claude/skills/` (emilkowalski/skills: apple-design, emil-design-eng, mobile-native, animation-performance, animate, review-animations) are guidance text for development only. They ship no assets and are not bundled into the app.

## Audio (17 Oct 2026)

| Asset | Source | Licence | Use |
|---|---|---|---|
| `audio/music/phlife-background.mp3` (115 s) | Supplied by the project owner, copied unchanged from `maksymmalko-game-game-music-581017.mp3`. The name matches Pixabay track 581017 by "maksymmalko". | Owner to confirm and keep the source page (Pixabay Content License if it's from Pixabay) | Background music, low volume, crossfaded loop |
| `audio/sfx/**` (19 effects) and `audio/ambient/**` (6 loops) | Original: synthesised by `scripts/audio/generate-sfx.mjs` (no samples) | Original work of this project | Interface, gameplay, notification, footstep and ambience sounds (see `docs/AUDIO.md`) |


## Welcome page imagery

Every picture on the welcome page (`public/assets/welcome/`) is PHLife's own: renders and one 9-second
clip captured from the game's renderer (dev harness, `?offset` sets the hour). No external photographs
are used, and captions say "in-game render". Fonts: Plus Jakarta Sans and Libre Franklin (SIL Open Font
Licence 1.1), self-hosted through `@fontsource-variable`.
