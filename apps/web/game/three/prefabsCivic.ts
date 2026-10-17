// Original procedural landmark buildings for the expanded city: airport terminal and tower, hangar,
// campus, hospital, police, the fictional integrity commission, mall, hotel tower, arena, radio station,
// mosque, nightclub, mechanic workshop, estate gatehouse, plus site props (helipad, pitch, fountain …).
// Sizes match PREFAB_DIMS in packages/shared/src/world/types.ts (front faces +z, origin at the footprint
// centre on the ground). None of these copy a real building's design.
import * as THREE from "three";
import { Builder, type PrefabGeometry } from "./builder";

const GLASS = "#2c4a63";
const GLASS_LIGHT = "#4f7896";
const FRAME = "#cbd5e1";

/** A grid of windows on the front (+z) face at depth z. */
function frontWindows(b: Builder, z: number, x0: number, x1: number, y0: number, rows: number, rowH: number, winW: number, winH: number, gap: number, color = GLASS) {
  for (let r = 0; r < rows; r++)
    for (let x = x0 + winW / 2; x <= x1 - winW / 2 + 1e-6; x += winW + gap) b.box(winW, winH, 0.08, x, y0 + r * rowH, z, color);
}
/** Same on both side faces (±x at half-width hw), spanning z0..z1. */
function sideWindows(b: Builder, hw: number, z0: number, z1: number, y0: number, rows: number, rowH: number, winW: number, winH: number, gap: number, color = GLASS) {
  for (let r = 0; r < rows; r++)
    for (let z = z0 + winW / 2; z <= z1 - winW / 2 + 1e-6; z += winW + gap) for (const s of [-1, 1]) b.box(0.08, winH, winW, s * hw, y0 + r * rowH, z, color);
}
function acUnits(b: Builder, n: number, w: number, y: number, z: number) {
  for (let i = 0; i < n; i++) b.box(1.2, 0.8, 0.9, -w / 2 + 3 + i * 3.2, y, z, "#d1d5db");
}

function terminal(): PrefabGeometry {
  const b = new Builder();
  // Landside hall: concrete base, full-height glass front, a wide floating roof.
  b.box(76, 9, 24, 0, 0, -2, "#e7e2d7");
  b.box(74, 7.4, 0.1, 0, 0.6, 10.02, GLASS_LIGHT);
  for (let x = -36; x <= 36; x += 4) b.box(0.25, 8, 0.25, x, 0.4, 10.1, FRAME);
  b.box(80, 0.9, 30, 0, 9.2, 0, "#f1f5f9").box(80.4, 0.3, 30.4, 0, 9.1, 0, "#94a3b8");
  for (let x = -34; x <= 34; x += 8.5) b.cyl(0.35, 0.35, 9.2, x, 0, 13.4, "#e2e8f0", 10); // drop-off canopy columns
  b.box(78, 0.2, 0.6, 0, 9.0, 14.7, "#0369a1");
  // Control-room clerestory and roof plant.
  b.box(30, 3.2, 10, 0, 10.1, -6, "#e2e8f0").box(29.6, 1.4, 0.1, 0, 11.2, -0.98, GLASS);
  acUnits(b, 8, 30, 10.1, -12);
  // Airside: jet bridges on the back (−z).
  for (const x of [-24, 0, 24]) {
    b.box(3, 3, 9, x, 3.2, -18.5, "#cbd5e1").box(3.4, 3.6, 2.4, x, 3, -23.6, "#94a3b8");
    b.cyl(0.4, 0.4, 3.2, x, 0, -22.5, "#64748b", 8);
  }
  // Entrance doors and a clean apron kerb.
  for (const x of [-18, 0, 18]) b.box(5, 3.2, 0.14, x, 0.6, 10.1, "#1e293b");
  b.box(80, 0.6, 3, 0, 0, 11.5, "#d6d3cd");
  return b.build();
}

function tower(): PrefabGeometry {
  const b = new Builder();
  b.box(8, 4, 8, 0, 0, 0, "#e5e7eb");
  b.cyl(1.8, 2.3, 22, 0, 4, 0, "#f1f5f9", 16);
  b.cyl(3.8, 2.6, 1.6, 0, 25, 0, "#e2e8f0", 8);
  b.cyl(3.9, 3.9, 2.6, 0, 26.6, 0, GLASS_LIGHT, 8);
  b.cyl(4.2, 4.2, 0.4, 0, 29.2, 0, "#94a3b8", 8);
  b.cyl(0.08, 0.08, 3, 0, 29.6, 0, "#e5e7eb", 6);
  b.glowBox(0.3, 0.3, 0.3, 0, 32.4, 0, "#ef4444");
  return b.build();
}

