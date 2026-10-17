// Original procedural interior props (counters, pews, gym kit, studio desks, airport fittings …) and
// creator gear. Sizes match PREFAB_DIMS (front faces +z, origin at the footprint centre on the floor).
import * as THREE from "three";
import { Builder, type PrefabGeometry } from "./builder";

const WOOD = "#8a5a36";
const DARK = "#1f2937";
const STEEL = "#9ca3af";
const SCREEN = "#0b1220";

const legs = (b: Builder, w: number, d: number, h: number, color = DARK, t = 0.06) => {
  for (const [x, z] of [[-w / 2 + t, -d / 2 + t], [w / 2 - t, -d / 2 + t], [-w / 2 + t, d / 2 - t], [w / 2 - t, d / 2 - t]] as const) b.box(t, h, t, x, 0, z, color);
};

function counter(): PrefabGeometry {
  const b = new Builder();
  b.box(5, 1.0, 0.9, 0, 0, 0, "#b45309").box(5.1, 0.08, 1.0, 0, 1.0, 0, "#e7e5e4");
  for (let i = 0; i < 4; i++) b.cyl(0.25, 0.22, 0.25, -1.8 + i * 1.2, 1.08, 0, ["#ea580c", "#16a34a", "#b91c1c", "#ca8a04"][i]!, 12);
  return b.build();
}
function locker(): PrefabGeometry {
  const b = new Builder();
  b.box(0.8, 2, 0.6, 0, 0, 0, "#64748b");
  b.box(0.02, 1.9, 0.02, 0, 0.05, 0.31, DARK).box(0.06, 0.12, 0.02, -0.15, 1.0, 0.31, STEEL).box(0.06, 0.12, 0.02, 0.25, 1.0, 0.31, STEEL);
  return b.build();
}
function noticeboard(): PrefabGeometry {
  const b = new Builder();
  b.box(2.4, 1.4, 0.06, 0, 0.9, 0, "#a16207").box(2.2, 1.2, 0.03, 0, 1.0, 0.04, "#d6b98c");
  const notes = ["#fef08a", "#bfdbfe", "#fecaca", "#bbf7d0", "#ffffff"];
  for (let i = 0; i < 7; i++) b.box(0.3, 0.38, 0.01, -0.9 + (i % 4) * 0.6, 1.15 + Math.floor(i / 4) * 0.5, 0.06, notes[i % notes.length]!);
  return b.build();
}
function stage(): PrefabGeometry {
  const b = new Builder();
  b.box(8, 0.6, 3, 0, 0, 0, "#7c2d12").box(8.1, 0.05, 3.1, 0, 0.6, 0, "#57250f");
  b.box(2, 0.2, 0.6, 0, 0, 1.8, "#7c2d12");
  return b.build();
}
function lectern(): PrefabGeometry {
  const b = new Builder();
  b.box(0.7, 1.05, 0.5, 0, 0, 0, WOOD).box(0.8, 0.06, 0.6, 0, 1.08, -0.02, "#6b4226", { rx: -0.25 });
  b.cyl(0.015, 0.015, 0.4, 0, 1.1, 0.1, DARK, 6);
  return b.build();
}
function altar(): PrefabGeometry {
  const b = new Builder();
  b.box(5, 0.3, 2, 0, 0, 0, "#7f1d1d").box(2.4, 0.95, 0.9, 0, 0.3, -0.3, "#f5f5f4").box(2.5, 0.06, 1.0, 0, 1.25, -0.3, "#d4af37");
  b.box(0.08, 0.9, 0.08, 0, 1.31, -0.6, "#d4af37").box(0.5, 0.08, 0.08, 0, 1.9, -0.6, "#d4af37");
  return b.build();
}
function keyboard(): PrefabGeometry {
  const b = new Builder();
  b.box(1.3, 0.12, 0.4, 0, 0.8, 0, DARK).box(1.2, 0.02, 0.18, 0, 0.92, 0.08, "#f8fafc");
  b.box(0.06, 0.8, 0.06, -0.5, 0, 0, STEEL, { rz: 0.3 }).box(0.06, 0.8, 0.06, 0.5, 0, 0, STEEL, { rz: -0.3 });
  return b.build();
}
function pew(): PrefabGeometry {
  const b = new Builder();
  b.box(6, 0.08, 0.45, 0, 0.45, 0.05, WOOD).box(6, 0.55, 0.06, 0, 0.5, -0.25, WOOD).box(0.08, 1.0, 0.65, -2.96, 0, 0, "#6b4226").box(0.08, 1.0, 0.65, 2.96, 0, 0, "#6b4226");
  return b.build();
}
function mihrab(): PrefabGeometry {
  const b = new Builder();
  b.box(3, 4, 0.5, 0, 0, -0.05, "#e7dfcf");
  b.box(1.8, 3, 0.1, 0, 0, 0.21, "#2f6b5c");
  const arch = new THREE.CircleGeometry(0.9, 16, 0, Math.PI);
  b.geom(arch, "#2f6b5c", 0, 3, 0.22);
  b.box(2.2, 0.15, 0.12, 0, 3.95, 0.22, "#d4af37");
  return b.build();
}
function minbar(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 6; i++) b.box(1.1, 0.35 + i * 0.3, 0.3, 0, 0, 0.85 - i * 0.3, WOOD);
  b.box(0.06, 2.3, 2, -0.55, 0, 0, "#6b4226").box(0.06, 2.3, 2, 0.55, 0, 0, "#6b4226").box(1.2, 0.1, 0.5, 0, 2.3, -0.75, "#6b4226");
  return b.build();
}
function prayerlines(): PrefabGeometry {
  const b = new Builder();
  b.box(16, 0.01, 12, 0, 0, 0, "#166534");
  for (let z = -5; z <= 5; z += 1.25) b.box(15.6, 0.012, 0.08, 0, 0.01, z, "#d4af37");
  return b.build();
}
function shoerack(): PrefabGeometry {
  const b = new Builder();
  b.box(3, 0.04, 0.5, 0, 0.3, 0, WOOD).box(3, 0.04, 0.5, 0, 0.65, 0, WOOD).box(3, 0.04, 0.5, 0, 0.98, 0, WOOD);
  for (const x of [-1.45, 0, 1.45]) b.box(0.06, 1, 0.5, x, 0, 0, "#6b4226");
  const shoes = ["#111827", "#7c2d12", "#f8fafc", "#1d4ed8"];
  for (let i = 0; i < 8; i++) b.box(0.25, 0.1, 0.4, -1.2 + i * 0.34, i % 2 ? 0.34 : 0.69, 0, shoes[i % 4]!);
  return b.build();
}
function treadmill(): PrefabGeometry {
  const b = new Builder();
  b.box(0.8, 0.2, 1.8, 0, 0, -0.1, DARK).box(0.62, 0.02, 1.6, 0, 0.2, -0.1, "#374151");
  b.box(0.06, 1.2, 0.06, -0.38, 0.2, 0.75, STEEL).box(0.06, 1.2, 0.06, 0.38, 0.2, 0.75, STEEL).box(0.8, 0.3, 0.2, 0, 1.2, 0.8, DARK);
  b.box(0.4, 0.15, 0.02, 0, 1.3, 0.69, "#22d3ee");
  return b.build();
}
function benchpress(): PrefabGeometry {
  const b = new Builder();
  b.box(0.35, 0.45, 1.4, 0, 0, 0.1, DARK).box(0.38, 0.1, 1.45, 0, 0.45, 0.1, "#b91c1c");
  b.box(0.08, 1.2, 0.08, -0.6, 0, -0.55, STEEL).box(0.08, 1.2, 0.08, 0.6, 0, -0.55, STEEL);
  b.cyl(0.02, 0.02, 1.4, 0, 1.05, -0.55, "#d1d5db", 8, { rz: Math.PI / 2 });
  for (const x of [-0.6, 0.6]) b.cyl(0.22, 0.22, 0.06, x, 1.05, -0.55, "#111111", 14, { rz: Math.PI / 2 });
  return b.build();
}
function dumbbells(): PrefabGeometry {
  const b = new Builder();
  b.box(2.4, 0.06, 0.5, 0, 0.45, 0, DARK).box(2.4, 0.06, 0.5, 0, 0.85, 0, DARK);
  for (const x of [-1.1, 1.1]) b.box(0.06, 0.9, 0.5, x, 0, 0, DARK);
  for (let i = 0; i < 6; i++) for (const y of [0.51, 0.91]) b.cyl(0.07, 0.07, 0.3, -0.9 + i * 0.36, y + 0.07, 0, "#4b5563", 8, { rz: Math.PI / 2 });
  return b.build();
}
function mats(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 6; i++) b.box(0.9, 0.04, 3.6, -2.5 + i, 0, 0, ["#2563eb", "#7c3aed", "#16a34a"][i % 3]!);
  return b.build();
}
function mirrorwall(): PrefabGeometry {
  const b = new Builder();
  b.box(8, 2, 0.06, 0, 0.2, 0, "#cbd5e1").box(8.1, 0.06, 0.08, 0, 2.2, 0, STEEL).box(8.1, 0.06, 0.08, 0, 0.17, 0, STEEL);
  for (let x = -3; x <= 3; x += 2) b.box(0.03, 2, 0.08, x, 0.2, 0.01, STEEL);
  return b.build();
}
function salonchair(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.3, 0.3, 0.06, 0, 0, 0, STEEL, 12).cyl(0.06, 0.06, 0.4, 0, 0.06, 0, STEEL, 8);
  b.box(0.6, 0.15, 0.55, 0, 0.46, 0, DARK).box(0.6, 0.6, 0.12, 0, 0.6, -0.25, DARK).box(0.08, 0.12, 0.5, -0.32, 0.65, 0, "#374151").box(0.08, 0.12, 0.5, 0.32, 0.65, 0, "#374151");
  return b.build();
}
function bigscreen(): PrefabGeometry {
  const b = new Builder();
  b.box(7, 3, 0.15, 0, 0, 0, DARK);
  b.glowBox(6.7, 2.7, 0.03, 0, 0.15, 0.08, "#166534");
  b.glowBox(6.2, 0.04, 0.035, 0, 1.5, 0.09, "#f8fafc").glowBox(0.04, 2.4, 0.035, 0, 0.3, 0.09, "#f8fafc");
  b.glowBox(1.4, 0.3, 0.04, -2.5, 2.45, 0.1, "#0f172a");
  return b.build();
}
function reception(): PrefabGeometry {
  const b = new Builder();
  b.box(5, 1.05, 1.0, 0, 0, 0.1, "#f5f5f4").box(5.1, 0.06, 1.3, 0, 1.05, 0.05, "#a8a29e").box(4.6, 0.4, 0.05, 0, 0.5, 0.62, "#0f766e");
  b.box(0.5, 0.35, 0.05, -1.2, 1.11, -0.2, SCREEN).box(0.5, 0.35, 0.05, 1.2, 1.11, -0.2, SCREEN);
  return b.build();
}
function lift(): PrefabGeometry {
  const b = new Builder();
  b.box(2, 3, 0.2, 0, 0, -0.5, "#d6d3d1").box(1.4, 2.4, 0.05, 0, 0, -0.38, "#cbd5e1").box(0.02, 2.4, 0.06, 0, 0, -0.35, STEEL);
  b.glowBox(0.3, 0.12, 0.03, 0, 2.55, -0.38, "#f59e0b");
  return b.build();
}
function dancefloor(): PrefabGeometry {
  const b = new Builder();
  const cols = ["#7c3aed", "#db2777", "#0891b2", "#ca8a04"];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) b.glowBox(0.96, 0.03, 0.96, -3.5 + i, 0.01, -2.5 + j, cols[(i + j * 3) % 4]!);
  return b.build();
}
function djbooth(): PrefabGeometry {
  const b = new Builder();
  b.box(3, 1.1, 1.2, 0, 0, 0, "#111827").glowBox(2.9, 0.06, 0.05, 0, 0.9, 0.61, "#22d3ee");
  for (const x of [-0.8, 0.8]) b.cyl(0.25, 0.25, 0.05, x, 1.1, 0, "#374151", 18);
  b.box(0.6, 0.06, 0.4, 0, 1.1, 0, "#1f2937");
  return b.build();
}
function speakerstack(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 2; i++) {
    b.box(1.2, 1.15, 1, 0, i * 1.2, 0, "#111111");
    b.cyl(0.32, 0.32, 0.04, 0, i * 1.2 + 0.58, 0.5, "#374151", 18, { rx: Math.PI / 2 });
  }
  return b.build();
}
function bar(): PrefabGeometry {
  const b = new Builder();
  b.box(6, 1.05, 0.8, 0, 0, 0.1, "#3f2a1a").box(6.1, 0.06, 1.0, 0, 1.05, 0.05, "#a16207");
  b.glowBox(5.8, 0.05, 0.05, 0, 0.12, 0.52, "#f472b6");
  for (let i = 0; i < 10; i++) b.cyl(0.05, 0.05, 0.3, -2.6 + i * 0.58, 1.11, -0.2, ["#14532d", "#78350f", "#7f1d1d"][i % 3]!, 8);
  return b.build();
}
function concertstage(): PrefabGeometry {
  const b = new Builder();
  b.box(16, 1.2, 5, 0, 0, 0, "#18181b").box(16.2, 0.06, 5.2, 0, 1.2, 0, "#27272a");
  b.box(0.3, 6, 0.3, -7.8, 1.2, -2.3, STEEL).box(0.3, 6, 0.3, 7.8, 1.2, -2.3, STEEL).box(16, 0.4, 0.4, 0, 7.2, -2.3, STEEL);
  for (let i = 0; i < 6; i++) b.glowBox(0.3, 0.3, 0.3, -6 + i * 2.4, 6.8, -2.1, ["#f472b6", "#22d3ee", "#facc15"][i % 3]!);
  b.glowBox(14, 4.4, 0.05, 0, 1.6, -2.45, "#4c1d95");
  return b.build();
}
function barrier(): PrefabGeometry {
  const b = new Builder();
  b.box(14, 1.0, 0.3, 0, 0, 0, "#52525b").box(14, 0.1, 0.4, 0, 1.0, 0, "#a1a1aa");
  return b.build();
}
function crowdfloor(): PrefabGeometry {
  const b = new Builder();
  b.box(18, 0.01, 8, 0, 0, 0, "#27272a");
  for (let x = -8; x <= 8; x += 2) b.box(0.05, 0.012, 7.6, x, 0.01, 0, "#3f3f46");
  return b.build();
}
function studiodesk(): PrefabGeometry {
  const b = new Builder();
  b.box(4, 0.08, 1.4, 0, 0.75, 0, "#1f2937");
  legs(b, 3.9, 1.3, 0.75, "#111827");
  b.box(2.2, 0.08, 0.6, 0, 0.83, -0.2, "#334155");
  for (let i = 0; i < 16; i++) b.box(0.05, 0.05, 0.25, -0.9 + i * 0.12, 0.91, -0.2, i % 4 ? "#94a3b8" : "#f43f5e");
  for (const x of [-1.4, 1.4]) {
    b.cyl(0.015, 0.015, 0.4, x, 0.83, 0.2, STEEL, 6);
    b.cyl(0.05, 0.05, 0.16, x, 1.2, 0.2, DARK, 10);
  }
  b.box(0.6, 0.4, 0.05, 0, 0.84, 0.45, SCREEN, { rx: -0.3 });
  return b.build();
}
function onair(): PrefabGeometry {
  const b = new Builder();
  b.box(1.4, 0.5, 0.08, 0, 2.2, 0, "#111111").glowBox(1.2, 0.34, 0.03, 0, 2.28, 0.05, "#ef4444");
  return b.build();
}
function glasswall(): PrefabGeometry {
  const b = new Builder();
  b.box(10, 0.9, 0.1, 0, 0, 0, "#334155").box(10, 1.5, 0.04, 0, 0.9, 0, "#7dd3fc").box(10, 0.06, 0.12, 0, 2.4, 0, STEEL);
  return b.build();
}
function hospitalbed(): PrefabGeometry {
  const b = new Builder();
  b.box(0.95, 0.12, 2, 0, 0.5, 0, STEEL).box(0.9, 0.16, 1.9, 0, 0.62, 0, "#f8fafc").box(0.6, 0.1, 0.4, 0, 0.78, -0.7, "#e0f2fe");
  b.box(0.95, 0.6, 0.05, 0, 0.5, -1.0, "#cbd5e1").box(0.95, 0.35, 0.05, 0, 0.5, 1.0, "#cbd5e1");
  legs(b, 0.9, 1.9, 0.5, STEEL, 0.05);
  b.box(0.85, 0.05, 1.2, 0, 0.79, 0.3, "#93c5fd");
  return b.build();
}
function curtain(): PrefabGeometry {
  const b = new Builder();
  b.box(0.04, 0.04, 3, 0, 2.0, 0, STEEL);
  for (let i = 0; i < 10; i++) b.box(0.06, 1.7, 0.3, (i % 2) * 0.04, 0.25, -1.35 + i * 0.3, "#bae6fd");
  return b.build();
}
function whiteboard(): PrefabGeometry {
  const b = new Builder();
  b.box(6, 1.4, 0.06, 0, 0.9, 0, "#f8fafc").box(6.1, 0.05, 0.12, 0, 0.88, 0.03, STEEL);
  b.box(1.8, 0.03, 0.01, -1.6, 1.8, 0.04, "#1d4ed8").box(1.2, 0.03, 0.01, -1.9, 1.6, 0.04, "#1d4ed8").box(2, 0.03, 0.01, 1.2, 1.9, 0.04, "#dc2626");
  return b.build();
}
function deskrow(): PrefabGeometry {
  const b = new Builder();
  b.box(6, 0.05, 0.5, 0, 0.72, -0.15, "#d6b98c");
  for (const x of [-2.9, 0, 2.9]) b.box(0.05, 0.72, 0.45, x, 0, -0.15, STEEL);
  for (let x = -2.4; x <= 2.4; x += 0.8) b.box(0.42, 0.05, 0.4, x, 0.45, 0.25, "#1e3a8a").box(0.42, 0.4, 0.04, x, 0.47, 0.44, "#1e3a8a");
  return b.build();
}
function shopfront(v: number): PrefabGeometry {
  const b = new Builder();
  const c = ["#be185d", "#1d4ed8", "#15803d", "#c2410c", "#7c3aed"][v % 5]!;
  b.box(8, 3.4, 0.2, 0, 0, -1.1, "#f5f5f4").box(0.2, 3.4, 2.4, -3.9, 0, 0, "#e7e5e4").box(0.2, 3.4, 2.4, 3.9, 0, 0, "#e7e5e4");
  b.box(7.6, 0.6, 0.12, 0, 2.8, 1.15, c).box(7.6, 2.6, 0.04, 0, 0.1, 1.15, "#bae6fd");
  for (let i = 0; i < 5; i++) b.box(0.5, 1.4, 0.5, -2.8 + i * 1.4, 0, -0.4, ["#f9a8d4", "#fde68a", "#a7f3d0", "#c7d2fe", "#fecaca"][(i + v) % 5]!);
  return b.build();
}
function checkin(): PrefabGeometry {
  const b = new Builder();
  b.box(3, 1.05, 0.9, 0, 0, 0.15, "#e2e8f0").box(3.1, 0.06, 1.1, 0, 1.05, 0.1, "#0369a1");
  b.box(0.8, 0.3, 0.8, -0.9, 0, -0.35, DARK).box(0.5, 0.35, 0.05, 0.6, 1.11, -0.15, SCREEN);
  b.glowBox(2.6, 0.3, 0.04, 0, 0.6, 0.62, "#0ea5e9");
  return b.build();
}
function depboard(): PrefabGeometry {
  const b = new Builder();
  b.box(5, 1.5, 0.15, 0, 1.6, 0, DARK);
  b.glowBox(4.8, 1.3, 0.03, 0, 1.7, 0.08, "#0b1220");
  for (let i = 0; i < 5; i++) {
    b.glowBox(1.6, 0.12, 0.035, -1.4, 2.65 - i * 0.24, 0.1, "#fbbf24");
    b.glowBox(1.0, 0.12, 0.035, 0.8, 2.65 - i * 0.24, 0.1, i === 1 ? "#22c55e" : "#e5e7eb");
  }
  b.box(0.1, 1.6, 0.1, -2, 0, 0, STEEL).box(0.1, 1.6, 0.1, 2, 0, 0, STEEL);
  return b.build();
}
function gateseats(): PrefabGeometry {
  const b = new Builder();
  b.box(3, 0.06, 0.12, 0, 0.3, 0, STEEL);
  for (let i = 0; i < 4; i++) b.box(0.62, 0.08, 0.5, -1.1 + i * 0.73, 0.42, 0.05, "#1e40af").box(0.62, 0.45, 0.06, -1.1 + i * 0.73, 0.48, -0.22, "#1e40af");
  for (const x of [-1.3, 1.3]) b.box(0.06, 0.42, 0.5, x, 0, 0, STEEL);
  return b.build();
}
function gate(): PrefabGeometry {
  const b = new Builder();
  b.box(0.3, 2.4, 1, -1.35, 0, 0, "#cbd5e1").box(0.3, 2.4, 1, 1.35, 0, 0, "#cbd5e1").box(3, 0.4, 1, 0, 2.0, 0, "#0369a1");
  b.glowBox(1.2, 0.25, 0.05, 0, 2.08, 0.52, "#fbbf24");
  b.box(0.6, 1.0, 0.5, 1.0, 0, 0.6, "#e2e8f0");
  return b.build();
}
function security(): PrefabGeometry {
  const b = new Builder();
  b.box(0.25, 2.2, 0.9, -0.9, 0, 0, "#e2e8f0").box(0.25, 2.2, 0.9, 0.9, 0, 0, "#e2e8f0").box(2.05, 0.3, 0.9, 0, 1.9, 0, "#e2e8f0");
  b.box(1.0, 0.8, 1.6, 0, 0, -1.0, "#475569").box(0.9, 0.05, 2.5, 1.8, 0.75, -0.4, DARK);
  b.glowBox(0.15, 0.15, 0.05, -0.9, 2.0, 0.46, "#22c55e");
  return b.build();
}
function carousel(): PrefabGeometry {
  const b = new Builder();
  b.box(8, 0.5, 3, 0, 0, 0, "#64748b").box(7.6, 0.08, 2.6, 0, 0.5, 0, "#1f2937");
  const bags = ["#7f1d1d", "#1e3a8a", "#14532d", "#78350f", "#111827"];
  for (let i = 0; i < 6; i++) b.box(0.6, 0.35, 0.3, -3 + i * 1.2, 0.58, i % 2 ? 0.6 : -0.6, bags[i % 5]!);
  return b.build();
}

