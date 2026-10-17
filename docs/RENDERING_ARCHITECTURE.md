# Rendering Architecture

Decision date: 15 October 2026. Status: implemented (`apps/web/game/three/`), default for `/play`.

## Decision

**Three.js (r186), used directly as an imperative engine mounted by one React component.** React/Next.js
render all interface; the 3D world is a self-contained `WorldView` class that React talks to through a small
API (`walkToVenue`, `setControlsEnabled`, `recenter`, `zoomBy`, `rotateBy`, `bindAnchor`, `distanceTo`).

### Alternatives considered

| Option | Verdict |
|---|---|
| Keep Phaser 3 and fake depth | Rejected. Phaser is a 2D engine; "2.5D" sprites would not give real facades, lighting or a rotatable camera. |
| **Three.js + React Three Fiber (+ drei)** | Strong candidate given React 19. Rejected for now: the world is ~95 % static, data-generated geometry that we merge/instance by hand; R3F's declarative tree adds a reconciler, a second scheduling model and the risk of per-frame React work, while giving us little we use. The `WorldView` boundary keeps a later move to R3F possible. |
| Three.js direct (chosen) | Smallest dependency surface (`three` only), full control over instancing, shadow updates and the frame loop, easy to test headlessly, and it maps 1:1 onto the bridge the Phaser scene already had. |
| Babylon.js | Capable, but larger, and nothing here needs its physics/inspector. No concrete advantage for this repository. |

## Responsibilities and boundaries

```
React / Next.js (apps/web/components, app/)   HUD, dock, panels, toasts, markers & name tags (DOM)
          │  WorldBridge callbacks (onNear, onArea, onPlayers, onProgress, onFollowChange…)
          ▼
WorldView (game/three/WorldView.ts)           scene, camera rig, lights, day/night, local prediction,
          │                                   remote interpolation, picking, DOM anchors, quality tiers
          │  RealtimeClient (game/net.ts) — intents only: move {x,y}, chat
          ▼
Game server (apps/server)                     identity, economy, validation, rooms, authoritative positions
          ▲
packages/shared                               world definition, collision grid, venues, protocol, rules
```

The renderer is never an authority: it sends movement intents; the server validates them against the same
shared collision grid and replies with `correct` when it disagrees. Money, progression and permissions only
ever change through the existing HTTP API.

## World data → collision → render (one source of truth)

* `packages/shared/src/world/newCreek.ts` — the district as data (metres): roads, zones, building lots,
  compound walls with gates, props, billboards, vegetation scatter rules, venues, districts.
* `packages/shared/src/map.ts` rasterises it into a 1 m collision grid (`GRID`) plus a surface map
  (`SURFACE`) and resolves scatter deterministically (`SCATTER`). The server validates moves against `GRID`;
  the client path-finds on it (8-way A* + string pulling); the renderer paints the ground from `SURFACE` and
  places exactly the scattered trees that block movement.
* Footprints of third-party models come from `assetDims.generated.ts`, written by the asset build, so a
  building's collision box always matches its mesh.
* Coordinates: protocol positions stay in "world pixels" (32 per metre) so the server, protocol and speed
  limit did not change; `game/three/coords.ts` is the only px↔metre conversion.

## Modules (`apps/web/game/three/`)

| Module | Role |
|---|---|
| `WorldView.ts` | Lifecycle (init, resize, visibility pause, context loss, dispose), frame loop, lights/fog/day-night, local movement + network, remote interpolation, picking, anchors, quality tiers, debug hooks |
| `camera.ts` | Elevated perspective rig: follow with look-ahead, drag-pan, wheel/pinch zoom toward cursor, right-drag/twist rotate, tap detection |
| `assets.ts` | Loads kit GLBs, converts quantised attributes, recentres models on their footprint, builds recoloured kit materials |
| `palette.ts` | Swatch-atlas recolouring (PH plaster/trim/roof palettes), window-glow emissive maps |
| `ground.ts` | Painted ground texture (soft natural blends, crisp paving, baked contact shading, worn verges), land mesh, skirts, world-space detail shader |
| `roads.ts` | Asphalt, raised sidewalks, painted kerbs, median, markings, zebras, drains, bridges |
| `water.ts` | Water surface (scrolling normals + sky reflection), shallows/foam, shore walls, timber decks |
| `city.ts` | Instancer (per geometry × material × 96 m chunk), buildings, awnings, walls & gates, signs, billboards, power lines, lamp light pools, district labels |
| `prefabs.ts` | Original procedural PH props (keke, kiosk, stalls, grill, tanks, market sheds, church, hall, stilt houses, trees, plantain…) |
| `avatar.ts` | Rigged character per player: model choice, per-look recolouring, idle/walk/run/sit animation |
| `ambient.ts`, `traffic.ts` | Client-only pedestrians and vehicles (cosmetic, never sent to the server) |
| `CharacterPreview.ts` | Turntable preview for the character creator (character kit only) |
| `harness.dev.ts` | Dev-only harness (no server) used for visual checks; not imported by the app |

## Rendering pipeline