function hangar(): PrefabGeometry {
  const b = new Builder();
  const vault = new THREE.CylinderGeometry(20, 20, 30, 24, 1, true, -Math.PI / 2, Math.PI);
  vault.rotateX(Math.PI / 2);
  vault.scale(1, 0.62, 1);
  b.geom(vault, "#b7c0c8", 0, 1.6, 0);
  b.box(40, 1.6, 30, 0, 0, 0, "#9aa4ad");
  // Front: big sliding doors (part open), back wall.
  b.box(18, 11.5, 0.3, -10, 0, 15, "#cbd5e1").box(8, 11, 0.2, 13, 0, 15.2, "#94a3b8");
  b.box(36, 0.5, 0.4, 0, 11.6, 15.2, "#0f172a");
  const back = new THREE.CircleGeometry(20, 24, 0, Math.PI);
  back.scale(1, 0.62, 1);
  b.geom(back, "#9aa4ad", 0, 1.6, -15, { ry: Math.PI });
  return b.build();
}

function senate(): PrefabGeometry {
  const b = new Builder();
  const wall = "#efe6d2";
  b.box(44, 0.8, 26, 0, 0, 0, "#cfc6b4");
  b.box(40, 11, 18, 0, 0.8, -3, wall);
  frontWindows(b, 6.05, -19, -6, 2.4, 3, 3.2, 1.6, 2, 0.9);
  frontWindows(b, 6.05, 6, 19, 2.4, 3, 3.2, 1.6, 2, 0.9);
  // Central portico with columns and a clock tower.
  b.box(12, 1, 6, 0, 10.8, 7, "#e7dccb");
  for (let x = -5; x <= 5; x += 2.5) b.cyl(0.45, 0.5, 10, x, 0.8, 9.2, "#fbf8f1", 12);
  b.box(14, 0.4, 3, 0, 0.8, 11.4, "#ddd5c4").box(12, 0.4, 2, 0, 1.2, 11, "#e5ddcd");
  b.box(6, 4.4, 6, 0, 11.8, -3, "#f5efe3").box(6.6, 0.5, 6.6, 0, 16.2, -3, "#c2a878");
  b.cyl(1, 1, 0.1, 0, 13.6, 0.03, "#f8fafc", 20, { rx: Math.PI / 2 });
  b.box(41, 0.6, 19, 0, 11.8, -3, "#7c6f5b");
  sideWindows(b, 20.05, -11, 5, 2.4, 3, 3.2, 1.6, 2, 1.0);
  return b.build();
}

function lecture(): PrefabGeometry {
  const b = new Builder();
  b.box(36, 8.4, 20, 0, 0, -2, "#f1ede4");
  b.box(36.6, 0.5, 20.6, 0, 8.4, -2, "#a8a29e");
  // Concrete louvres (brise-soleil) over two floors of windows.
  for (let r = 0; r < 2; r++) {
    b.box(34, 2.2, 0.08, 0, 1.2 + r * 3.8, 8.05, GLASS);
    for (let x = -16.5; x <= 16.5; x += 1.5) b.box(0.2, 3.2, 0.7, x, 0.8 + r * 3.8, 8.4, "#e7e5e4");
  }
  b.box(8, 3, 4, 0, 0, 10, "#e2ddd2").box(9, 0.3, 5, 0, 3, 10, "#a8a29e");
  b.box(4, 2.6, 0.1, 0, 0, 12.02, "#1f2937");
  return b.build();
}

function hospital(): PrefabGeometry {
  const b = new Builder();
  b.box(44, 4.2, 30, 0, 0, -3, "#f8fafc"); // podium
  b.box(32, 13.4, 22, -4, 4.2, -5, "#f1f5f9"); // ward block
  frontWindows(b, 6.06, -19.5, 11.5, 5.4, 4, 3.2, 1.8, 1.8, 1.1, GLASS_LIGHT);
  sideWindows(b, 20.06, -15.5, 5.5, 5.4, 4, 3.2, 1.8, 1.8, 1.1, GLASS_LIGHT);
  frontWindows(b, 12.06, -21, 21, 1.2, 1, 3, 2.4, 2, 1.0, GLASS_LIGHT);
  // Red-cross-free medical sign (a white plus on red is an emblem; we use a teal "H").
  b.box(5, 5, 0.3, 14, 9.5, 6.1, "#0f766e");
  b.box(0.8, 3.6, 0.1, 12.8, 10.2, 6.3, "#ffffff").box(0.8, 3.6, 0.1, 15.2, 10.2, 6.3, "#ffffff").box(2.4, 0.8, 0.1, 14, 11.6, 6.3, "#ffffff");
  // Ambulance canopy.
  b.box(14, 0.5, 6, 10, 4.2, 15, "#e2e8f0");
  for (const x of [4, 16]) b.cyl(0.25, 0.25, 4.2, x, 0, 17.6, "#cbd5e1", 8);
  b.box(14, 0.3, 0.3, 10, 4.7, 18, "#dc2626");
  acUnits(b, 6, 32, 17.6, -12);
  return b.build();
}

