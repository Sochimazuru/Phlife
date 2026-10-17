// Original procedural props for things the CC0 kits don't have and that make the district read as
// Port Harcourt: keke tricycles, container kiosks, umbrella stalls, a bole grill, overhead water
// tanks, open market sheds, a church, the community hall, stilt houses on the creek, bus stops.
// Each prefab is built once per variant as merged, vertex-coloured geometry (front faces +z), then
// instanced. Roof sheets are a separate textured geometry.
import { LANDMARK_BUILDERS } from "./prefabsLandmarks";
import * as THREE from "three";
import { rng } from "@phlife/shared";

import { Builder, pick, type PrefabGeometry } from "./builder";
import { CIVIC_BUILDERS } from "./prefabsCivic";
import { ESTATE_BUILDERS } from "./prefabsEstate";
import { INTERIOR_BUILDERS } from "./prefabsInterior";

export type { PrefabGeometry };

// ------------------------------------------------------------------ prefabs

function keke(v: number) {
  const [body, trim] = pick([["#f4c430", "#1f7a3a"], ["#2f8f4e", "#f2c230"], ["#2563eb", "#f8fafc"], ["#d63c2f", "#f8fafc"]] as const, v);
  const b = new Builder();
  b.box(1.25, 0.32, 2.55, 0, 0.32, -0.05, body)
    .box(0.75, 0.85, 0.5, 0, 0.42, 1.15, body) // nose / cowl
    .box(0.78, 0.1, 0.52, 0, 1.27, 1.15, trim)
    .box(1.28, 0.55, 1.15, 0, 0.62, -0.7, "#2b2b2b") // passenger bench
    .box(1.32, 0.12, 2.15, 0, 0.6, -0.15, trim) // side stripe
    .box(1.4, 0.07, 2.35, 0, 1.82, -0.15, "#1d1d1f") // canvas roof
    .box(1.05, 0.62, 0.05, 0, 1.16, 0.93, "#2b4552") // windscreen
    .box(0.06, 0.06, 0.06, 0, 1.0, 1.42, "#fff7d6") // headlamp
    .box(0.3, 0.08, 0.05, 0, 0.62, 1.42, "#cbd5e1");
  for (const [x, z] of [[-0.66, 0.95], [0.66, 0.95], [-0.66, -1.3], [0.66, -1.3]] as const) b.box(0.05, 1.2, 0.05, x, 0.64, z, "#1f2937");
  for (const [x, z] of [[0, 1.2], [-0.67, -0.85], [0.67, -0.85]] as const) b.cyl(0.27, 0.27, 0.16, x, 0.27, z, "#141414", 12, { rz: Math.PI / 2 });
  // Side curtains (rolled), black.
  b.box(0.05, 0.25, 1.6, -0.69, 1.55, -0.35, "#111111").box(0.05, 0.25, 1.6, 0.69, 1.55, -0.35, "#111111");
  return b.build();
}

function kiosk(v: number) {
  const body = pick(["#1e5aa8", "#2f8f4e", "#c2410c", "#7c3aed", "#0f766e"], v);
  const band = pick(["#facc15", "#f8fafc", "#facc15", "#f472b6", "#fde68a"], v);
  const b = new Builder();
  b.box(3, 2.45, 0.1, 0, 0, -1.15, body) // back
    .box(0.1, 2.45, 2.4, -1.45, 0, 0, body)
    .box(0.1, 2.45, 2.4, 1.45, 0, 0, body)
    .box(3.0, 0.08, 2.4, 0, 2.45, 0, body)
    .box(3.0, 0.38, 0.08, 0, 2.1, 1.18, band) // sign band
    .box(2.8, 0.06, 2.3, 0, 0, 0, "#3a3a3a")
    .box(2.8, 0.95, 0.4, 0, 0, 0.95, "#e7e5df") // counter
    .box(2.8, 0.05, 0.5, 0, 0.95, 0.95, "#9ca3af")
    .cyl(0.12, 0.12, 2.9, 0, 2.2, 1.22, "#9ca3af", 8, { rz: Math.PI / 2 }); // rolled shutter
  // Shelves with goods.
  for (const y of [1.15, 1.6]) {
    b.box(2.7, 0.04, 0.35, 0, y, -0.95, "#6b4f35");
    for (let i = 0; i < 9; i++) b.box(0.22, 0.28, 0.22, -1.2 + i * 0.3, y + 0.04, -0.95, pick(["#ef4444", "#facc15", "#22c55e", "#3b82f6", "#f97316", "#e5e7eb"], i + v + (y > 1.3 ? 3 : 0)));
  }
  for (let i = 0; i < 5; i++) b.box(0.18, 0.22, 0.18, -1 + i * 0.5, 1.0, 0.95, pick(["#fde047", "#fb923c", "#a3e635", "#f87171"], i + v));
  b.sheet(3.4, 2.9, 0, 2.55, 0.1, "#9ca3af", -0.06);
  return b.build();
}

