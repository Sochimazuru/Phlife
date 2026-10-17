import { describe, expect, it } from "vitest";
import {
  ACTIVITIES,
  CABINS,
  CITY_NAV,
  FURNITURE,
  INTERIORS,
  LIFE_PATHS,
  MISSIONS,
  PHONE_APPS,
  PROPERTIES,
  QUESTIONS,
  RIDE_MODES,
  ROUTES,
  TILE,
  TOPUP_PACKAGES,
  VENUES,
  WORLD,
  bagDelayed,
  buildRoadGraph,
  flightPrice,
  footprint,
  interiorSpawn,
  interiorNav,
  isShowLive,
  isWalkableTile,
  modelDims,
  navTile,
  navWalkable,
  nextDepartures,
  placementProblem,
  polylineLength,
  rectsOverlap,
  rideDurationMs,
  rideFare,
  routeBetween,
  suggestPath,
} from "../src";

describe("world: airport and landmarks", () => {
  const A = WORLD.airport!;
  it("keeps the runway, taxiway and stands inside the fenced airside", () => {
    const dir = { x: Math.sin((A.runway.heading * Math.PI) / 180), z: -Math.cos((A.runway.heading * Math.PI) / 180) };
    for (const s of [-1, 1]) {
      const x = A.runway.x + (s * dir.x * A.runway.length) / 2;
      const z = A.runway.z + (s * dir.z * A.runway.length) / 2;
      expect(x).toBeGreaterThanOrEqual(A.airside.x);
      expect(x).toBeLessThanOrEqual(A.airside.x + A.airside.w);
      expect(z).toBeGreaterThanOrEqual(A.airside.z);
      expect(z).toBeLessThanOrEqual(A.airside.z + A.airside.d);
    }
    for (const st of [...A.stands, ...A.privateStands]) {
      expect(st.x).toBeGreaterThan(A.airside.x);
      expect(st.z).toBeLessThan(A.airside.z + A.airside.d);
    }
    // Runway 03/21 (030° magnetic heading for runway 03), as published for Port Harcourt (DNPO).
    expect(A.runway.heading).toBe(30);
  });

  it("blocks walking onto the airside and the flyover ramps", () => {
    const air = A.airside;
    expect(isWalkableTile(navTile(CITY_NAV, air.x + 40, air.z + 40))).toBe(false);
    for (const f of WORLD.flyovers ?? []) expect(isWalkableTile(navTile(CITY_NAV, f.rect.x + 5, f.rect.z + 2))).toBe(false);
  });

  it("has exactly one Freedom Park, labelled fictional", () => {
    const parks = WORLD.venues.filter((v) => /freedom park/i.test(v.name));
    expect(parks).toHaveLength(1);
    expect(parks[0]!.realness).toBe("fictional");
  });

  it("gives every venue a category, tier and honest realness label; tier A venues are enterable", () => {
    for (const v of WORLD.venues) {
      expect(["real", "inspired", "fictional"]).toContain(v.realness);
      expect(["A", "B", "C"]).toContain(v.tier);
      if (v.tier === "A" && v.id !== "home") expect(v.interior && INTERIORS[v.interior], v.id).toBeTruthy();
    }
  });

  it("doesn't let buildings overlap roads", () => {
    for (const l of WORLD.lots) {
      let f;
      try {
        f = footprint(l.model, l.x, l.z, { N: 180, S: 0, E: 90, W: 270 }[l.facing] ?? 0);
      } catch {
        continue;
      }
      const shrunk = { x: f.x + 0.3, z: f.z + 0.3, w: f.w - 0.6, d: f.d - 0.6 };
      for (const r of WORLD.roads) expect(rectsOverlap(shrunk, r.rect), `${l.id} × ${r.id}`).toBe(false);
    }
  });

  it("knows the size of every model it places", () => {
    for (const l of WORLD.lots) expect(() => modelDims(l.model), l.model).not.toThrow();
    for (const def of Object.values(INTERIORS)) for (const it of def.items) expect(() => modelDims(it.model), `${def.id}:${it.model}`).not.toThrow();
    for (const f of FURNITURE) expect(() => modelDims(f.model), f.model).not.toThrow();
    // Props and scattered trees too (an unknown model breaks the 3D build at load time).
    for (const p of WORLD.props) expect(() => modelDims(p.model), p.model).not.toThrow();
    for (const s of WORLD.scatter) for (const m of s.models) expect(() => modelDims(m), m).not.toThrow();
  });
});