// ------------------------------------------------------------------ creator gear

function ringlight(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.box(0.03, 0.03, 0.3, Math.sin(a) * 0.15, 0.05, Math.cos(a) * 0.15, DARK, { ry: a });
  }
  b.cyl(0.015, 0.015, 1.45, 0, 0, 0, DARK, 6);
  b.glowGeom(new THREE.TorusGeometry(0.26, 0.03, 8, 28), "#fff7e6", 0, 1.6, 0);
  b.box(0.08, 0.15, 0.02, 0, 1.53, 0, DARK);
  return b.build();
}
function micstand(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.2, 0.22, 0.04, 0, 0, 0, DARK, 14).cyl(0.012, 0.012, 1.3, 0, 0.04, 0, STEEL, 6);
  b.box(0.012, 0.012, 0.3, 0, 1.33, 0.12, STEEL);
  b.cyl(0.04, 0.04, 0.16, 0, 1.33, 0.3, "#111111", 12, { rx: Math.PI / 2 });
  b.sphere(0.055, 0, 1.33, 0.4, "#6b7280", 1);
  return b.build();
}
function camera(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.box(0.025, 1.3, 0.025, Math.sin(a) * 0.2, 0, Math.cos(a) * 0.2, DARK, { rx: Math.cos(a) * -0.15, rz: Math.sin(a) * 0.15 });
  }
  b.box(0.22, 0.15, 0.13, 0, 1.3, 0, "#111111").cyl(0.05, 0.05, 0.12, 0, 1.375, 0.1, "#374151", 12, { rx: Math.PI / 2 });
  b.glowBox(0.02, 0.02, 0.02, 0.08, 1.43, 0.066, "#ef4444");
  return b.build();
}
function gamingchair(): PrefabGeometry {
  const b = new Builder();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.box(0.04, 0.04, 0.32, Math.sin(a) * 0.16, 0.05, Math.cos(a) * 0.16, DARK, { ry: a });
  }
  b.cyl(0.03, 0.03, 0.4, 0, 0.05, 0, STEEL, 8);
  b.box(0.55, 0.1, 0.55, 0, 0.45, 0, "#111827").box(0.55, 0.75, 0.1, 0, 0.55, -0.27, "#111827");
  b.box(0.3, 0.6, 0.02, 0, 0.62, -0.21, "#dc2626").box(0.06, 0.08, 0.4, -0.3, 0.65, 0, DARK).box(0.06, 0.08, 0.4, 0.3, 0.65, 0, DARK);
  return b.build();
}