function police(): PrefabGeometry {
  const b = new Builder();
  b.box(34, 7.6, 20, 0, 0, -3, "#eef2f7");
  b.box(34.4, 0.5, 20.4, 0, 7.6, -3, "#1e3a8a");
  b.box(34.2, 1.0, 0.2, 0, 6.2, 7.06, "#1d4ed8"); // blue band
  frontWindows(b, 7.06, -15.5, 15.5, 1.4, 2, 3.2, 1.6, 1.6, 1.2);
  b.box(6, 3.2, 4, 0, 0, 9, "#dbe3ee").box(7, 0.4, 5, 0, 3.2, 9, "#1e3a8a");
  b.box(2.4, 2.6, 0.1, 0, 0, 11.02, "#0f172a");
  b.glowBox(1.2, 0.3, 0.3, 0, 3.6, 11.3, "#60a5fa");
  b.cyl(0.08, 0.08, 9, 12, 0, 10, "#e5e7eb", 6);
  b.box(0.04, 1.2, 2.0, 12, 7.6, 11, "#1d4ed8");
  return b.build();
}

function fic(): PrefabGeometry {
  const b = new Builder();
  // Fictional anti-corruption agency: stern concrete-and-glass block with a vertical fin.
  b.box(24, 12.4, 22, 0, 0, -2, "#d6d3d1");
  for (let r = 0; r < 3; r++) b.box(22, 2.6, 0.08, 0, 1.2 + r * 3.8, 9.05, GLASS);
  for (let x = -10; x <= 10; x += 2.5) b.box(0.3, 12, 0.5, x, 0.2, 9.3, "#a8a29e");
  b.box(2, 14, 2, 10, 0, 9.5, "#57534e");
  b.box(24.4, 0.6, 22.4, 0, 12.4, -2, "#78716c");
  b.box(8, 0.4, 3, 0, 0, 11.5, "#c4c0bb").box(3, 2.8, 0.1, 0, 0.4, 9.12, "#1c1917");
  b.box(6, 0.8, 0.2, -6, 3.4, 9.4, "#14532d");
  return b.build();
}

function mall(): PrefabGeometry {
  const b = new Builder();
  b.box(76, 11, 28, 0, 0, -2, "#e7e5e4");
  b.box(76.4, 0.6, 28.4, 0, 11, -2, "#a8a29e");
  // Glazed atrium entrance with a curved canopy.
  b.box(18, 10, 4, 0, 0, 13.6, GLASS_LIGHT).box(18.4, 0.5, 4.4, 0, 10, 13.6, "#f1f5f9");
  for (let x = -8; x <= 8; x += 2) b.box(0.18, 10, 0.18, x, 0, 15.65, FRAME);
  const canopy = new THREE.CylinderGeometry(6, 6, 22, 16, 1, true, -Math.PI / 2, Math.PI);
  canopy.rotateZ(Math.PI / 2);
  canopy.scale(1, 0.25, 1);
  b.geom(canopy, "#f8fafc", 0, 9.6, 16.6);
  // Storefront bands and coloured tenant signs.
  b.box(74, 3.6, 0.1, 0, 0.6, 12.05, GLASS);
  const signs = ["#dc2626", "#16a34a", "#2563eb", "#f59e0b", "#9333ea", "#0891b2", "#db2777", "#65a30d"];
  for (let i = 0; i < 8; i++) {
    const x = -34 + i * 9.7 + (i >= 4 ? 4 : 0) - (i < 4 ? 0 : 0);
    if (Math.abs(x) < 10) continue;
    b.box(6, 1.2, 0.2, x, 5.2, 12.1, signs[i]!);
  }
  acUnits(b, 12, 76, 11.6, -10);
  return b.build();
}

function hotel(): PrefabGeometry {
  const b = new Builder();
  b.box(24, 6, 22, 0, 0, 0, "#e7ddd0"); // podium
  b.box(16, 34, 14, 0, 6, -2, "#f5f0e8");
  for (let f = 0; f < 11; f++) {
    const y = 7 + f * 3;
    b.box(15.6, 1.6, 0.08, 0, y + 0.6, 5.04, GLASS_LIGHT);
    b.box(16.2, 0.18, 1.2, 0, y, 5.6, "#d6cbbb"); // balconies
    for (const s of [-1, 1]) b.box(0.08, 1.6, 12, s * 8.04, y + 0.6, -2, GLASS_LIGHT);
  }
  b.box(16.4, 2, 14.4, 0, 40, -2, "#9a3412").box(10, 0.4, 0.2, 0, 38, 5.2, "#fbbf24");
  b.box(12, 0.5, 6, 0, 4.4, 13, "#9a3412");
  for (const x of [-5.5, 5.5]) b.cyl(0.3, 0.3, 4.4, x, 0, 15.6, "#d6cbbb", 10);
  b.box(4, 3.4, 0.1, 0, 0, 11.03, "#1f2937");
  return b.build();
}

