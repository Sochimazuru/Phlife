// The collision grid for New Creek Layout, rasterised deterministically from the world definition so the
// server (movement validation), the client (prediction, path-finding) and the 3D renderer always agree.
//
// Coordinates: one tile = 1 metre. Protocol positions are in "world pixels" (TILE = 32 per metre), the
// unit the realtime protocol and MOVE_SPEED have always used. The renderer converts px → metres.
import { PH_WORLD } from "./world/portHarcourt";
import { FACING_DEG, footprint, resolveScatter, sidewalks, type ScatteredItem } from "./world/geometry";
import type { Rect, VenueDef, VenueKind, WorldDef } from "./world/types";
import type { InteriorDef, InteriorItem } from "./world/interiors";

export * from "./world/types";
export * from "./world/geometry";
export * from "./world/interiors";
export { NEW_CREEK_OFFSET } from "./world/portHarcourt";

export const WORLD: WorldDef = PH_WORLD;
export const TILE = 32;
export const MAP_W = WORLD.width;
export const MAP_H = WORLD.depth;
export const WORLD_W = MAP_W * TILE;
export const WORLD_H = MAP_H * TILE;

export const T = { Grass: 0, Road: 1, Water: 2, Building: 3, Plank: 4, Sand: 5, Tree: 6, Sidewalk: 7, Paved: 8, Blocked: 9 } as const;
export type T = (typeof T)[keyof typeof T];

/** Ground surface per tile, for rendering (the collision grid only needs T). */
export const S = { Grass: 0, Soil: 1, Sand: 2, Paved: 3, Compound: 4, Plank: 5, Water: 6, Promenade: 7, Asphalt: 8, Sidewalk: 9 } as const;
export type S = (typeof S)[keyof typeof S];

/** Venue shape used across the UI; rect/door are in tiles (= metres). */
export interface Venue {
  id: VenueKind;
  name: string;
  short: string;
  category: VenueDef["category"];
  tier: VenueDef["tier"];
  interior?: string;
  description: string;
  realness: VenueDef["realness"];
  emoji: string;
  icon: string;
  color: string;
  district: string;
  rect: Rect;
  door: { x: number; y: number };
  marker: { x: number; y: number; z: number };
}

const toVenue = (v: VenueDef): Venue => ({
  id: v.id,
  name: v.name,
  short: v.short,
  category: v.category,
  tier: v.tier,
  interior: v.interior,
  description: v.description,
  realness: v.realness,
  emoji: v.emoji,
  icon: v.icon,
  color: v.color,
  district: v.district,
  rect: v.rect,
  door: { x: v.door.x, y: v.door.z },
  marker: v.marker,
});

export const VENUES: readonly Venue[] = WORLD.venues.map(toVenue);
export const SPAWN = { x: (WORLD.spawn.x + 0.5) * TILE, y: (WORLD.spawn.z + 0.5) * TILE };
export const INTERACT_RADIUS = 3 * TILE;

export const isWalkableTile = (t: T): boolean =>
  t === T.Grass || t === T.Road || t === T.Sand || t === T.Plank || t === T.Sidewalk || t === T.Paved;

interface Built {
  grid: Uint8Array;
  surface: Uint8Array;
  scatter: ScatteredItem[];
}