function kettle(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.1, 0.11, 0.22, 0, 0, 0, "#e5e7eb", 14).cyl(0.12, 0.12, 0.02, 0, 0, 0, "#111827", 14);
  b.box(0.03, 0.12, 0.05, 0.11, 0.07, 0, "#111827").box(0.04, 0.03, 0.04, -0.11, 0.16, 0, "#e5e7eb", { rz: 0.5 });
  b.glowBox(0.02, 0.02, 0.01, 0, 0.05, 0.105, "#22c55e");
  return b.build();
}
function router(): PrefabGeometry {
  const b = new Builder();
  b.box(0.26, 0.04, 0.16, 0, 0, 0, "#111827");
  for (const x of [-0.09, 0.09]) b.box(0.012, 0.16, 0.012, x, 0.04, -0.07, "#1f2937", { rx: -0.2 });
  for (let i = 0; i < 4; i++) b.glowBox(0.012, 0.006, 0.006, -0.06 + i * 0.04, 0.025, 0.081, "#38bdf8");
  return b.build();
}
function aircon(): PrefabGeometry {
  const b = new Builder();
  b.box(0.95, 0.3, 0.22, 0, 0, 0, "#f8fafc").box(0.9, 0.04, 0.02, 0, 0.04, 0.115, "#cbd5e1").box(0.86, 0.02, 0.01, 0, 0.12, 0.112, "#e2e8f0");
  b.glowBox(0.03, 0.015, 0.005, 0.38, 0.23, 0.112, "#38bdf8");
  return b.build();
}
function standfan(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.2, 0.22, 0.04, 0, 0, 0, "#334155", 16).cyl(0.02, 0.02, 1.0, 0, 0.04, 0, "#94a3b8", 8);
  b.box(0.1, 0.1, 0.14, 0, 1.04, -0.02, "#334155");
  b.geom(new THREE.TorusGeometry(0.2, 0.012, 6, 24), "#94a3b8", 0, 1.09, 0.07);
  for (let i = 0; i < 3; i++) b.box(0.07, 0.17, 0.01, 0, 1.09, 0.08, "#e2e8f0", { rz: (i * Math.PI * 2) / 3 });
  return b.build();
}

