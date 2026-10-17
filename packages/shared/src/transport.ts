// Ground transport: a road graph derived from the shared road rectangles, right-hand-lane routing, and
// server-authoritative fares. Distances are shown in "city km": the playable city is compressed roughly
// 1:10, so 100 m of in-game road counts as 1 km for fares and labels.
import { FLYOVER_MERGE, flyoverHeight } from "./world/geometry";
import type { Flyover, Rect, Road, WorldDef } from "./world/types";

export const CITY_SCALE = 10;

export const RIDE_MODES = [
  { id: "keke", name: "Keke", blurb: "Cheap, quick, open-air.", base: 200, perKm: 150, speed: 10, seats: 3, airportOnly: false },
  { id: "okada", name: "Okada", blurb: "Motorcycle taxi: fastest through traffic. Helmet on.", base: 150, perKm: 120, speed: 12, seats: 1, airportOnly: false },
  { id: "bus", name: "Bus (danfo)", blurb: "Shared bus along the main roads.", base: 150, perKm: 50, speed: 8, seats: 14, airportOnly: false },
  { id: "taxi", name: "Taxi", blurb: "A private car, air-conditioned.", base: 600, perKm: 300, speed: 14, seats: 4, airportOnly: false },
  { id: "premium", name: "Premium car", blurb: "Executive car service.", base: 2_000, perKm: 600, speed: 15, seats: 4, airportOnly: false },
  { id: "transfer", name: "Airport transfer", blurb: "Fixed-price car to or from the airport.", base: 3_500, perKm: 150, speed: 15, seats: 4, airportOnly: true },
] as const;
export type RideModeId = (typeof RIDE_MODES)[number]["id"];
export const RIDE_MODE_IDS = RIDE_MODES.map((m) => m.id) as unknown as readonly [RideModeId, ...RideModeId[]];

export interface Pt {
  x: number;
  z: number;
  /** Road-surface height (m); only set on raised stretches such as the flyover deck. Absent = ground. */
  y?: number;
}

interface Segment {
  a: Pt;
  b: Pt;
  road: Road;
}

export interface RoadGraph {
  nodes: Pt[];
  adj: Map<number, { to: number; len: number }[]>;
  segments: Segment[];
  /** Flyovers as graph edges between two nodes on their host road (`a` before the deck, `b` after it). */
  flyovers: { a: number; b: number; flyover: Flyover; host: Road }[];
}

const key = (p: Pt) => `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`;
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.z - b.z);

function centreline(r: Road): { a: Pt; b: Pt } {
  const c = r.rect;
  return r.axis === "x" ? { a: { x: c.x, z: c.z + c.d / 2 }, b: { x: c.x + c.w, z: c.z + c.d / 2 } } : { a: { x: c.x + c.w / 2, z: c.z }, b: { x: c.x + c.w / 2, z: c.z + c.d } };
}

const half = (r: Road) => (r.axis === "x" ? r.rect.d : r.rect.w) / 2;
const within = (v: number, a: number, b: number, tol: number) => v >= Math.min(a, b) - tol && v <= Math.max(a, b) + tol;