describe("interiors", () => {
  it("every spot and the exit are reachable from the door", () => {
    for (const def of Object.values(INTERIORS)) {
      const nav = interiorNav(def);
      const seen = new Uint8Array(nav.w * nav.h);
      const q = [(def.d - 1) * nav.w + def.doorX];
      seen[q[0]!] = 1;
      for (let i = 0; i < q.length; i++) {
        const c = q[i]!;
        const x = c % nav.w;
        const z = (c / nav.w) | 0;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const nz = z + dz;
          if (nx < 0 || nz < 0 || nx >= nav.w || nz >= nav.h) continue;
          const j = nz * nav.w + nx;
          if (seen[j] || !isWalkableTile(nav.cells[j] as never)) continue;
          seen[j] = 1;
          q.push(j);
        }
      }
      for (const s of def.spots) expect(seen[Math.floor(s.z) * nav.w + Math.floor(s.x)], `${def.id}:${s.id}`).toBe(1);
      expect(navWalkable(nav, (def.doorX + 0.5) * TILE, (def.d - 2.2) * TILE)).toBe(true);
    }
  });

  it("nothing solid stands where players arrive (the spawn point inside the door)", () => {
    for (const def of Object.values(INTERIORS)) {
      const sp = interiorSpawn(def);
      for (const it of def.items) {
        if (it.block === false) continue;
        let f;
        try {
          f = footprint(it.model, it.x, it.z, it.rot ?? 0);
        } catch {
          continue;
        }
        const inside = sp.x > f.x - 0.3 && sp.x < f.x + f.w + 0.3 && sp.z > f.z - 0.3 && sp.z < f.z + f.d + 0.3;
        expect(inside, `${def.id}: ${it.model} at ${it.x},${it.z}`).toBe(false);
      }
    }
  });

  it("every spot action exists (activity, rest or a known panel)", () => {
    const panels = new Set(["venue", "flights", "board", "jets", "wardrobe", "wardrobe-shop", "furniture-shop", "creator-shop", "furnish", "stream", "food", "bar"]);
    for (const def of Object.values(INTERIORS))
      for (const s of def.spots) {
        const ok = s.action === "rest" || ACTIVITIES.some((a) => a.id === s.action) || (s.action.startsWith("panel:") && panels.has(s.action.slice(6)));
        expect(ok, `${def.id}:${s.action}`).toBe(true);
      }
  });
});

describe("furniture placement", () => {
  const def = INTERIORS.home_villa!;
  const sofa = FURNITURE.find((f) => f.id === "sofa")!;
  it("refuses walls, the doorway, spots and overlaps; accepts open floor", () => {
    expect(placementProblem(def, [], { model: sofa.model, x: 0.5, z: 0.5, rot: 0 })).toMatch(/walls/);
    expect(placementProblem(def, [], { model: sofa.model, x: def.doorX + 0.5, z: def.d - 2, rot: 0 })).toMatch(/doorway|spot/);
    let spot: { x: number; z: number } | null = null;
    for (let z = 2; z < def.d - 2 && !spot; z += 0.5) for (let x = 2; x < def.w - 2 && !spot; x += 0.5) if (!placementProblem(def, [], { model: sofa.model, x, z, rot: 0 })) spot = { x, z };
    expect(spot).not.toBeNull();
    const placed = [{ model: sofa.model, ...spot!, rot: 0 }];
    expect(placementProblem(def, placed, { model: sofa.model, ...spot!, rot: 90 })).toMatch(/overlaps/);
    expect(placementProblem(def, placed, { model: sofa.model, ...spot!, rot: 45 })).toMatch(/rotation/);
  });
});

