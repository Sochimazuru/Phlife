// Aircraft paths and the ambient airport schedule. Pure maths (three.js vectors only, no DOM), shared by the
// renderer and unit tests. Runway 03/21 at heading 030°; take-off and landing both use runway 03.
import * as THREE from "three";
import { WORLD } from "@phlife/shared";

export const A = WORLD.airport!;
const DEG = Math.PI / 180;
/** Runway direction (take-off and landing both use runway 03, towards the north-north-east). */
export const RWY_DIR = new THREE.Vector2(Math.sin(A.runway.heading * DEG), -Math.cos(A.runway.heading * DEG));
export const RWY_C = new THREE.Vector2(A.runway.x, A.runway.z);
export const THRESHOLD = RWY_C.clone().addScaledVector(RWY_DIR, -A.runway.length / 2);
export const RWY_END = RWY_C.clone().addScaledVector(RWY_DIR, A.runway.length / 2);
export const TWY_C = new THREE.Vector2(A.taxiway.x, A.taxiway.z);
export const TWY_A = TWY_C.clone().addScaledVector(RWY_DIR, -A.taxiway.length / 2);
export const TWY_B = TWY_C.clone().addScaledVector(RWY_DIR, A.taxiway.length / 2);
/** Where the apron joins the taxiway. */
export const APRON_JOIN = (() => {
  const p = new THREE.Vector2(A.apron.x + 14, A.apron.z + 12);
  const s = p.clone().sub(TWY_C).dot(RWY_DIR);
  return TWY_C.clone().addScaledVector(RWY_DIR, s);
})();
/** Object yaw so a +z-nosed model points along a 2D direction. */
export const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz);

export interface Pose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Fraction of full rotor/engine effect (unused by jets). */
  speed: number;
}

type V2 = THREE.Vector2;
export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Point and heading along a 2D polyline at fraction f (by length). */
function along(pts: V2[], f: number): { p: V2; dir: V2 } {
  const lens = pts.slice(1).map((p, i) => p.distanceTo(pts[i]!));
  const total = lens.reduce((a, b) => a + b, 0);
  let s = THREE.MathUtils.clamp(f, 0, 1) * total;
  for (let i = 0; i < lens.length; i++) {
    if (s <= lens[i]! || i === lens.length - 1) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const t = lens[i]! ? Math.min(1, s / lens[i]!) : 1;
      return { p: a.clone().lerp(b, t), dir: b.clone().sub(a).normalize() };
    }
    s -= lens[i]!;
  }
  return { p: pts[pts.length - 1]!.clone(), dir: new THREE.Vector2(0, 1) };
}
export const pose2 = (p: V2, dir: V2, y = 0, pitch = 0, speed = 0): Pose => ({ x: p.x, y, z: p.y, yaw: yawOf(dir.x, dir.y), pitch, speed });

export const standPt = (i: number) => new THREE.Vector2(A.stands[i % A.stands.length]!.x, A.stands[i % A.stands.length]!.z);
/** Airliner footprint after scaling (pf.airliner × 0.72): used for apron clearances. */
export const AIRLINER = { length: 28.8, span: 20.9 } as const;
/** The apron taxilane runs this far in front of the stands: clear of a parked airliner's tail plus half a
 *  taxiing airliner's span and a margin, so aircraft never overlap on the apron. */
export const TAXILANE_OFFSET = Math.ceil(AIRLINER.length / 2 + AIRLINER.span / 2 + 1.5);
export const standOut = (i: number) => standPt(i).add(new THREE.Vector2(0, -TAXILANE_OFFSET));

/** After push-back: apron → taxiway → hold → runway threshold. */
export function taxiOutPath(stand = 0): V2[] {
  return [standOut(stand), APRON_JOIN, TWY_A, THRESHOLD.clone().addScaledVector(RWY_DIR, -3), THRESHOLD.clone()];
}
/** Runway exit → taxiway → stand. */
export function taxiInPath(stand = 0): V2[] {
  const exit = RWY_END.clone().addScaledVector(RWY_DIR, -24);
  return [exit, TWY_B, APRON_JOIN, standOut(stand), standPt(stand)];
}

