// Shared geometry builder for procedural prefabs: boxes, cylinders, gables and roof sheets merged into one
// vertex-coloured geometry per prefab (front faces +z, origin at the footprint centre on the ground).
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "@phlife/shared";

export interface PrefabGeometry {
  solid: THREE.BufferGeometry;
  /** Corrugated roofing (UV'd for the roof sheet texture, vertex-tinted). */
  roof?: THREE.BufferGeometry;
  /** Self-lit bits (coals, bulbs). */
  glow?: THREE.BufferGeometry;
}

export type Opts = { rx?: number; ry?: number; rz?: number; jitter?: number };

export class Builder {
  solid: THREE.BufferGeometry[] = [];
  roof: THREE.BufferGeometry[] = [];
  glow: THREE.BufferGeometry[] = [];
  private rand = rng(9);

  private push(list: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, o: Opts = {}) {
    if (o.rx) g.rotateX(o.rx);
    if (o.rz) g.rotateZ(o.rz);
    if (o.ry) g.rotateY(o.ry);
    g.translate(x, y, z);
    const c = new THREE.Color(color);
    if (o.jitter) c.offsetHSL(0, 0, (this.rand() - 0.5) * o.jitter);
    const n = g.getAttribute("position").count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
    if (list !== this.roof) g.deleteAttribute("uv");
    list.push(g);
    return this;
  }
  /** Box sitting on y (bottom), centred on x/z. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: string, o?: Opts) {
    return this.push(this.solid, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z, o);
  }
  cyl(rt: number, rb: number, h: number, x: number, y: number, z: number, color: string, seg = 10, o?: Opts) {
    return this.push(this.solid, new THREE.CylinderGeometry(rt, rb, h, seg).translate(0, h / 2, 0), color, x, y, z, o);
  }
  sphere(r: number, x: number, y: number, z: number, color: string, detail = 0, o?: Opts) {
    const g = new THREE.IcosahedronGeometry(r, detail);
    return this.push(this.solid, g, color, x, y, z, o);
  }
  /** Triangular prism (gable) along z: width w, height h, length d, bottom at y. */
  gable(w: number, h: number, d: number, x: number, y: number, z: number, color: string, o?: Opts) {
    const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
    return this.push(this.solid, g, color, x, y, z, o);
  }
  /** Pitched corrugated roof: two sloped sheets over a w×d plan, ridge along z, eaves at y. */
  pitchedRoof(w: number, d: number, rise: number, x: number, y: number, z: number, color: string, overhang = 0.4, ry = 0) {
    const half = w / 2 + overhang;
    const slope = Math.hypot(half, rise);
    const ang = Math.atan2(rise, half);
    for (const side of [-1, 1]) {
      const g = new THREE.BoxGeometry(slope, 0.06, d + overhang * 2);
      const uv = g.getAttribute("uv") as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (d / 1.2), uv.getY(i) * (slope / 3));
      g.rotateZ(side * -ang);
      g.translate((side * half) / 2, rise / 2, 0);
      if (ry) g.rotateY(ry);
      this.push(this.roof, g, color, x, y, z);
    }
    return this;
  }
  /** Flat corrugated sheet (shelters, lean-tos), slightly tilted. */
  sheet(w: number, d: number, x: number, y: number, z: number, color: string, tilt = 0.08) {
    const g = new THREE.BoxGeometry(w, 0.05, d);
    const uv = g.getAttribute("uv") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 1.2), uv.getY(i) * (d / 3));
    g.rotateX(tilt);
    return this.push(this.roof, g, color, x, y, z);
  }
  /** Any geometry (already sized), placed and coloured like the primitives. */
  geom(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, o?: Opts) {
    return this.push(this.solid, g, color, x, y, z, o);
  }
  glowGeom(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, o?: Opts) {
    return this.push(this.glow, g, color, x, y, z, o);
  }
  glowBox(w: number, h: number, d: number, x: number, y: number, z: number, color: string) {
    return this.push(this.glow, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z);
  }
  build(): PrefabGeometry {
    const m = (l: THREE.BufferGeometry[]) => (l.length ? mergeGeometries(l.map(indexed))! : undefined);
    return { solid: m(this.solid)!, roof: m(this.roof), glow: m(this.glow) };
  }
}

export const indexed = (g: THREE.BufferGeometry) => {
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute("position").count }, (_, i) => i));
  return g;
};

export const pick = <T>(list: readonly T[], v: number) => list[((v % list.length) + list.length) % list.length]!;

