// Original procedural buildings for the southern landmarks: a stadium bowl, a cathedral, a government house,
// a conference centre, refinery tanks and a flare stack, port cranes, wharf boats and a memorial obelisk.
// Sizes match PREFAB_DIMS (front faces +z, origin at the footprint centre). None copies a real building's
// design: they are generic, recognisable types in a Port Harcourt palette.
import * as THREE from "three";
import { Builder, type PrefabGeometry } from "./builder";

const GLASS = "#2c4a63";

/** Stadium: oval stands around a pitch, floodlight masts, a covered main stand on the south (front) side. 110 × 80. */
function stadium(): PrefabGeometry {
  const b = new Builder();
  b.box(68, 0.12, 44, 0, 0.02, 0, "#3f8f3a"); // pitch
  for (let i = -3; i <= 3; i++) b.box(4.8, 0.13, 44, i * 9.6, 0.02, 0, i % 2 ? "#4a9b43" : "#3f8f3a");
  b.box(0.2, 0.14, 44, 0, 0.03, 0, "#f8fafc").box(68, 0.14, 0.2, 0, 0.03, -21.9, "#f8fafc").box(68, 0.14, 0.2, 0, 0.03, 21.9, "#f8fafc");
  for (const x of [-33.9, 33.9]) b.box(0.2, 0.14, 44, x, 0.03, 0, "#f8fafc");
  b.cyl(6, 6, 0.15, 0, 0.02, 0, "#f8fafc", 32).cyl(5.8, 5.8, 0.16, 0, 0.02, 0, "#3f8f3a", 32);
  for (const x of [-34, 34]) b.box(0.15, 2.4, 7.3, x + Math.sign(x) * 1.2, 0, 0, "#f8fafc"); // goals
  // Terraced stands: three tiers per side, stepping back and up.
  const tier = (w: number, d: number, x: number, z: number, rot: number, color: string) => {
    for (let k = 0; k < 4; k++) b.box(w, 1.6, d, x + Math.sin(rot) * k * 3, k * 1.6, z + Math.cos(rot) * k * 3, k % 2 ? color : "#cbd5e1", { ry: rot });
  };
  tier(80, 3, 0, -26, Math.PI, "#b91c1c"); // north
  tier(80, 3, 0, 26, 0, "#b91c1c"); // south (main)
  tier(3, 50, -40, 0, -Math.PI / 2, "#0f766e");
  tier(3, 50, 40, 0, Math.PI / 2, "#0f766e");
  // Main-stand roof and back wall.
  b.box(84, 0.5, 14, 0, 12, 31, "#e5e7eb").box(84, 12, 1, 0, 0, 38.5, "#d6d3d1");
  for (let x = -40; x <= 40; x += 10) b.cyl(0.35, 0.35, 12, x, 0, 37.5, "#94a3b8", 8);
  // Outer walls and entrance gate on the front.
  b.box(108, 6, 1, 0, 0, -39, "#d6d3d1").box(1, 6, 78, -54, 0, 0, "#d6d3d1").box(1, 6, 78, 54, 0, 0, "#d6d3d1");
  b.box(14, 7, 2, 0, 0, 39.5, "#7f1d1d").box(8, 4.4, 2.1, 0, 0, 39.6, "#1f2937");
  // Floodlight masts in the corners.
  for (const [x, z] of [[-50, -35], [50, -35], [-50, 35], [50, 35]] as const) {
    b.cyl(0.4, 0.5, 20, x, 0, z, "#9ca3af", 8);
    b.box(4, 2, 0.6, x, 20, z, "#e5e7eb").glowBox(3.6, 1.6, 0.1, x, 20.2, z + (z < 0 ? 0.32 : -0.32), "#fffbe6");
  }
  return b.build();
}

