import { describe, expect, it } from "vitest";
import { CABINS, ROUTES, SLOT_MS, bookingReference, fareBreakdown, flightNumber, flightPrice, flightStage } from "../src";

describe("PH Live Air", () => {
  it("covers the whole trip with stages in order, each fraction 0–1, never skipping backwards", () => {
    const order = ["boarding", "taxi", "takeoff", "climb", "cruise", "descent", "approach", "touchdown", "rollout", "taxiIn"];
    for (const [from, to] of [["PHC", "LOS"], ["LOS", "PHC"], ["PHC", "ABV"], ["ABV", "PHC"]]) {
      let last = 0;
      for (let f = 0; f <= 1; f += 0.001) {
        const s = flightStage(f, from!, to!);
        const i = order.indexOf(s.stage);
        expect(i).toBeGreaterThanOrEqual(last);
        last = i;
        expect(s.f).toBeGreaterThanOrEqual(0);
        expect(s.f).toBeLessThanOrEqual(1);
        // Port Harcourt ends play on the real runway; Lagos/Abuja ends and the cruise in the sky scene.
        if (["climb", "cruise", "descent"].includes(s.stage)) expect(s.where).toBe("sky");
        if (s.stage === "takeoff") expect(s.where).toBe(from === "PHC" ? "city" : "sky");
        if (s.stage === "touchdown") expect(s.where).toBe(to === "PHC" ? "city" : "sky");
      }
      expect(last).toBe(order.length - 1);
    }
  });

  it("gives every departure slot a stable flight number and every booking a short reference", () => {
    const t = Math.ceil(Date.UTC(2026, 9, 17, 9) / SLOT_MS) * SLOT_MS;
    expect(flightNumber("PHC-LOS", t)).toBe(flightNumber("PHC-LOS", t));
    expect(flightNumber("PHC-LOS", t)).toMatch(/^PL \d{3}$/);
    expect(flightNumber("PHC-LOS", t)).not.toBe(flightNumber("LOS-PHC", t));
    expect(flightNumber("PHC-LOS", t)).not.toBe(flightNumber("PHC-LOS", t + SLOT_MS));
    expect(bookingReference("0a1b2c3d-4e5f-6789-abcd-ef0123456789")).toBe("PL-0A1B2C");
  });

  it("shows a breakdown that adds up to the charged price, with no hidden modifiers", () => {
    for (const r of ROUTES)
      for (const c of CABINS)
        for (const ins of [false, true]) {
          const b = fareBreakdown(r, c.id, ins);
          const p = flightPrice(r, c.id, ins);
          expect(b.total).toBe(p.total);
          expect(b.cabinFare + b.insurance).toBe(b.total);
          expect(b.base).toBe(r.fare);
        }
  });
});