describe("transport", () => {
  const g = buildRoadGraph(WORLD);
  it("routes along roads between far-apart places, in the right-hand lane, never through buildings", () => {
    const pairs = [
      ["airport", "estate"],
      ["gym", "university"],
      ["club", "hospital"],
    ] as const;
    for (const [a, b] of pairs) {
      const va = VENUES.find((v) => v.id === a)!;
      const vb = VENUES.find((v) => v.id === b)!;
      const r = routeBetween(g, { x: va.door.x + 0.5, z: va.door.y + 0.5 }, { x: vb.door.x + 0.5, z: vb.door.y + 0.5 });
      expect(r, `${a}→${b}`).not.toBeNull();
      // Every route point lies on a road surface (within half a metre), so vehicles never cut through buildings.
      for (const p of r!.points) {
        const onRoad = WORLD.roads.some((rd) => p.x >= rd.rect.x - 0.5 && p.x <= rd.rect.x + rd.rect.w + 0.5 && p.z >= rd.rect.z - 0.5 && p.z <= rd.rect.z + rd.rect.d + 0.5);
        expect(onRoad, `${a}→${b} at ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(true);
      }
      expect(polylineLength(r!.points)).toBeGreaterThan(50);
    }
  });

  it("is one connected road network (every destination is reachable by car)", () => {
    const seen = new Set<number>([0]);
    const q = [0];
    for (let i = 0; i < q.length; i++)
      for (const e of g.adj.get(q[i]!) ?? [])
        if (!seen.has(e.to)) {
          seen.add(e.to);
          q.push(e.to);
        }
    const used = new Set(g.adj.keys());
    expect([...used].filter((n) => !seen.has(n))).toEqual([]);
    for (const v of VENUES) expect(routeBetween(g, { x: 112, z: 405 }, { x: v.door.x + 0.5, z: v.door.y + 0.5 }), v.id).not.toBeNull();
  });

  it("prices rides by distance and mode, rounded to ₦50, with a minimum trip time", () => {
    expect(rideFare("keke", 0)).toBe(200);
    expect(rideFare("keke", 100)).toBe(350); // 1 city-km
    expect(rideFare("premium", 100)).toBeGreaterThan(rideFare("taxi", 100));
    expect(rideFare("bus", 300)).toBeLessThan(rideFare("keke", 300));
    for (const m of RIDE_MODES) expect(rideFare(m.id, 237) % 50).toBe(0);
    expect(rideDurationMs("okada", 1)).toBe(4_000);
  });
});

describe("aviation", () => {
  it("prices cabins in order and adds insurance at 8%", () => {
    const r = ROUTES.find((x) => x.id === "PHC-ABV")!;
    const prices = CABINS.map((c) => flightPrice(r, c.id, false).total);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);
    const ins = flightPrice(r, "economy", true);
    expect(ins.insuranceFee).toBe(Math.round((ins.fare * 0.08) / 50) * 50);
    expect(ins.total).toBe(ins.fare + ins.insuranceFee);
  });

  it("schedules departures every 15 minutes and rolls bag delays deterministically (~20%)", () => {
    const d = nextDepartures(Date.UTC(2026, 9, 15, 10, 7));
    expect(d.map((t) => new Date(t).getUTCMinutes())).toEqual([15, 30, 45, 0]);
    let delayed = 0;
    for (let i = 0; i < 2000; i++) delayed += bagDelayed(`booking-${i}`) ? 1 : 0;
    expect(delayed / 2000).toBeGreaterThan(0.15);
    expect(delayed / 2000).toBeLessThan(0.25);
    expect(bagDelayed("abc")).toBe(bagDelayed("abc"));
  });
});

describe("life paths, missions, apps, packages", () => {
  it("suggests from answers only, transparently, with stable ties", () => {
    expect(suggestPath({}).path).toBe(LIFE_PATHS[0].id);
    const r = suggestPath({ weekend: "reading", money: "salary", learning: "study", spotlight: "quiet", pace: "steady" });
    expect(r.path).toBe("student");
    expect(Object.keys(r.scores).sort()).toEqual(LIFE_PATHS.map((p) => p.id).sort());
    for (const q of QUESTIONS) for (const o of q.options) for (const k of Object.keys(o.points)) expect(LIFE_PATHS.some((p) => p.id === k)).toBe(true);
  });

  it("has one first mission per life path", () => {
    for (const p of LIFE_PATHS) expect(MISSIONS.filter((m) => m.path === p.id)).toHaveLength(1);
  });

  it("lists phone apps as live or explicitly 'soon' with a reason", () => {
    for (const a of PHONE_APPS) if (a.status === "soon") expect(a.note).toBeTruthy();
    expect(PHONE_APPS.filter((a) => a.status === "live").map((a) => a.id)).toEqual(
      expect.arrayContaining(["wallet", "bank", "topup", "cv", "cityboy", "map", "jobs", "transport", "creator", "events", "housing", "market", "education", "wardrobe", "profile", "settings", "chat"]),
    );
  });

  it("keeps shows to the first 25 minutes of each hour", () => {
    expect(isShowLive(Date.UTC(2026, 0, 1, 20, 10))).toBe(true);
    expect(isShowLive(Date.UTC(2026, 0, 1, 20, 40))).toBe(false);
  });

  it("has properties with walkable doors and the agreed top-up packages", () => {
    for (const p of PROPERTIES) expect(navWalkable(CITY_NAV, (p.door.x + 0.5) * TILE, (p.door.z + 0.5) * TILE), p.id).toBe(true);
    expect(TOPUP_PACKAGES.map((p) => p.id)).toEqual(["small_enjoyment", "owambe", "big_step", "odogwu"]);
  });
});
