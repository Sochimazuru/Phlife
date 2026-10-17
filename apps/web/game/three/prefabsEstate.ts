// Original procedural buildings for the eastern district: two-storey duplexes in several styles (the
// common Port Harcourt estate house: ground + first floor, balcony over the porch, boys' quarters at the
// back), an estate clubhouse, a children's playground, golf-course pieces, a Ferris wheel and small
// restaurant/lounge buildings. Front faces +z; origin at the footprint centre on the ground.
// Sizes match PREFAB_DIMS in packages/shared/src/world/types.ts.
import { Builder, pick, type PrefabGeometry } from "./builder";

const GLASS = "#2c4a63";
const DARK = "#1f2937";

interface DuplexStyle {
  wall: string;
  trim: string;
  roof: string;
  /** "pitched" corrugated roof, or a flat roof behind a parapet. */
  roofKind: "pitched" | "flat";
  /** Upper floor pushed forward over the porch. */
  cantilever: boolean;
  accent: string;
}

// 0–1 NAF Harmony (uniform cooperative look), 2–3 RivTaf Golf (white villas and terraces),
// 4–5 Reef Court (modern and classic 4-bed duplexes).
const STYLES: DuplexStyle[] = [
  { wall: "#efe3c8", trim: "#8b5e34", roof: "#7c2d12", roofKind: "pitched", cantilever: false, accent: "#14532d" },
  { wall: "#f3ead6", trim: "#475569", roof: "#475569", roofKind: "pitched", cantilever: false, accent: "#1e3a8a" },
  { wall: "#f8fafc", trim: "#94a3b8", roof: "#e2e8f0", roofKind: "flat", cantilever: true, accent: "#0f766e" },
  { wall: "#e7e5e4", trim: "#78716c", roof: "#334155", roofKind: "pitched", cantilever: false, accent: "#365314" },
  { wall: "#d6d3d1", trim: "#292524", roof: "#44403c", roofKind: "flat", cantilever: true, accent: "#a16207" },
  { wall: "#eadcc3", trim: "#7c2d12", roof: "#57534e", roofKind: "pitched", cantilever: false, accent: "#7c2d12" },
];

/** Two-storey detached duplex, 14 × 12 m plan (with boys' quarters behind), about 9 m tall. */
function duplex(v: number): PrefabGeometry {
  const s = pick(STYLES, v);
  const b = new Builder();
  // Plinth and ground floor
  b.box(13, 0.4, 9.6, 0, 0, -0.6, "#a8a29e");
  b.box(12.4, 3.2, 9, 0, 0.4, -0.6, s.wall, { jitter: 0.03 });
  // First floor (optionally cantilevered forward over the porch)
  const upZ = s.cantilever ? 0.6 : -0.6;
  b.box(12.4, 3.0, 9, 0, 3.6, upZ, s.wall, { jitter: 0.03 });
  b.box(12.6, 0.25, 9.2, 0, 3.5, upZ, s.trim); // floor band
  // Roof
  if (s.roofKind === "pitched") b.pitchedRoof(12.4, 9, 2.0, 0, 6.6, upZ, s.roof, 0.6, Math.PI / 2);
  else b.box(12.8, 0.7, 9.4, 0, 6.6, upZ, s.wall).box(12.0, 0.08, 8.6, 0, 7.25, upZ, s.roof).box(2.4, 1.2, 2, 3.5, 7.3, upZ - 2, "#cbd5e1"); // parapet, deck, water tank housing
  // Porch: slab, columns, balcony with railing above
  const fz = 3.9; // ground-floor front face
  b.box(5.4, 0.25, 2.6, -2.2, 0.4, fz + 1.3, "#d6d3d1");
  if (!s.cantilever) for (const x of [-4.6, 0.2]) b.cyl(0.18, 0.2, 3.1, x, 0.4, fz + 2.4, "#f5f5f4", 10);
  b.box(5.4, 0.2, 2.6, -2.2, 3.5, fz + 1.3, s.trim);
  for (let x = -4.8; x <= 0.4; x += 0.4) b.box(0.05, 0.9, 0.05, x, 3.7, fz + 2.55, s.trim);
  b.box(5.4, 0.08, 0.08, -2.2, 4.6, fz + 2.55, s.trim);
  // Front door and windows (both floors)
  b.box(1.3, 2.3, 0.1, -2.2, 0.6, fz + 0.06, s.accent);
  const upFront = upZ + 4.5;
  for (const x of [1.8, 4.4]) b.box(1.6, 1.4, 0.08, x, 1.4, fz + 0.05, GLASS).box(1.8, 0.12, 0.2, x, 1.3, fz + 0.1, s.trim);
  for (const x of [-4.2, -0.4, 2.6, 4.8]) b.box(1.4, 1.5, 0.08, x, 4.4, upFront + 0.05, GLASS).box(1.6, 0.12, 0.2, x, 4.3, upFront + 0.1, s.trim);
  b.box(2.2, 2.2, 0.08, -2.2, 3.8, upFront + 0.05, GLASS); // balcony door
  // Side windows
  for (const sx of [-1, 1]) for (const y of [1.4, 4.4]) b.box(0.08, 1.3, 1.4, sx * 6.24, y, -1, GLASS);
  // Boys' quarters and AC units at the back
  b.box(5, 2.8, 3, 3.8, 0, -6.6, s.wall).box(5.4, 0.2, 3.4, 3.8, 2.8, -6.6, s.trim);
  for (const x of [-3, 0]) b.box(1.1, 0.7, 0.8, x, 4.6, -5.6, "#d1d5db");
  return b.build();
}

