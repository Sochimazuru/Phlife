// Vehicles must stay on carriageways: sample every road route used by ambient traffic and rides, and assert
// each sample (with the vehicle's half-width) is on asphalt — never on grass, sidewalks, medians, buildings
// or water.
import { describe, expect, it } from "vitest";
import { FLYOVER_MERGE, WORLD, buildRoadGraph, elevationAt, medianOpenings, pointAlong, polylineLength, rng, routeBetween, type Road } from "../src";

const HALF_WIDTH = 0.9; // a car is ~1.8 m wide

/** Is the point on a carriageway (inside some road rect, and not on a planted median), or on the flyover? */
function onCarriageway(x: number, z: number, roads: readonly Road[]): boolean {
  if (onDeck(x, z)) return true;
  return roads.some((r) => {
    const c = r.rect;
    if (x < c.x - 0.05 || x > c.x + c.w + 0.05 || z < c.z - 0.05 || z > c.z + c.d + 0.05) return false;
    if (!r.median) return true;
    // Median strip runs along the centre line, except where another road crosses (junction box).
    const across = r.axis === "x" ? Math.abs(z - (c.z + c.d / 2)) : Math.abs(x - (c.x + c.w / 2));
    if (across >= r.median / 2) return true;
    return medianOpenings(r, roads, WORLD.flyovers).some((j) => x >= j.x && x <= j.x + j.w && z >= j.z && z <= j.z + j.d);
  });
}
const onDeck = (x: number, z: number) => (WORLD.flyovers ?? []).some((f) => x >= f.rect.x && x <= f.rect.x + f.rect.w && z >= f.rect.z && z <= f.rect.z + f.rect.d);

describe("road traffic stays on the road", () => {
  const g = buildRoadGraph(WORLD);
  const nodes = [...g.adj.keys()];
  const rand = rng(1234);
  const routes: { x: number; z: number }[][] = [];
  for (let i = 0; i < 160; i++) {
    const a = g.nodes[nodes[Math.floor(rand() * nodes.length)]!]!;
    const b = g.nodes[nodes[Math.floor(rand() * nodes.length)]!]!;
    const r = routeBetween(g, a, b);
    if (r && r.length > 10) routes.push(r.points);
  }

  it("finds plenty of routes across the network", () => {
    expect(routes.length).toBeGreaterThan(120);
  });

  it("keeps every sampled position (and the vehicle's sides) on asphalt", () => {
    const bad: string[] = [];
    for (const pts of routes) {
      const len = polylineLength(pts);
      for (let s = 0; s <= len; s += 1) {
        const p = pointAlong(pts, s);
        const nx = Math.cos(p.heading);
        const nz = -Math.sin(p.heading);
        for (const k of [-HALF_WIDTH, 0, HALF_WIDTH]) {
          const x = p.x + nx * k;
          const z = p.z + nz * k;
          if (!onCarriageway(x, z, WORLD.roads)) bad.push(`${x.toFixed(1)},${z.toFixed(1)}`);
        }
      }
    }
    expect(bad.slice(0, 10)).toEqual([]);
  });

  it("drives on the right-hand side of dual carriageways", () => {
    const hwy = WORLD.roads.find((r) => r.id === "hwy")!;
    const mid = hwy.rect.z + hwy.rect.d / 2;
    const east = routeBetween(g, { x: 30, z: mid }, { x: 250, z: mid })!;
    const west = routeBetween(g, { x: 250, z: mid }, { x: 30, z: mid })!;
    // Eastbound (+x) keeps right = south (+z); westbound keeps north.
    expect(pointAlong(east.points, 100).z).toBeGreaterThan(mid + hwy.median! / 2);
    expect(pointAlong(west.points, 100).z).toBeLessThan(mid - hwy.median! / 2);
  });
});