function build(world: WorldDef): Built {
  const W = world.width;
  const H = world.depth;
  const grid = new Uint8Array(W * H); // all grass
  const surface = new Uint8Array(W * H);
  const inside = (x: number, z: number) => x >= 0 && z >= 0 && x < W && z < H;
  /** Cells whose centres lie inside the rect. */
  const cells = (r: Rect, fn: (x: number, z: number) => void) => {
    for (let z = Math.max(0, Math.round(r.z)); z < Math.min(H, Math.round(r.z + r.d)); z++)
      for (let x = Math.max(0, Math.round(r.x)); x < Math.min(W, Math.round(r.x + r.w)); x++) fn(x, z);
  };
  const paint = (r: Rect, t: T, s: S) =>
    cells(r, (x, z) => {
      grid[z * W + x] = t;
      surface[z * W + x] = s;
    });
  const block = (r: Rect, t: T = T.Blocked) => cells(r, (x, z) => (grid[z * W + x] = t));
  /** Every cell the rect overlaps by more than `slack` metres (solid things: you can't stand inside them). */
  const blockCovered = (r: Rect, t: T, slack = 0.15) => {
    for (let z = Math.max(0, Math.floor(r.z + slack)); z < Math.min(H, Math.ceil(r.z + r.d - slack)); z++)
      for (let x = Math.max(0, Math.floor(r.x + slack)); x < Math.min(W, Math.ceil(r.x + r.w - slack)); x++) grid[z * W + x] = t;
  };

  const ZONE: Record<string, [T, S]> = {
    grass: [T.Grass, S.Grass],
    soil: [T.Grass, S.Soil],
    sand: [T.Sand, S.Sand],
    paved: [T.Paved, S.Paved],
    compound: [T.Paved, S.Compound],
    promenade: [T.Paved, S.Promenade],
  };
  // Water first, land zones over it, roads over everything, then planks (bridges, jetty).
  for (const z of world.zones) if (z.kind === "water") paint(z.rect, T.Water, S.Water);
  for (const z of world.zones) if (z.kind !== "water" && z.kind !== "plank") paint(z.rect, ...ZONE[z.kind]!);
  for (const road of world.roads) for (const s of sidewalks(road, world.roads)) paint(s, T.Sidewalk, S.Sidewalk);
  for (const road of world.roads) paint(road.rect, T.Road, S.Asphalt);
  for (const z of world.zones) if (z.kind === "plank") paint(z.rect, T.Plank, S.Plank);

  // Buildings block every cell they cover (beyond a 15 cm slack), so the body can't sink into a facade. They
  // used to block only cells whose centres lay inside a footprint shrunk by 20 cm, which left up to 0.6 m of
  // the building walkable (and narrow shops up to a third). Door tiles are opened again below.
  for (const lot of world.lots) {
    const f = footprint(lot.model, lot.x, lot.z, FACING_DEG[lot.facing]);
    if (lot.model === "pf.shed") {
      // Market sheds are open-sided: only the posts block.
      const posts: [number, number][] = [];
      for (const fx of [0.6, f.w / 2, f.w - 0.6]) for (const fz of [0.6, f.d - 0.6]) posts.push([f.x + fx, f.z + fz]);
      for (const [px, pz] of posts) block({ x: px - 0.5, z: pz - 0.5, w: 1, d: 1 });
      continue;
    }
    blockCovered(f, T.Building);
  }

  // Compound walls with gate openings.
  for (const wall of world.walls) {
    const { x, z, w, d } = wall.rect;
    const sides: Record<string, Rect> = {
      N: { x, z, w, d: 1 },
      S: { x, z: z + d - 1, w, d: 1 },
      W: { x, z, w: 1, d },
      E: { x: x + w - 1, z, w: 1, d },
    };
    for (const [side, rect] of Object.entries(sides)) {
      const gate = wall.gates.find((g) => g.side === side);
      if (!gate) {
        block(rect);
      } else if (side === "N" || side === "S") {
        block({ ...rect, w: gate.at });
        block({ ...rect, x: x + gate.at + gate.width, w: w - gate.at - gate.width });
      } else {
        block({ ...rect, d: gate.at });
        block({ ...rect, z: z + gate.at + gate.width, d: d - gate.at - gate.width });
      }
    }
  }

  // The airfield is fenced: only the terminal side is walkable.
  if (world.airport) block(world.airport.airside);
  // Flyover ramps rise out of the carriageway; the deck over the junction leaves the ground road open.
  for (const f of world.flyovers ?? []) {
    const { x, z, w, d } = f.rect;
    if (f.axis === "x") {
      block({ x, z, w: f.ramp, d });
      block({ x: x + w - f.ramp, z, w: f.ramp, d });
    } else {
      block({ x, z, w, d: f.ramp });
      block({ x, z: z + d - f.ramp, w, d: f.ramp });
    }
  }

  // Props: either a radius (lamp posts, tanks) or their whole footprint (vehicles, kiosks, containers).
  for (const p of world.props) {
    if (p.solid) {
      const f = footprint(p.model, p.x, p.z, p.rot ?? 0);
      block({ x: f.x + 0.15, z: f.z + 0.15, w: f.w - 0.3, d: f.d - 0.3 });
    } else if (p.block) {
      const rad = p.block;
      for (let z = Math.floor(p.z - rad); z <= Math.ceil(p.z + rad); z++)
        for (let x = Math.floor(p.x - rad); x <= Math.ceil(p.x + rad); x++)
          if (inside(x, z) && Math.hypot(x + 0.5 - p.x, z + 0.5 - p.z) <= rad && grid[z * W + x] !== T.Water) grid[z * W + x] = T.Blocked;
    }
  }
  // Billboard posts.
  for (const b of world.billboards) {
    const half = (b.w ?? 8) / 2 - 0.6;
    const rad = (b.rot * Math.PI) / 180;
    for (const s of [-half, half]) {
      const x = Math.floor(b.x + Math.cos(rad) * s);
      const z = Math.floor(b.z - Math.sin(rad) * s);
      if (inside(x, z)) grid[z * W + x] = T.Blocked;
    }
  }

  // Vegetation on open ground (never in front of a venue door). Trees block their trunk cell.
  const isOpen = (x: number, z: number) => {
    const tx = Math.floor(x);
    const tz = Math.floor(z);
    if (!inside(tx, tz)) return false;
    for (const v of world.venues) if (Math.hypot(v.door.x + 0.5 - x, v.door.z + 0.5 - z) < 3) return false;
    const t = grid[tz * W + tx];
    const s = surface[tz * W + tx];
    return t === T.Grass || t === T.Sand || (t === T.Paved && s === S.Compound);
  };
  const scatter = resolveScatter(world, isOpen);
  for (const item of scatter) if (item.trunk) grid[Math.floor(item.z) * W + Math.floor(item.x)] = T.Tree;

  // Every door tile is walkable.
  for (const v of world.venues) {
    const i = v.door.z * W + v.door.x;
    if (!isWalkableTile(grid[i] as T)) grid[i] = T.Paved;
  }
  return { grid, surface, scatter };
}