/** Estate clubhouse with a pool deck: 20 × 14 m. */
function clubhouse(v: number): PrefabGeometry {
  const b = new Builder();
  const wall = pick(["#f8fafc", "#efe3c8", "#e7e5e4"], v);
  b.box(18, 0.4, 8, 0, 0, -3, "#a8a29e");
  b.box(17.4, 4.2, 7.4, 0, 0.4, -3, wall);
  b.box(19, 0.5, 9.4, 0, 4.6, -2.4, "#334155"); // flat roof with overhang
  b.box(16, 3, 0.08, 0, 0.9, 0.72, GLASS);
  for (let x = -7.5; x <= 7.5; x += 3) b.cyl(0.15, 0.15, 4.2, x, 0.4, 1.6, "#e5e7eb", 8);
  // Pool deck in front
  b.box(18, 0.2, 6, 0, 0, 4, "#e7e5e4").box(10, 0.05, 3.6, -2, 0.18, 4.2, "#38bdf8");
  for (const x of [5, 6.6, 8.2]) b.box(0.7, 0.35, 1.8, x, 0.2, 4.2, "#f8fafc");
  b.cyl(0.05, 0.05, 2.2, 6.6, 0.2, 2.6, "#64748b", 6).cyl(1.3, 0.2, 0.4, 6.6, 2.2, 2.6, "#f97316", 10);
  return b.build();
}

/** Children's playground: swings, slide, see-saw on a soft mat. 10 × 8 m. */
function playground(): PrefabGeometry {
  const b = new Builder();
  b.box(10, 0.06, 8, 0, 0, 0, "#c2410c");
  // Swings
  for (const x of [-4.5, -1.5]) b.box(0.12, 2.6, 0.12, x, 0, -2.5, "#2563eb");
  b.box(3.2, 0.12, 0.12, -3, 2.5, -2.5, "#2563eb");
  for (const x of [-3.7, -2.3]) b.box(0.03, 1.8, 0.03, x, 0.7, -2.5, "#64748b").box(0.6, 0.06, 0.3, x, 0.66, -2.5, "#111827");
  // Slide
  b.box(1.4, 1.6, 1.4, 2.5, 0, -2, "#facc15").box(0.8, 0.1, 3.2, 2.5, 0.85, 0.2, "#ef4444", { rx: 0.5 });
  // See-saw
  b.box(0.3, 0.5, 0.3, 0, 0, 2.5, "#16a34a").box(3.4, 0.1, 0.3, 0, 0.5, 2.5, "#16a34a", { rz: 0.15 });
  return b.build();
}

