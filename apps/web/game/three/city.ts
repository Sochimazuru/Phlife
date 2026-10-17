// Static city content built from the world definition: kit buildings (instanced per model, palette and
// spatial chunk), procedural PH prefabs, compound walls with gates, facade signs, billboards with
// original adverts, power lines, vegetation and district labels.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AD_CAMPAIGNS, AD_MARKET, rotationPeriod, COAST, FACING_DEG, edgeRoads, FALLBACK_AD, MAP_H, MAP_W, SCATTER, VENUES, WORLD, adForSlot, footprint, modelDims, rng, type Lot, type VenueKind } from "@phlife/shared";
import type { AssetLibrary, KitName } from "./assets";
import { isPrefab, prefab } from "./prefabs";
import { roofSheetTexture } from "./textures";
import { freeSourceAfterUpload } from "./palette";

const CHUNK = 96;
const DEG = Math.PI / 180;

interface Batch {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrices: THREE.Matrix4[];
  cast: boolean;
  receive: boolean;
}

/** Collects instances and emits one InstancedMesh per (geometry, material, chunk). */
class Instancer {
  private batches = new Map<string, Batch>();
  private ids = new WeakMap<object, number>();
  private next = 1;
  private id(o: object) {
    let i = this.ids.get(o);
    if (!i) this.ids.set(o, (i = this.next++));
    return i;
  }
  add(geometry: THREE.BufferGeometry, material: THREE.Material, m: THREE.Matrix4, cast = true, receive = true) {
    const e = m.elements;
    const chunk = `${Math.floor(e[12]! / CHUNK)},${Math.floor(e[14]! / CHUNK)}`;
    const key = `${this.id(geometry)}|${this.id(material)}|${chunk}|${cast}`;
    let b = this.batches.get(key);
    if (!b) this.batches.set(key, (b = { geometry, material, matrices: [], cast, receive }));
    b.matrices.push(m.clone());
  }
  build(into: THREE.Object3D) {
    let draws = 0;
    for (const b of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(b.geometry, b.material, b.matrices.length);
      b.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = b.cast;
      mesh.receiveShadow = b.receive;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      into.add(mesh);
      draws++;
    }
    return draws;
  }
}

const matrix = (x: number, y: number, z: number, deg: number, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * DEG), new THREE.Vector3(s, s, s));