function stall(v: number) {
  const scheme = pick([["#dc2626", "#f8fafc"], ["#2563eb", "#facc15"], ["#16a34a", "#f8fafc"], ["#ea580c", "#1e3a8a"]] as const, v);
  const b = new Builder();
  b.box(2.0, 0.08, 1.1, 0, 0.78, 0, "#8b5a2b").box(0.08, 0.78, 0.08, -0.9, 0, -0.45, "#5b3a1c").box(0.08, 0.78, 0.08, 0.9, 0, -0.45, "#5b3a1c").box(0.08, 0.78, 0.08, -0.9, 0, 0.45, "#5b3a1c").box(0.08, 0.78, 0.08, 0.9, 0, 0.45, "#5b3a1c");
  b.box(1.9, 0.06, 1.0, 0, 0.86, 0, "#d6c7a1"); // tray
  const goods = ["#d62828", "#f77f00", "#fcbf49", "#6a994e", "#9d0208", "#e9c46a"];
  const r = rng(v + 100);
  for (let i = 0; i < 26; i++) {
    const x = -0.8 + (i % 9) * 0.2;
    const z = -0.35 + Math.floor(i / 9) * 0.35;
    b.sphere(0.09 + r() * 0.04, x, 0.98 + r() * 0.05, z, goods[Math.floor(r() * goods.length)]!, 0);
  }
  // Big umbrella: pole + striped canopy (alternating wedges).
  b.cyl(0.03, 0.03, 2.5, 0.0, 0, 0, "#e5e7eb", 6);
  const seg = 10;
  for (let i = 0; i < seg; i++) {
    const g = new THREE.ConeGeometry(1.45, 0.5, seg, 1, true, (i / seg) * Math.PI * 2, (Math.PI * 2) / seg);
    g.translate(0, 0.25, 0);
    const c = new THREE.Color(i % 2 ? scheme[0] : scheme[1]);
    g.translate(0, 2.3, 0);
    const n = g.getAttribute("position").count;
    const arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) arr.set([c.r, c.g, c.b], k * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    g.deleteAttribute("uv");
    b.solid.push(g);
  }
  // Plastic stool.
  b.box(0.35, 0.42, 0.35, 0.3, 0, 0.85, "#1d4ed8");
  return b.build();
}

function grill() {
  const b = new Builder();
  b.box(1.6, 0.06, 0.7, 0, 0.75, 0, "#3f3f46");
  for (const x of [-0.7, 0.7]) for (const z of [-0.28, 0.28]) b.box(0.05, 0.75, 0.05, x, 0, z, "#27272a");
  b.cyl(0.36, 0.36, 1.55, 0, 0.78, 0, "#52525b", 12, { rz: Math.PI / 2 }); // half drum (full cylinder, top hidden by grate)
  b.glowBox(1.4, 0.06, 0.55, 0, 1.12, 0, "#ff7a1a"); // coals
  b.box(1.5, 0.03, 0.62, 0, 1.2, 0, "#18181b"); // grate
  for (let i = 0; i < 7; i++) b.cyl(0.055, 0.055, 0.42, -0.6 + i * 0.2, 1.26, 0, i % 3 ? "#c48a1c" : "#8a5a14", 8, { rx: Math.PI / 2 }); // bole
  b.box(0.7, 0.75, 0.6, 1.25, 0, 0, "#8b5a2b").box(0.75, 0.04, 0.65, 1.25, 0.75, 0, "#a16207");
  b.sphere(0.12, 1.15, 0.84, 0.05, "#94a3b8", 0).sphere(0.12, 1.38, 0.84, -0.05, "#94a3b8", 0); // fish
  return b.build();
}