function arena(): PrefabGeometry {
  const b = new Builder();
  const bowl = new THREE.CylinderGeometry(20, 21, 13, 28, 1, false);
  bowl.scale(1, 1, 1.05);
  b.geom(bowl.translate(0, 6.5, 0), "#e2e8f0", 0, 0, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.box(0.6, 13.4, 1.2, Math.sin(a) * 21.1, 0, Math.cos(a) * 22.1, "#7e22ce", { ry: a });
  }
  const roof = new THREE.SphereGeometry(21, 28, 8, 0, Math.PI * 2, 0, Math.PI / 5);
  roof.scale(1, 0.55, 1.05);
  b.geom(roof, "#f8fafc", 0, 13 - 21 * 0.55 * Math.cos(Math.PI / 5), 0);
  b.box(12, 4, 3, 0, 0, 21.6, "#4c1d95").glowBox(10, 0.6, 0.2, 0, 4.2, 23.1, "#e879f9");
  return b.build();
}

function radio(): PrefabGeometry {
  const b = new Builder();
  b.box(26, 8, 16, 0, 0, -2, "#f1f5f9").box(26.4, 0.5, 16.4, 0, 8, -2, "#0e7490");
  frontWindows(b, 6.05, -12, 12, 1.2, 2, 3.4, 2, 2.2, 1.2);
  b.box(6, 3.4, 4, -6, 0, 8, "#e2e8f0").box(2.2, 2.6, 0.1, -6, 0, 10.02, "#0f172a");
  b.glowBox(4, 0.8, 0.2, 4, 6.6, 6.2, "#f43f5e");
  // Lattice mast on the roof.
  for (let i = 0; i < 6; i++) {
    const y = 8.5 + i * 3;
    const s = 1.4 - i * 0.18;
    for (const [x, z] of [[-s, -s], [s, -s], [-s, s], [s, s]] as const) b.box(0.12, 3, 0.12, 8 + x, y, -6 + z, "#dc2626");
    b.box(s * 2, 0.1, 0.1, 8, y + 3, -6 - s, "#f8fafc").box(0.1, 0.1, s * 2, 8 - s, y + 3, -6, "#f8fafc");
  }
  b.glowBox(0.4, 0.4, 0.4, 8, 26.6, -6, "#ef4444");
  return b.build();
}

function mosque(): PrefabGeometry {
  const b = new Builder();
  const wall = "#f4efe4";
  b.box(36, 0.6, 36, 0, 0, 0, "#d9d2c3");
  b.box(26, 9, 26, 0, 0.6, -2, wall);
  // Pointed-arch windows suggested by tall narrow panes; arcade along the front.
  for (let x = -10; x <= 10; x += 4) b.box(1.4, 4, 0.08, x, 2.6, 11.05, "#2f6b5c");
  for (let x = -12; x <= 12; x += 3) b.cyl(0.35, 0.35, 5, x, 0.6, 14.3, "#fbf8f1", 10);
  b.box(26, 1, 3.4, 0, 5.6, 13.4, wall);
  // Drum and dome.
  b.cyl(7, 7, 2.6, 0, 9.6, -2, wall, 24);
  const dome = new THREE.SphereGeometry(7, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  b.geom(dome, "#2f8f6b", 0, 12.2, -2);
  b.cyl(0.12, 0.12, 2.2, 0, 19, -2, "#d4af37", 8);
  b.sphere(0.35, 0, 21.2, -2, "#d4af37", 1);
  // Minaret.
  b.cyl(1.3, 1.5, 18, 15, 0.6, 15, wall, 12);
  b.cyl(2, 1.6, 0.8, 15, 14, 15, "#e7dfcf", 12);
  b.cyl(1.2, 1.2, 3, 15, 18.6, 15, wall, 12);
  b.cyl(0, 1.3, 2.6, 15, 21.6, 15, "#2f8f6b", 12);
  return b.build();
}

function club(): PrefabGeometry {
  const b = new Builder();
  b.box(30, 8, 32, 0, 0, -2, "#1f1b2e");
  b.box(30.4, 0.6, 32.4, 0, 8, -2, "#111827");
  // Neon strips and a canopy entrance.
  b.glowBox(28, 0.2, 0.2, 0, 7.2, 14.15, "#e879f9").glowBox(28, 0.2, 0.2, 0, 0.6, 14.15, "#22d3ee");
  b.glowBox(0.2, 6.6, 0.2, -14.05, 0.6, 14.15, "#e879f9").glowBox(0.2, 6.6, 0.2, 14.05, 0.6, 14.15, "#22d3ee");
  b.box(8, 0.4, 4, 0, 3.4, 16, "#4c1d95").box(2.6, 3, 0.1, 0, 0, 14.07, "#0b0b0f");
  b.glowBox(9, 1.6, 0.25, 0, 4.6, 14.2, "#a855f7");
  for (const x of [-3.4, 3.4]) b.box(0.08, 1, 3.6, x, 0, 17.6, "#d4af37"); // rope posts
  return b.build();
}

function workshop(): PrefabGeometry {
  const b = new Builder();
  b.box(30, 6, 0.3, 0, 0, -11, "#8b8b83").box(0.3, 6, 22, -15, 0, 0, "#8b8b83").box(0.3, 6, 22, 15, 0, 0, "#8b8b83");
  b.box(30, 0.15, 22, 0, 0, 0, "#57534e");
  for (let x = -14; x <= 14; x += 7) b.box(0.3, 6.5, 0.3, x, 0, 10.8, "#4b5563");
  b.sheet(31, 23, 0, 6.6, 0, "#9ca3af", 0.08);
  b.box(10, 1.2, 0.2, -8, 5.2, 11, "#ca8a04");
  for (let i = 0; i < 6; i++) b.cyl(0.45, 0.45, 0.3, 11 + (i % 2) * 0.2, 0.15 + i * 0.3, -8, "#111111", 14);
  b.box(4, 1, 1, -10, 0, -9.6, "#b91c1c").box(3, 0.1, 1, 0, 0.9, -9, "#6b7280");
  b.box(2.4, 1.6, 0.8, 5, 0, -9.8, "#1d4ed8");
  return b.build();
}

function gatehouse(): PrefabGeometry {
  const b = new Builder();
  b.box(5, 3, 5, 0, 0, 0, "#efe7d6").box(6, 0.4, 6, 0, 3, 0, "#7c2d12");
  b.box(3, 1.2, 0.08, 0, 1.4, 2.53, GLASS_LIGHT).box(0.08, 1.2, 3, 2.53, 1.4, 0, GLASS_LIGHT);
  b.box(1, 2.2, 0.08, -1.6, 0, 2.53, "#3f2a1a");
  return b.build();
}

// ------------------------------------------------------------------ site props

function helipad(): PrefabGeometry {
  const b = new Builder();
  b.box(20, 0.25, 20, 0, 0, 0, "#6b7280");
  const ring = new THREE.RingGeometry(6.6, 7.2, 40).rotateX(-Math.PI / 2);
  b.geom(ring, "#facc15", 0, 0.27, 0);
  b.box(0.9, 0.04, 6, -1.8, 0.26, 0, "#f8fafc").box(0.9, 0.04, 6, 1.8, 0.26, 0, "#f8fafc").box(3.6, 0.04, 0.9, 0, 0.26, 0, "#f8fafc");
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.glowBox(0.3, 0.2, 0.3, Math.sin(a) * 9.2, 0.25, Math.cos(a) * 9.2, "#22c55e");
  }
  return b.build();
}

