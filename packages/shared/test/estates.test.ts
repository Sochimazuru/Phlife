import { describe, expect, it } from "vitest";
import { ACTIVITIES, PROPERTIES, VENUES, WORLD } from "../src";

const ESTATES = { naf: "NAF Harmony Estate", rivtaf: "RivTaf Golf Estate", reef: "Reef Court Estate" } as const;
const inside = (p: { x: number; z: number }, r: { x: number; z: number; w: number; d: number }, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.z >= r.z - pad && p.z <= r.z + r.d + pad;

describe("estates", () => {
  it("each has a sales office, a gated wall and several distinct duplex listings", () => {
    for (const [id, name] of Object.entries(ESTATES)) {
      const office = VENUES.find((v) => v.id === id);
      expect(office, id).toBeDefined();
      expect(office!.realness).toBe("inspired");
      expect(office!.description).toMatch(/fictional/);
      const listings = PROPERTIES.filter((p) => p.estate === id);
      expect(listings.length, id).toBeGreaterThanOrEqual(5);
      for (const p of listings) {
        expect(p.district).toBe(name);
        expect(p.soldAt).toBe(id);
        const lot = WORLD.lots.find((l) => l.id === p.lot);
        expect(lot, p.id).toBeDefined();
        expect(lot!.model).toBe("pf.duplex");
        // The home sits inside a gated estate wall.
        const wall = WORLD.walls.find((w) => inside(lot!, w.rect));
        expect(wall, p.id).toBeDefined();
        expect(wall!.gates.length).toBeGreaterThan(0);
        // The door is within a few metres of the house front.
        expect(Math.hypot(p.door.x - lot!.x, p.door.z - lot!.z)).toBeLessThan(14);
        expect(p.price).toBeGreaterThan(0);
      }
      // Varied house styles within each estate.
      const styles = new Set(listings.map((p) => WORLD.lots.find((l) => l.id === p.lot)!.palette));
      expect(styles.size, id).toBeGreaterThanOrEqual(2);
    }
  });

  it("estates differ in character: style families, sizes and rent options", () => {
    const styleOf = (e: string) => new Set(PROPERTIES.filter((p) => p.estate === e).map((p) => WORLD.lots.find((l) => l.id === p.lot)!.palette));
    const [a, b, c] = [styleOf("naf"), styleOf("rivtaf"), styleOf("reef")];
    for (const s of a) expect(b.has(s) || c.has(s)).toBe(false);
    for (const s of b) expect(c.has(s)).toBe(false);
    expect(PROPERTIES.some((p) => p.estate === "naf" && p.weeklyRent)).toBe(true);
    expect(PROPERTIES.every((p) => p.estate !== "reef" || !p.weeklyRent)).toBe(true); // Reef Court: sale only
  });

  it("listing and lot ids are unique and no two homes share a lot", () => {
    expect(new Set(PROPERTIES.map((p) => p.id)).size).toBe(PROPERTIES.length);
    expect(new Set(PROPERTIES.map((p) => p.lot)).size).toBe(PROPERTIES.length);
    expect(new Set(WORLD.lots.map((l) => l.id)).size).toBe(WORLD.lots.length);
  });
});

describe("named places", () => {
  it("exist with honest realness labels and services", () => {
    const want = { wenex: "real", asiatown: "real", blackbox: "fictional", pleasure: "inspired" } as const;
    for (const [id, realness] of Object.entries(want)) {
      const v = VENUES.find((x) => x.id === id);
      expect(v, id).toBeDefined();
      expect(v!.realness).toBe(realness);
      expect(ACTIVITIES.some((a) => a.venue === id), id).toBe(true);
    }
    expect(VENUES.find((v) => v.id === "wenex")!.description).toMatch(/17 Woji Road, GRA Phase 3/);
    // No invented opening hours.
    for (const id of Object.keys(want)) expect(VENUES.find((v) => v.id === id)!.description).not.toMatch(/\b\d{1,2}(am|pm)\b|open (daily|from)/i);
  });

  it("keeps exactly one Freedom Park", () => {
    expect(VENUES.filter((v) => /freedom park/i.test(v.name))).toHaveLength(1);
  });
});
