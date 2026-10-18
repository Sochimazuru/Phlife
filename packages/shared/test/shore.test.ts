import { describe, expect, it } from "vitest";
import { MAP_H, MAP_W, WORLD, isWaterAt, shoreEnds } from "../src";

// Roads stop where the land stops: no road runs out over open water at an end, while bridges between two
// banks (water in the middle of a road) are kept.
describe("roads and the shore", () => {
  const along = (r: (typeof WORLD.roads)[number]) => {
    const c = r.rect;
    const len = r.axis === "x" ? c.w : c.d;
    const mid = r.axis === "x" ? c.z + c.d / 2 : c.x + c.w / 2;
    return Array.from({ length: Math.floor(len) }, (_, i) => (r.axis === "x" ? isWaterAt(WORLD, c.x + i + 0.5, mid) : isWaterAt(WORLD, mid, c.z + i + 0.5)));
  };
  it("no road starts or ends over water, and none leaves the island", () => {
    for (const r of WORLD.roads) {
      const wet = along(r);
      expect(wet[0], `${r.id} start`).toBe(false);
      expect(wet.at(-1), `${r.id} end`).toBe(false);
      expect(r.rect.x >= 0 && r.rect.z >= 0 && r.rect.x + r.rect.w <= MAP_W && r.rect.z + r.rect.d <= MAP_H, r.id).toBe(true);
    }
  });
  it("keeps the bridges over the creeks", () => {
    expect(WORLD.roads.some((r) => along(r).some(Boolean))).toBe(true);
  });
  it("finishes every road that meets the shore (each gets an end barrier)", () => {
    const ends = shoreEnds(WORLD);
    expect(ends.length).toBeGreaterThan(4);
    expect(ends.some((e) => e.road.id === "odili-south" && e.end === "end")).toBe(true);
  });
});

describe("solid buildings", () => {
  it("no point more than 15 cm inside a building's footprint is walkable (doors excepted)", async () => {
    const { FACING_DEG, footprint, isWalkable, TILE, VENUES } = await import("../src");
    const doors = VENUES.map((v) => ({ x: v.door.x + 0.5, z: v.door.y + 0.5 }));
    let walkableInside = 0;
    for (const lot of WORLD.lots) {
      if (lot.model === "pf.shed") continue; // open-sided market sheds: only the posts are solid
      const f = footprint(lot.model, lot.x, lot.z, FACING_DEG[lot.facing]);
      for (let z = f.z + 0.2; z < f.z + f.d - 0.2; z += 0.25)
        for (let x = f.x + 0.2; x < f.x + f.w - 0.2; x += 0.25) {
          if (doors.some((d) => Math.hypot(d.x - x, d.z - z) < 1.2)) continue;
          if (isWalkable(x * TILE, z * TILE, 0)) walkableInside++;
        }
    }
    expect(walkableInside).toBe(0);
  });
});