function pool(): PrefabGeometry {
  const b = new Builder();
  b.box(8, 0.3, 4, 0, 0, 0, "#e7e5e4").box(7.2, 0.05, 3.2, 0, 0.27, 0, "#38bdf8");
  return b.build();
}

function campusgate(): PrefabGeometry {
  const b = new Builder();
  for (const x of [-10.5, 10.5]) b.box(2.4, 6, 1.2, x, 0, 0, "#efe6d2").box(2.8, 0.4, 1.6, x, 6, 0, "#15803d");
  b.box(19, 1.4, 0.8, 0, 5.4, 0, "#15803d").box(14, 0.8, 0.1, 0, 5.7, 0.42, "#f8fafc");
  for (const x of [-4, 4]) b.box(0.3, 2.6, 0.3, x, 0, 0, "#d6d3d1");
  return b.build();
}

function pitch(): PrefabGeometry {
  const b = new Builder();
  b.box(60, 0.08, 36, 0, 0, 0, "#3f8f3a");
  for (let i = 0; i < 6; i++) b.box(10, 0.02, 36, -25 + i * 10, 0.08, 0, i % 2 ? "#4a9a42" : "#3f8f3a");
  const line = "#f8fafc";
  b.box(58, 0.03, 0.15, 0, 0.11, 17, line).box(58, 0.03, 0.15, 0, 0.11, -17, line);
  b.box(0.15, 0.03, 34, -29, 0.11, 0, line).box(0.15, 0.03, 34, 29, 0.11, 0, line).box(0.15, 0.03, 34, 0, 0.11, 0, line);
  b.geom(new THREE.RingGeometry(4.4, 4.6, 32).rotateX(-Math.PI / 2), line, 0, 0.12, 0);
  for (const s of [-1, 1]) {
    b.box(0.15, 0.03, 16, s * 22, 0.11, 0, line).box(7, 0.03, 0.15, s * 25.5, 0.11, 8, line).box(7, 0.03, 0.15, s * 25.5, 0.11, -8, line);
    b.box(0.12, 2.4, 0.12, s * 29.4, 0, -3.6, "#f8fafc").box(0.12, 2.4, 0.12, s * 29.4, 0, 3.6, "#f8fafc").box(0.12, 0.12, 7.3, s * 29.4, 2.4, 0, "#f8fafc");
  }
  return b.build();
}

function fountain(): PrefabGeometry {
  const b = new Builder();
  b.cyl(4.5, 4.5, 0.7, 0, 0, 0, "#d6d3d1", 28).cyl(4.1, 4.1, 0.05, 0, 0.66, 0, "#38bdf8", 28);
  b.cyl(0.6, 0.8, 1.6, 0, 0.7, 0, "#e7e5e4", 14).cyl(1.6, 1.4, 0.3, 0, 2.2, 0, "#e7e5e4", 18).cyl(0.2, 0.3, 0.6, 0, 2.5, 0, "#bae6fd", 10);
  return b.build();
}