function tank(v: number) {
  const b = new Builder();
  for (const x of [-0.75, 0.75]) for (const z of [-0.75, 0.75]) b.box(0.1, 3.0, 0.1, x, 0, z, "#3f3f46");
  b.box(1.75, 0.1, 1.75, 0, 3.0, 0, "#52525b").box(1.7, 0.06, 0.06, 0, 1.5, 0.75, "#3f3f46").box(1.7, 0.06, 0.06, 0, 1.5, -0.75, "#3f3f46");
  b.cyl(0.8, 0.82, 1.35, 0, 3.1, 0, pick(["#1f2937", "#1e3a8a", "#1f2937", "#14532d"], v), 16).cyl(0.25, 0.25, 0.12, 0, 4.45, 0, "#111827", 10);
  b.box(0.06, 3.0, 0.06, 0.4, 0, 0.8, "#9ca3af");
  return b.build();
}

function shed(v: number) {
  const roofColor = pick(["#9a5240", "#4a6a8c", "#3f6e58"], v);
  const b = new Builder();
  for (const x of [-9.4, 0, 9.4]) for (const z of [-3.4, 3.4]) b.box(0.32, 3.2, 0.32, x, 0, z, "#c9c2b5");
  b.box(19.2, 0.2, 0.2, 0, 3.15, -3.4, "#8b8478").box(19.2, 0.2, 0.2, 0, 3.15, 3.4, "#8b8478");
  b.pitchedRoof(7.2, 19.6, 1.0, 0, 3.3, 0, roofColor, 0.5, Math.PI / 2);
  b.box(20.6, 0.14, 0.36, 0, 4.28, 0, "#6b7280"); // ridge cap
  // Long trading tables down both sides, with produce in mounds.
  const r = rng(v + 7);
  const produce = ["#e63946", "#f4a261", "#e9c46a", "#2a9d8f", "#8ab17d", "#d62828", "#6d597a", "#ffb703"];
  for (const z of [-2.2, 2.2]) {
    b.box(18, 0.85, 1.4, 0, 0, z, "#7c5a3a", { jitter: 0.1 });
    for (let i = 0; i < 26; i++) b.sphere(0.2 + r() * 0.12, -8.6 + i * 0.68, 0.95, z + (r() - 0.5) * 0.6, produce[Math.floor(r() * produce.length)]!, 0);
    for (let i = 0; i < 7; i++) b.box(0.5, 0.35, 0.4, -8 + i * 2.6, 0.85, z + (r() - 0.5) * 0.4, "#d9c8a0"); // basins
  }
  return b.build();
}

function church() {
  const b = new Builder();
  const wall = "#efe7d6";
  b.box(12, 6.5, 20, 0, 0, -1, wall).gable(12, 3.6, 20, 0, 6.5, -1, wall);
  b.pitchedRoof(12, 20.6, 3.6, 0, 6.5, -1, "#7a2e2e", 0.6);
  // Tower at the front with a pyramid roof and cross.
  b.box(4, 13, 4, 0, 0, 9.5, "#f5efe2").box(4.3, 0.4, 4.3, 0, 13, 9.5, "#c9b98f");
  b.cyl(0, 2.9, 3.2, 0, 13.3, 9.5, "#7a2e2e", 4, { ry: Math.PI / 4 });
  b.box(0.18, 2.0, 0.18, 0, 16.4, 9.5, "#f8fafc").box(1.0, 0.18, 0.18, 0, 17.6, 9.5, "#f8fafc");
  b.box(1.8, 3.2, 0.12, 0, 0, 11.52, "#4a2f1d").box(2.2, 0.2, 0.2, 0, 3.2, 11.55, "#c9b98f"); // door
  for (let z = -9; z <= 6; z += 3) for (const x of [-6.03, 6.03]) b.box(0.08, 2.8, 1.0, x, 2.2, z, "#3b5b8a");
  b.box(0.12, 1.2, 1.2, 0, 8.6, 11.5, "#3b5b8a", { rz: Math.PI / 4 }); // tower window
  b.box(6, 0.18, 2.5, 0, 0, 12.6, "#c9c2b5").box(5, 0.18, 1.6, 0, 0.18, 12.3, "#d6d0c4"); // steps
  return b.build();
}

