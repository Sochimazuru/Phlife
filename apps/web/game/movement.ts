// Phaser-free movement logic so it can be unit-tested.
import { CITY_NAV, TILE, isWalkableTile, navWalkable, type NavGrid, type T } from "@phlife/shared";

export interface Point {
  x: number;
  y: number;
}

export interface Walker extends Point {
  path: Point[];
}

export interface StepResult {
  moved: boolean;
  arrived: boolean;
  blocked: boolean;
}

const SUB_STEP_S = 0.05;
const MAX_FRAME_MS = 500;
const ARRIVE_PX = 3;

/**
 * Advance a walker by real elapsed time. `dir` (keyboard) overrides the path. Movement is split into
 * ≤50 ms sub-steps with collision checks so low frame rates neither slow the walk nor skip walls,
 * and steps are clamped so waypoints are never overshot.
 */
export function advance(w: Walker, dir: Point | null, deltaMs: number, speed: number, nav: NavGrid = CITY_NAV, solid?: (x: number, y: number) => boolean): StepResult {
  // Static geometry from the walk grid, plus moving obstacles (vehicles) when given. A step that would start
  // inside a vehicle (one drove into you) is allowed, so you can always walk out of it.
  const isWalkable = (x: number, y: number) => navWalkable(nav, x, y) && (!solid || !solid(x, y) || solid(w.x, w.y));
  const res: StepResult = { moved: false, arrived: false, blocked: false };
  if (dir && (dir.x || dir.y)) w.path = [];
  let remaining = Math.min(Math.max(deltaMs, 0), MAX_FRAME_MS) / 1000;
  while (remaining > 1e-6) {
    let vx: number;
    let vy: number;
    let toTarget = Infinity;
    if (dir && (dir.x || dir.y)) {
      vx = dir.x;
      vy = dir.y;
    } else {
      const next = w.path[0];
      if (!next) break;
      const dx = next.x - w.x;
      const dy = next.y - w.y;
      toTarget = Math.hypot(dx, dy);
      if (toTarget < ARRIVE_PX) {
        w.path.shift();
        if (!w.path.length) {
          res.arrived = true;
          break;
        }
        continue;
      }
      vx = dx;
      vy = dy;
    }
    const len = Math.hypot(vx, vy);
    const step = Math.min(speed * Math.min(remaining, SUB_STEP_S), toTarget);
    remaining -= step / speed; // only the time actually spent walking

    const nx = w.x + (vx / len) * step;
    const ny = w.y + (vy / len) * step;
    if (isWalkable(nx, ny)) {
      w.x = nx;
      w.y = ny;
    } else if (isWalkable(nx, w.y)) {
      w.x = nx;
    } else if (isWalkable(w.x, ny)) {
      w.y = ny;
    } else {
      res.blocked = true;
      w.path = [];
      break;
    }
    res.moved = true;
  }
  return res;
}

/** Is the straight segment between two world-pixel points clear for a walking body? */
export function lineClear(ax: number, ay: number, bx: number, by: number, radius = 10, nav: NavGrid = CITY_NAV): boolean {
  const len = Math.hypot(bx - ax, by - ay);
  const steps = Math.max(1, Math.ceil(len / 4));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!navWalkable(nav, ax + (bx - ax) * t, ay + (by - ay) * t, radius)) return false;
  }
  return true;
}

/**
 * 8-neighbour A* on the tile grid (no corner cutting), then string-pulled so the walk follows straight
 * lines between turning points. Returns waypoint tile coords excluding the start, or null.
 */
export function findPath(sx: number, sy: number, tx: number, ty: number, nav: NavGrid = CITY_NAV): [number, number][] | null {
  if (sx === tx && sy === ty) return [[tx, ty]];
  const { w: MAP_W, h: MAP_H, cells: GRID } = nav;
  const N = MAP_W * MAP_H;
  const start = sy * MAP_W + sx;
  const goal = ty * MAP_W + tx;
  if (goal < 0 || goal >= N || start < 0 || start >= N) return null;
  if (!isWalkableTile(GRID[goal] as T)) return null;
  const open = (i: number) => i >= 0 && i < N && isWalkableTile(GRID[i] as T);
  const g = new Float32Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const closed = new Uint8Array(N);
  const h = (i: number) => {
    const dx = Math.abs((i % MAP_W) - tx);
    const dy = Math.abs(((i / MAP_W) | 0) - ty);
    return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
  };
  // Binary heap of [f, index].
  const heap: number[] = [];
  const fs: number[] = [];
  const push = (i: number, f: number) => {
    heap.push(i);
    fs.push(f);
    let k = heap.length - 1;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (fs[p]! <= fs[k]!) break;
      [heap[p], heap[k]] = [heap[k]!, heap[p]!];
      [fs[p], fs[k]] = [fs[k]!, fs[p]!];
      k = p;
    }
  };
  const pop = () => {
    const top = heap[0]!;
    const lastI = heap.pop()!;
    const lastF = fs.pop()!;
    if (heap.length) {
      heap[0] = lastI;
      fs[0] = lastF;
      let k = 0;
      for (;;) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && fs[l]! < fs[m]!) m = l;
        if (r < heap.length && fs[r]! < fs[m]!) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k]!, heap[m]!];
        [fs[m], fs[k]] = [fs[k]!, fs[m]!];
        k = m;
      }
    }
    return top;
  };
  g[start] = 0;
  push(start, h(start));
  while (heap.length) {
    const i = pop();
    if (i === goal) break;
    if (closed[i]) continue;
    closed[i] = 1;
    const x = i % MAP_W;
    const y = (i / MAP_W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const j = ny * MAP_W + nx;
      if (closed[j] || !open(j)) continue;
      if (dx && dy && (!open(y * MAP_W + nx) || !open(ny * MAP_W + x))) continue; // no corner cutting
      const cost = g[i]! + (dx && dy ? Math.SQRT2 : 1);
      if (cost < g[j]!) {
        g[j] = cost;
        prev[j] = i;
        push(j, cost + h(j));
      }
    }
  }
  if (prev[goal] === -1) return null;
  const cells: [number, number][] = [];
  for (let i = goal; i !== start; i = prev[i]!) cells.push([i % MAP_W, (i / MAP_W) | 0]);
  cells.reverse();
  return smooth(sx, sy, cells, nav);
}

/** String-pulling: keep only the waypoints needed to stay on clear straight lines. */
function smooth(sx: number, sy: number, cells: [number, number][], nav: NavGrid): [number, number][] {
  const c = (t: number) => (t + 0.5) * TILE;
  const out: [number, number][] = [];
  let ax = sx;
  let ay = sy;
  let k = 0;
  while (k < cells.length) {
    let far = k;
    for (let j = cells.length - 1; j > k; j--) {
      if (lineClear(c(ax), c(ay), c(cells[j]![0]), c(cells[j]![1]), 10, nav)) {
        far = j;
        break;
      }
    }
    out.push(cells[far]!);
    [ax, ay] = cells[far]!;
    k = far + 1;
  }
  return out;
}

/** Total length of a walk in world pixels. */
export const pathLength = (from: Point, pts: Point[]) =>
  pts.reduce((acc, p, i) => acc + Math.hypot(p.x - (i ? pts[i - 1]!.x : from.x), p.y - (i ? pts[i - 1]!.y : from.y)), 0);

export const pathToPoints = (path: [number, number][]): Point[] => path.map(([x, y]) => ({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE }));
