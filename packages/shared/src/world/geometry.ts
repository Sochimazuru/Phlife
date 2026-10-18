// Geometry helpers shared by the collision grid (server + client) and the 3D renderer, so both derive
// the same footprints, sidewalks and scattered vegetation from one world definition.
import { ASSET_DIMS } from "./assetDims.generated";
import { PREFAB_DIMS, type Facing, type Flyover, type Prop, type Rect, type Road, type WorldDef } from "./types";

export const FACING_DEG: Record<Facing, number> = { S: 0, E: 90, N: 180, W: 270 };

/** Model size in metres [x, y, z] as authored (facing south). */
export function modelDims(model: string): readonly [number, number, number] {
  const d = ASSET_DIMS[model] ?? PREFAB_DIMS[model];
  if (!d) throw new Error(`Unknown model "${model}"`);
  return d;
}

/** Axis-aligned footprint after rotating by a multiple of 90°. */
export function footprint(model: string, x: number, z: number, deg: number): Rect {
  const [w, , d] = modelDims(model);
  const quarter = ((Math.round(deg / 90) % 4) + 4) % 4;
  const [fw, fd] = quarter % 2 === 0 ? [w, d] : [d, w];
  return { x: x - fw / 2, z: z - fd / 2, w: fw, d: fd };
}

export const rectsOverlap = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.z < b.z + b.d && b.z < a.z + a.d;

/** a minus b, as up to four rectangles. */
export function subtractRect(a: Rect, b: Rect): Rect[] {
  if (!rectsOverlap(a, b)) return [a];
  const out: Rect[] = [];
  const ax2 = a.x + a.w;
  const az2 = a.z + a.d;
  const bx2 = b.x + b.w;
  const bz2 = b.z + b.d;
  if (b.z > a.z) out.push({ x: a.x, z: a.z, w: a.w, d: b.z - a.z });
  if (bz2 < az2) out.push({ x: a.x, z: bz2, w: a.w, d: az2 - bz2 });
  const z0 = Math.max(a.z, b.z);
  const z1 = Math.min(az2, bz2);
  if (b.x > a.x) out.push({ x: a.x, z: z0, w: b.x - a.x, d: z1 - z0 });
  if (bx2 < ax2) out.push({ x: bx2, z: z0, w: ax2 - bx2, d: z1 - z0 });
  return out.filter((r) => r.w > 0.01 && r.d > 0.01);
}

export function subtractAll(rects: Rect[], cutters: Rect[]): Rect[] {
  let cur = rects;
  for (const c of cutters) cur = cur.flatMap((r) => subtractRect(r, c));
  return cur;
}

/** The two raised sidewalks of a road, minus every carriageway they would cross. */
export function sidewalks(road: Road, all: readonly Road[]): Rect[] {
  const { rect: c, sidewalk: s } = road;
  const raw: Rect[] =
    road.axis === "x"
      ? [
          { x: c.x, z: c.z - s, w: c.w, d: s },
          { x: c.x, z: c.z + c.d, w: c.w, d: s },
        ]
      : [
          { x: c.x - s, z: c.z, w: s, d: c.d },
          { x: c.x + c.w, z: c.z, w: s, d: c.d },
        ];
  return subtractAll(raw, all.map((r) => r.rect));
}

/** Deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ScatteredItem extends Prop {
  scale: number;
  rot: number;
  trunk: boolean;
}

/**
 * Place scatter items on open ground only (`isOpen(x, z)`), deterministically, keeping `spacing`
 * between items of the same scatter group and away from earlier trees.
 */
