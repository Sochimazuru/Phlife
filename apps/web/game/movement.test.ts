import { describe, expect, it } from "vitest";
import { MAP_H, MOVE_SPEED, NEW_CREEK_OFFSET, SPAWN, TILE, VENUES, isWalkable } from "@phlife/shared";
import { advance, findPath, pathLength, pathToPoints, type Walker } from "./movement";

const SPEED = MOVE_SPEED * 0.92;

function walkTo(doorX: number, doorY: number, frameMs: number) {
  const path = findPath(Math.floor(SPAWN.x / TILE), Math.floor(SPAWN.y / TILE), doorX, doorY);
  expect(path).not.toBeNull();
  const w: Walker = { x: SPAWN.x, y: SPAWN.y, path: pathToPoints(path!) };
  const length = pathLength({ x: SPAWN.x, y: SPAWN.y }, w.path);
  let t = 0;
  let maxStep = 0;
  for (let frame = 0; frame < 100_000; frame++) {
    const before = { x: w.x, y: w.y };
    const r = advance(w, null, frameMs, SPEED);
    t += frameMs;
    maxStep = Math.max(maxStep, Math.hypot(w.x - before.x, w.y - before.y));
    expect(isWalkable(w.x, w.y)).toBe(true);
    expect(r.blocked).toBe(false);
    if (r.arrived || !w.path.length) break;
  }
  return { w, t, length, maxStep };
}

describe("client movement", () => {
  for (const fps of [60, 20, 2]) {
    it(`reaches every venue door at ${fps} fps in real time`, () => {
      const frameMs = 1000 / fps;
      for (const v of VENUES) {
        const { w, t, length } = walkTo(v.door.x, v.door.y, frameMs);
        expect(Math.hypot(w.x - (v.door.x + 0.5) * TILE, w.y - (v.door.y + 0.5) * TILE)).toBeLessThan(3);
        // Time ≈ path length / speed, independent of frame rate (+1 frame of slack).
        expect(t).toBeLessThanOrEqual((length / SPEED) * 1000 + frameMs + 1);
      }
    });
  }

  it("never moves faster than the server allows between 50 ms messages", () => {
    const { maxStep } = walkTo(VENUES[0]!.door.x, VENUES[0]!.door.y, 50);
    // Server: MOVE_SPEED * elapsed * 1.35 + 6 px.
    expect(maxStep).toBeLessThanOrEqual(MOVE_SPEED * 0.05 * 1.35 + 6);
  });

  it("stops at walls when steering by keyboard", () => {
    const w: Walker = { x: SPAWN.x, y: SPAWN.y, path: [] };
    for (let i = 0; i < 400; i++) advance(w, { x: 0, y: 1 }, 50, SPEED); // south along the jetty into the creek
    expect(isWalkable(w.x, w.y)).toBe(true);
    expect(w.y).toBeLessThan(MAP_H * TILE);
  });

  it("returns null for unreachable targets", () => {
    expect(findPath(112, 154 + NEW_CREEK_OFFSET.z, 150, 165 + NEW_CREEK_OFFSET.z)).toBeNull(); // open water
  });

  it("walks straight lines instead of staircases on open ground", () => {
    const path = findPath(112, 154 + NEW_CREEK_OFFSET.z, 60, 145 + NEW_CREEK_OFFSET.z)!; // jetty → along the promenade
    expect(path.length).toBeLessThanOrEqual(4);
  });
});

describe("moving obstacles", () => {
  it("won't walk into a vehicle, but always lets you walk out of one", async () => {
    const { advance } = await import("./movement");
    const { CITY_NAV, SPAWN, TILE } = await import("@phlife/shared");
    const car = { x: SPAWN.x + 2 * TILE, y: SPAWN.y, r: TILE }; // a 1 m "vehicle" two metres east
    const solid = (x: number, y: number) => Math.hypot(x - car.x, y - car.y) < car.r;
    const w = { x: SPAWN.x, y: SPAWN.y, path: [] as { x: number; y: number }[] };
    for (let i = 0; i < 40; i++) advance(w, { x: 1, y: 0 }, 50, 4 * TILE, CITY_NAV, solid);
    expect(solid(w.x, w.y)).toBe(false);
    expect(w.x).toBeLessThan(car.x);
    // Started inside it (it drove into you): walking away works.
    const inside = { x: car.x, y: car.y, path: [] as { x: number; y: number }[] };
    advance(inside, { x: -1, y: 0 }, 400, 4 * TILE, CITY_NAV, solid);
    expect(inside.x).toBeLessThan(car.x);
  });
});