/** Take-off: roll from the threshold, rotate at 60% of the runway, climb out to `far` metres. f ∈ [0,1]. */
export function takeoffPose(f: number, far = 1600): Pose {
  const roll = A.runway.length * 0.62;
  const climbLen = far;
  const total = roll + climbLen;
  // Accelerating: distance ∝ t² over the roll, then steady climb.
  const tRoll = 0.4;
  let s: number;
  if (f < tRoll) s = roll * (f / tRoll) ** 2;
  else s = roll + climbLen * ((f - tRoll) / (1 - tRoll));
  const p = THRESHOLD.clone().addScaledVector(RWY_DIR, s);
  const climb = Math.max(0, s - roll);
  const y = climb * 0.16 + climb * climb * 0.00008;
  const pitch = s > roll * 0.9 ? Math.min(0.22, (s - roll * 0.9) * 0.01) : 0;
  return pose2(p, RWY_DIR, y, pitch, Math.min(1, s / total + 0.3));
}

/** Landing: from `far` metres out on the extended centreline down to touchdown, then roll-out. */
export function landingPose(f: number, far = 1600): Pose {
  const touchdown = THRESHOLD.clone().addScaledVector(RWY_DIR, 28);
  const stop = RWY_END.clone().addScaledVector(RWY_DIR, -24);
  const tAir = 0.72;
  if (f < tAir) {
    const k = f / tAir;
    const dist = far * (1 - k);
    const p = touchdown.clone().addScaledVector(RWY_DIR, -dist);
    // 3° glide slope, flaring in the last 40 m.
    const y = dist * Math.tan(3 * DEG) + (dist < 40 ? 0 : 0);
    return pose2(p, RWY_DIR, Math.max(0, y), dist < 40 ? 0.06 : -0.02, 0.8);
  }
  const k = smooth((f - tAir) / (1 - tAir));
  const p = touchdown.clone().lerp(stop, 1 - (1 - k) * (1 - k));
  return pose2(p, RWY_DIR, 0, 0, 0.5 * (1 - k));
}

export function taxiPose(path: V2[], f: number): Pose {
  const { p, dir } = along(path, smooth(f));
  return pose2(p, dir, 0, 0, 0.2);
}


/** Object pose from a pose (applied by the renderer). */
export type PoseFn = (f: number) => Pose;

/**
 * Ambient airport schedule: one airliner departs, then arrives, with the two events (take-off roll start and
 * touchdown) EVENT_GAP_S apart, so there's a departure or an arrival roughly every 2½ minutes. Ground phases
 * use stand 0; a second airliner stays parked at stand 1 (so the airport never looks empty, even while the
 * ambient one is away); player flights use stand 2.
 */
export const EVENT_GAP_S = 150;
export const SCHEDULE: readonly (readonly [phase: string, seconds: number])[] = [
  ["parked", 30],
  ["pushback", 12],
  ["taxiOut", 36],
  ["lineup", 6],
  ["takeoff", 26],
  ["away", EVENT_GAP_S - 26 - 30 * 0.72],
  ["landing", 30],
  ["taxiIn", 34],
  ["parked", 2 * EVENT_GAP_S - (30 + 12 + 36 + 6) - 26 - (EVENT_GAP_S - 26 - 30 * 0.72) - 30 - 34],
];
export const CYCLE_S = SCHEDULE.reduce((a, [, s]) => a + s, 0);
export const AMBIENT_STAND = 0;
export const PARKED_STAND = 1;
export const PLAYER_STAND = 2;

/** Where the ambient airliner is at time t (seconds, any value; the schedule repeats). */
export function ambientState(t: number): { phase: string; f: number; visible: boolean; pose: Pose } {
  let s = ((t % CYCLE_S) + CYCLE_S) % CYCLE_S;
  const nose = new THREE.Vector2(0, 1); // parked nose-in, facing the terminal (south)
  for (const [phase, len] of SCHEDULE) {
    if (s > len) {
      s -= len;
      continue;
    }
    const f = len ? s / len : 0;
    const st = AMBIENT_STAND;
    const pose =
      phase === "parked"
        ? pose2(standPt(st), nose)
        : phase === "pushback"
          ? pose2(standPt(st).lerp(standOut(st), smooth(f)), nose)
          : phase === "taxiOut"
            ? taxiPose(taxiOutPath(st), f)
            : phase === "lineup"
              ? pose2(THRESHOLD, RWY_DIR)
              : phase === "takeoff"
                ? takeoffPose(f)
                : phase === "landing"
                  ? landingPose(f)
                  : phase === "taxiIn"
                    ? taxiPose(taxiInPath(st), f)
                    : landingPose(0);
    return { phase, f, visible: phase !== "away", pose };
  }
  return { phase: "parked", f: 0, visible: true, pose: pose2(standPt(AMBIENT_STAND), nose) };
}