export function resolveScatter(world: WorldDef, isOpen: (x: number, z: number) => boolean): ScatteredItem[] {
  const out: ScatteredItem[] = [];
  const trees: { x: number; z: number }[] = [];
  for (const s of world.scatter) {
    const rand = rng(s.seed * 7919 + 17);
    const mine: { x: number; z: number }[] = [];
    let attempts = 0;
    while (mine.length < s.count && attempts < s.count * 40) {
      attempts++;
      const x = s.rect.x + rand() * s.rect.w;
      const z = s.rect.z + rand() * s.rect.d;
      const model = s.models[Math.floor(rand() * s.models.length)]!;
      const [lo, hi] = s.scale ?? [0.85, 1.15];
      const scale = lo + rand() * (hi - lo);
      const rot = rand() * 360;
      if (!isOpen(x, z)) continue;
      if (s.trunk && !(isOpen(x - 1.2, z) && isOpen(x + 1.2, z) && isOpen(x, z - 1.2) && isOpen(x, z + 1.2))) continue;
      if (mine.some((p) => Math.hypot(p.x - x, p.z - z) < s.spacing)) continue;
      if (trees.some((p) => Math.hypot(p.x - x, p.z - z) < (s.trunk ? 3.5 : 1.2))) continue;
      mine.push({ x, z });
      if (s.trunk) trees.push({ x, z });
      out.push({ model, x, z, rot, scale, trunk: !!s.trunk });
    }
  }
  return out;
}

/** Shift a whole world definition (used to place the original New Creek district inside the larger city). */
export function translateWorld(w: import("./types").WorldDef, dx: number, dz: number): import("./types").WorldDef {
  const R = <T extends Rect>(r: T): T => ({ ...r, x: r.x + dx, z: r.z + dz });
  const P = <T extends { x: number; z: number }>(p: T): T => ({ ...p, x: p.x + dx, z: p.z + dz });
  return {
    ...w,
    spawn: P(w.spawn),
    zones: w.zones.map((z) => ({ ...z, rect: R(z.rect) })),
    roads: w.roads.map((r) => ({ ...r, rect: R(r.rect) })),
    lots: w.lots.map(P),
    walls: w.walls.map((x) => ({ ...x, rect: R(x.rect) })),
    props: w.props.map(P),
    billboards: w.billboards.map(P),
    scatter: w.scatter.map((s) => ({ ...s, rect: R(s.rect) })),
    venues: w.venues.map((v) => ({ ...v, door: P(v.door), marker: P(v.marker), rect: R(v.rect) })),
    districts: w.districts.map((d) => ({ ...d, label: P(d.label), rect: R(d.rect) })),
    flyovers: (w.flyovers ?? []).map((f) => ({ ...f, rect: R(f.rect) })),
    helipads: (w.helipads ?? []).map(P),
    airport: w.airport,
  };
}

/** Junction boxes on a road: where another road crosses it or ends at its edge (T-junction), the full
 *  width of this road is open — medians break and lane markings stop. */
/** The playable city is an island in the creeks: open water all round, then the mainland shore this far out
 *  (scenery only: no road leaves the island). */
export const COAST = { mainlandGap: 240 } as const;

/** Is (x, z) open water: off the island, or in a creek zone that no land zone covers? */
export function isWaterAt(world: Pick<WorldDef, "zones" | "width" | "depth">, x: number, z: number): boolean {
  if (x < 0 || z < 0 || x >= world.width || z >= world.depth) return true;
  const inside = (r: Rect) => x >= r.x && x < r.x + r.w && z >= r.z && z < r.z + r.d;
  return world.zones.some((zn) => zn.kind === "water" && inside(zn.rect)) && !world.zones.some((zn) => zn.kind !== "water" && zn.kind !== "plank" && inside(zn.rect));
}

/**
 * Roads stop where the land stops. A road whose end runs out over open water is shortened back to the last
 * metre of land; water crossed in the middle of a road (a bridge between two banks) is kept. One rule for the
 * whole world, so the map, the 3D city, path-finding and traffic all agree.
 */
export function trimRoadEndsToLand(world: Pick<WorldDef, "zones" | "width" | "depth">, roads: readonly Road[]): Road[] {
  return roads.map((road) => {
    const c = road.rect;
    const len = road.axis === "x" ? c.w : c.d;
    const mid = road.axis === "x" ? c.z + c.d / 2 : c.x + c.w / 2;
    const wet = (t: number) => (road.axis === "x" ? isWaterAt(world, c.x + t, mid) : isWaterAt(world, mid, c.z + t));
    let a = 0;
    while (a < len && wet(a + 0.5)) a++;
    let b = len;
    while (b > a && wet(b - 0.5)) b--;
    if (a === 0 && b === len) return road;
    const rect = road.axis === "x" ? { ...c, x: c.x + a, w: b - a } : { ...c, z: c.z + a, d: b - a };
    return { ...road, rect };
  });
}

