// ?debug=routes — draws the lane centre-lines vehicles drive (both directions of every road edge), aircraft
// taxi/take-off/landing paths and the airside fence. Off in normal play.
import * as THREE from "three";
import { WORLD, buildRoadGraph, routeBetween } from "@phlife/shared";
import { A, landingPose, takeoffPose, taxiInPath, taxiOutPath, taxiPose } from "./flightPaths";

export function buildDebugRoutes(): THREE.Group {
  const group = new THREE.Group();
  group.name = "debug-routes";
  const g = buildRoadGraph(WORLD);
  const lanes: number[] = [];
  for (const [i, edges] of g.adj)
    for (const e of edges) {
      const r = routeBetween(g, g.nodes[i]!, g.nodes[e.to]!);
      if (!r) continue;
      for (let k = 1; k < r.points.length; k++) lanes.push(r.points[k - 1]!.x, 0.4, r.points[k - 1]!.z, r.points[k]!.x, 0.4, r.points[k]!.z);
    }
  const line = (pts: number[], color: string) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    const m = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, depthTest: false }));
    m.renderOrder = 10;
    group.add(m);
  };
  line(lanes, "#22d3ee");
  const air: number[] = [];
  const add = (f: (t: number) => { x: number; y: number; z: number }) => {
    let prev = f(0);
    for (let t = 0.02; t <= 1.0001; t += 0.02) {
      const p = f(t);
      air.push(prev.x, prev.y + 0.5, prev.z, p.x, p.y + 0.5, p.z);
      prev = p;
    }
  };
  for (const s of [0, 2]) {
    add((t) => taxiPose(taxiOutPath(s), t));
    add((t) => taxiPose(taxiInPath(s), t));
  }
  add((t) => takeoffPose(t, 600));
  add((t) => landingPose(t, 600));
  line(air, "#f59e0b");
  const f = A.airside;
  line([f.x, 0.5, f.z, f.x + f.w, 0.5, f.z, f.x + f.w, 0.5, f.z, f.x + f.w, 0.5, f.z + f.d, f.x + f.w, 0.5, f.z + f.d, f.x, 0.5, f.z + f.d, f.x, 0.5, f.z + f.d, f.x, 0.5, f.z], "#ef4444");
  return group;
}
