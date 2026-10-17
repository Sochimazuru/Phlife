// Road structures: the East–West Road flyover (ramps on retaining-wall embankments in the wide median, a
// deck on piers over the Aba Road junction, railings and lane marks, with through traffic on top), bridges
// wherever a road crosses water (girders, piers and parapets), and a landscaped roundabout island.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { COAST, MAP_H, MAP_W, WORLD, edgeRoads, flyoverHeight, rectsOverlap, type Flyover, type Rect } from "@phlife/shared";

export { flyoverHeight };
import type { AssetLibrary } from "./assets";

const concrete = new THREE.MeshLambertMaterial({ color: "#b9b5ad" });
const asphalt = new THREE.MeshLambertMaterial({ color: "#3f4145" });
const white = new THREE.MeshBasicMaterial({ color: "#e5e7eb" });
const rail = new THREE.MeshLambertMaterial({ color: "#d4d4d8" });
const grass = new THREE.MeshLambertMaterial({ color: "#5f9a3c" });

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
}

/** Build one flyover (axis "x"; "z" is rotated). */
function flyover(f: Flyover): { group: THREE.Group; path: (s: number, lane: 1 | -1) => THREE.Vector3; length: number } {
  const group = new THREE.Group();
  const len = f.axis === "x" ? f.rect.w : f.rect.d;
  const width = f.axis === "x" ? f.rect.d : f.rect.w;
  const deckT = 1.1;
  // Embankment/deck profile in local (s, y): ramps are solid retaining walls, the middle is a slab.
  const shape = (s0: number, s1: number, solid: boolean) => {
    const sh = new THREE.Shape();
    sh.moveTo(s0, solid ? 0 : flyoverHeight(f, s0) - deckT);
    const steps = 8;
    for (let i = 0; i <= steps; i++) {
      const s = s0 + ((s1 - s0) * i) / steps;
      sh.lineTo(s, flyoverHeight(f, s) + (s === 0 || s === len ? 0.02 : 0));
    }
    if (solid) sh.lineTo(s1, 0);
    else {
      for (let i = steps; i >= 0; i--) {
        const s = s0 + ((s1 - s0) * i) / steps;
        sh.lineTo(s, flyoverHeight(f, s) - deckT);
      }
    }
    sh.closePath();
    return new THREE.ExtrudeGeometry(sh, { depth: width, bevelEnabled: false, steps: 1 });
  };
  const parts = [shape(0, f.ramp, true), shape(f.ramp, len - f.ramp, false), shape(len - f.ramp, len, true)];
  const body = new THREE.Mesh(mergeGeometries(parts.map((g) => g.toNonIndexed()))!, concrete);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  // Asphalt top, lane dashes and parapets follow the profile in short segments.
  const segs: THREE.BufferGeometry[] = [];
  const dashes: THREE.BufferGeometry[] = [];
  const rails: THREE.BufferGeometry[] = [];
  const N = 40;
  for (let i = 0; i < N; i++) {
    const s0 = (len * i) / N;
    const s1 = (len * (i + 1)) / N;
    const y0 = flyoverHeight(f, s0);
    const y1 = flyoverHeight(f, s1);
    const l = Math.hypot(s1 - s0, y1 - y0);
    const ang = Math.atan2(y1 - y0, s1 - s0);
    const mid = (s0 + s1) / 2;
    const ym = (y0 + y1) / 2;
    const seg = (w: number, h: number, zc: number, out: THREE.BufferGeometry[]) => {
      const g = new THREE.BoxGeometry(l + 0.02, h, w);
      g.rotateZ(ang);
      g.translate(mid, ym + h / 2 + 0.03, zc);
      out.push(g);
    };
    seg(width - 0.8, 0.04, width / 2, segs);
    if (i % 2 === 0) seg(0.18, 0.05, width / 2, dashes);
    seg(0.3, 1.0, 0.15, rails);
    seg(0.3, 1.0, width - 0.15, rails);
  }
  group.add(new THREE.Mesh(mergeGeometries(segs)!, asphalt), new THREE.Mesh(mergeGeometries(dashes)!, white));
  const railMesh = new THREE.Mesh(mergeGeometries(rails)!, rail);
  railMesh.castShadow = true;
  group.add(railMesh);
  // Piers under the deck.
  const piers: THREE.BufferGeometry[] = [];
  for (let s = f.ramp; s <= len - f.ramp + 0.01; s += (len - 2 * f.ramp) / 2) piers.push(box(1.4, f.height - deckT, width - 2.4, s, 0, width / 2));
  const pierMesh = new THREE.Mesh(mergeGeometries(piers)!, concrete);
  pierMesh.castShadow = true;
  group.add(pierMesh);
  // Local (s, y, across) → world.
  if (f.axis === "x") group.position.set(f.rect.x, 0, f.rect.z);
  else {
    group.rotation.y = -Math.PI / 2;
    group.position.set(f.rect.x, 0, f.rect.z);
  }
  const path = (s: number, lane: 1 | -1) => {
    const across = width / 2 + lane * (width / 4);
    const y = flyoverHeight(f, s) + 0.08;
    return f.axis === "x" ? new THREE.Vector3(f.rect.x + s, y, f.rect.z + across) : new THREE.Vector3(f.rect.x + across, y, f.rect.z + s);
  };
  return { group, path, length: len };
}