function flagpole(): PrefabGeometry {
  const b = new Builder();
  b.cyl(0.07, 0.09, 9, 0, 0, 0, "#e5e7eb", 8).box(0.6, 0.3, 0.6, 0, 0, 0, "#9ca3af");
  // Nigeria's national flag: green–white–green vertical bands.
  b.box(0.6, 1.2, 0.03, 0.4, 7.4, 0, "#008751").box(0.6, 1.2, 0.03, 1.0, 7.4, 0, "#ffffff").box(0.6, 1.2, 0.03, 1.6, 7.4, 0, "#008751");
  return b.build();
}

function gatebarrier(): PrefabGeometry {
  const b = new Builder();
  b.box(0.8, 1.1, 0.6, -3.1, 0, 0, "#facc15");
  for (let i = 0; i < 6; i++) b.box(1, 0.12, 0.12, -2.2 + i, 1.0, 0, i % 2 ? "#dc2626" : "#f8fafc");
  b.box(0.15, 0.9, 0.15, 3.2, 0, 0, "#6b7280");
  return b.build();
}


// ------------------------------------------------------------------ vehicles (rides and aviation)

function okada(v: number): PrefabGeometry {
  const b = new Builder();
  const body = ["#b91c1c", "#1d4ed8", "#111827", "#15803d"][v % 4]!;
  for (const z of [-0.62, 0.62]) b.cyl(0.3, 0.3, 0.1, 0, 0.3, z, "#111111", 14, { rz: Math.PI / 2 });
  b.box(0.3, 0.32, 1.0, 0, 0.42, -0.05, body).box(0.28, 0.12, 0.7, 0, 0.74, -0.25, "#1f2937");
  b.box(0.06, 0.6, 0.06, 0, 0.45, 0.55, "#4b5563", { rx: -0.35 }).box(0.7, 0.04, 0.04, 0, 1.0, 0.68, "#4b5563");
  b.box(0.18, 0.12, 0.08, 0, 0.85, 0.75, "#fff7d6");
  // Rider in a helmet (riders wear helmets in-game).
  b.box(0.4, 0.55, 0.3, 0, 0.82, -0.15, "#334155").sphere(0.17, 0, 1.55, -0.1, "#facc15", 1);
  return b.build();
}

function danfo(v: number): PrefabGeometry {
  const b = new Builder();
  const yellow = "#f2b705";
  b.box(2.0, 1.9, 4.8, 0, 0.35, 0, yellow);
  b.box(2.02, 0.22, 4.82, 0, 1.0, 0, "#111111"); // black stripes
  b.box(2.02, 0.12, 4.82, 0, 0.55, 0, "#111111");
  b.box(2.04, 0.6, 3.6, 0, 1.3, -0.4, "#28414f").box(1.8, 0.7, 0.05, 0, 1.25, 2.41, "#28414f");
  b.box(2.1, 0.12, 4.9, 0, 2.25, 0, ["#e5e7eb", "#d1d5db"][v % 2]!); // roof rack
  for (const [x, z] of [[-0.95, 1.55], [0.95, 1.55], [-0.95, -1.55], [0.95, -1.55]] as const) b.cyl(0.36, 0.36, 0.26, x, 0.36, z, "#111111", 12, { rz: Math.PI / 2 });
  b.box(0.3, 0.14, 0.05, -0.65, 0.75, 2.42, "#fff7d6").box(0.3, 0.14, 0.05, 0.65, 0.75, 2.42, "#fff7d6");
  return b.build();
}

/** Helicopter body (the main rotor is a separate prefab so it can spin). */
function helicopter(): PrefabGeometry {
  const b = new Builder();
  const body = "#f8fafc";
  b.sphere(1.25, 0, 1.55, 0.6, body, 2, {});
  b.box(1.6, 1.3, 2.4, 0, 0.9, -0.4, body);
  b.box(1.5, 0.9, 1.4, 0, 1.25, 1.1, "#1e3a5f"); // canopy glass
  b.box(0.5, 0.5, 4.6, 0, 1.45, -3.4, body).box(0.1, 1.4, 0.8, 0, 1.6, -5.6, "#0f766e").box(1.4, 0.08, 0.5, 0, 1.6, -5.3, body);
  b.box(1.66, 0.12, 2.4, 0, 1.0, -0.4, "#0f766e"); // livery stripe
  for (const x of [-0.9, 0.9]) b.box(0.08, 0.08, 3.0, x, 0.05, 0, "#334155").box(0.06, 0.5, 0.06, x, 0.1, -0.8, "#334155").box(0.06, 0.5, 0.06, x, 0.1, 0.9, "#334155");
  b.cyl(0.12, 0.12, 0.5, 0, 2.15, 0, "#334155", 8);
  b.glowBox(0.12, 0.12, 0.12, 0, 2.2, -5.8, "#ef4444");
  return b.build();
}
function rotor(): PrefabGeometry {
  const b = new Builder();
  b.box(10.5, 0.05, 0.3, 0, 0, 0, "#1f2937").box(0.3, 0.05, 10.5, 0, 0, 0, "#1f2937").cyl(0.25, 0.25, 0.15, 0, -0.05, 0, "#111827", 10);
  return b.build();
}