/** Golf green: putting surface, hole flag and a sand bunker. 12 × 10 m. */
function golfgreen(v: number): PrefabGeometry {
  const b = new Builder();
  b.cyl(5, 5, 0.06, 0, 0, 0, "#4d9d3a", 28).cyl(3.2, 3.2, 0.07, 0.5, 0, 0.4, "#5fb446", 24);
  b.cyl(0.06, 0.06, 2.4, 0.8, 0.07, 0.5, "#f8fafc", 6).box(0.8, 0.5, 0.03, 1.2, 2.0, 0.5, pick(["#dc2626", "#facc15", "#2563eb"], v));
  b.cyl(1.8, 1.8, 0.05, -3.8, 0, 3.2, "#e9d8a6", 18);
  return b.build();
}

/** A family Ferris wheel (static) on an A-frame: 16 m wide, 18 m tall. */
function ferris(): PrefabGeometry {
  const b = new Builder();
  const hub = 9.5;
  const R = 7.5;
  for (const z of [-1.2, 1.2]) {
    b.box(0.35, hub + 0.3, 0.35, -2.6, 0, z, "#94a3b8", { rz: -0.27 }).box(0.35, hub + 0.3, 0.35, 2.6, 0, z, "#94a3b8", { rz: 0.27 });
  }
  b.cyl(0.5, 0.5, 2.8, 0, hub, 0, "#64748b", 12, { rx: Math.PI / 2 });
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const x = Math.cos(a) * R;
    const y = hub + Math.sin(a) * R;
    // Spoke from hub to rim, then a cabin hanging below the rim point
    b.box(0.12, R, 0.12, 0, hub, 0, "#e5e7eb", { rz: a - Math.PI / 2 });
    b.box(1.2, 1.1, 1.0, x, y - 1.4, 0, pick(["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#ec4899"], i));
    b.box(0.08, 0.4, 0.08, x, y - 0.3, 0, "#64748b");
  }
  // Rim as short segments
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    b.box(1.35, 0.14, 0.14, Math.cos(a) * R, hub + Math.sin(a) * R - 0.07, 0, "#f8fafc", { rz: a + Math.PI / 2 });
  }
  b.box(6, 0.3, 4, 0, 0, 0, "#d6d3d1"); // boarding platform
  return b.build();
}

/** Small restaurant or lounge (16 × 12 m) with a canopy and terrace; variant picks the look. */
function eatery(v: number): PrefabGeometry {
  const b = new Builder();
  const looks = [
    { wall: "#f5f5f4", band: "#b45309", canopy: "#78350f" }, // kitchen: warm wood
    { wall: "#fef2f2", band: "#b91c1c", canopy: "#7f1d1d" }, // Asian-fusion red
    { wall: "#18181b", band: "#7c3aed", canopy: "#0a0a0a" }, // lounge: black box
  ];
  const l = pick(looks, v);
  b.box(14, 0.4, 9, 0, 0, -1.5, "#a8a29e");
  b.box(13.4, 5.2, 8.4, 0, 0.4, -1.5, l.wall);
  b.box(13.8, 0.8, 8.8, 0, 5.6, -1.5, l.band);
  b.box(10, 2.6, 0.08, -1, 1.0, 2.73, v === 2 ? "#3b0764" : GLASS);
  b.box(1.4, 2.4, 0.1, 4.6, 0.4, 2.75, DARK);
  // Canopy and terrace
  b.box(14, 0.15, 3.2, 0, 3.4, 4.3, l.canopy);
  for (const x of [-6.5, 0, 6.5]) b.cyl(0.1, 0.1, 3.0, x, 0.4, 5.7, "#57534e", 8);
  b.box(14, 0.15, 3.4, 0, 0, 4.4, "#d6d3d1");
  for (const x of [-5, -2, 1]) b.cyl(0.45, 0.45, 0.05, x, 0.9, 4.6, "#f5f5f4", 12).cyl(0.05, 0.05, 0.75, x, 0.15, 4.6, "#57534e", 6);
  if (v === 2) for (const x of [-5.5, -2.5, 0.5, 3.5]) b.glowBox(1.6, 0.12, 0.1, x, 4.8, 2.8, "#c084fc");
  b.box(1.2, 0.8, 0.9, 5, 6.4, -3, "#d1d5db"); // rooftop AC
  return b.build();
}

export const ESTATE_BUILDERS: Record<string, (variant: number) => PrefabGeometry> = {
  "pf.duplex": duplex,
  "pf.clubhouse": clubhouse,
  "pf.playground": playground,
  "pf.golfgreen": golfgreen,
  "pf.ferris": ferris,
  "pf.eatery": eatery,
};
