// Cityboy: an original three-lane endless runner on a Port Harcourt-style road (flyover pillars, bus stops,
// market stalls, danfos). Pure, deterministic game logic shared by the phone game (client) and the server,
// which re-derives what a run could legitimately have reached from the seed it issued and the elapsed time.
// Genre conventions only (lanes, jump, slide, coins, speed ramp); no third-party game content.

export const LANES = 3;
export const ROW_GAP_MIN = 14; // metres between obstacle rows at the start (grows with speed)
export const CHUNK = 60; // metres generated per chunk

export type ObstacleKind = "barrier" | "sign" | "danfo";
/** barrier: low — jump over it. sign: high — slide under it. danfo: full height — change lane. */
export interface Obstacle {
  z: number;
  lane: number;
  kind: ObstacleKind;
}
export interface Coin {
  z: number;
  lane: number;
}

/** Small deterministic PRNG (mulberry32). */
export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Speed in m/s after t seconds: starts at 11, ramps gently, caps at 28. */
export const speedAt = (t: number) => Math.min(28, 11 + 0.22 * t);

/** Distance covered after t seconds of running at full speed (the most a run can reach). */
export function maxDistance(t: number): number {
  const tCap = (28 - 11) / 0.22;
  if (t <= tCap) return 11 * t + 0.11 * t * t;
  return 11 * tCap + 0.11 * tCap * tCap + 28 * (t - tCap);
}

/** Time needed to reach a distance at full speed (inverse of maxDistance). */
export function minTimeFor(distance: number): number {
  let lo = 0;
  let hi = 3600;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (maxDistance(mid) < distance) lo = mid;
    else hi = mid;
  }
  return hi;
}

/**
 * The course: obstacle rows and coins up to `until` metres, deterministic from the seed. Fairness: every
 * row leaves at least one lane free of danfos (and a jump/slide answer for the rest), and rows are spaced
 * further apart as speed rises so there's always time to react.
 */
export function course(seed: number, until: number): { obstacles: Obstacle[]; coins: Coin[] } {
  const rand = seeded(seed);
  const obstacles: Obstacle[] = [];
  const coins: Coin[] = [];
  let z = 40; // a calm start
  while (z < until) {
    // Spacing grows with the speed you'd have at this distance (≈ 1.1 s of reaction time minimum).
    const v = speedAt(minTimeFor(z));
    const gap = Math.max(ROW_GAP_MIN, v * 1.1) + rand() * 10;
    const blockedLanes = rand() < 0.35 ? 2 : 1;
    const lanes = [0, 1, 2].sort(() => rand() - 0.5).slice(0, blockedLanes);
    const free = [0, 1, 2].filter((l) => !lanes.includes(l));
    for (const lane of lanes) {
      const r = rand();
      // With two lanes blocked, at most one danfo, so a free lane or a jump/slide answer always exists.
      const kind: ObstacleKind = r < 0.4 ? "barrier" : r < 0.7 ? "sign" : blockedLanes === 2 && obstacles.some((o) => o.z === z && o.kind === "danfo") ? "barrier" : "danfo";
      obstacles.push({ z, lane, kind });
    }
    // A short coin line in a free lane between rows.
    const cl = free[Math.floor(rand() * free.length)] ?? 1;
    for (let k = 1; k <= 4; k++) coins.push({ z: z + (gap * k) / 5, lane: cl });
    z += gap;
  }
  return { obstacles, coins };
}

export interface RunnerState {
  lane: number;
  /** Height of the jump (m); > 0 while airborne. */
  y: number;
  sliding: boolean;
}

/** Does the runner (at the obstacle's row) hit it? */
export function hits(s: RunnerState, o: Obstacle): boolean {
  if (s.lane !== o.lane) return false;
  if (o.kind === "barrier") return s.y < 0.9; // jump clears a barrier
  if (o.kind === "sign") return !s.sliding; // slide under a sign
  return true; // a danfo blocks the lane
}

/** Score for a finished run (the server recomputes it; client scores are never trusted). */
export const runScore = (distance: number, coins: number) => Math.floor(distance) + coins * 10;

/** Game-money reward for a run: small, capped per run and per day (server-enforced). */
export const CITYBOY_REWARD = { perCoin: 5, per100m: 10, maxPerRun: 1_500, maxPerDay: 6_000 };
export function runReward(distance: number, coins: number): number {
  return Math.min(CITYBOY_REWARD.maxPerRun, coins * CITYBOY_REWARD.perCoin + Math.floor(distance / 100) * CITYBOY_REWARD.per100m);
}

/** Coins that exist on the course before a distance (a run can't have collected more). */
export function coinsAvailable(seed: number, distance: number): number {
  return course(seed, distance + CHUNK).coins.filter((c) => c.z <= distance).length;
}