export function buildRoadGraph(world: WorldDef): RoadGraph {
  const roads = world.roads;
  // Points along each road (as parameter along its axis), starting with its ends.
  const stops = new Map<Road, Pt[]>();
  for (const r of roads) {
    const { a, b } = centreline(r);
    stops.set(r, [a, b]);
  }
  for (let i = 0; i < roads.length; i++)
    for (let j = i + 1; j < roads.length; j++) {
      const r1 = roads[i]!;
      const r2 = roads[j]!;
      const c1 = centreline(r1);
      const c2 = centreline(r2);
      if (r1.axis !== r2.axis) {
        const h = r1.axis === "x" ? r1 : r2;
        const v = r1.axis === "x" ? r2 : r1;
        const ch = centreline(h);
        const cv = centreline(v);
        const p = { x: cv.a.x, z: ch.a.z };
        if (within(p.x, ch.a.x, ch.b.x, half(v) + 1) && within(p.z, cv.a.z, cv.b.z, half(h) + 1.5)) {
          stops.get(h)!.push(p);
          stops.get(v)!.push(p);
        }
      } else {
        // Colinear roads that continue each other: join their touching ends.
        const sameLine = r1.axis === "x" ? Math.abs(c1.a.z - c2.a.z) < 0.6 : Math.abs(c1.a.x - c2.a.x) < 0.6;
        if (!sameLine) continue;
        for (const e1 of [c1.a, c1.b])
          for (const e2 of [c2.a, c2.b])
            if (dist(e1, e2) < 2) {
              const m = { x: (e1.x + e2.x) / 2, z: (e1.z + e2.z) / 2 };
              stops.get(r1)!.push(m);
              stops.get(r2)!.push(m);
            }
      }
    }
  // A flyover joins its host road at two nodes, FLYOVER_MERGE metres beyond each end of the deck, where the
  // slip lanes leave and rejoin the carriageway (clear of the junctions it bridges).
  const flyEnds: { f: Flyover; host: Road; a: Pt; b: Pt }[] = [];
  for (const f of world.flyovers ?? []) {
    const host = roads.find((r) => r.axis === f.axis && r.median && rectsOverlapLoose(r.rect, f.rect));
    if (!host) continue;
    const { a: ca } = centreline(host);
    const a = f.axis === "x" ? { x: f.rect.x - FLYOVER_MERGE, z: ca.z } : { x: ca.x, z: f.rect.z - FLYOVER_MERGE };
    const b = f.axis === "x" ? { x: f.rect.x + f.rect.w + FLYOVER_MERGE, z: ca.z } : { x: ca.x, z: f.rect.z + f.rect.d + FLYOVER_MERGE };
    stops.get(host)!.push(a, b);
    flyEnds.push({ f, host, a, b });
  }
  const nodes: Pt[] = [];
  const index = new Map<string, number>();
  const nodeOf = (p: Pt) => {
    const k = key(p);
    let i = index.get(k);
    if (i === undefined) {
      i = nodes.length;
      nodes.push(p);
      index.set(k, i);
    }
    return i;
  };
  const adj = new Map<number, { to: number; len: number }[]>();
  const link = (i: number, j: number) => {
    if (i === j) return;
    const len = dist(nodes[i]!, nodes[j]!);
    (adj.get(i) ?? adj.set(i, []).get(i)!).push({ to: j, len });
    (adj.get(j) ?? adj.set(j, []).get(j)!).push({ to: i, len });
  };
  const segments: Segment[] = [];
  for (const r of roads) {
    const pts = stops.get(r)!;
    const along = (p: Pt) => (r.axis === "x" ? p.x : p.z);
    pts.sort((p, q) => along(p) - along(q));
    for (let k = 0; k + 1 < pts.length; k++) {
      const a = pts[k]!;
      const b = pts[k + 1]!;
      if (dist(a, b) < 0.5) {
        nodeOf(a);
        continue;
      }
      link(nodeOf(a), nodeOf(b));
      segments.push({ a, b, road: r });
    }
  }
  // Merge nodes that ended up within a metre of each other (junction rounding).
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) if (dist(nodes[i]!, nodes[j]!) < 1.2) link(i, j);
  // The deck is a direct edge between its two nodes, a touch shorter than the ground road (no junctions to
  // wait at), so through trips take it and turning trips stay below.
  const flyovers: RoadGraph["flyovers"] = [];
  for (const e of flyEnds) {
    const a = nodeOf(e.a);
    const b = nodeOf(e.b);
    const len = dist(e.a, e.b) * 0.97;
    (adj.get(a) ?? adj.set(a, []).get(a)!).push({ to: b, len });
    (adj.get(b) ?? adj.set(b, []).get(b)!).push({ to: a, len });
    flyovers.push({ a, b, flyover: e.f, host: e.host });
  }
  return { nodes, adj, segments, flyovers };
}