* `WebGLRenderer` (antialias, sRGB output, Neutral tone mapping), one directional "sun" with a 2048² PCF shadow
  map, a hemisphere sky light, a PMREM sky gradient for water reflections, scale-aware fog.
* Materials: Lambert everywhere except the water (Standard). Kenney kits use one swatch atlas per kit; recoloured
  copies give 8 palette variants per kit.
* **Shadows are static**: only buildings/props/trees cast; people and vehicles use blob shadows. The shadow
  frustum snaps to a grid and the shadow map re-renders only when it moves or resizes.
* DOM overlay: venue markers, name tags and chat bubbles are React elements; the renderer writes only their
  `transform`/`visibility` when the projected position changes (no React work per frame).

## Performance strategy and measurements

* Instancing per geometry/material/chunk (≈170–360 draw calls at street zoom, ≈500–720 at full overview).
* Frustum culling per chunk; ambient people outside 110 m are hidden and not animated.
* Static shadow map; no post-processing; no backdrop blur on always-on UI (re-blurring a live canvas each
  frame was the single biggest UI cost on the test GPU).
* Quality tiers: `high` (DPR ≤ 2, shadows) and `low` (0.8 render scale, no shadow map, fewer pedestrians).
  The game drops to `low` after two consecutive slow windows (< 26 fps), ignoring start-up; `?quality=` forces a tier.
* Pauses rendering when the tab is hidden; handles WebGL context loss with a reload prompt.

Measured on the development laptop's **Intel HD Graphics 615** (integrated, 2017) through headless Chrome on
Windows (Direct3D 11), 1440×900: 50–73 fps at street zoom in the scene harness, 36 fps at the full-district
overview; in the full app with UI 34–48 fps. These figures were taken while Windows throttled background
rendering (a blank page reached only 35–47 fps at the time), so they are lower bounds, not a benchmark.
No discrete-GPU or phone hardware was available to test.

## Fallbacks

* No WebGL → the previous 2D Phaser renderer (`game/legacy2d/`) is used automatically; `?renderer=2d` forces it.
  It reads the same collision grid, so movement and validation are identical. **Deprecated**: remove once the
  3D client has a canvas-free fallback (or once WebGL support can be assumed), together with the `phaser`
  dependency.
* `?render=off` simulates everything without drawing (used by automated tests on software GL).

## Migration notes

The Phaser scene's bridge API was kept, so `GameShell` changed little. Map and protocol units are unchanged,
which is why the server's movement validation needed no unit changes. The one server change found during
this work was a robustness fix: movement validation now uses a time-based budget so normal walking is not
rejected when the network bunches messages together (`apps/server/src/realtime/world.ts`, with tests).

## City expansion update (15 Oct 2026)

* **World size** 520 × 440 m (New Creek moved to z + 260). Ground texture density lowered to 4 px/m
  (2080 × 1760 canvas) to keep memory phone-friendly; the tiled detail texture supplies close-up grain.
  Land skirts extend 1.5 km so climbing aircraft never reveal the void.
* **Spaces.** `WorldView.enterSpace()` hides every outdoor group (ground, roads, water, city, airport,
  structures, traffic, people) and builds an interior from its template (`game/three/interior.ts`): textured
  floor, four walls with a door gap, Furniture Kit / procedural props, glowing activity spots, a room light.
  Walls facing the camera drop to a stub (cut-away) so rooms stay readable from any angle. Camera limits and
  zoom switch per space.
* **New prefabs** (`prefabsCivic.ts`, `prefabsInterior.ts`, shared `builder.ts`): terminal, control tower,
  hangar, senate, lecture block, hospital, police, integrity commission, mall, hotel tower, arena, radio
  station with mast, mosque with dome and minaret, nightclub, workshop, gatehouse; helipad, pool, campus gate,
  football pitch, fountain, flagpole, barrier; 46 interior props; okada, danfo, helicopter (+ spinning rotor),
  airliner, business jet.
* **Airport** (`airport3d.ts`): runway 03/21 with markings and designators, taxiway with centreline,
  connectors, apron and private stands, approach/edge lights, windsock, parked aircraft and one airliner
  looping parked → push-back → taxi → line-up → take-off → climb-out (beyond the fog) → approach → touchdown →
  roll-out → taxi-in. Headings are eased, so nothing snaps or pops near the camera. The same path functions
  play the player's own departures and arrivals.
* **Structures** (`structures.ts`): the East–West Road flyover (embankment ramps in the 8 m median, deck on
  piers over the Aba Road junction, parapets, lane marks, through traffic on the deck), bridges wherever a road
  crosses water, and a roundabout island.
* **Traffic** now drives the shared road graph in the right-hand lane (kekes, danfos, okadas, cars); riders'
  vehicles (player rides, helicopters) come from snapshots.
* **Quality tiers:** `high` (DPR ≤ 2, 2048 shadows), `medium` (DPR ≤ 1.25, 1024 shadows), `low` (80% of
  DPR 1, no shadows, fewer people/cars). `?quality=` pins a tier; otherwise high → medium → low on two slow
  60-frame windows. `?renderer=2d` and `?debug=1` unchanged (the 2D fallback has no interiors; it offers
  door services and a Leave button).