/** Where roads cross water zones. */
function bridgeSpans(): { rect: Rect; axis: "x" | "z" }[] {
  const spans: { rect: Rect; axis: "x" | "z" }[] = [];
  const water = WORLD.zones.filter((z) => z.kind === "water");
  for (const r of WORLD.roads)
    for (const w of water) {
      if (!rectsOverlap(r.rect, w.rect)) continue;
      const x0 = Math.max(r.rect.x, w.rect.x);
      const z0 = Math.max(r.rect.z, w.rect.z);
      const x1 = Math.min(r.rect.x + r.rect.w, w.rect.x + w.rect.w);
      const z1 = Math.min(r.rect.z + r.rect.d, w.rect.z + w.rect.d);
      // Only spans where the road actually runs across the water (not water touching a road end).
      const span = r.axis === "x" ? x1 - x0 : z1 - z0;
      const across = r.axis === "x" ? z1 - z0 : x1 - x0;
      const full = r.axis === "x" ? r.rect.d : r.rect.w;
      if (span >= 3 && across >= full - 0.5) spans.push({ rect: { x: x0, z: z0, w: x1 - x0, d: z1 - z0 }, axis: r.axis });
    }
  return spans;
}

function bridges(): THREE.Group {
  const group = new THREE.Group();
  const geo: THREE.BufferGeometry[] = [];
  const railGeo: THREE.BufferGeometry[] = [];
  for (const { rect: b, axis } of bridgeSpans()) {
    const len = axis === "x" ? b.w : b.d;
    const wid = axis === "x" ? b.d : b.w;
    const local = (s: number, a: number) => (axis === "x" ? [b.x + s, b.z + a] : [b.x + a, b.z + s]) as [number, number];
    // Edge girders hanging below the deck and parapets on top, along the whole span (+ 1 m onto land).
    for (const a of [0.2, wid - 0.2]) {
      const [cx, cz] = local(len / 2, a);
      const g = axis === "x" ? box(len + 2, 0.9, 0.4, cx, -0.9, cz) : box(0.4, 0.9, len + 2, cx, -0.9, cz);
      geo.push(g);
      railGeo.push(axis === "x" ? box(len + 2, 0.9, 0.25, cx, 0, cz) : box(0.25, 0.9, len + 2, cx, 0, cz));
    }
    // Piers into the water every ~8 m.
    const n = Math.max(1, Math.round(len / 8));
    for (let i = 1; i < n; i++) {
      const [cx, cz] = local((len * i) / n, wid / 2);
      geo.push(axis === "x" ? box(1.0, 2.2, wid - 1.2, cx, -3, cz) : box(wid - 1.2, 2.2, 1.0, cx, -3, cz));
    }
  }
  if (geo.length) {
    const m = new THREE.Mesh(mergeGeometries(geo)!, concrete);
    m.castShadow = true;
    group.add(m);
    const r = new THREE.Mesh(mergeGeometries(railGeo)!, rail);
    r.castShadow = true;
    group.add(r);
  }
  return group;
}

/**
 * Roads that leave the playable map continue on long bridges across the creek to the mainland (and on into
 * the haze), so no road just stops at the edge of the world. Purely visual: the playable map ends at its edge.
 */
