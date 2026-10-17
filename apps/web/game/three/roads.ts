// Roads: asphalt carriageways, raised paver sidewalks with painted kerbs, a planted median on the
// dual carriageway, lane markings and zebra crossings, open drains with slab covers, and bridge decks
// with parapets wherever a road crosses water. Everything is built from WORLD.roads.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAP_W, WORLD, junctionBoxes, medianOpenings, rectsOverlap, sidewalks, subtractAll, type Rect, type Road } from "@phlife/shared";
import { KERB_H, WATER_Y } from "./coords";
import { addDetail, waterBaseMask } from "./ground";
import { asphaltTexture, concreteTexture, groundDetailTexture, kerbTexture, paverTexture } from "./textures";

/** Horizontal quad with world-space UVs (u = x / scale, v = z / scale). */
function hquad(r: Rect, y: number, uvScale: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const { x, z, w, d } = r;
  g.setAttribute("position", new THREE.Float32BufferAttribute([x, y, z, x + w, y, z, x + w, y, z + d, x, y, z + d], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([x / uvScale, z / uvScale, (x + w) / uvScale, z / uvScale, (x + w) / uvScale, (z + d) / uvScale, x / uvScale, (z + d) / uvScale], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

/** The four vertical sides of a raised slab, UV u running along the side (for kerb stripes). */
function slabSides(r: Rect, y0: number, y1: number, uvScale: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const side = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number) => {
    const len = Math.hypot(bx - ax, bz - az);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], 3));
    const u0 = (ax + az) / uvScale;
    g.setAttribute("uv", new THREE.Float32BufferAttribute([u0, 0, u0 + len / uvScale, 0, u0 + len / uvScale, 1, u0, 1], 2));
    // Winding so the face points along (nx, nz).
    const cross = (bx - ax) * nz - (bz - az) * nx;
    g.setIndex(cross > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    parts.push(g);
  };
  const { x, z, w, d } = r;
  side(x, z, x + w, z, 0, -1);
  side(x + w, z + d, x, z + d, 0, 1);
  side(x, z + d, x, z, -1, 0);
  side(x + w, z, x + w, z + d, 1, 0);
  return mergeGeometries(parts)!;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
}

export function buildRoads(): THREE.Group {
  const group = new THREE.Group();
  group.name = "roads";
  const roads = WORLD.roads;
  const detail = groundDetailTexture();

  const asphalt: THREE.BufferGeometry[] = [];
  const walkTops: THREE.BufferGeometry[] = [];
  const walkSides: THREE.BufferGeometry[] = [];
  const plainSides: THREE.BufferGeometry[] = [];
  const markings: { g: THREE.BufferGeometry; yellow?: boolean }[] = [];
  const drains: THREE.BufferGeometry[] = [];
  const slabs: THREE.BufferGeometry[] = [];
  const medianTops: THREE.BufferGeometry[] = [];
  const concrete: THREE.BufferGeometry[] = [];

  const mark = (r: Rect, yellow = false) => markings.push({ g: hquad(r, 0.025, 1), yellow });

  for (const road of roads) {
    const c = road.rect;
    asphalt.push(hquad(c, 0.012, 8));
    for (const s of sidewalks(road, roads)) {
      walkTops.push(hquad(s, KERB_H, 2));
      (road.drains ? walkSides : plainSides).push(slabSides(s, 0, KERB_H, 1.6));
      if (road.drains) drainsAlong(road, s, drains, slabs);
    }

    // Lane markings, skipping junction boxes.
    const junctions = junctionBoxes(road, roads);
    const along = road.axis === "x" ? c.w : c.d;
    const at = (t: number, off: number, len: number, wid: number): Rect =>
      road.axis === "x" ? { x: c.x + t, z: c.z + off - wid / 2, w: len, d: wid } : { x: c.x + off - wid / 2, z: c.z + t, w: wid, d: len };
    const clear = (r: Rect) => !junctions.some((j) => rectsOverlap(expand(j, 2.5), r));
    const half = (road.axis === "x" ? c.d : c.w) / 2;
    if (road.markings === "centre") {
      for (let t = 1; t < along - 3; t += 6) {
        const r = at(t, half, 3, 0.15);
        if (clear(r)) mark(r);
      }
    }
    if (road.markings === "dual") {
      const m = road.median ?? 0;
      // Median: raised planted strip with painted kerbs.
      const med = at(0, half, along, m);
      // The median opens at junctions and where flyover slip lanes cross it (paved, so nothing drives on grass).
      for (const seg of subtractAll([med], medianOpenings(road, roads, WORLD.flyovers)).filter((x) => x.w > 0.2 && x.d > 0.2)) {
        medianTops.push(hquad(seg, KERB_H + 0.08, 3));
        walkSides.push(slabSides(seg, 0, KERB_H + 0.08, 1.6));
      }
      const laneW = (half * 2 - m) / 2;
      for (const centre of [laneW / 2, half * 2 - laneW / 2]) {
        for (let t = 1; t < along - 3; t += 7) {
          const r = at(t, centre, 3.5, 0.15);
          if (clear(r)) mark(r);
        }
      }
      // Solid edge lines.
      for (const off of [0.35, half * 2 - 0.35]) {
        for (const seg of subtractAll([at(0, off, along, 0.12)], junctions.map((j) => expand(j, 1.5)))) mark(seg, true);
      }
    }
  }

  // Zebra crossings on each minor road where it meets another road.
  for (const road of roads) {
    for (const other of roads) {
      if (other === road || other.axis === road.axis) continue;
      const c = road.rect;
      const o = other.rect;
      const touches = rectsOverlap(expand(c, 0.6), o);
      if (!touches) continue;
      const wide = road.axis === "z" ? c.w : c.d;
      if (wide > 10) continue; // the avenue gets crossings from its side roads
      const nearStart = road.axis === "z" ? Math.abs(c.z - (o.z + o.d)) < 1 : Math.abs(c.x - (o.x + o.w)) < 1;
      const stripeLen = 2.4;
      const inset = 1.2;
      for (let k = 0.4; k < wide - 0.3; k += 0.9) {
        const r: Rect =
          road.axis === "z"
            ? { x: c.x + k, z: nearStart ? c.z + inset : c.z + c.d - inset - stripeLen, w: 0.5, d: stripeLen }
            : { x: nearStart ? c.x + inset : c.x + c.w - inset - stripeLen, z: c.z + k, w: stripeLen, d: 0.5 };
        mark(r);
      }
    }
  }

  // Bridges: deck, parapets and piers wherever road/sidewalk crosses water.
  const water = waterBaseMask();
  for (const road of roads) {
    const span = [road.rect, ...sidewalks(road, roads)].reduce((u, r) => union(u, r));
    const run = waterRun(span, road.axis, water);
    if (!run) continue;
    const deck: Rect = road.axis === "x" ? { x: run[0], z: span.z, w: run[1] - run[0], d: span.d } : { x: span.x, z: run[0], w: span.w, d: run[1] - run[0] };
    concrete.push(box(deck.w, 0.9, deck.d, deck.x + deck.w / 2, -0.9, deck.z + deck.d / 2));
    const para = 0.25;
    if (road.axis === "x") {
      concrete.push(box(deck.w, 0.95, para, deck.x + deck.w / 2, KERB_H, deck.z + para / 2));
      concrete.push(box(deck.w, 0.95, para, deck.x + deck.w / 2, KERB_H, deck.z + deck.d - para / 2));
      for (let x = deck.x + 2; x < deck.x + deck.w; x += 4)
        for (const z of [deck.z + 2, deck.z + deck.d - 2]) concrete.push(box(1.2, 2.2, 1.2, x, WATER_Y - 1.4, z));
    } else {
      concrete.push(box(para, 0.95, deck.d, deck.x + para / 2, KERB_H, deck.z + deck.d / 2));
      concrete.push(box(para, 0.95, deck.d, deck.x + deck.w - para / 2, KERB_H, deck.z + deck.d / 2));
    }
  }

  const asphaltMat = new THREE.MeshLambertMaterial({ map: asphaltTexture(), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  addDetail(asphaltMat, detail, 2.2, 0.35);
  const walkMat = new THREE.MeshLambertMaterial({ map: paverTexture() });
  const kerbMat = new THREE.MeshLambertMaterial({ map: kerbTexture() });
  const medianMat = new THREE.MeshLambertMaterial({ color: "#5d8c3a" });
  addDetail(medianMat, detail, 1.5, 0.9);
  const markMat = new THREE.MeshLambertMaterial({ color: "#eeeae0", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const yellowMat = new THREE.MeshLambertMaterial({ color: "#e8b923", polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const drainMat = new THREE.MeshLambertMaterial({ color: "#24231f", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const concreteMat = new THREE.MeshLambertMaterial({ map: concreteTexture() });

  const add = (geoms: THREE.BufferGeometry[], mat: THREE.Material, name: string, cast = false) => {
    if (!geoms.length) return;
    const m = new THREE.Mesh(mergeGeometries(geoms.map(normalizeAttrs))!, mat);
    m.name = name;
    m.receiveShadow = true;
    m.castShadow = cast;
    group.add(m);
  };
  add(asphalt, asphaltMat, "asphalt");
  add(walkTops, walkMat, "sidewalk");
  add(walkSides, kerbMat, "kerbs");
  add(plainSides, new THREE.MeshLambertMaterial({ map: concreteTexture() }), "kerbs-plain");
  add(medianTops, medianMat, "median");
  add(markings.filter((m) => !m.yellow).map((m) => m.g), markMat, "markings");
  add(markings.filter((m) => m.yellow).map((m) => m.g), yellowMat, "edge-lines");
  add(drains, drainMat, "drains");
  add(slabs, concreteMat, "drain-slabs");
  add(concrete, concreteMat, "bridges", true);
  return group;
}

/** Open drain along the outer edge of a sidewalk, with a concrete slab every 2 m. */
function drainsAlong(road: Road, s: Rect, drains: THREE.BufferGeometry[], slabs: THREE.BufferGeometry[]) {
  const c = road.rect;
  const W = 0.55;
  const outer: Rect =
    road.axis === "x"
      ? { x: s.x, z: s.z < c.z ? s.z : s.z + s.d - W, w: s.w, d: W }
      : { x: s.x < c.x ? s.x : s.x + s.w - W, z: s.z, w: W, d: s.d };
  drains.push(hquad(outer, KERB_H + 0.004, 1));
  const len = road.axis === "x" ? outer.w : outer.d;
  for (let t = 0.3; t < len - 1; t += 2) {
    const r: Rect = road.axis === "x" ? { x: outer.x + t, z: outer.z - 0.05, w: 1.2, d: W + 0.1 } : { x: outer.x - 0.05, z: outer.z + t, w: W + 0.1, d: 1.2 };
    slabs.push(box(r.w, 0.05, r.d, r.x + r.w / 2, KERB_H, r.z + r.d / 2));
  }
}

const expand = (r: Rect, m: number): Rect => ({ x: r.x - m, z: r.z - m, w: r.w + 2 * m, d: r.d + 2 * m });
const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x);
  const z = Math.min(a.z, b.z);
  return { x, z, w: Math.max(a.x + a.w, b.x + b.w) - x, d: Math.max(a.z + a.d, b.z + b.d) - z };
};

/** The [start, end) range along the road axis where the span sits over water, if any. */
function waterRun(span: Rect, axis: "x" | "z", water: Uint8Array): [number, number] | null {
  let a = Infinity;
  let b = -Infinity;
  const mid = axis === "x" ? Math.floor(span.z + span.d / 2) : Math.floor(span.x + span.w / 2);
  const from = Math.round(axis === "x" ? span.x : span.z);
  const to = Math.round(axis === "x" ? span.x + span.w : span.z + span.d);
  for (let t = from; t < to; t++) {
    const i = axis === "x" ? mid * MAP_W + t : t * MAP_W + mid;
    if (water[i]) {
      a = Math.min(a, t);
      b = Math.max(b, t + 1);
    }
  }
  return a < b ? [a, b] : null;
}

/** BoxGeometry is indexed with uv; quads are indexed too — make attribute sets uniform for merging. */
function normalizeAttrs(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute("position").count }, (_, i) => i));
  if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
  return g;
}
