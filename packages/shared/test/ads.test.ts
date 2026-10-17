import { describe, expect, it } from "vitest";
import { AD_CAMPAIGNS, AD_ROTATION, FALLBACK_AD, PHONE_APPS, VENUES, activeCampaigns, adForSlot, rotationOrder, rotationPeriod, type AdCampaign } from "../src";

describe("ad campaigns", () => {
  it("are well-formed, local and point only inside the game", () => {
    const ids = new Set<string>();
    for (const c of AD_CAMPAIGNS) {
      expect(ids.has(c.id)).toBe(false);
      ids.add(c.id);
      expect(c.weight).toBeGreaterThan(0);
      expect(c.placements.length).toBeGreaterThan(0);
      expect(c.creative.title.length).toBeLessThanOrEqual(24);
      expect(c.creative.line.length).toBeLessThanOrEqual(52);
      for (const col of [...c.creative.bg, c.creative.accent]) expect(col).toMatch(/^#[0-9a-f]{6}$/i);
      // No markup or links in creatives.
      expect(JSON.stringify(c.creative)).not.toMatch(/[<>]|https?:|www\./i);
      if (c.click?.kind === "venue") expect(VENUES.some((v) => v.id === c.click!.id)).toBe(true);
      if (c.click?.kind === "app") expect(PHONE_APPS.some((a) => a.id === c.click!.id && a.status === "live")).toBe(true);
    }
  });

  it("rotate every 20–45 s with staggered periods", () => {
    const periods = new Set<number>();
    for (let s = 0; s < 20; s++) {
      const p = rotationPeriod(s);
      expect(p).toBeGreaterThanOrEqual(AD_ROTATION.minS);
      expect(p).toBeLessThanOrEqual(AD_ROTATION.maxS);
      periods.add(p);
    }
    expect(periods.size).toBeGreaterThan(5);
    const t0 = Date.UTC(2026, 9, 16, 12);
    const changes = Array.from({ length: 10 }, (_, s) => adForSlot(s, "billboard", t0).nextChangeMs);
    expect(new Set(changes).size).toBeGreaterThan(5); // boards don't all switch at once
  });

  it("changes creative at each switch and never repeats back-to-back", () => {
    const t0 = Date.UTC(2026, 9, 16, 12);
    for (const placement of ["billboard", "phone"] as const)
      for (let s = 0; s < 12; s++) {
        let t = t0;
        let prev = adForSlot(s, placement, t);
        for (let k = 0; k < 40; k++) {
          t += prev.nextChangeMs + 1;
          const next = adForSlot(s, placement, t);
          expect(next.ad.id).not.toBe(prev.ad.id);
          prev = next;
        }
      }
  });

  it("respects weights, status and dates, and falls back when nothing is active", () => {
    const order = rotationOrder(activeCampaigns("billboard", Date.now()));
    const radio = order.filter((c) => c.id === "creek-radio").length;
    const welcome = order.filter((c) => c.id === "welcome").length;
    expect(radio).toBe(3);
    expect(welcome).toBe(1);
    const base = AD_CAMPAIGNS[0]!;
    const list: AdCampaign[] = [
      { ...base, id: "paused", status: "paused" },
      { ...base, id: "future", start: "2099-01-01T00:00:00Z" },
      { ...base, id: "past", end: "2020-01-01T00:00:00Z" },
    ];
    expect(activeCampaigns("billboard", Date.now(), list)).toHaveLength(0);
    expect(adForSlot(0, "billboard", Date.now(), list).ad).toBe(FALLBACK_AD);
  });
});