/** A fictional airline's regional jet, nose +z. Built at 36 m and scaled to 0.72 (≈26 m long, ≈25 m span:
 *  E-Jet class, typical of Nigerian domestic routes), which fits the 25 m apron stands without wingtip
 *  clashes. "PH Live Air" livery (fictional in-game airline) is original. */
/** Airliner (regional-jet class, ≈29 m long, ≈21 m span after scaling), nose +z, wheels on y = 0.
 *  Original model: lathe-turned fuselage and nacelles, extruded swept wings and tail surfaces. */
function airliner(v: number): PrefabGeometry {
  const g = airlinerFull(v);
  for (const part of [g.solid, g.roof, g.glow]) part?.scale(0.72, 0.72, 0.72);
  return g;
}

/** A planform (span along x, chord along z) as a thin slab: root chord at x0, tip chord at x1 swept back. */
function planform(x0: number, x1: number, rootLead: number, rootChord: number, sweepDeg: number, tipChord: number, thick: number, side: 1 | -1): THREE.BufferGeometry {
  const sweep = Math.tan(sweepDeg * (Math.PI / 180)) * (x1 - x0);
  const pts = [
    [x0, rootLead],
    [x1, rootLead - sweep],
    [x1, rootLead - sweep - tipChord],
    [x0, rootLead - rootChord],
  ].map(([x, z]) => new THREE.Vector2(side * x!, z!));
  const shape = new THREE.Shape(side > 0 ? pts : pts.reverse());
  // Shape in XY (x = span, y = chord) extruded along +z, then laid flat: chord → world z, thickness → down.
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false });
  g.rotateX(Math.PI / 2);
  return g.translate(0, thick, 0);
}

function airlinerFull(v: number): PrefabGeometry {
  const b = new Builder();
  const white = "#f4f6f8";
  const belly = "#c9ced6";
  const livery = ["#0f766e", "#1d4ed8", "#b45309"][v % 3]!;
  const cy = 3.4; // fuselage centre height
  // Fuselage: lathe profile (radius, z) from tail tip to nose, then a gentle tail up-sweep and nose droop.
  const prof = [
    [0.28, -20],
    [0.8, -18],
    [1.4, -15],
    [1.85, -12],
    [1.95, -10],
    [1.95, 14],
    [1.86, 16],
    [1.5, 18],
    [0.95, 19.3],
    [0.35, 19.9],
    [0.001, 20],
  ].map(([r, z]) => new THREE.Vector2(r!, z!));
  // Lathe axis is y; rotateX(π/2) maps y → z, so the profile's z values land on world z (nose at +z).
  const fus = new THREE.LatheGeometry(prof, 22).rotateX(Math.PI / 2);
  {
    const p = fus.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i);
      let y = p.getY(i);
      if (z < -11) y += (-11 - z) * 0.09; // tail up-sweep
      if (z > 16) y -= (z - 16) * 0.06; // nose droop
      p.setY(i, y);
    }
    fus.computeVertexNormals();
  }
  b.geom(fus, white, 0, cy, 0);
  // Belly fairing and wing box.
  b.box(3.0, 0.6, 9, 0, cy - 2.05, -1.5, belly);
  // Window band, cheatline and cockpit glazing.
  for (const sx of [-1, 1]) {
    b.box(0.06, 0.32, 24, sx * 1.93, cy + 0.42, 1.5, "#1e293b");
    b.box(0.05, 0.22, 33, sx * 1.95, cy - 0.12, 0.5, livery);
  }
  b.box(2.1, 0.5, 0.05, 0, cy + 0.6, 18.25, "#1e293b", { rx: 0.62 });
  // Wings with dihedral, winglets, engines on pylons.
  for (const side of [1, -1] as const) {
    const wing = planform(1.4, 14.5, 1.6, 6.2, 27, 1.7, 0.34, side);
    wing.rotateZ(side * 0.08);
    b.geom(wing, white, 0, cy - 1.45, 0);
    const tipX = side * 14.5;
    const tipZ = 1.6 - Math.tan(27 * (Math.PI / 180)) * 13.1;
    const winglet = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(1.6, 0), new THREE.Vector2(1.3, 1.5), new THREE.Vector2(0.5, 1.5)]);
    b.geom(new THREE.ExtrudeGeometry(winglet, { depth: 0.12, bevelEnabled: false }).rotateY(-Math.PI / 2), livery, tipX, cy - 1.45 + 0.34 + 13.1 * 0.08, tipZ - 1.7);
    const nacelle = new THREE.LatheGeometry(
      [
        [0.001, 0],
        [0.72, 0.05],
        [0.9, 0.4],
        [0.92, 2.6],
        [0.7, 3.8],
        [0.45, 4.3],
      ].map(([r, z]) => new THREE.Vector2(r!, z!)),
      18,
    )
      .rotateX(-Math.PI / 2); // intake (profile start) at z 0 facing +z, exhaust towards −z
    // Engines hang below and ahead of the wing on short pylons (nacelle top just under the wing's lower skin).
    b.geom(nacelle, "#e2e8f0", side * 5.2, 1.3, 3.4);
    b.cyl(0.66, 0.66, 0.06, side * 5.2, 1.3, 3.35, "#273445", 16, { rx: Math.PI / 2 }); // fan face
    b.box(0.28, 0.42, 3.0, side * 5.2, 2.0, 1.2, white); // pylon
    // Main gear: strut and twin wheels.
    b.box(0.22, 1.2, 0.22, side * 2.3, 0.55, -2.6, "#6b7280");
    for (const dz of [-0.35, 0.35]) b.cyl(0.55, 0.55, 0.36, side * 2.3, 0.55, -2.6 + dz, "#111111", 14, { rz: Math.PI / 2 });
  }
  // Tailplane and fin.
  for (const side of [1, -1] as const) b.geom(planform(0.5, 6.4, -14.2, 3.6, 32, 1.4, 0.24, side), white, 0, cy + 0.9, 0);
  const fin = new THREE.Shape([new THREE.Vector2(-13.4, 0), new THREE.Vector2(-19.7, 0), new THREE.Vector2(-21.0, 6.6), new THREE.Vector2(-18.6, 6.6)]);
  b.geom(new THREE.ExtrudeGeometry(fin, { depth: 0.34, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.17, 0, 0), livery, 0, cy + 1.25, 0);
  // Nose gear.
  b.box(0.18, 1.6, 0.18, 0, 0.5, 14.2, "#6b7280");
  b.cyl(0.42, 0.42, 0.3, 0, 0.42, 14.2, "#111111", 12, { rz: Math.PI / 2 });
  // Navigation lights.
  b.glowBox(0.22, 0.22, 0.22, 14.4, cy - 0.2, -5.4, "#22c55e").glowBox(0.22, 0.22, 0.22, -14.4, cy - 0.2, -5.4, "#ef4444");
  return b.build();
}