function hall() {
  const b = new Builder();
  const wall = "#f1ece1";
  b.box(18, 5.2, 10, 0, 0.5, -1, wall).box(18.6, 0.6, 10.6, 0, 5.7, -1, "#d8cfbd");
  b.box(19, 0.5, 13, 0, 0, 0, "#c9c2b5"); // plinth
  for (let i = 0; i < 6; i++) b.cyl(0.32, 0.36, 5.2, -6.5 + i * 2.6, 0.5, 5.3, "#fbfaf6", 12); // portico columns
  b.box(17, 0.5, 2.6, 0, 5.7, 5.0, "#e7dfcf").gable(17, 1.6, 2.6, 0, 6.2, 5.0, "#e7dfcf");
  b.box(16, 0.3, 1.3, 0, 0, 7.0, "#d6d0c4").box(14, 0.3, 0.9, 0, 0.3, 6.6, "#ddd7cb");
  b.box(2.4, 3.4, 0.12, 0, 0.5, 4.02, "#5b3a22");
  for (const x of [-6.5, -3.8, 3.8, 6.5]) b.box(1.4, 2.0, 0.1, x, 2.0, 4.02, "#3b5b8a");
  for (let z = -4.5; z <= 2.5; z += 3.5) for (const x of [-9.03, 9.03]) b.box(0.08, 2.0, 1.4, x, 2.0, z, "#3b5b8a");
  b.box(18.2, 0.4, 10.2, 0, 6.3, -1, "#6b7280"); // flat roof edge
  for (const x of [-10.5, 10.5]) {
    b.cyl(0.05, 0.05, 8, x, 0, 6.6, "#d1d5db", 6);
    b.box(0.03, 0.9, 1.4, x, 7.0, 7.3, "#0f766e");
  }
  return b.build();
}

function stilt(v: number) {
  const wall = pick(["#8a6243", "#7a5a3d", "#9a6b45", "#6f5038"], v);
  const trim = pick(["#2f6b50", "#3d628f", "#a24a32", "#c9a227"], v);
  const b = new Builder();
  for (const x of [-2.6, 0, 2.6]) for (const z of [-2.8, 0, 2.8]) b.box(0.18, 3.6, 0.18, x, -2.6, z, "#3b2a1a");
  b.box(5.8, 0.2, 6.2, 0, 0.8, 0, "#6b4a2b"); // floor
  b.box(5, 2.5, 4.2, 0, 1.0, -0.8, wall, { jitter: 0.08 });
  b.box(1.0, 1.9, 0.08, -1.2, 1.0, 1.32, "#2a1d12").box(1.2, 0.8, 0.08, 1.2, 2.0, 1.32, "#1c2a33").box(1.3, 0.1, 0.12, 1.2, 1.95, 1.36, trim);
  b.box(5.6, 0.08, 1.6, 0, 1.0, 2.2, "#7b5634"); // veranda
  for (const x of [-2.6, 2.6]) b.box(0.1, 2.0, 0.1, x, 1.0, 2.9, "#3b2a1a");
  b.pitchedRoof(5, 6.4, 1.2, 0, 3.5, 0, "#8c8f93", 0.45, Math.PI / 2);
  return b.build();
}

function bench() {
  const b = new Builder();
  b.box(0.18, 0.42, 0.5, -0.7, 0, 0, "#9ca3af").box(0.18, 0.42, 0.5, 0.7, 0, 0, "#9ca3af").box(1.8, 0.08, 0.55, 0, 0.42, 0, "#8b5a2b", { jitter: 0.1 });
  return b.build();
}

function shelter() {
  const b = new Builder();
  for (const x of [-4.6, 4.6]) for (const z of [-1.7, 1.7]) b.box(0.15, 3.0, 0.15, x, 0, z, "#334155");
  b.sheet(10.2, 4.2, 0, 3.05, 0, "#2f6b9a", 0.06);
  b.box(8, 0.45, 0.5, 0, 0, -1.4, "#94a3b8");
  return b.build();
}

function arch() {
  const b = new Builder();
  b.box(1.0, 5.6, 0.8, -4.6, 0, 0, "#d6cfc2").box(1.0, 5.6, 0.8, 4.6, 0, 0, "#d6cfc2");
  b.box(10.4, 1.3, 0.9, 0, 4.5, 0, "#15803d").box(10.8, 0.25, 1.0, 0, 5.8, 0, "#c9b98f");
  return b.build();
}