const prefabMaterials = (() => {
  let m: { solid: THREE.Material; roof: THREE.Material; glow: THREE.Material } | null = null;
  return () =>
    (m ??= {
      solid: new THREE.MeshLambertMaterial({ vertexColors: true }),
      roof: new THREE.MeshLambertMaterial({ vertexColors: true, map: roofSheetTexture() }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    });
})();

const EDGE_ROADS = edgeRoads(WORLD);
/** Is (x, z) on the mainland end of a bridge (so trees don't grow on the road)? */
function bridgeheadNear(e: (typeof EDGE_ROADS)[number], x: number, z: number) {
  const c = e.road.rect;
  if (e.side === "n" || e.side === "s") return x > c.x - 6 && x < c.x + c.w + 6;
  return z > c.z - 6 && z < c.z + c.d + 6;
}

export interface CityHandle {
  group: THREE.Group;
  /** World-space boxes for tapping a venue building. */
  venueBoxes: { id: VenueKind; box: THREE.Box3 }[];
  drawCalls: number;
  update(dt: number, night: number): void;
  /** Rotate billboard creatives (cheap; checks once a second). */
  tickAds(now: number): void;
  /** Approved player campaigns (My Ads): they share each board's rotation with the house ads. */
  setPlayerAds(ads: PlayerAd[]): void;
  /** What a board shows right now (for the map's billboard card). */
  boardNow(slot: number): { player: PlayerAd | null; title: string; line: string; advertiser: string };
}

export function buildCity(lib: AssetLibrary): CityHandle {
  const group = new THREE.Group();
  group.name = "city";
  const inst = new Instancer();
  const pm = prefabMaterials();

  const place = (model: string, x: number, y: number, z: number, deg: number, opts: { palette?: number; variant?: number; scale?: number; cast?: boolean } = {}) => {
    const m = matrix(x, y, z, deg, opts.scale ?? 1);
    const cast = opts.cast ?? true;
    if (isPrefab(model)) {
      const g = prefab(model, opts.variant ?? opts.palette ?? 0);
      inst.add(g.solid, pm.solid, m, cast);
      if (g.roof) inst.add(g.roof, pm.roof, m, cast);
      if (g.glow) inst.add(g.glow, pm.glow, m, false, false);
      return;
    }
    const mdl = lib.model(model);
    for (const part of mdl.parts) inst.add(part.geometry, part.material ?? lib.kitMaterial(mdl.kit as KitName, opts.palette ?? opts.variant ?? 0), m, cast);
  };

  // ---- buildings
  const signs: { lot: Lot; text: string; bg: string; fg: string }[] = [];
  for (const lot of WORLD.lots) {
    const deg = FACING_DEG[lot.facing];
    place(lot.model, lot.x, 0, lot.z, deg, { palette: lot.palette });
    if (lot.awning) {
      const [, , d] = modelDims(lot.model);
      const aw = `com.detail-${lot.awning}`;
      const [, , ad] = modelDims(aw);
      const dir = new THREE.Vector3(Math.sin(deg * DEG), 0, Math.cos(deg * DEG));
      const p = new THREE.Vector3(lot.x, 0, lot.z).addScaledVector(dir, d / 2 + ad / 2 - 0.05);
      place(aw, p.x, 0, p.z, deg, { palette: (lot.palette ?? 0) + 3 });
    }
    if (lot.sign) signs.push({ lot, text: lot.sign.text, bg: lot.sign.bg, fg: lot.sign.fg ?? "#ffffff" });
  }

  // ---- props + vegetation
  const NO_SHADOW = /bench|railing|planter|table|generator|road-sign|cone|barrier/;
  for (const p of WORLD.props) place(p.model, p.x, p.y ?? 0, p.z, p.rot ?? 0, { variant: p.variant, scale: p.scale, cast: !NO_SHADOW.test(p.model) });
  for (const s of SCATTER) {
    const variant = Math.abs(Math.floor(s.x * 7 + s.z * 13)) % 4;
    place(s.model, s.x, 0, s.z, s.rot, { scale: s.scale, variant, cast: s.trunk });
  }
  // Renderer-only mangrove and palm fringe along the distant mainland shore (beyond the open water).
  const rand = rng(77);
  const woods = ["pf.tree-broad", "pf.tree-broad", "pf.tree-flame", "nat.tree_palmTall", "nat.tree_palmDetailedTall", "pf.plantain", "nat.plant_bushLarge"];
  const G = COAST.mainlandGap;
  // Sparse on purpose: enough to read as a far bank without a wall of trees (and cheap on low-end GPUs).
  for (let i = 0; i < 420; i++) {
    const side = rand();
    const depth = 2 + rand() * 40;
    let x: number;
    let z: number;
    if (side < 0.32) {
      x = -G + rand() * (MAP_W + 2 * G);
      z = -G - depth;
    } else if (side < 0.5) {
      x = -G + rand() * (MAP_W + 2 * G);
      z = MAP_H + G + depth;
    } else if (side < 0.75) {
      x = -G - depth;
      z = -G + rand() * (MAP_H + 2 * G);
    } else {
      x = MAP_W + G + depth;
      z = -G + rand() * (MAP_H + 2 * G);
    }
    // Keep the bridgeheads clear.
    if (EDGE_ROADS.some((e) => bridgeheadNear(e, x, z))) continue;
    place(woods[Math.floor(rand() * woods.length)]!, x, 0.3, z, rand() * 360, { scale: 0.85 + rand() * 0.5, variant: i % 4, cast: false });
  }

  // ---- compound walls and gates (one merged, vertex-coloured mesh)
  group.add(buildWalls());

  // ---- signs, billboards, labels
  group.add(buildSigns(signs));
  const billboards = buildBillboards();
  group.add(billboards.group);
  group.add(buildPowerLines());
  group.add(buildDistrictLabels());

  const drawCalls = inst.build(group);

  const venueBoxes = VENUES.map((v) => {
    const lot = WORLD.lots.find((l) => l.venue === v.id);
    const h = lot ? modelDims(lot.model)[1] : 6;
    return {
      id: v.id,
      box: new THREE.Box3(new THREE.Vector3(v.rect.x, 0, v.rect.z), new THREE.Vector3(v.rect.x + v.rect.w, Math.max(4, h), v.rect.z + v.rect.d)),
    };
  });

  // Warm pools of light under street lamps, faded in after dark (additive decals, one draw call).
  const pools = buildLightPools();
  group.add(pools);
  const poolMat = pools.material as THREE.MeshBasicMaterial;

  const glows = lib.glowMaterials();
  let lastAdCheck = 0;
  return {
    group,
    venueBoxes,
    drawCalls,
    tickAds(now: number) {
      if (now - lastAdCheck < 1000) return;
      lastAdCheck = now;
      billboards.update(now);
    },
    setPlayerAds(ads: PlayerAd[]) {
      billboards.setPlayerAds(ads);
      lastAdCheck = 0;
    },
    boardNow: (slot: number) => billboards.boardNow(slot),
    update(_dt: number, night: number) {
      for (const m of glows) m.emissiveIntensity = night * 1.6;
      poolMat.opacity = night * 0.85;
      pools.visible = night > 0.05;
    },
  };
}

function colored(g: THREE.BufferGeometry, color: string) {
  const c = new THREE.Color(color);
  const n = g.getAttribute("position").count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute("uv");
  return g;
}

function buildWalls(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = [];
  const bx = (w: number, h: number, d: number, x: number, y: number, z: number, color: string) =>
    parts.push(colored(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), color));
  for (const wall of WORLD.walls) {
    const { x, z, w, d } = wall.rect;
    const h = wall.height;
    const col = new THREE.Color(wall.color);
    const darker = "#" + col.clone().offsetHSL(0, 0, -0.08).getHexString();
    const coping = "#" + col.clone().offsetHSL(0, -0.05, -0.18).getHexString();
    const T = 0.22;
    // Each side as [start, end] along its axis, split by gates.
    const sides: { side: "N" | "S" | "E" | "W"; horiz: boolean; fixed: number; from: number; to: number }[] = [
      { side: "N", horiz: true, fixed: z + T / 2, from: x, to: x + w },
      { side: "S", horiz: true, fixed: z + d - T / 2, from: x, to: x + w },
      { side: "W", horiz: false, fixed: x + T / 2, from: z, to: z + d },
      { side: "E", horiz: false, fixed: x + w - T / 2, from: z, to: z + d },
    ];
    for (const s of sides) {
      const gate = wall.gates.find((g) => g.side === s.side);
      const runs: [number, number][] = gate ? [[s.from, s.from + gate.at], [s.from + gate.at + gate.width, s.to]] : [[s.from, s.to]];
      for (const [a, b] of runs) {
        if (b - a < 0.05) continue;
        const len = b - a;
        const mid = (a + b) / 2;
        if (s.horiz) {
          bx(len, h, T, mid, 0, s.fixed, wall.color);
          bx(len + 0.1, 0.1, T + 0.12, mid, h, s.fixed, coping);
        } else {
          bx(T, h, len, s.fixed, 0, mid, wall.color);
          bx(T + 0.12, 0.1, len + 0.1, s.fixed, h, mid, coping);
        }
        for (let t = a; t <= b + 0.01; t += Math.max(2.8, len / Math.max(1, Math.round(len / 3.2)))) {
          if (s.horiz) bx(0.42, h + 0.18, 0.42, t, 0, s.fixed, darker);
          else bx(0.42, h + 0.18, 0.42, s.fixed, 0, t, darker);
        }
      }
      if (gate) {
        const a = s.from + gate.at;
        const b = a + gate.width;
        for (const p of [a, b]) {
          if (s.horiz) bx(0.6, h + 0.6, 0.6, p, 0, s.fixed, darker);
          else bx(0.6, h + 0.6, 0.6, s.fixed, 0, p, darker);
        }
        // Steel gate leaves, swung half open, with vertical bars.
        const leaf = gate.width / 2 - 0.35;
        for (const [hinge, sign] of [[a + 0.3, 1], [b - 0.3, -1]] as const) {
          const bars: THREE.BufferGeometry[] = [];
          bars.push(colored(new THREE.BoxGeometry(leaf, 0.08, 0.06).translate((sign * leaf) / 2, 2.0, 0), gate.color));
          bars.push(colored(new THREE.BoxGeometry(leaf, 0.08, 0.06).translate((sign * leaf) / 2, 0.15, 0), gate.color));
          bars.push(colored(new THREE.BoxGeometry(leaf, 0.7, 0.04).translate((sign * leaf) / 2, 0.55, 0), gate.color));
          for (let t = 0.1; t < leaf; t += 0.16) bars.push(colored(new THREE.BoxGeometry(0.035, 1.95, 0.035).translate(sign * t, 1.05, 0), gate.color));
          const leafGeo = mergeGeometries(bars)!;
          const open = 0.9 * sign; // radians, swung inward
          const inward = s.side === "N" ? 1 : s.side === "S" ? -1 : s.side === "W" ? 1 : -1;
          if (s.horiz) {
            leafGeo.rotateY(-open * inward).translate(hinge, 0, s.fixed);
          } else {
            leafGeo.rotateY(-Math.PI / 2 + open * inward).translate(s.fixed, 0, hinge);
          }
          parts.push(leafGeo);
        }
      }
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.name = "walls";
  return mesh;
}

// ---------------------------------------------------------------- signs

function atlas(slots: number, slotW: number, slotH: number) {
  const cols = Math.max(1, Math.floor(2048 / slotW));
  const rows = Math.ceil(slots / cols);
  const canvas = document.createElement("canvas");
  canvas.width = cols * slotW;
  // Exact height: WebGL2 mipmaps any size, and rounding up to a power of two left most of each atlas empty.
  canvas.height = rows * slotH;
  const ctx = canvas.getContext("2d")!;
  const slot = (i: number) => ({ x: (i % cols) * slotW, y: Math.floor(i / cols) * slotH });
  const uv = (i: number) => {
    const s = slot(i);
    return [s.x / canvas.width, 1 - (s.y + slotH) / canvas.height, (s.x + slotW) / canvas.width, 1 - s.y / canvas.height] as const;
  };
  return { canvas, ctx, slot, uv };
}

function planeWithUv(w: number, h: number, uv: readonly [number, number, number, number]) {
  const g = new THREE.PlaneGeometry(w, h);
  const [u0, v0, u1, v1] = uv;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2));
  return g;
}