const rectsOverlapLoose = (p: Rect, q: Rect) => p.x <= q.x + q.w && q.x <= p.x + p.w && p.z <= q.z + q.d && q.z <= p.z + p.d;

/**
 * The lane a vehicle follows over a flyover, from node `a` to node `b` (or back): leave the host road's
 * right-hand lane, ease across the paved median to the deck's own lane, climb, cross, descend, and ease back
 * out into the right-hand lane. Heights come from `elevationAt` (the same function the renderer uses).
 */
export function flyoverLane(fe: RoadGraph["flyovers"][number], forward: boolean): Pt[] {
  const f = fe.flyover;
  const host = fe.host;
  const c = centreline(host).a;
  const ground = laneFor(host); // right-hand lane distance from the centreline
  const deckLane = (f.axis === "x" ? f.rect.d : f.rect.w) / 4; // middle of each half of the deck
  const start = f.axis === "x" ? f.rect.x : f.rect.z;
  const end = start + (f.axis === "x" ? f.rect.w : f.rect.d);
  // Travelling +axis, the right-hand side is +z for an x-axis road ("right of travel in x-east / z-south").
  const side = f.axis === "x" ? (forward ? 1 : -1) : forward ? -1 : 1;
  const across = (off: number): number => (f.axis === "x" ? c.z : c.x) + side * off;
  const pt = (along: number, off: number): Pt => {
    const y = flyoverHeight(f, along - start);
    const q: Pt = f.axis === "x" ? { x: along, z: across(off) } : { x: across(off), z: along };
    if (y > 0) q.y = y;
    return q;
  };
  const out: Pt[] = [];
  const a0 = start - FLYOVER_MERGE;
  const b0 = end + FLYOVER_MERGE;
  // Slip in: smoothstep across the merge so the vehicle turns gently rather than kinking.
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let i = 0; i <= 7; i++) out.push(pt(a0 + (FLYOVER_MERGE * i) / 7, ground + (deckLane - ground) * ease(i / 7)));
  for (let s = start + 2; s < end; s += 2) out.push(pt(s, deckLane));
  for (let i = 0; i <= 7; i++) out.push(pt(end + (FLYOVER_MERGE * i) / 7, deckLane + (ground - deckLane) * ease(i / 7)));
  void b0;
  return forward ? out : out.reverse();
}

/** Nearest point on any road centreline. */
export function snapToRoad(g: RoadGraph, p: Pt): { point: Pt; seg: Segment; t: number; distance: number } {
  let best: { point: Pt; seg: Segment; t: number; distance: number } | null = null;
  for (const seg of g.segments) {
    const dx = seg.b.x - seg.a.x;
    const dz = seg.b.z - seg.a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 ? Math.max(0, Math.min(1, ((p.x - seg.a.x) * dx + (p.z - seg.a.z) * dz) / len2)) : 0;
    const q = { x: seg.a.x + dx * t, z: seg.a.z + dz * t };
    const d = dist(p, q);
    if (!best || d < best.distance) best = { point: q, seg, t, distance: d };
  }
  return best!;
}