function table(v: number) {
  const chair = pick(["#dc2626", "#1d4ed8", "#f8fafc"], v);
  const b = new Builder();
  b.cyl(0.5, 0.5, 0.05, 0, 0.72, 0, "#f8fafc", 16).cyl(0.04, 0.04, 0.72, 0, 0, 0, "#e5e7eb", 6);
  for (const [x, z, ry] of [[0, 0.75, 0], [0, -0.75, Math.PI], [0.75, 0, Math.PI / 2], [-0.75, 0, -Math.PI / 2]] as const) {
    const g = new Builder();
    g.box(0.44, 0.06, 0.42, 0, 0.42, 0, chair).box(0.44, 0.45, 0.05, 0, 0.45, 0.19, chair);
    for (const lx of [-0.18, 0.18]) for (const lz of [-0.17, 0.17]) g.box(0.04, 0.42, 0.04, lx, 0, lz, chair);
    for (const part of g.solid) b.solid.push(part.rotateY(ry).translate(x, 0, z));
  }
  return b.build();
}

function busstop() {
  const b = new Builder();
  b.box(0.12, 2.6, 0.12, -2, 0, -0.7, "#475569").box(0.12, 2.6, 0.12, 2, 0, -0.7, "#475569");
  b.box(4.2, 0.12, 1.8, 0, 2.6, 0, "#0f766e").box(4.0, 1.6, 0.06, 0, 0.6, -0.8, "#cbd5e1");
  b.box(3.4, 0.08, 0.45, 0, 0.5, -0.5, "#94a3b8");
  return b.build();
}

function generator() {
  const b = new Builder();
  b.box(1.4, 0.75, 0.8, 0, 0.12, 0, "#c2410c").box(1.45, 0.12, 0.85, 0, 0, 0, "#27272a").box(0.4, 0.3, 0.05, -0.3, 0.4, 0.42, "#18181b").cyl(0.05, 0.05, 0.4, 0.55, 0.87, -0.2, "#3f3f46", 6);
  return b.build();
}


// ------------------------------------------------------------------ vegetation (original, low-poly)

const LEAF = ["#3f8a35", "#4f9a3a", "#2f7038", "#5aa545", "#3a7d3f"];


/** Broad-canopy shade tree (mango/almond-like): leaning trunk, clustered faceted crown. */
function treeBroad(v: number) {
  const r = rng(v * 31 + 5);
  const b = new Builder();
  const h = 3.2 + r() * 1.2;
  b.cyl(0.22, 0.34, h, 0, 0, 0, "#6b4a30", 7);
  b.cyl(0.12, 0.16, 1.6, 0.5, h - 0.6, 0, "#6b4a30", 6, { rz: -0.7 });
  const n = 7 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    const rad = i === 0 ? 0 : 1.2 + r() * 0.9;
    const s = 1.3 + r() * 0.8;
    const g = new THREE.IcosahedronGeometry(s, 1);
    g.scale(1, 0.78, 1);
    b.solid.push(tint(g, LEAF[Math.floor(r() * LEAF.length)]!, Math.cos(a) * rad, h + 0.9 + r() * 1.1 - (rad > 0 ? 0.3 : -0.4), Math.sin(a) * rad, r));
  }
  return b.build();
}

/** Flame tree (Delonix regia): wide umbrella crown with scarlet blossom, common on Nigerian streets. */
function treeFlame(v: number) {
  const r = rng(v * 17 + 3);
  const b = new Builder();
  const h = 3.4 + r() * 0.8;
  b.cyl(0.2, 0.3, h, 0, 0, 0, "#5e4630", 7);
  for (const [dx, dz] of [[1, 0.4], [-0.9, 0.6], [0.2, -1]] as const) b.cyl(0.1, 0.14, 1.9, dx * 0.6, h - 0.5, dz * 0.6, "#5e4630", 6, { rz: -dx * 0.6, rx: dz * 0.6 });
  const n = 10;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4;
    const rad = i < 2 ? r() * 0.8 : 2 + r() * 1.4;
    const s = 1.2 + r() * 0.6;
    const g = new THREE.IcosahedronGeometry(s, 1);
    g.scale(1.25, 0.45, 1.25);
    const flower = r() < 0.55;
    b.solid.push(tint(g, flower ? (r() < 0.5 ? "#d8452f" : "#e8622c") : "#4a8a3a", Math.cos(a) * rad, h + 1.0 + r() * 0.5, Math.sin(a) * rad, r));
  }
  return b.build();
}