/** Cathedral: long nave with buttresses, a tall front tower with a spire, rose window. 22 × 40. */
function cathedral(): PrefabGeometry {
  const b = new Builder();
  const wall = "#f1e6cf";
  const trim = "#c8a96a";
  b.box(18, 11, 32, 0, 0, -3, wall).gable(18, 6, 32, 0, 11, -3, wall);
  b.pitchedRoof(18, 32.6, 6, 0, 11, -3, "#7c2d12", 0.7);
  for (let z = -17; z <= 11; z += 4) for (const x of [-9.4, 9.4]) {
    b.box(1.2, 8, 1.4, x, 0, z, trim);
    b.box(0.08, 5, 1.6, x * 0.96, 3, z + 2, "#3b5b8a");
  }
  // Front tower and spire.
  b.box(8, 22, 8, 0, 0, 15, "#f5ecd8").box(8.6, 0.6, 8.6, 0, 22, 15, trim);
  b.cyl(0, 4.6, 7, 0, 22.6, 15, "#7c2d12", 8, { ry: Math.PI / 8 });
  b.box(0.3, 2.6, 0.3, 0, 29.4, 15, "#f8fafc").box(1.5, 0.3, 0.3, 0, 31, 15, "#f8fafc");
  b.cyl(2, 2, 0.2, 0, 13, 19.05, "#3b5b8a", 16, { rx: Math.PI / 2 }); // rose window
  b.box(3, 5.5, 0.2, 0, 0, 19.1, "#4a2f1d").gable(3, 1.5, 0.2, 0, 5.5, 19.1, "#4a2f1d");
  b.box(10, 0.3, 4, 0, 0, 21, "#d6d0c4").box(8, 0.3, 2.5, 0, 0.3, 20.4, "#ddd7cb");
  return b.build();
}

/** Government house: a white two-storey block with a central portico and flat parapet roof. 44 × 26. */
function govhouse(): PrefabGeometry {
  const b = new Builder();
  const wall = "#f8f6f1";
  b.box(42, 0.8, 24, 0, 0, 0, "#cfc8bb");
  b.box(40, 10, 18, 0, 0.8, -2, wall).box(40.8, 1, 18.8, 0, 10.8, -2, "#d9d2c3");
  b.box(14, 12, 8, 0, 0.8, 9, wall).box(15, 1.2, 9, 0, 12.8, 9, "#d9d2c3").gable(15, 3, 9, 0, 14, 9, "#e9e3d6");
  for (let i = 0; i < 6; i++) b.cyl(0.45, 0.5, 12, -6.25 + i * 2.5, 0.8, 13, "#ffffff", 12);
  for (let y = 2.6; y < 10; y += 4) for (let x = -18; x <= 18; x += 3) if (Math.abs(x) > 8) b.box(1.6, 2.2, 0.08, x, y, 7.02, GLASS);
  b.box(3, 4, 0.1, 0, 0.8, 13.1, "#5b3a22");
  b.box(16, 0.4, 3, 0, 0, 14.5, "#d6d0c4");
  b.cyl(0.06, 0.06, 4, 0, 15.6, 9, "#e5e7eb", 6).box(1.6, 1, 0.04, 0.8, 18.5, 9, "#16a34a"); // flag
  return b.build();
}

/** Conference centre: a wide glass hall under a shallow dome, entrance canopy. 46 × 34. */
function conference(): PrefabGeometry {
  const b = new Builder();
  b.box(46, 0.6, 34, 0, 0, 0, "#cbd5e1");
  b.box(42, 10, 28, 0, 0.6, -1, "#e2e8f0");
  b.box(40, 8.4, 0.12, 0, 1.2, 13.06, "#3d6a8a");
  for (let x = -20; x <= 20; x += 4) b.box(0.3, 9.4, 0.3, x, 0.6, 13.2, "#f1f5f9");
  const dome = new THREE.SphereGeometry(14, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2.6);
  dome.scale(1.3, 0.55, 0.9);
  b.geom(dome, "#94a3b8", 0, 10.6, -1);
  b.box(24, 0.6, 7, 0, 7, 16.5, "#f8fafc");
  for (const x of [-11, 11]) b.cyl(0.4, 0.4, 7, x, 0, 19.5, "#e2e8f0", 10);
  b.box(30, 0.3, 4, 0, 0, 18, "#d6d3d1");
  return b.build();
}

/** Refinery storage tank with a walkway ring and stair. 16 × 16. */
function refinerytank(): PrefabGeometry {
  const b = new Builder();
  b.cyl(7.4, 7.6, 0.4, 0, 0, 0, "#9ca3af", 28);
  b.cyl(7, 7, 10, 0, 0.4, 0, "#e5e7eb", 28);
  b.cyl(7.05, 7.05, 0.5, 0, 6, 0, "#b91c1c", 28);
  b.cyl(6.8, 7, 1.2, 0, 10.4, 0, "#d1d5db", 28);
  for (let k = 0; k < 10; k++) b.box(0.9, 0.12, 1.4, Math.cos((k / 10) * Math.PI * 0.8) * 7.4, k * 1.05, Math.sin((k / 10) * Math.PI * 0.8) * 7.4, "#6b7280", { ry: -(k / 10) * Math.PI * 0.8 });
  return b.build();
}