/** Shortest road path between two points (each snapped onto the network). Points are lane-offset. */
export function routeBetween(g: RoadGraph, from: Pt, to: Pt): { points: Pt[]; length: number } | null {
  const s = snapToRoad(g, from);
  const e = snapToRoad(g, to);
  const nodeIdx = (p: Pt) => g.nodes.findIndex((n) => dist(n, p) < 0.01);
  // Temporary graph nodes for the start and end points.
  const n = g.nodes.length;
  const extra = new Map<number, { to: number; len: number }[]>();
  const tempPts: Pt[] = [s.point, e.point];
  const startId = n;
  const endId = n + 1;
  const connect = (id: number, snap: typeof s) => {
    for (const end of [snap.seg.a, snap.seg.b]) {
      const j = nodeIdx(end);
      if (j < 0) continue;
      const len = dist(tempPts[id - n]!, end);
      (extra.get(id) ?? extra.set(id, []).get(id)!).push({ to: j, len });
      (extra.get(j) ?? extra.set(j, []).get(j)!).push({ to: id, len });
    }
  };
  connect(startId, s);
  connect(endId, e);
  if (s.seg === e.seg) {
    const len = dist(s.point, e.point);
    (extra.get(startId) ?? extra.set(startId, []).get(startId)!).push({ to: endId, len });
  }
  const pos = (i: number) => (i < n ? g.nodes[i]! : tempPts[i - n]!);
  const edges = (i: number) => [...(g.adj.get(i) ?? []), ...(extra.get(i) ?? [])];
  const best = new Float64Array(n + 2).fill(Infinity);
  const prev = new Int32Array(n + 2).fill(-1);
  const done = new Uint8Array(n + 2);
  best[startId] = 0;
  for (;;) {
    let u = -1;
    for (let i = 0; i < n + 2; i++) if (!done[i] && best[i]! < Infinity && (u < 0 || best[i]! < best[u]!)) u = i;
    if (u < 0 || u === endId) break;
    done[u] = 1;
    for (const { to, len } of edges(u)) {
      if (best[u]! + len < best[to]!) {
        best[to] = best[u]! + len;
        prev[to] = u;
      }
    }
  }
  if (best[endId] === Infinity) return null;
  const ids: number[] = [];
  for (let i = endId; i !== -1; i = prev[i]!) ids.push(i);
  ids.reverse();
  // Ground stretches are lane-offset as usual; a flyover edge contributes its own lane (slip, deck, slip),
  // which starts and ends exactly in the host road's right-hand lane, so the pieces join without a jump.
  const points: Pt[] = [];
  let run: Pt[] = [];
  const flush = () => {
    const pts = dedupe(run);
    if (pts.length >= 2) points.push(...laneOffsetBy(densify(pts, 4), (p, axis) => laneFor(roadAlong(g, p, axis))));
    run = [];
  };
  for (let k = 0; k < ids.length; k++) {
    const u = ids[k]!;
    const v = ids[k + 1];
    const fe = v === undefined ? undefined : g.flyovers.find((f) => (f.a === u && f.b === v) || (f.a === v && f.b === u));
    run.push(pos(u));
    if (fe) {
      flush();
      points.push(...flyoverLane(fe, fe.a === u));
    }
  }
  flush();
  for (let i = points.length - 1; i > 0; i--) if (dist(points[i]!, points[i - 1]!) < 0.05) points.splice(i, 1);
  let length = 0;
  for (let i = 1; i < points.length; i++) length += dist(points[i - 1]!, points[i]!);
  return { points, length };
}