/** Plantain plant: green pseudostem, long drooping leaves and a hanging bunch. */
function plantain(v: number) {
  const r = rng(v * 13 + 11);
  const b = new Builder();
  const h = 2.4 + r() * 0.6;
  b.cyl(0.13, 0.2, h, 0, 0, 0, "#6f8f3a", 7);
  const leaves = 7;
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 + r() * 0.5;
    const len = 1.8 + r() * 0.6;
    const g = new THREE.BoxGeometry(0.42, 0.03, len);
    g.translate(0, 0, len / 2);
    g.rotateX(-0.35 - r() * 0.5); // droop
    g.rotateY(a);
    b.solid.push(tint(g, r() < 0.2 ? "#a3a33a" : "#4f9a3a", 0, h - 0.1, 0, r));
  }
  for (let i = 0; i < 6; i++) b.cyl(0.05, 0.05, 0.32, 0.25 + (i % 3) * 0.08, h - 0.9 - Math.floor(i / 3) * 0.2, 0.05 * (i % 2), "#9cb33a", 6, { rz: 0.8 });
  return b.build();
}

/** Croton / ixora shrub: variegated leaves typical of compound gardens. */
function croton(v: number) {
  const r = rng(v * 7 + 2);
  const b = new Builder();
  const cols = ["#3f7d36", "#b8892c", "#b0432c", "#5c8f2f", "#8a2e2e"];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.IcosahedronGeometry(0.35 + r() * 0.2, 0);
    b.solid.push(tint(g, cols[Math.floor(r() * cols.length)]!, (r() - 0.5) * 0.8, 0.4 + r() * 0.5, (r() - 0.5) * 0.8, r));
  }
  return b.build();
}

/** Quayside railing, one 2 m section: posts + two rails. */
function railing() {
  const b = new Builder();
  b.box(0.08, 1.05, 0.08, -0.96, 0, 0, "#3b4a55").box(2.0, 0.06, 0.07, 0, 1.0, 0, "#4b5f6b").box(2.0, 0.05, 0.05, 0, 0.55, 0, "#4b5f6b");
  return b.build();
}

/** Round concrete planter with a short palm-like shrub. */
function planter(v: number) {
  const b = new Builder();
  b.cyl(0.75, 0.65, 0.6, 0, 0, 0, "#cfc8bb", 12).cyl(0.68, 0.68, 0.05, 0, 0.58, 0, "#5a3e28", 12);
  const r = rng(v + 40);
  for (let i = 0; i < 7; i++) {
    const g = new THREE.BoxGeometry(0.16, 0.03, 1.1).translate(0, 0, 0.55);
    g.rotateX(-0.5 - r() * 0.4);
    g.rotateY((i / 7) * Math.PI * 2);
    b.solid.push(tint(g, "#4f9a3a", 0, 0.62, 0, r));
  }
  return b.build();
}

function tint(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, r: () => number) {
  g.translate(x, y, z);
  const c = new THREE.Color(color).offsetHSL((r() - 0.5) * 0.02, 0, (r() - 0.5) * 0.08);
  const n = g.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}

const BUILDERS: Record<string, (variant: number) => PrefabGeometry> = {
  "pf.keke": keke,
  "pf.kiosk": kiosk,
  "pf.stall": stall,
  "pf.grill": grill,
  "pf.tank": tank,
  "pf.shed": shed,
  "pf.church": church,
  "pf.hall": hall,
  "pf.stilt": stilt,
  "pf.bench": bench,
  "pf.shelter": shelter,
  "pf.arch": arch,
  "pf.table": table,
  "pf.busstop": busstop,
  "pf.generator": generator,
  "pf.tree-broad": treeBroad,
  "pf.tree-flame": treeFlame,
  "pf.plantain": plantain,
  "pf.croton": croton,
  "pf.railing": railing,
  "pf.planter": planter,
  ...CIVIC_BUILDERS,
  ...ESTATE_BUILDERS,
  ...LANDMARK_BUILDERS,
  ...INTERIOR_BUILDERS,
};

const cache = new Map<string, PrefabGeometry>();
export function prefab(id: string, variant = 0): PrefabGeometry {
  const key = `${id}:${variant}`;
  let g = cache.get(key);
  if (!g) {
    const fn = BUILDERS[id];
    if (!fn) throw new Error(`Unknown prefab ${id}`);
    g = fn(variant);
    for (const part of [g.solid, g.roof, g.glow]) part?.computeBoundingSphere();
    cache.set(key, g);
  }
  return g;
}
export const isPrefab = (id: string) => id.startsWith("pf.");