describe("route continuity", () => {
  it("never jumps: consecutive 0.5 m samples move at most 0.75 m", () => {
    const g = buildRoadGraph(WORLD);
    const nodes = [...g.adj.keys()];
    const rand = rng(99);
    let worst = 0;
    for (let i = 0; i < 80; i++) {
      const r = routeBetween(g, g.nodes[nodes[Math.floor(rand() * nodes.length)]!]!, g.nodes[nodes[Math.floor(rand() * nodes.length)]!]!);
      if (!r) continue;
      const len = polylineLength(r.points);
      let prev = pointAlong(r.points, 0);
      for (let s = 0.5; s <= len; s += 0.5) {
        const p = pointAlong(r.points, s);
        worst = Math.max(worst, Math.hypot(p.x - prev.x, p.z - prev.z));
        prev = p;
      }
    }
    expect(worst).toBeLessThanOrEqual(0.75);
  });
});

describe("the flyover", () => {
  const g = buildRoadGraph(WORLD);
  const hwy = WORLD.roads.find((r) => r.id === "hwy")!;
  const mid = hwy.rect.z + hwy.rect.d / 2;
  const f = WORLD.flyovers![0]!;

  it("is an edge of the shared road graph, joined to its road at both ends", () => {
    expect(g.flyovers).toHaveLength(1);
    const fe = g.flyovers[0]!;
    for (const n of [fe.a, fe.b]) expect(g.adj.get(n)!.length).toBeGreaterThanOrEqual(3); // road both ways + deck
    expect(g.nodes[fe.a]!.x).toBeCloseTo(f.rect.x - FLYOVER_MERGE);
    expect(g.nodes[fe.b]!.x).toBeCloseTo(f.rect.x + f.rect.w + FLYOVER_MERGE);
  });

  it("lands both ramps on paved road (opened median), never on grass", () => {
    for (const x of [f.rect.x + 0.1, f.rect.x + f.rect.w - 0.1, f.rect.x - FLYOVER_MERGE / 2, f.rect.x + f.rect.w + FLYOVER_MERGE / 2])
      for (const z of [f.rect.z + 0.5, mid, f.rect.z + f.rect.d - 0.5]) {
        const opened = medianOpenings(hwy, WORLD.roads, WORLD.flyovers).some((j) => x >= j.x && x <= j.x + j.w && z >= j.z && z <= j.z + j.d);
        expect(opened, `${x},${z}`).toBe(true);
      }
    // Ramps start and end at ground level and reach full height over the junction.
    expect(elevationAt(WORLD.flyovers, f.rect.x, mid)).toBe(0);
    expect(elevationAt(WORLD.flyovers, f.rect.x + f.rect.w, mid)).toBe(0);
    expect(elevationAt(WORLD.flyovers, f.rect.x + f.rect.w / 2, mid)).toBe(f.height);
  });

  it("route heights match the deck profile wherever a route is raised", () => {
    const r = routeBetween(g, { x: 30, z: mid }, { x: 560, z: mid })!;
    for (const p of r.points) if (p.y) expect(Math.abs(p.y - elevationAt(WORLD.flyovers, p.x, p.z))).toBeLessThan(1e-6);
  });

  it("carries through traffic both ways in the right-hand deck lane, and leaves turning traffic below", () => {
    for (const [from, to, side] of [
      [{ x: 30, z: mid }, { x: 560, z: mid }, 1],
      [{ x: 560, z: mid }, { x: 30, z: mid }, -1],
    ] as const) {
      const r = routeBetween(g, from, to)!;
      const len = polylineLength(r.points);
      let top = 0;
      let deckZ = 0;
      for (let s = 0; s <= len; s += 1) {
        const p = pointAlong(r.points, s);
        const y = p.y;
        if (y > top) {
          top = y;
          deckZ = p.z;
        }
      }
      expect(top).toBe(f.height);
      expect(Math.sign(deckZ - mid)).toBe(side); // eastbound on the south half, westbound north
    }
    // Turning onto Aba Road from the west: stays on the ground (the junction is under the deck).
    const aba = WORLD.roads.find((r) => r.id === "aba")!;
    const turn = routeBetween(g, { x: 30, z: mid }, { x: aba.rect.x + aba.rect.w / 2, z: 120 })!;
    const highest = Math.max(...turn.points.map((p) => p.y ?? 0));
    expect(highest).toBe(0);
  });
});