const BUILT = build(WORLD);
export const GRID: Uint8Array = BUILT.grid;
export const SURFACE: Uint8Array = BUILT.surface;
export const SCATTER: readonly ScatteredItem[] = BUILT.scatter;

export const tileAt = (tx: number, ty: number): T =>
  tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H ? T.Water : (GRID[ty * MAP_W + tx] as T);

/** Is the world-pixel position standable? Checks the point plus a small body radius. */
export function isWalkable(x: number, y: number, radius = 8): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  for (const [dx, dy] of [[0, 0], [-radius, 0], [radius, 0], [0, -radius], [0, radius]] as const) {
    if (!isWalkableTile(tileAt(Math.floor((x + dx) / TILE), Math.floor((y + dy) / TILE)))) return false;
  }
  return true;
}

export const doorPx = (v: Venue) => ({ x: (v.door.x + 0.5) * TILE, y: (v.door.y + 0.5) * TILE });

export function venueNear(x: number, y: number): Venue | null {
  for (const v of VENUES) {
    const d = doorPx(v);
    if (Math.hypot(d.x - x, d.y - y) <= INTERACT_RADIUS) return v;
  }
  return null;
}

/** Venue whose footprint contains the world-pixel point (for "tap a building"). */
export function venueAt(x: number, y: number): Venue | null {
  const mx = x / TILE;
  const mz = y / TILE;
  return VENUES.find((v) => mx >= v.rect.x && mx < v.rect.x + v.rect.w && mz >= v.rect.z && mz < v.rect.z + v.rect.d) ?? null;
}

// ---------------------------------------------------------------- navigation grids (city + interiors)

/** A walkability grid for one space. Cells hold T values; 1 cell = 1 m = TILE px. */
export interface NavGrid {
  w: number;
  h: number;
  cells: Uint8Array;
}

export const CITY_NAV: NavGrid = { w: MAP_W, h: MAP_H, cells: GRID };

export const navTile = (nav: NavGrid, tx: number, ty: number): T =>
  tx < 0 || ty < 0 || tx >= nav.w || ty >= nav.h ? T.Water : (nav.cells[ty * nav.w + tx] as T);