/** A private jet (≈16 m), nose +z, rear-mounted engines. */
function bizjet(v: number): PrefabGeometry {
  const b = new Builder();
  const body = ["#f8fafc", "#e2e8f0", "#cbd5e1"][v % 3]!;
  const stripe = ["#b45309", "#1d4ed8", "#7c3aed"][v % 3]!;
  b.cyl(1.0, 1.0, 11, 0, 1.9, -5, body, 16, { rx: Math.PI / 2 }); // fuselage z −5…6
  b.sphere(1.0, 0, 1.9, 6, body, 2);
  b.cyl(0.3, 1.0, 3.4, 0, 2.0, -5, body, 16, { rx: -Math.PI / 2 }); // tail cone z −8.4…−5
  b.box(0.04, 0.25, 11, 1.0, 1.9, 0.5, stripe).box(0.04, 0.25, 11, -1.0, 1.9, 0.5, stripe);
  for (let z = -2; z <= 4; z += 1.2) for (const x of [-0.97, 0.97]) b.sphere(0.16, x, 2.25, z, "#1e293b", 1);
  for (const s of [-1, 1]) {
    b.box(6.6, 0.22, 2.0, s * 4.1, 1.35, -0.6, body, { ry: s * 0.3 });
    b.cyl(0.42, 0.42, 2.2, s * 1.5, 2.4, -4.4, "#e2e8f0", 12, { rx: Math.PI / 2 });
    b.box(2.6, 0.15, 1.2, s * 1.4, 4.4, -7.6, body, { ry: s * 0.35 });
  }
  b.box(0.25, 2.6, 2.2, 0, 2.6, -7.3, stripe, { rx: -0.45 });
  for (const [x, z] of [[0, 4.8], [-1, -0.6], [1, -0.6]] as const) b.box(0.15, 1.0, 0.15, x, 0, z, "#475569").cyl(0.25, 0.25, 0.18, x, 0.25, z, "#111111", 10, { rz: Math.PI / 2 });
  return b.build();
}

export const CIVIC_BUILDERS: Record<string, (variant: number) => PrefabGeometry> = {
  "pf.terminal": terminal,
  "pf.tower": tower,
  "pf.hangar": hangar,
  "pf.senate": senate,
  "pf.lecture": lecture,
  "pf.hospital": hospital,
  "pf.police": police,
  "pf.fic": fic,
  "pf.mall": mall,
  "pf.hotel": hotel,
  "pf.arena": arena,
  "pf.radio": radio,
  "pf.mosque": mosque,
  "pf.club": club,
  "pf.workshop": workshop,
  "pf.gatehouse": gatehouse,
  "pf.helipad": helipad,
  "pf.pool": pool,
  "pf.campusgate": campusgate,
  "pf.pitch": pitch,
  "pf.fountain": fountain,
  "pf.flagpole": flagpole,
  "pf.gatebarrier": gatebarrier,
  "pf.okada": okada,
  "pf.danfo": danfo,
  "pf.helicopter": helicopter,
  "pf.rotor": rotor,
  "pf.airliner": airliner,
  "pf.bizjet": bizjet,
};
