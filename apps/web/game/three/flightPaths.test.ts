// Aircraft animation: continuous paths (no teleports), runway alignment, wheels on the ground until rotation,
// ground movement inside the airport, and a departure/arrival every ~2½ minutes.
import { describe, expect, it } from "vitest";
import { A, AIRLINER, CYCLE_S, EVENT_GAP_S, PARKED_STAND, RWY_DIR, SCHEDULE, ambientState, landingPose, standPt, takeoffPose, taxiInPath, taxiOutPath, taxiPose, yawOf } from "./flightPaths";

const RWY_YAW = yawOf(RWY_DIR.x, RWY_DIR.y);
const angleDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe("aircraft paths", () => {
  it("never jump: the ambient airliner moves smoothly through a whole cycle", () => {
    let prev = ambientState(0);
    let worst = 0;
    for (let t = 0.1; t <= CYCLE_S * 2; t += 0.1) {
      const s = ambientState(t);
      // Only compare visible→visible frames (the aircraft is far beyond the fog while "away").
      if (s.visible && prev.visible) {
        const d = Math.hypot(s.pose.x - prev.pose.x, s.pose.y - prev.pose.y, s.pose.z - prev.pose.z);
        worst = Math.max(worst, d);
      }
      prev = s;
    }
    // ≤ 20 m per 0.1 s (< 200 m/s, faster than any real take-off or approach) — no teleports.
    expect(worst).toBeLessThan(20);
  });

  it("appears and disappears only far away (beyond the fog), never near the airport", () => {
    let prev = ambientState(0);
    for (let t = 0.1; t <= CYCLE_S; t += 0.1) {
      const s = ambientState(t);
      if (s.visible !== prev.visible) {
        const p = s.visible ? s.pose : prev.pose;
        expect(Math.hypot(p.x - A.runway.x, p.z - A.runway.z)).toBeGreaterThan(900);
      }
      prev = s;
    }
  });

  it("rolls along the runway heading with wheels on the ground, then climbs", () => {
    for (let f = 0; f <= 0.4; f += 0.02) {
      const p = takeoffPose(f);
      expect(p.y).toBe(0);
      expect(angleDiff(p.yaw, RWY_YAW)).toBeLessThan(1e-6);
    }
    expect(takeoffPose(1).y).toBeGreaterThan(200);
  });

  it("lands on the runway heading and stops on the runway", () => {
    for (let f = 0; f <= 1; f += 0.05) expect(angleDiff(landingPose(f).yaw, RWY_YAW)).toBeLessThan(1e-6);
    const end = landingPose(1);
    expect(end.y).toBe(0);
    const along = (end.x - A.runway.x) * RWY_DIR.x + (end.z - A.runway.z) * RWY_DIR.y;
    expect(Math.abs(along)).toBeLessThan(A.runway.length / 2);
  });

  it("taxis inside the airside fence", () => {
    const air = A.airside;
    for (const path of [taxiOutPath(0), taxiInPath(0), taxiOutPath(2), taxiInPath(2)])
      for (let f = 0; f <= 1; f += 0.02) {
        const p = taxiPose(path, f);
        expect(p.x).toBeGreaterThanOrEqual(air.x);
        expect(p.x).toBeLessThanOrEqual(air.x + air.w);
        expect(p.z).toBeGreaterThanOrEqual(air.z);
        expect(p.z).toBeLessThanOrEqual(air.z + air.d);
        expect(p.y).toBe(0);
      }
  });

  it("has a departure or an arrival every ~2½ minutes (configurable)", () => {
    expect(EVENT_GAP_S).toBeGreaterThanOrEqual(120);
    expect(EVENT_GAP_S).toBeLessThanOrEqual(180);
    expect(CYCLE_S).toBeCloseTo(2 * EVENT_GAP_S, 6);
    for (const [, s] of SCHEDULE) expect(s).toBeGreaterThan(0);
    // Event times: take-off roll start and touchdown (72% through the landing phase).
    let t = 0;
    const at: Record<string, number> = {};
    for (const [phase, s] of SCHEDULE) {
      if (!(phase in at)) at[phase] = t;
      t += s;
    }
    const departure = at.takeoff!;
    const arrival = at.landing! + 30 * 0.72;
    expect(arrival - departure).toBeCloseTo(EVENT_GAP_S, 6);
    expect(departure + CYCLE_S - arrival).toBeCloseTo(EVENT_GAP_S, 6);
  });
});

describe("apron clearances", () => {
  // A taxiing airliner is approximated by a disc of half its span around its centre; parked aircraft by their
  // fuselage segment (nose to tail) — the taxiing wingtip must stay outside both, with a small margin.
  const segDist = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => {
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  };
  const parked = standPt(PARKED_STAND);
  const tail = { x: parked.x, z: parked.y - AIRLINER.length / 2 };
  const nose = { x: parked.x, z: parked.y + AIRLINER.length / 2 };

  it("taxiing to and from stands 0 and 2 never reaches the airliner parked at stand 1", () => {
    for (const stand of [0, 2])
      for (const path of [taxiOutPath(stand), taxiInPath(stand)])
        for (let f = 0; f <= 1; f += 0.005) {
          const p = taxiPose(path, f);
          // Near its own stand the aircraft is on the lead-in line, nose-in, so only check the lateral wingspan.
          const d = segDist(p.x, p.z, tail.x, tail.z, nose.x, nose.z);
          expect(d, `stand ${stand} f ${f.toFixed(3)}`).toBeGreaterThan(AIRLINER.span / 2 + 0.5);
        }
  });

  it("taxiing stays clear of the private jets", () => {
    for (const path of [taxiOutPath(0), taxiInPath(0), taxiOutPath(2), taxiInPath(2)])
      for (let f = 0; f <= 1; f += 0.005) {
        const p = taxiPose(path, f);
        for (const s of A.privateStands) expect(Math.hypot(p.x - s.x, p.z - s.z), `f ${f}`).toBeGreaterThan(AIRLINER.span / 2 + 8);
      }
  });

  it("parked aircraft sit on the apron, which reaches the terminal", () => {
    for (const s of A.stands) {
      expect(s.x - AIRLINER.span / 2).toBeGreaterThanOrEqual(A.apron.x - 1);
      expect(s.x + AIRLINER.span / 2).toBeLessThanOrEqual(A.apron.x + A.apron.w + 1);
      expect(s.z + AIRLINER.length / 2).toBeLessThanOrEqual(A.apron.z + A.apron.d);
    }
    expect(A.apron.z + A.apron.d).toBeGreaterThanOrEqual(180); // terminal's airside face
  });
});