* Tree density reduced (edge woodland 520, scatter belts trimmed).

## v3 update (16 Oct 2026)

Renderer unchanged in principle: Three.js r186, same `WorldView`, `newCreek.ts` and the `?renderer=2d`,
`?quality=low`, `?debug=1` switches all still work. Additions:

* **World 760 × 440 m.** The eastern district (`packages/shared/src/world/east.ts`): Peter Odili Road (dual
  carriageway, median lamps), Woji Road, NAF Harmony (lawns, palm verges, Road 21), RivTaf Golf (villas,
  pools, clubhouse, golf greens), Reef Court (paved, high walls), Pleasure Park (Ferris wheel, fountain,
  playground). Ground canvas grows to 3040 × 1760 at 4 px/m. New procedural prefabs in `prefabsEstate.ts`.
* **Road vehicles stay on roads.** Routes are densified to 4 m and offset per segment into the right-hand
  lane; lane changes are eased, medians open only at junctions (`junctionBoxes`). `traffic.test.ts` samples
  every route and checks the vehicle centre and both sides stay on asphalt, right-hand driving, and continuity.
* **Aircraft** (`flightPaths.ts`, pure and unit-tested): the ambient airliner (≈26 m, E-Jet class, scaled
  0.72) follows a wall-clock schedule — one movement (departure or arrival) every 150 s, a full cycle every
  300 s — so it's never teleported when you look back; pose work is skipped when the camera is > 700 m away.
* **`?debug=routes`** draws road lanes (cyan), aircraft paths (amber) and the airside boundary (red).
* **Human avatars** (`humanAvatar.ts`, `avatar.ts`): the CC0 Quaternius rigged mannequin with walk/jog/sprint
  chosen by speed, idle, and procedural hair/face/accessories; `?avatars=classic` restores the Kenney minis.
* **Home-first:** a new player's first scene is their home interior; furniture previews in the Buy
  catalogue are rendered by the same engine (`thumbnails.ts`).
* **Map mode** (`enterMapMode`/`exitMapMode`): the live 3D world becomes the map — camera fits the whole
  city (pitch 72°, far 4000, fog off), avatars hidden, a "you" marker (at the door when indoors), the
  selected destination's road route previewed in amber; closing restores the previous camera.
* **Rotating billboards:** UVs swapped in one atlas from the shared ad schedule, checked once a second.
* Real-GPU measurements (Intel HD 615, 1440 × 900, `high`): estate street views 64–99 fps, 146–179k
  triangles, 54–75 draw calls; a 260 m overview of the east district 42 fps, 273k triangles, 207 draws.

## Polish pass (16 Oct 2026)

The renderer is unchanged: still Three.js r186 driven directly. No measured evidence favoured anything else.

* **Avatar facing (root cause of "running backwards"):** the Quaternius mannequin faces +z, as glTF models do. The code still applied the old Kenney-era π turn to the body and again to the procedural face and hair, so bodies ran backwards and the face sat on the back of the head. Both flips are gone (`avatar.ts`, `humanAvatar.ts`). Foot→toe direction now matches the movement direction (cos ≈ 1.0, was −0.92) east, west, north and south, before and after a 90° camera rotation. Gait selection (walk < 2.4 m/s → jog → sprint > 5.6 m/s) uses hysteresis, so a player's ~4.6 m/s pace no longer flickers between jog and sprint.
* **Airport:** a new original airliner prefab (≈28.8 m long, 20.9 m span: lathe fuselage, swept wings with dihedral, winglets, pylon-hung nacelles, gear). The apron reaches the terminal. The surface layers have a fixed height stack (apron .02 → runway .05) plus polygon offset on markings, so there is no z-fighting. There are runway shoulders, taxiway centrelines, stand lead-ins and stop bars, and the stand taxilane offset comes from the aircraft's size. One airliner stays parked at stand 1. The ambient schedule (one movement every 150 s, 300 s cycle) now runs from the **server-corrected clock**, so every client sees the same aircraft. `view.debugAirportS` pins it for tests.
* **Flyover:** `flyoverHeight`/`elevationAt`/`medianOpenings` in shared `geometry.ts`. The road graph has flyover edges whose lanes ease from the right-hand ground lane onto the deck (y follows the deck profile), and median openings keep the ramps paved. Vehicles take their height and pitch from the route. Shared tests check that the endpoints land on opened median, that deck heights match, and that through routes use the right deck lane in both directions.
* **Coast:** the city is an island. Water reaches past every edge, and a mainland ring sits `COAST.mainlandGap` (240 m) out with shore woods. Four mainland bridges (deck, walkways, parapets, girders, piers every 24 m) carry the edge roads 700 m inland, with the onshore surface just above the mainland ground.
* **Map framing:** `enterMapMode({ right, bottom })` fits the city into the area the map panel leaves free.
* **Input:** while the phone or any other panel is open (or a journey is playing), the world ignores keys (arrow keys were being `preventDefault`ed under the phone), wheel and pointer input.