/** Insert points so no segment is longer than `step` m (lane offsets then change only near junctions). */
function densify(p: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i++) {
    const a = p[i]!;
    out.push(a);
    const b = p[i + 1];
    if (!b) break;
    const n = Math.floor(dist(a, b) / step);
    for (let k = 1; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

function dedupe(p: Pt[]): Pt[] {
  return p.filter((q, i) => i === 0 || dist(q, p[i - 1]!) > 0.3);
}

/** Distance from a road's centreline to the middle of its right-hand lane: past the median on dual roads. */
export const laneFor = (r: Road | null) => (r?.median ? r.median / 2 + 1.9 : 2.0);

/** The road a segment is driving along: same axis, centreline through the point (roads are extended a
 *  little past their ends, because the graph joins a side road to the main road's centreline). */
function roadAlong(g: RoadGraph, p: Pt, axis: "x" | "z"): Road | null {
  let best: Road | null = null;
  for (const s of g.segments) {
    const r = s.road;
    if (r.axis !== axis) continue;
    const c = r.rect;
    const centre = axis === "x" ? c.z + c.d / 2 : c.x + c.w / 2;
    const across = axis === "x" ? p.z : p.x;
    const along = axis === "x" ? p.x : p.z;
    const [lo, hi] = axis === "x" ? [c.x, c.x + c.w] : [c.z, c.z + c.d];
    if (Math.abs(across - centre) < 0.75 && along >= lo - 14 && along <= hi + 14) {
      if (!best || (r.median ?? 0) > (best.median ?? 0)) best = r;
    }
  }
  return best;
}

/** Shift a polyline to the right-hand lane (Nigeria drives on the right). */
export function laneOffset(p: Pt[], by: number): Pt[] {
  return laneOffsetBy(p, () => by);
}

export function laneOffsetBy(p: Pt[], byAt: (p: Pt, axis: "x" | "z") => number): Pt[] {
  if (p.length < 2) return p;
  // Each segment is shifted to the right by its own road's lane distance; consecutive shifted segments are
  // joined where their lines meet, so turns follow both lanes instead of cutting the corner.
  const segs: { a: Pt; b: Pt; n: Pt; d: Pt }[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i]!;
    const b = p[i + 1]!;
    const len = dist(a, b) || 1;
    const d = { x: (b.x - a.x) / len, z: (b.z - a.z) / len };
    const n = { x: -d.z, z: d.x }; // right of travel in x-east / z-south
    const off = byAt({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, Math.abs(d.x) >= Math.abs(d.z) ? "x" : "z");
    segs.push({ a: { x: a.x + n.x * off, z: a.z + n.z * off }, b: { x: b.x + n.x * off, z: b.z + n.z * off }, n, d });
  }
  const out: Pt[] = [segs[0]!.a];
  for (let i = 1; i < segs.length; i++) {
    const s1 = segs[i - 1]!;
    const s2 = segs[i]!;
    const cross = s1.d.x * s2.d.z - s1.d.z * s2.d.x;
    if (Math.abs(cross) < 0.2) {
      // (Nearly) straight on. If the lane distance changes here, skip the step so the vehicle eases across
      // over the next segment instead of jumping sideways.
      out.push(s1.b);
      continue;
    }
    // Intersection of the two offset lines.
    const t = ((s2.a.x - s1.a.x) * s2.d.z - (s2.a.z - s1.a.z) * s2.d.x) / cross;
    out.push({ x: s1.a.x + s1.d.x * t, z: s1.a.z + s1.d.z * t });
  }
  out.push(segs[segs.length - 1]!.b);
  return out;
}

/** Fare in game naira for a route length (metres) and mode. */
export function rideFare(mode: RideModeId, metres: number): number {
  const m = RIDE_MODES.find((x) => x.id === mode)!;
  const km = (metres * CITY_SCALE) / 1000;
  return Math.round((m.base + m.perKm * km) / 50) * 50;
}

export function rideDurationMs(mode: RideModeId, metres: number): number {
  const m = RIDE_MODES.find((x) => x.id === mode)!;
  return Math.max(4_000, Math.round((metres / m.speed) * 1000));
}

export const cityKm = (metres: number) => (metres * CITY_SCALE) / 1000;

/** Total length of a polyline. */
export function polylineLength(p: Pt[]): number {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += dist(p[i - 1]!, p[i]!);
  return l;
}

/** Position and heading along a polyline at distance s. */
export function pointAlong(p: Pt[], s: number): { x: number; z: number; y: number; heading: number } {
  let rest = Math.max(0, s);
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!;
    const b = p[i]!;
    const len = dist(a, b);
    if (rest <= len || i === p.length - 1) {
      const t = len ? Math.min(1, rest / len) : 1;
      const ya = a.y ?? 0;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: ya + ((b.y ?? 0) - ya) * t, heading: Math.atan2(b.x - a.x, b.z - a.z) };
    }
    rest -= len;
  }
  const last = p[p.length - 1] ?? { x: 0, z: 0 };
  return { x: last.x, z: last.z, y: last.y ?? 0, heading: 0 };
}

export type { Rect };