function mainlandBridges(): THREE.Group {
  const group = new THREE.Group();
  group.name = "mainland-bridges";
  const G = COAST.mainlandGap;
  const ON_LAND = 700; // road continues this far onto the mainland
  const deck: THREE.BufferGeometry[] = [];
  const concreteGeo: THREE.BufferGeometry[] = [];
  const railGeo: THREE.BufferGeometry[] = [];
  const marks: THREE.BufferGeometry[] = [];
  for (const { road, side } of edgeRoads(WORLD)) {
    const c = road.rect;
    const across0 = road.axis === "z" ? c.x : c.z;
    const wid = road.axis === "z" ? c.w : c.d;
    const walk = 1.6;
    // Start at the map edge and run outward; `place(s, a)` maps (distance out, offset across) to world x, z.
    const dir = side === "n" || side === "w" ? -1 : 1;
    const edge = side === "n" ? 0 : side === "s" ? MAP_H : side === "w" ? 0 : MAP_W;
    const place = (s: number, a: number): [number, number] => (road.axis === "z" ? [across0 + a, edge + dir * s] : [edge + dir * s, across0 + a]);
    const seg = (s0: number, s1: number, a0: number, a1: number, y: number, h: number, out: THREE.BufferGeometry[]) => {
      const [x0, z0] = place(s0, a0);
      const [x1, z1] = place(s1, a1);
      out.push(box(Math.abs(x1 - x0), h, Math.abs(z1 - z0), (x0 + x1) / 2, y, (z0 + z1) / 2));
    };
    const total = G + ON_LAND;
    // Deck (bridge) and road on land, then walkways and parapets along the bridge.
    seg(0, G, -walk, wid + walk, -0.35, 0.4, concreteGeo);
    seg(0, G, 0, wid, 0.04, 0.02, deck);
    // On the mainland (whose ground sits at y 0.3) the road is laid just above it, not buried under it.
    seg(G, total, 0, wid, 0.315, 0.02, deck);
    seg(0, G, -walk, 0, 0.04, 0.12, concreteGeo);
    seg(0, G, wid, wid + walk, 0.04, 0.12, concreteGeo);
    seg(0, G, -walk, -walk + 0.3, 0.16, 0.9, railGeo);
    seg(0, G, wid + walk - 0.3, wid + walk, 0.16, 0.9, railGeo);
    // Girders and piers down into the water every 24 m.
    seg(0, G, 1, 1.6, -1.6, 1.3, concreteGeo);
    seg(0, G, wid - 1.6, wid - 1, -1.6, 1.3, concreteGeo);
    for (let s = 24; s < G - 4; s += 24) seg(s - 0.8, s + 0.8, 1.2, wid - 1.2, -6, 5.7, concreteGeo);
    // Lane dashes (and a median barrier on dual carriageways).
    const m = road.median ?? 0;
    if (m) seg(0, total, wid / 2 - 0.4, wid / 2 + 0.4, 0.04, 0.8, railGeo);
    const lanes = m ? [wid / 4 - m / 8, (3 * wid) / 4 + m / 8] : [wid / 2];
    for (const a of lanes) for (let s = 2; s < total; s += 8) seg(s, s + 4, a - 0.08, a + 0.08, s + 4 <= G ? 0.065 : 0.335, 0.01, marks);
  }
  if (!concreteGeo.length) return group;
  const mk = (g: THREE.BufferGeometry[], mat: THREE.Material, cast = false) => {
    const mesh = new THREE.Mesh(mergeGeometries(g)!, mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  mk(concreteGeo, concrete, true);
  mk(deck, asphalt);
  mk(railGeo, rail, true);
  mk(marks, white);
  return group;
}

/** Landscaped roundabout island at the Aba Road × Garden Avenue junction (cosmetic; sized to clear the lanes). */
function roundabout(): THREE.Group {
  const group = new THREE.Group();
  const aba = WORLD.roads.find((r) => r.id === "aba");
  const ave = WORLD.roads.find((r) => r.id === "ave-east");
  if (!aba || !ave) return group;
  const cx = aba.rect.x + aba.rect.w / 2;
  const cz = ave.rect.z + ave.rect.d / 2;
  const kerb = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.8, 0.3, 28), concrete);
  kerb.position.set(cx, 0.15, cz);
  const lawn = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.32, 28), grass);
  lawn.position.set(cx, 0.17, cz);
  // A slim clock column — an original landmark, not a real monument.
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.32, 4.2, 10), new THREE.MeshLambertMaterial({ color: "#efe6d2" }));
  col.position.set(cx, 2.4, cz);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), new THREE.MeshLambertMaterial({ color: "#0f766e" }));
  head.position.set(cx, 4.9, cz);
  const faceMat = new THREE.MeshBasicMaterial({ color: "#f8fafc" });
  for (let i = 0; i < 4; i++) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), faceMat);
    const a = (i * Math.PI) / 2;
    face.position.set(cx + Math.sin(a) * 0.46, 4.9, cz + Math.cos(a) * 0.46);
    face.rotation.y = a;
    group.add(face);
  }
  for (const m of [kerb, lawn, col, head]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  group.add(kerb, lawn, col, head);
  return group;
}

export interface StructuresHandle {
  group: THREE.Group;
  update(dt: number): void;
}

export function buildStructures(_lib: AssetLibrary): StructuresHandle {
  const group = new THREE.Group();
  group.name = "structures";
  // Traffic on the deck comes from the shared road graph (traffic.ts), which routes through trips over it.
  for (const f of WORLD.flyovers ?? []) group.add(flyover(f).group);
  group.add(bridges(), roundabout(), mainlandBridges());
  return {
    group,
    update() {
      /* static structures */
    },
  };
}