/** Road ends that meet the shore (the next metre beyond is water): each gets a finished end barrier. */
export function shoreEnds(world: Pick<WorldDef, "roads" | "zones" | "width" | "depth">): { road: Road; end: "start" | "end" }[] {
  const out: { road: Road; end: "start" | "end" }[] = [];
  for (const road of world.roads) {
    const c = road.rect;
    const mid = road.axis === "x" ? c.z + c.d / 2 : c.x + c.w / 2;
    const at = (t: number) => (road.axis === "x" ? isWaterAt(world, c.x + t, mid) : isWaterAt(world, mid, c.z + t));
    const len = road.axis === "x" ? c.w : c.d;
    if (at(-1)) out.push({ road, end: "start" });
    if (at(len + 0.5)) out.push({ road, end: "end" });
  }
  return out;
}

/** Roads that run off an edge of the playable map (they now end at the shore; kept for checks). */
export function edgeRoads(world: Pick<WorldDef, "roads" | "width" | "depth">): { road: Road; side: "n" | "s" | "w" | "e" }[] {
  const out: { road: Road; side: "n" | "s" | "w" | "e" }[] = [];
  for (const road of world.roads) {
    const c = road.rect;
    if (road.axis === "z" && c.z <= 0) out.push({ road, side: "n" });
    if (road.axis === "z" && c.z + c.d >= world.depth) out.push({ road, side: "s" });
    if (road.axis === "x" && c.x <= 0) out.push({ road, side: "w" });
    if (road.axis === "x" && c.x + c.w >= world.width) out.push({ road, side: "e" });
  }
  return out;
}

/** Where a flyover's slip lanes cross between a carriageway and the deck, the median is paved. */
export const FLYOVER_MERGE = 14;

/** Height of a flyover's carriageway at position `s` metres along its axis from the rect start. */
export function flyoverHeight(f: Flyover, s: number): number {
  const len = f.axis === "x" ? f.rect.w : f.rect.d;
  if (s <= 0 || s >= len) return 0;
  if (s < f.ramp) return (f.height * s) / f.ramp;
  if (s > len - f.ramp) return (f.height * (len - s)) / f.ramp;
  return f.height;
}

/** Road-surface height at a point: the flyover deck/ramps inside their footprint, else ground (0). */
export function elevationAt(flyovers: readonly Flyover[] | undefined, x: number, z: number): number {
  for (const f of flyovers ?? []) {
    const r = f.rect;
    if (x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d) return flyoverHeight(f, f.axis === "x" ? x - r.x : z - r.z);
  }
  return 0;
}

/** Junction boxes plus the median openings a flyover needs (its footprint and both slip-lane merges). */
export function medianOpenings(road: Road, all: readonly Road[], flyovers: readonly Flyover[] = []): Rect[] {
  const out = junctionBoxes(road, all);
  if (!road.median) return out;
  const c = road.rect;
  for (const f of flyovers) {
    if (f.axis !== road.axis || !rectsOverlap(f.rect, c)) continue;
    out.push(road.axis === "x" ? { x: f.rect.x - FLYOVER_MERGE, z: c.z, w: f.rect.w + 2 * FLYOVER_MERGE, d: c.d } : { x: c.x, z: f.rect.z - FLYOVER_MERGE, w: c.w, d: f.rect.d + 2 * FLYOVER_MERGE });
  }
  return out;
}

export function junctionBoxes(road: Road, all: readonly Road[]): Rect[] {
  const c = road.rect;
  const out: Rect[] = [];
  for (const o of all) {
    if (o === road || o.axis === road.axis) continue;
    const e = { x: o.rect.x - 0.6, z: o.rect.z - 0.6, w: o.rect.w + 1.2, d: o.rect.d + 1.2 };
    if (!rectsOverlap(e, c)) continue;
    out.push(road.axis === "x" ? { x: o.rect.x, z: c.z, w: o.rect.w, d: c.d } : { x: c.x, z: o.rect.z, w: c.w, d: o.rect.d });
  }
  return out;
}