export function navWalkable(nav: NavGrid, x: number, y: number, radius = 8): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  for (const [dx, dy] of [[0, 0], [-radius, 0], [radius, 0], [0, -radius], [0, radius]] as const) {
    if (!isWalkableTile(navTile(nav, Math.floor((x + dx) / TILE), Math.floor((y + dy) / TILE)))) return false;
  }
  return true;
}

const interiorCache = new Map<string, NavGrid>();

/** Collision grid for an interior: perimeter walls (door gap in the south wall), furniture, spots kept clear. */
export function interiorNav(def: InteriorDef, extra: readonly InteriorItem[] = []): NavGrid {
  if (!extra.length && interiorCache.has(def.id)) return interiorCache.get(def.id)!;
  const { w, d: h } = def;
  const cells = new Uint8Array(w * h).fill(T.Paved);
  const set = (x: number, z: number, t: T) => {
    if (x >= 0 && z >= 0 && x < w && z < h) cells[z * w + x] = t;
  };
  for (let x = 0; x < w; x++) {
    set(x, 0, T.Building);
    set(x, h - 1, T.Building);
  }
  for (let z = 0; z < h; z++) {
    set(0, z, T.Building);
    set(w - 1, z, T.Building);
  }
  set(def.doorX, h - 1, T.Paved);
  for (const item of [...def.items, ...extra]) {
    if (item.block === false) continue;
    let f: Rect;
    try {
      f = footprint(item.model, item.x, item.z, item.rot ?? 0);
    } catch {
      continue; // unknown model dims: decorative only
    }
    for (let z = Math.max(0, Math.round(f.z + 0.1)); z < Math.min(h, Math.round(f.z + f.d - 0.1)); z++)
      for (let x = Math.max(0, Math.round(f.x + 0.1)); x < Math.min(w, Math.round(f.x + f.w - 0.1)); x++) set(x, z, T.Blocked);
  }
  // Activity spots and the walk in from the door stay clear.
  for (const s of def.spots) set(Math.floor(s.x), Math.floor(s.z), T.Paved);
  for (let z = h - 3; z < h; z++) set(def.doorX, z, T.Paved);
  const nav = { w, h, cells };
  if (!extra.length) interiorCache.set(def.id, nav);
  return nav;
}

/** Max movement speed in px/s (5 m/s) — shared so prediction and validation agree. */
export const MOVE_SPEED = 160;

// ---- How you use a place: go inside, use it in the open, or (not yet) at all. -------------------------
// Every marker states this plainly so a pin never implies a room that doesn't exist.
const OPEN_AIR: Partial<Record<VenueKind, string>> = {
  mileone: "Open-air market · buy at the stalls",
  abonnema: "Open-air wharf · boat rides not built yet",
  isaacboro: "Open-air park",
  govhouse: "Exterior only · no public entry",
  golfclub: "Clubhouse counter and course",
  obiwali: "Exterior · talks at the entrance",
  stadium: "Tickets at the gate · watch from the stands",
  waterlines: "Motor park · rides leave from here",
  refinery: "Restricted site · viewpoint at the gate only",
  onne: "Port gateway · watch from the gate",
  okrika: "Open-air pier · boats not built yet",
  market: "Open-air market · buy at the stalls",
  keke: "Keke park · rides leave from here",
  heliport: "Helipad · flights leave from here",
  park: "Open-air park",
  pleasure: "Open-air park and rides",
  estate: "Sales office at the estate gate",
  naf: "Sales office at the estate gate",
  rivtaf: "Sales office at the estate gate",
  reef: "Sales office at the estate gate",
};
/** Places whose building exists but whose inside isn't built yet (none at the moment). */
export const UNDER_CONSTRUCTION: ReadonlySet<VenueKind> = new Set<VenueKind>([]);

export function venueAccess(v: Pick<Venue, "id" | "interior">): { kind: "inside" | "outdoor" | "construction"; label: string } {
  if (UNDER_CONSTRUCTION.has(v.id)) return { kind: "construction", label: "Under construction · not open yet" };
  if (v.interior || v.id === "home") return { kind: "inside", label: "You can go inside" };
  return { kind: "outdoor", label: OPEN_AIR[v.id] ?? "Services at the entrance" };
}
