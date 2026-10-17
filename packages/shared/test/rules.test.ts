import { describe, expect, it } from "vitest";
import {
  ENERGY_REGEN_MS,
  GIGS,
  GRID,
  MAP_H,
  MAP_W,
  MISSIONS,
  SPAWN,
  T,
  TILE,
  VENUES,
  dailyReward,
  dataBundlePrice,
  doorPx,
  filterChat,
  gigPay,
  isWalkable,
  isWalkableTile,
  levelFromXp,
  nextStreak,
  normaliseStats,
  regenEnergy,
  shiftPay,
  standRevenue,
  stockPrice,
  venueNear,
  watDay,
} from "../src";

describe("energy regeneration", () => {
  it("adds one energy per interval and keeps the remainder", () => {
    const t0 = 1_000_000;
    const r = regenEnergy(50, t0, t0 + ENERGY_REGEN_MS * 3 + 500);
    expect(r.energy).toBe(53);
    expect(r.energyAtMs).toBe(t0 + ENERGY_REGEN_MS * 3);
  });
  it("caps at 100 and resets the clock when full", () => {
    const r = regenEnergy(99, 0, ENERGY_REGEN_MS * 10);
    expect(r).toEqual({ energy: 100, energyAtMs: ENERGY_REGEN_MS * 10 });
  });
  it("ignores clocks running backwards", () => {
    expect(regenEnergy(40, 5000, 1000).energy).toBe(40);
  });
});

describe("progression and pay", () => {
  it("computes levels from thresholds", () => {
    expect(levelFromXp([0, 80, 250, 600], 0)).toBe(1);
    expect(levelFromXp([0, 80, 250, 600], 80)).toBe(2);
    expect(levelFromXp([0, 80, 250, 600], 10_000)).toBe(4);
  });
  it("pays employees by rank, with hunger penalty and overtime policy", () => {
    expect(shiftPay(0, 80, "status_quo")).toBe(3000);
    expect(shiftPay(100, 80, "status_quo")).toBe(4500);
    expect(shiftPay(0, 10, "status_quo")).toBe(2250);
    expect(shiftPay(0, 80, "yard_overtime")).toBe(3300);
  });
  it("scales gig pay with freelance level", () => {
    const flyer = GIGS[0]!;
    expect(gigPay(flyer, 0, 80)).toBe(2000);
    expect(gigPay(flyer, 80, 80)).toBe(2200);
  });
  it("scales stand revenue with tier and level", () => {
    expect(standRevenue("stand", 0, 80)).toBe(6000);
    expect(standRevenue("kiosk", 100, 80)).toBe(Math.round(6000 * 1.4 * 1.08));
    expect(standRevenue("canteen", 700, 80)).toBe(Math.round(6000 * 2 * 1.24));
  });
  it("applies council policy discounts", () => {
    expect(stockPrice("fish", "status_quo")).toBe(1200);
    expect(stockPrice("fish", "market_relief")).toBe(1080);
    expect(dataBundlePrice("data_subsidy")).toBe(960);
  });
});

describe("daily check-in", () => {
  it("uses West Africa Time day boundaries", () => {
    expect(watDay(Date.parse("2026-10-14T22:59:00Z"))).toBe("2026-10-14");
    expect(watDay(Date.parse("2026-10-14T23:00:00Z"))).toBe("2026-10-15");
  });
  it("continues or resets streaks", () => {
    expect(nextStreak(null, "2026-10-15", 0)).toBe(1);
    expect(nextStreak("2026-10-14", "2026-10-15", 3)).toBe(4);
    expect(nextStreak("2026-10-12", "2026-10-15", 3)).toBe(1);
    expect(nextStreak("2026-12-31", "2027-01-01", 1)).toBe(2);
  });
  it("caps the streak bonus", () => {
    expect(dailyReward(1)).toBe(1000);
    expect(dailyReward(3)).toBe(1500);
    expect(dailyReward(30)).toBe(2500);
  });
});

describe("missions", () => {
  it("evaluates conditions from stats", () => {
    const s = normaliseStats({ shifts: 1, gigs: 1 });
    const three = MISSIONS.find((m) => m.id === "three_hustles")!;
    expect(three.done(s)).toBe(false);
    expect(three.progress(s)).toEqual([2, 3]);
    expect(three.done({ ...s, standSessions: 1 })).toBe(true);
  });
  it("normalises junk stats safely", () => {
    expect(normaliseStats({ chats: "lots", gigs: Infinity, extra: 5 }).chats).toBe(0);
  });
});

describe("chat filter", () => {
  it("masks profanity but not innocent words", () => {
    expect(filterChat("what the fuck")).toEqual({ ok: true, text: "what the ****" });
    expect(filterChat("Dickson sells sh1t")).toEqual({ ok: true, text: "Dickson sells ****" });
    expect(filterChat("Good morning, Mama Ibiere!")).toEqual({ ok: true, text: "Good morning, Mama Ibiere!" });
  });
  it("blocks links and phone numbers", () => {
    expect(filterChat("visit www.scam.com")).toMatchObject({ ok: false, reason: "link" });
    expect(filterChat("call me 0803 123 4567")).toMatchObject({ ok: false, reason: "contact" });
  });
  it("rejects empty and over-long messages and strips control characters", () => {
    expect(filterChat("   ")).toMatchObject({ ok: false, reason: "empty" });
    expect(filterChat("a".repeat(141))).toMatchObject({ ok: false, reason: "too_long" });
    expect(filterChat("hi\u0000‮there")).toEqual({ ok: true, text: "hithere" });
  });
});

describe("map", () => {
  it("spawns the player on walkable ground and blocks water", () => {
    expect(isWalkable(SPAWN.x, SPAWN.y)).toBe(true);
    expect(isWalkable(5 * TILE, 30 * TILE)).toBe(false);
    expect(isWalkable(Number.NaN, 10)).toBe(false);
  });
  it("can reach every venue door from spawn", () => {
    const seen = new Set<number>();
    const start = Math.floor(SPAWN.y / TILE) * MAP_W + Math.floor(SPAWN.x / TILE);
    const queue = [start];
    seen.add(start);
    while (queue.length) {
      const i = queue.shift()!;
      const x = i % MAP_W;
      const y = Math.floor(i / MAP_W);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx!;
        const ny = y + dy!;
        if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
        const j = ny * MAP_W + nx;
        if (!seen.has(j) && isWalkableTile(GRID[j] as T)) {
          seen.add(j);
          queue.push(j);
        }
      }
    }
    for (const v of VENUES) {
      expect(seen.has(v.door.y * MAP_W + v.door.x), `${v.id} door reachable`).toBe(true);
      const d = doorPx(v);
      expect(venueNear(d.x, d.y)?.id).toBe(v.id);
    }
  });
});