const FONT = '"Plus Jakarta Sans Variable", "Plus Jakarta Sans", system-ui, sans-serif';

function buildSigns(signs: { lot: Lot; text: string; bg: string; fg: string }[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "signs";
  const extra = [{ text: "CREEK MARKET", bg: "#15803d", fg: "#ffffff" }];
  const all = [...signs.map((s) => ({ text: s.text, bg: s.bg, fg: s.fg })), ...extra];
  const A = atlas(all.length, 1024, 128);
  all.forEach((s, i) => {
    const { x, y } = A.slot(i);
    const ctx = A.ctx;
    ctx.fillStyle = s.bg;
    ctx.fillRect(x, y, 1024, 128);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.fillRect(x, y, 1024, 10);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.fillRect(x, y + 118, 1024, 10);
    ctx.fillStyle = s.fg;
    ctx.font = `800 64px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(s.text, x + 512, y + 66, 980);
  });
  const tex = freeSourceAfterUpload(new THREE.CanvasTexture(A.canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: new THREE.Color("#ffffff"), emissiveMap: tex, emissiveIntensity: 0.15 });
  const geoms: THREE.BufferGeometry[] = [];
  const backs: THREE.BufferGeometry[] = [];
  signs.forEach((s, i) => {
    const deg = FACING_DEG[s.lot.facing];
    const [w, h, d] = modelDims(s.lot.model);
    const rad = deg * DEG;
    const dir = new THREE.Vector3(Math.sin(rad), 0, Math.cos(rad));
    let width = Math.min(w * 0.9, 9);
    let y = Math.min(3.25, h * 0.5);
    let off = d / 2 + 0.08;
    let pos = new THREE.Vector3(s.lot.x, 0, s.lot.z);
    if (s.lot.model === "pf.hall") {
      y = 5.95;
      off = 6.38;
      width = 9;
    }
    if (s.lot.model === "pf.church") {
      // Free-standing sign board in the forecourt.
      pos = pos.addScaledVector(dir, d / 2 + 3).add(new THREE.Vector3(Math.cos(rad), 0, -Math.sin(rad)).multiplyScalar(6));
      off = 0;
      y = 1.6;
      width = 5;
      for (const sx of [-2.2, 2.2]) {
        const post = colored(new THREE.BoxGeometry(0.12, 1.7, 0.12), "#334155");
        post.translate(sx, 0.85, -0.05).rotateY(rad).translate(pos.x, 0, pos.z);
        backs.push(post);
      }
    }
    if (s.lot.model === "com.building-skyscraper-a") y = 19.8;
    if (s.lot.model === "com.building-l") y = 3.4;
    const height = width / 8;
    const g = planeWithUv(width, height, A.uv(i));
    g.rotateY(rad);
    const p = pos.clone().addScaledVector(dir, off);
    g.translate(p.x, y, p.z);
    geoms.push(g);
    const back = colored(new THREE.BoxGeometry(width + 0.12, height + 0.12, 0.08), "#1f2937");
    back.rotateY(rad).translate(p.x - dir.x * 0.05, y, p.z - dir.z * 0.05);
    backs.push(back);
  });
  // Market arch sign (both faces).
  const arch = WORLD.props.find((p) => p.model === "pf.arch");
  if (arch) {
    for (const face of [1, -1]) {
      const g = planeWithUv(9.6, 1.2, A.uv(all.length - 1));
      if (face < 0) g.rotateY(Math.PI);
      g.translate(arch.x, 5.15, arch.z + face * 0.47);
      geoms.push(g);
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(geoms)!, mat);
  mesh.name = "sign-faces";
  group.add(mesh);
  if (backs.length) {
    const bm = new THREE.Mesh(mergeGeometries(backs)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
    bm.castShadow = true;
    group.add(bm);
  }
  return group;
}

// ---------------------------------------------------------------- billboards (original, fictional ads)

// Creatives come from the shared campaign registry (packages/shared/src/ads.ts); each board rotates on its
// own 20–45 s wall-clock schedule by swapping its UVs within one atlas — no texture reloads, no flicker.
const BOARD_ADS = [...AD_CAMPAIGNS.filter((c) => c.placements.includes("billboard")), FALLBACK_AD];

export interface PlayerAd {
  id: string;
  board: number;
  title: string;
  line: string;
  colour: string;
  url: string | null;
  advertiser: string;
  endsAt: string;
}

function buildBillboards(): { group: THREE.Group; update(now: number): void; setPlayerAds(ads: PlayerAd[]): void; boardNow(slot: number): { player: PlayerAd | null; title: string; line: string; advertiser: string } } {
  const group = new THREE.Group();
  group.name = "billboards";
  // One atlas slot per house creative, plus a small pool of slots for player campaigns showing right now
  // (keeps the atlas at its old 4096-px height: texture memory matters on integrated GPUs).
  const PLAYER_SLOTS = 4;
  const A = atlas(BOARD_ADS.length + PLAYER_SLOTS, 1024, 512);
  const draw = (i: number, ad: { title: string; line: string; tag: string; bg: [string, string]; accent: string }) => {
    const { x, y } = A.slot(i);
    const ctx = A.ctx;
    const g = ctx.createLinearGradient(x, y, x + 1024, y + 512);
    g.addColorStop(0, ad.bg[0]);
    g.addColorStop(1, ad.bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 1024, 512);
    // Abstract waves (creek motif).
    ctx.strokeStyle = "rgba(255,255,255,0.12)";
    ctx.lineWidth = 14;
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      for (let t = 0; t <= 1024; t += 16) ctx.lineTo(x + t, y + 380 + k * 34 + Math.sin(t / 70 + k) * 14);
      ctx.stroke();
    }
    ctx.fillStyle = ad.accent;
    ctx.beginPath();
    ctx.arc(x + 900, y + 110, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ad.bg[1];
    ctx.font = `800 34px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText(ad.tag.split(" ")[0]!, x + 900, y + 122, 120);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 84px ${FONT}`;
    ctx.fillText(ad.title, x + 56, y + 190, 760);
    ctx.font = `600 40px ${FONT}`;
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.fillText(ad.line, x + 56, y + 262, 900);
    ctx.fillStyle = ad.accent;
    ctx.fillRect(x + 56, y + 300, 120, 10);
    ctx.font = `700 30px ${FONT}`;
    ctx.fillText(ad.tag, x + 56, y + 360, 800);
  };
  BOARD_ADS.forEach(({ creative }, i) => draw(i, creative));
  const tex = new THREE.CanvasTexture(A.canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const faces: THREE.BufferGeometry[] = [];
  const steel: THREE.BufferGeometry[] = [];
  const showing: string[] = [];
  const now0 = Date.now();
  WORLD.billboards.forEach((b, slot) => {
    const w = b.w ?? 8;
    const h = w / 2;
    const bottom = b.height ?? 4.2;
    const rad = b.rot * DEG;
    const xf = (g: THREE.BufferGeometry) => g.rotateY(rad).translate(b.x, 0, b.z);
    const ad = adForSlot(slot, "billboard", now0).ad;
    showing.push(ad.id);
    faces.push(xf(planeWithUv(w, h, A.uv(Math.max(0, BOARD_ADS.indexOf(ad)))).translate(0, bottom + h / 2, 0.16)));
    steel.push(xf(colored(new THREE.BoxGeometry(w + 0.3, h + 0.3, 0.25).translate(0, bottom + h / 2, 0), "#1f2937")));
    for (const sx of [-w / 2 + 0.6, w / 2 - 0.6]) steel.push(xf(colored(new THREE.BoxGeometry(0.3, bottom, 0.3).translate(sx, bottom / 2, 0), "#374151")));
    steel.push(xf(colored(new THREE.BoxGeometry(w, 0.08, 0.7).translate(0, bottom - 0.05, 0.35), "#4b5563")));
    for (let k = -1; k <= 1; k++) steel.push(xf(colored(new THREE.BoxGeometry(0.25, 0.12, 0.5).translate((k * w) / 3, bottom + h + 0.25, 0.35), "#9ca3af")));
  });
  const faceMesh = new THREE.Mesh(mergeGeometries(faces)!, new THREE.MeshLambertMaterial({ map: tex, emissive: new THREE.Color("#ffffff"), emissiveMap: tex, emissiveIntensity: 0.12 }));
  faceMesh.name = "billboard-faces";
  const steelMesh = new THREE.Mesh(mergeGeometries(steel)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  steelMesh.castShadow = true;
  group.add(faceMesh, steelMesh);
  const uvAttr = faceMesh.geometry.getAttribute("uv") as THREE.BufferAttribute;
  group.userData.showing = showing;
  let player = new Map<number, PlayerAd[]>();
  const pool: (string | null)[] = Array(PLAYER_SLOTS).fill(null); // player ad id painted in each pool slot
  let nextPool = 0;
  /** Atlas index holding this player ad, painting it into the least recently used pool slot if needed. */
  const slotFor = (p: PlayerAd) => {
    let k = pool.indexOf(p.id);
    if (k < 0) {
      const inUse = new Set(showing.filter((x) => x.startsWith("player:")).map((x) => x.slice(7)));
      for (let n = 0; n < PLAYER_SLOTS; n++) {
        const c = (nextPool + n) % PLAYER_SLOTS;
        if (!pool[c] || !inUse.has(pool[c]!)) {
          k = c;
          break;
        }
      }
      if (k < 0) k = nextPool;
      nextPool = (k + 1) % PLAYER_SLOTS;
      const col = AD_MARKET.colours.find((x) => x.id === p.colour) ?? AD_MARKET.colours[0];
      draw(BOARD_ADS.length + k, { title: p.title.toUpperCase(), line: p.line, tag: "RESIDENT AD", bg: col.bg, accent: col.accent });
      pool[k] = p.id;
      tex.needsUpdate = true;
    }
    return BOARD_ADS.length + k;
  };
  /** On boards with player campaigns, every other rotation period shows one of them. */
  const playerFor = (slot: number, now: number): PlayerAd | null => {
    const list = (player.get(slot) ?? []).filter((a) => Date.parse(a.endsAt) > now);
    if (!list.length) return null;
    const k = Math.floor(now / 1000 / rotationPeriod(slot));
    return k % 2 === 0 ? list[Math.floor(k / 2) % list.length]! : null;
  };
  return {
    group,
    setPlayerAds(ads: PlayerAd[]) {
      player = new Map();
      for (const a of ads) if (a.board >= 0 && a.board < WORLD.billboards.length) player.set(a.board, [...(player.get(a.board) ?? []), a]);
      showing.fill("");
    },
    boardNow(slot: number) {
      const now = Date.now();
      const p = playerFor(slot, now);
      if (p) return { player: p, title: p.title, line: p.line, advertiser: p.advertiser };
      const ad = adForSlot(slot, "billboard", now).ad;
      return { player: null, title: ad.creative.title, line: ad.creative.line, advertiser: ad.advertiser };
    },
    update(now: number) {
      let changed = false;
      WORLD.billboards.forEach((_b, slot) => {
        const p = playerFor(slot, now);
        let index: number;
        let id: string;
        if (p) {
          id = `player:${p.id}`;
          if (showing[slot] === id) return;
          index = slotFor(p);
        } else {
          const ad = adForSlot(slot, "billboard", now).ad;
          index = Math.max(0, BOARD_ADS.indexOf(ad));
          id = ad.id;
        }
        if (showing[slot] === id) return;
        showing[slot] = id;
        const [u0, v0, u1, v1] = A.uv(index);
        // Plane vertex order: top-left, top-right, bottom-left, bottom-right.
        uvAttr.setXY(slot * 4, u0, v1);
        uvAttr.setXY(slot * 4 + 1, u1, v1);
        uvAttr.setXY(slot * 4 + 2, u0, v0);
        uvAttr.setXY(slot * 4 + 3, u1, v0);
        changed = true;
      });
      if (changed) uvAttr.needsUpdate = true;
    },
  };
}

function buildPowerLines(): THREE.LineSegments {
  const poles = WORLD.props.filter((p) => p.model === "st.electricity-pole-single");
  const rows = new Map<string, typeof poles>();
  for (const p of poles) {
    const key = (p.rot ?? 0) % 180 === 0 ? `x${p.x}` : `z${p.z}`;
    const list = rows.get(key) ?? [];
    list.push(p);
    rows.set(key, list);
  }
  const pts: number[] = [];
  for (const list of rows.values()) {
    list.sort((a, b) => a.x - b.x || a.z - b.z);
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i]!;
      const b = list[i + 1]!;
      const alongX = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
      for (const off of [-0.55, 0, 0.55]) {
        const ox = alongX ? 0 : off;
        const oz = alongX ? off : 0;
        const seg = 10;
        for (let k = 0; k < seg; k++) {
          for (const t of [k / seg, (k + 1) / seg]) {
            const sag = Math.sin(t * Math.PI) * 0.7;
            pts.push(a.x + (b.x - a.x) * t + ox, 8.45 - sag, a.z + (b.z - a.z) * t + oz);
          }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#1f2328", transparent: true, opacity: 0.75 }));
  lines.name = "power-lines";
  return lines;
}

function buildLightPools(): THREE.Mesh {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,200,120,0.9)");
  g.addColorStop(0.45, "rgba(255,170,90,0.35)");
  g.addColorStop(1, "rgba(255,150,70,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  const geoms: THREE.BufferGeometry[] = [];
  for (const p of WORLD.props) {
    if (!p.model.startsWith("st.light")) continue;
    const double = p.model.includes("double");
    const rad = ((p.rot ?? 0) * Math.PI) / 180;
    // Lamp heads overhang the pole; double lamps light both sides.
    for (const side of double ? [-1, 1] : [1]) {
      const off = 1.8 * side;
      const x = p.x + Math.sin(rad) * -off;
      const z = p.z + Math.cos(rad) * -off;
      geoms.push(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(x, 0.22, z));
    }
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(geoms)!,
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }),
  );
  mesh.renderOrder = 2;
  mesh.name = "lamp-light";
  return mesh;
}

function buildDistrictLabels(): THREE.Mesh {
  const A = atlas(WORLD.districts.length, 1024, 128);
  WORLD.districts.forEach((d, i) => {
    const { x, y } = A.slot(i);
    A.ctx.fillStyle = "rgba(255,255,255,0.0)";
    A.ctx.fillRect(x, y, 1024, 128);
    A.ctx.font = `800 76px ${FONT}`;
    A.ctx.textAlign = "center";
    A.ctx.textBaseline = "middle";
    A.ctx.fillStyle = "rgba(255,255,255,0.78)";
    if ("letterSpacing" in A.ctx) (A.ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "18px";
    A.ctx.fillText(d.name, x + 512, y + 66, 1000);
  });
  const tex = freeSourceAfterUpload(new THREE.CanvasTexture(A.canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const geoms = WORLD.districts.map((d, i) => {
    const w = d.id === "water" ? 40 : 24;
    return planeWithUv(w, w / 8, A.uv(i)).rotateX(-Math.PI / 2).translate(d.label.x, d.id === "water" ? -0.85 : 0.2, d.label.z);
  });
  const mesh = new THREE.Mesh(mergeGeometries(geoms)!, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.6 }));
  mesh.renderOrder = 2;
  mesh.name = "district-labels";
  return mesh;
}

export { footprint };
export const MAP_SIZE = { w: MAP_W, d: MAP_H };
