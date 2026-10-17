import { describe, expect, it } from "vitest";
import { CITYBOY_REWARD, coinsAvailable, course, hits, maxDistance, minTimeFor, runReward, runScore, speedAt } from "../src/cityboy";

describe("Cityboy", () => {
  it("is deterministic from the seed", () => {
    expect(course(42, 2000)).toEqual(course(42, 2000));
    expect(course(42, 2000)).not.toEqual(course(43, 2000));
  });

  it("never generates an impossible row: a lane is always free of danfos, and rows leave reaction time", () => {
    for (const seed of [1, 7, 99, 12345, 777777]) {
      const { obstacles } = course(seed, 6000);
      const rows = new Map<number, typeof obstacles>();
      for (const o of obstacles) rows.set(o.z, [...(rows.get(o.z) ?? []), o]);
      const zs = [...rows.keys()].sort((a, b) => a - b);
      for (const z of zs) {
        const row = rows.get(z)!;
        expect(row.length).toBeLessThanOrEqual(2);
        expect(row.filter((o) => o.kind === "danfo").length).toBeLessThanOrEqual(1);
        // Some lane can be passed by running, jumping or sliding.
        const passable = [0, 1, 2].some((lane) => [{ y: 0, sliding: false }, { y: 1.2, sliding: false }, { y: 0, sliding: true }].some((st) => row.every((o) => !hits({ lane, ...st }, o))));
        expect(passable).toBe(true);
      }
      for (let i = 1; i < zs.length; i++) {
        const v = speedAt(minTimeFor(zs[i - 1]!));
        expect((zs[i]! - zs[i - 1]!) / v).toBeGreaterThanOrEqual(1.0);
      }
    }
  });

  it("checks collisions by obstacle type", () => {
    expect(hits({ lane: 1, y: 0, sliding: false }, { z: 0, lane: 1, kind: "barrier" })).toBe(true);
    expect(hits({ lane: 1, y: 1.1, sliding: false }, { z: 0, lane: 1, kind: "barrier" })).toBe(false);
    expect(hits({ lane: 1, y: 0, sliding: true }, { z: 0, lane: 1, kind: "sign" })).toBe(false);
    expect(hits({ lane: 1, y: 1.2, sliding: false }, { z: 0, lane: 1, kind: "sign" })).toBe(true);
    expect(hits({ lane: 1, y: 2, sliding: true }, { z: 0, lane: 1, kind: "danfo" })).toBe(true);
    expect(hits({ lane: 0, y: 0, sliding: false }, { z: 0, lane: 1, kind: "danfo" })).toBe(false);
  });

  it("ramps speed and bounds distance by time", () => {
    expect(speedAt(0)).toBe(11);
    expect(speedAt(1000)).toBe(28);
    expect(maxDistance(10)).toBeCloseTo(121, 0);
    expect(minTimeFor(maxDistance(60))).toBeCloseTo(60, 3);
  });

  it("caps rewards and counts only coins that exist", () => {
    expect(runReward(100_000, 10_000)).toBe(CITYBOY_REWARD.maxPerRun);
    expect(runReward(250, 3)).toBe(3 * 5 + 2 * 10);
    expect(runScore(250.9, 3)).toBe(280);
    expect(coinsAvailable(5, 500)).toBe(course(5, 600).coins.filter((c) => c.z <= 500).length);
  });
});