export const INTERIOR_BUILDERS: Record<string, (variant: number) => PrefabGeometry> = {
  "pf.counter": counter,
  "pf.locker": locker,
  "pf.noticeboard": noticeboard,
  "pf.stage": stage,
  "pf.lectern": lectern,
  "pf.altar": altar,
  "pf.keyboard": keyboard,
  "pf.pew": pew,
  "pf.mihrab": mihrab,
  "pf.minbar": minbar,
  "pf.prayerlines": prayerlines,
  "pf.shoerack": shoerack,
  "pf.treadmill": treadmill,
  "pf.benchpress": benchpress,
  "pf.dumbbells": dumbbells,
  "pf.mats": mats,
  "pf.mirrorwall": mirrorwall,
  "pf.salonchair": salonchair,
  "pf.bigscreen": bigscreen,
  "pf.reception": reception,
  "pf.lift": lift,
  "pf.dancefloor": dancefloor,
  "pf.djbooth": djbooth,
  "pf.speakerstack": speakerstack,
  "pf.bar": bar,
  "pf.concertstage": concertstage,
  "pf.barrier": barrier,
  "pf.crowdfloor": crowdfloor,
  "pf.studiodesk": studiodesk,
  "pf.onair": onair,
  "pf.glasswall": glasswall,
  "pf.hospitalbed": hospitalbed,
  "pf.curtain": curtain,
  "pf.whiteboard": whiteboard,
  "pf.deskrow": deskrow,
  "pf.shopfront": shopfront,
  "pf.checkin": checkin,
  "pf.depboard": depboard,
  "pf.gateseats": gateseats,
  "pf.gate": gate,
  "pf.security": security,
  "pf.carousel": carousel,
  "pf.ringlight": ringlight,
  "pf.micstand": micstand,
  "pf.camera": camera,
  "pf.gamingchair": gamingchair,
  "pf.kettle": kettle,
  "pf.router": router,
  "pf.aircon": aircon,
  "pf.standfan": standfan,
};