/** Flare stack: a lattice-wrapped tower with a (glowing) flame at the top. 4 × 34. */
function flare(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.6, 0.9, 32, 0, 0, 0, "#9ca3af", 10);
  for (let y = 2; y < 30; y += 4) b.cyl(1.6, 1.6, 0.2, 0, y, 0, "#6b7280", 6);
  for (const a of [0, 2.1, 4.2]) b.box(0.2, 30, 0.2, Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6, "#6b7280");
  b.glowGeom(new THREE.ConeGeometry(0.9, 2.6, 8).translate(0, 1.3, 0), "#fb923c", 0, 32, 0);
  b.glowGeom(new THREE.ConeGeometry(0.45, 1.6, 8).translate(0, 0.8, 0), "#fde68a", 0, 32.4, 0);
  return b.build();
}

/** Ship-to-shore container crane on rails, boom over the quay (front, +z). 14 × 24. */
function crane(): PrefabGeometry {
  const b = new Builder();
  const blue = "#1d4ed8";
  for (const x of [-6, 6]) for (const z of [-8, 2]) b.box(1, 22, 1, x, 0, z, blue);
  for (const z of [-8, 2]) b.box(13, 1, 1, 0, 21, z, blue);
  for (const x of [-6, 6]) b.box(1, 1, 11, x, 21, -3, blue);
  b.box(4, 24, 3, 0, 0, -10, "#2563eb"); // back legs/tower
  b.box(3, 1.2, 34, 0, 23, 3, "#1e3a8a"); // boom
  b.box(5, 3, 4, 0, 24, -6, "#e5e7eb").box(4.8, 1.4, 0.08, 0, 25, -3.95, GLASS);
  b.box(2.4, 0.6, 3, 0, 18, 12, "#f59e0b");
  for (const x of [-6, 6]) b.box(1.6, 0.6, 12, x, 0, -3, "#374151");
  return b.build();
}

/** Wooden passenger boat (moored). 2 × 8. */
function boat(v: number): PrefabGeometry {
  const b = new Builder();
  const hull = ["#1e40af", "#b91c1c", "#047857"][v % 3]!;
  const shape = new THREE.Shape([new THREE.Vector2(-1, -4), new THREE.Vector2(1, -4), new THREE.Vector2(1, 3), new THREE.Vector2(0, 4), new THREE.Vector2(-1, 3)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.8, bevelEnabled: false });
  g.rotateX(Math.PI / 2).translate(0, 0.8, 0);
  b.geom(g, hull, 0, -0.35, 0);
  b.box(1.7, 0.08, 6.6, 0, 0.42, -0.3, "#8b6a46");
  b.box(1.6, 1.1, 2.6, 0, 0.5, -0.8, "#f8fafc").box(1.8, 0.1, 3, 0, 1.6, -0.8, "#0f766e");
  b.box(0.4, 0.4, 0.4, 0, 0.5, -3.6, "#374151");
  return b.build();
}

/** Memorial obelisk on a stepped plinth. 4 × 11. */
function obelisk(): PrefabGeometry {
  const b = new Builder();
  b.box(4, 0.5, 4, 0, 0, 0, "#cbd5e1").box(3, 0.6, 3, 0, 0.5, 0, "#d6d3d1");
  b.cyl(0.55, 0.95, 8.5, 0, 1.1, 0, "#e7e5e4", 4, { ry: Math.PI / 4 });
  b.cyl(0, 0.55, 1, 0, 9.6, 0, "#a8a29e", 4, { ry: Math.PI / 4 });
  b.box(1.8, 0.8, 0.05, 0, 0.6, 1.52, "#78716c");
  return b.build();
}

export const LANDMARK_BUILDERS: Record<string, (variant: number) => PrefabGeometry> = {
  "pf.stadium": stadium,
  "pf.cathedral": cathedral,
  "pf.govhouse": govhouse,
  "pf.conference": conference,
  "pf.refinerytank": refinerytank,
  "pf.flare": flare,
  "pf.crane": crane,
  "pf.boat": boat,
  "pf.obelisk": obelisk,
};
