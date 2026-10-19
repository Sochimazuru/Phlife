// PHLife's people: Quaternius's CC0 "Universal Base Characters" (real male and female bodies with modelled
// faces, eyes, hands and feet, 65-bone rig) animated by the same artist's Universal Animation Library
// (scripts/assets/build-people.mjs). On top of them, built here at runtime:
//   • builds: the skeleton's proportions (chest, shoulders, waist, hips, limb thickness) set per build;
//   • clothing: garments are shells grown from the body's own mesh (selected by bone and position, pushed out
//     along the surface, loosened where the cut is loose) and skinned to the same skeleton, so they move
//     with every animation. The body triangles a garment covers are hidden, so skin never shows through.
//     One fabric shader draws the details (plackets, buttons, cuffs, stripes, denim, prints);
//   • hair and brows: the authored hairstyles, fitted to the head of either body; fuller Afro-textured
//     styles (afro, curls, twists, locs, cornrows) are grown from the same fitted scalp;
//   • accessories: measured from the real eyes, ears, neck and wrist and skinned to the head, neck or arm.
// Everything heavy (garment geometry, materials, retargeted clips) is cached and shared between avatars.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { resolveLook, type Appearance, type BodyBuild, type BodyType, type ResolvedLook } from "@phlife/shared";

export interface PeopleKit {
  male: THREE.Object3D;
  female: THREE.Object3D;
  /** Hair, beard and brow meshes by name (Hair_Buzzed, Eyebrows_Female, …), in their source body's space. */
  hair: Map<string, THREE.Mesh>;
  /** Clips as built: pelvis height encoded per metre of leg (see build-people.mjs). */
  clips: THREE.AnimationClip[];
}

/** Clip names in the kit for each game action. */
export const PERSON_CLIPS: Record<string, string> = {
  idle: "Idle_Loop",
  walk: "Walk_Loop",
  jog: "Jog_Fwd_Loop",
  sprint: "Sprint_Loop",
  sit: "Sitting_Idle_Loop",
  dance: "Dance_Loop",
  drive: "Driving_Loop",
  "interact-right": "Interact",
  "emote-yes": "Idle_Talking_Loop",
  "pick-up": "PickUp_Table",
};

// ------------------------------------------------------------------------------------------- analysis

const ARM = /upperarm|lowerarm|hand|thumb|index|middle|ring|pinky/;
const LEG = /thigh|calf|foot|ball/;
const HEADNECK = /^(neck|head)/i;

interface Prep {
  sex: BodyType;
  body: THREE.SkinnedMesh;
  eyes: THREE.SkinnedMesh | null;
  bones: string[];
  bi: (name: string) => number;
  joint: (name: string) => THREE.Vector3;
  pos: Float32Array;
  nor: Float32Array;
  count: number;
  index: number[];
  /** Per vertex: summed weight of arm, leg and head/neck bones. */
  armW: Float32Array;
  legW: Float32Array;
  headW: Float32Array;
  /** Per vertex: 0 at the shoulder → 1 at the wrist (arm vertices), 0 at the hip → 1 at the ankle (legs). */
  armT: Float32Array;
  legT: Float32Array;
  /** Key heights (bind space, metres). */
  neckY: number;
  neckZ: number;
  pelvisY: number;
  ankleY: number;
  head: { centre: THREE.Vector3; size: THREE.Vector3 };
  eyeL: THREE.Vector3;
  eyeR: THREE.Vector3;
  eyeR0: number;
  lobeL: THREE.Vector3;
  lobeR: THREE.Vector3;
  neckRing: { centre: THREE.Vector3; rx: number; rz: number };
  wrist: { centre: THREE.Vector3; axis: THREE.Vector3; r: number };
  skinMean: THREE.Color | null;
}

const prepCache = new WeakMap<THREE.Object3D, Prep>();

function meshesOf(root: THREE.Object3D): THREE.SkinnedMesh[] {
  const out: THREE.SkinnedMesh[] = [];
  root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && out.push(o as THREE.SkinnedMesh));
  return out;
}

function prepare(template: THREE.Object3D, sex: BodyType): Prep {
  const hit = prepCache.get(template);
  if (hit) return hit;
  template.updateMatrixWorld(true);
  const meshes = meshesOf(template);
  const body = meshes.reduce((a, b) => (b.geometry.getAttribute("position").count > a.geometry.getAttribute("position").count ? b : a));
  const eyes = meshes.find((m) => m !== body && /eye/i.test(`${m.name} ${(m.material as THREE.Material).name}`)) ?? null;
  const bones = body.skeleton.bones.map((b) => b.name);
  const bi = (name: string) => bones.indexOf(name);
  const jointCache = new Map<string, THREE.Vector3>();
  const joint = (name: string) => {
    let v = jointCache.get(name);
    if (!v) {
      const i = bi(name);
      v = i < 0 ? new THREE.Vector3() : new THREE.Vector3().setFromMatrixPosition(body.skeleton.boneInverses[i]!.clone().invert());
      jointCache.set(name, v);
    }
    return v;
  };
  const g = body.geometry;
  const pa = g.getAttribute("position");
  const na = g.getAttribute("normal");
  const si = g.getAttribute("skinIndex");
  const sw = g.getAttribute("skinWeight");
  const count = pa.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const armW = new Float32Array(count);
  const legW = new Float32Array(count);
  const headW = new Float32Array(count);
  const armT = new Float32Array(count);
  const legT = new Float32Array(count);
  const isArm = bones.map((n) => ARM.test(n));
  const isLeg = bones.map((n) => LEG.test(n));
  const isHead = bones.map((n) => HEADNECK.test(n));
  const isHeadOnly = bones.map((n) => /^head$/i.test(n));
  const shL = joint("upperarm_l"), shR = joint("upperarm_r"), wrL = joint("hand_l"), wrR = joint("hand_r");
  const hipY = (joint("thigh_l").y + joint("thigh_r").y) / 2;
  const ankleY = (joint("foot_l").y + joint("foot_r").y) / 2;
  const v = new THREE.Vector3();
  const headBox = new THREE.Box3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pa, i);
    pos[i * 3] = v.x;
    pos[i * 3 + 1] = v.y;
    pos[i * 3 + 2] = v.z;
    const n = new THREE.Vector3().fromBufferAttribute(na, i).normalize();
    nor[i * 3] = n.x;
    nor[i * 3 + 1] = n.y;
    nor[i * 3 + 2] = n.z;
    let a = 0, l = 0, h = 0, ho = 0;
    for (let k = 0; k < 4; k++) {
      const b = si.getComponent(i, k);
      const w = sw.getComponent(i, k);
      if (isArm[b]) a += w;
      if (isLeg[b]) l += w;
      if (isHead[b]) h += w;
      if (isHeadOnly[b]) ho += w;
    }
    armW[i] = a;
    legW[i] = l;
    headW[i] = h;
    if (ho > 0.6) headBox.expandByPoint(v);
    const [s, w] = v.x >= 0 === shL.x >= 0 ? [shL, wrL] : [shR, wrR];
    const ax = w.clone().sub(s);
    armT[i] = THREE.MathUtils.clamp(v.clone().sub(s).dot(ax) / ax.lengthSq(), -0.5, 1.5);
    legT[i] = THREE.MathUtils.clamp((hipY - v.y) / (hipY - ankleY), -0.5, 1.5);
  }
  const index = g.index ? Array.from(g.index.array as ArrayLike<number>) : Array.from({ length: count }, (_, i) => i);

  // Eyes: the eye mesh's two halves.
  const eyeBox = { l: new THREE.Box3(), r: new THREE.Box3() };
  if (eyes) {
    const ep = eyes.geometry.getAttribute("position");
    for (let i = 0; i < ep.count; i++) {
      v.fromBufferAttribute(ep, i);
      (v.x >= 0 ? eyeBox.l : eyeBox.r).expandByPoint(v);
    }
  }
  const eyeL = eyes ? eyeBox.l.getCenter(new THREE.Vector3()) : new THREE.Vector3(0.032, joint("Head").y + 0.08, 0.07);
  const eyeR = eyes ? eyeBox.r.getCenter(new THREE.Vector3()) : new THREE.Vector3(-0.032, eyeL.y, eyeL.z);
  const eyeR0 = eyes ? eyeBox.l.getSize(new THREE.Vector3()).x / 2 : 0.014;
  // Ear lobes: the head vertices furthest out to each side, a little below the eyes.
  let lobeL = new THREE.Vector3(0.07, eyeL.y - 0.05, 0.0), lobeR = new THREE.Vector3(-0.07, eyeL.y - 0.05, 0.0);
  {
    let bl = -1, br = -1;
    for (let i = 0; i < count; i++) {
      if (headW[i]! < 0.6) continue;
      const y = pos[i * 3 + 1]!, x = pos[i * 3]!;
      if (y > eyeL.y - 0.03 || y < eyeL.y - 0.065) continue;
      if (x > bl) { bl = x; lobeL = new THREE.Vector3(x, y, pos[i * 3 + 2]!); }
      if (-x > br) { br = -x; lobeR = new THREE.Vector3(x, y, pos[i * 3 + 2]!); }
    }
  }
  // Neck ring: the neck itself (vertices moved mostly by the neck/head bones) a little above its base, so the
  // trapezius and collarbones, which slope away from it, aren't counted as neck.
  const neckJ = joint("neck_01");
  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    const y = pos[i * 3 + 1]!;
    if (Math.abs(y - (neckJ.y + 0.035)) < 0.012 && headW[i]! > 0.6) ringPts.push(new THREE.Vector3(pos[i * 3]!, y, pos[i * 3 + 2]!));
  }
  const rb = new THREE.Box3().setFromPoints(ringPts.length ? ringPts : [neckJ]);
  const neckRing = { centre: rb.getCenter(new THREE.Vector3()), rx: Math.max(0.045, rb.getSize(v).x / 2), rz: Math.max(0.045, rb.getSize(v).z / 2) };
  // Left wrist: the arm's cross-section 3 cm before the hand joint.
  const wa = wrL.clone().sub(joint("lowerarm_l")).normalize();
  const wc = wrL.clone().addScaledVector(wa, -0.035);
  let wr = 0, wn = 0;
  for (let i = 0; i < count; i++) {
    if (armW[i]! < 0.5) continue;
    v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
    const d = v.clone().sub(wc);
    if (Math.abs(d.dot(wa)) > 0.008) continue;
    wr += d.addScaledVector(wa, -d.dot(wa)).length();
    wn++;
  }
  const prep: Prep = {
    sex,
    body,
    eyes,
    bones,
    bi,
    joint,
    pos,
    nor,
    count,
    index,
    armW,
    legW,
    headW,
    armT,
    legT,
    neckY: neckJ.y,
    neckZ: neckRing.centre.z,
    pelvisY: joint("pelvis").y,
    ankleY,
    head: { centre: headBox.getCenter(new THREE.Vector3()), size: headBox.getSize(new THREE.Vector3()) },
    eyeL,
    eyeR,
    eyeR0,
    lobeL,
    lobeR,
    neckRing,
    wrist: { centre: wc, axis: wa, r: wn ? wr / wn : 0.028 },
    skinMean: null,
  };
  prepCache.set(template, prep);
  return prep;
}

// ------------------------------------------------------------------------------------------- garments

/** Garment kinds understood by the fabric shader (uKind). */
const KIND: Record<string, number> = { tee: 1, polo: 2, shirt: 3, tank: 4, longsleeve: 5, shorts: 6, sport_shorts: 7, trousers: 8, jeans: 9, joggers: 10, shoes: 11 };

interface Cut {
  /** Signed coverage: > 0 inside the garment, < 0 outside; the hem is where it crosses 0 (metres-ish). */
  field(i: number): number;
  offset(i: number): number;
}

function cutFor(p: Prep, id: string): Cut {
  const y = (i: number) => p.pos[i * 3 + 1]!;
  const z = (i: number) => p.pos[i * 3 + 2]!;
  const waistTop = p.pelvisY + 0.075;
  const female = p.sex === "b";
  const BIG = 1;
  // Tops: torso from the hem to the neckline, plus sleeves to a fraction of the arm (shoulder 0 → wrist 1).
  const top = (sleeve: number, hem: number, opts: { tank?: boolean; collarDrop?: number } = {}): Cut => ({
    field(i) {
      const yy = y(i);
      const front = THREE.MathUtils.clamp((z(i) - p.neckZ) / 0.07, 0, 1);
      const collarY = p.neckY - 0.005 - (opts.collarDrop ?? 0.03) * front - (opts.tank ? 0.05 * front + 0.015 : 0);
      // The neckline follows the neck: a point is outside the garment only if it's both above the collar line
      // and within the neck's own outline (so shoulders and the back of the neck stay covered).
      const nr = p.neckRing;
      const e = Math.hypot((p.pos[i * 3]! - nr.centre.x) / nr.rx, (z(i) - nr.centre.z) / nr.rz);
      const collar = Math.max(collarY - yy, (e - (opts.tank ? 1.9 : 1.22)) * 0.05) + yy;
      // Arms count in proportion to how much they're arm (smooth across the armpit and shoulder).
      const arm = p.armW[i]!;
      const sleeveTerm = opts.tank ? (0.14 - arm) * 0.6 : arm > 0.02 ? (sleeve - p.armT[i]!) * 0.5 + (1 - arm) * BIG : BIG;
      const head = (0.3 - p.headW[i]!) * 0.2;
      return Math.min(collar - yy, yy - hem + (arm > 0.5 ? BIG : 0), sleeveTerm, head);
    },
    offset(i) {
      const yy = y(i);
      let o = 0.011;
      // Over the waistband, and further out where it overlaps the bottoms (the seat pushed the trousers through
      // the shirt from behind otherwise).
      if (yy < waistTop + 0.03) o += yy < waistTop ? 0.028 : 0.014;
      if (p.armW[i]! > 0.35) o += 0.006 + 0.008 * THREE.MathUtils.clamp(p.armT[i]! / Math.max(sleeve, 0.01), 0, 1) * (sleeve < 0.5 ? 1 : 0.3);
      return o;
    },
  });
  // Bottoms: from the waistband down to a fraction of the leg (hip 0 → ankle 1).
  const bottom = (len: number, loose: number, taperFrom = 2): Cut => ({
    field(i) {
      const arm = p.armW[i]! > 0.2 ? -BIG : 0;
      return Math.min(waistTop - y(i), (len - p.legT[i]!) * 0.6) + arm;
    },
    offset(i) {
      const t = THREE.MathUtils.clamp(p.legT[i]! / len, 0, 1);
      // Ease grows down the leg from the hip (fitted at the waist, straight below the knee).
      let o = 0.008 + loose * Math.min(1, t * 1.6) * THREE.MathUtils.clamp(p.legW[i]! * 2, 0.3, 1);
      if (p.legT[i]! > taperFrom) o = Math.max(0.004, o - (p.legT[i]! - taperFrom) * 0.12);
      return o;
    },
  });
  switch (id) {
    case "tee":
      return top(0.27, p.pelvisY + (female ? 0.03 : 0.035));
    case "polo":
      return top(0.25, p.pelvisY + 0.03, { collarDrop: 0.02 });
    case "shirt":
      return top(0.96, p.pelvisY + 0.0, { collarDrop: 0.035 });
    case "tank":
      return top(0, p.pelvisY + 0.04, { tank: true });
    case "longsleeve":
      return top(0.95, p.pelvisY + 0.03);
    case "shorts":
      return bottom(0.42, 0.022);
    case "sport_shorts":
      return bottom(0.32, 0.026);
    case "trousers":
      return bottom(0.97, 0.024);
    case "jeans":
      return bottom(0.97, 0.014);
    case "joggers":
      return bottom(0.95, 0.03, 0.84);
    default: // shoes: the foot, to just above the ankle bone
      return {
        field(i) {
          return Math.min(p.ankleY + 0.035 - y(i), (p.legW[i]! - 0.5) * 0.2);
        },
        offset(i) {
          return y(i) < 0.02 ? 0.012 : 0.008;
        },
      };
  }
}

const shellCache = new Map<string, THREE.BufferGeometry>();

/**
 * The garment's mesh: the body's surface where the coverage field is positive, cut cleanly along the hem
 * (triangles crossing it are clipped, with interpolated position, normal and uv), pushed out along the
 * surface, with the body's own skin weights so it deforms exactly like the body under it.
 */
function shellGeometry(p: Prep, id: string): THREE.BufferGeometry {
  const key = `${p.sex}|${id}`;
  const hit = shellCache.get(key);
  if (hit) return hit;
  const cut = cutFor(p, id);
  const src = p.body.geometry;
  const ua = src.getAttribute("uv");
  const si = src.getAttribute("skinIndex");
  const sw = src.getAttribute("skinWeight");
  const f = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) f[i] = cut.field(i);
  const position: number[] = [], normal: number[] = [], uv: number[] = [], skinIndex: number[] = [], skinWeight: number[] = [], limb: number[] = [];
  const surface: number[] = []; // the body's own surface under each garment vertex
  const index: number[] = [];
  const vertexOf = new Map<number, number>();
  const edgeOf = new Map<string, number>();
  const emit = (a: number, b: number, t: number): number => {
    // t = 0 → vertex a; else a point on edge a→b. Skin weights come from the nearer end.
    const key2 = t === 0 ? null : a < b ? `${a}|${b}` : `${b}|${a}`;
    if (key2 === null && vertexOf.has(a)) return vertexOf.get(a)!;
    if (key2 !== null && edgeOf.has(key2)) return edgeOf.get(key2)!;
    const k = position.length / 3;
    const o = cut.offset(a) * (1 - t) + cut.offset(b) * t;
    const n = new THREE.Vector3(p.nor[a * 3]! * (1 - t) + p.nor[b * 3]! * t, p.nor[a * 3 + 1]! * (1 - t) + p.nor[b * 3 + 1]! * t, p.nor[a * 3 + 2]! * (1 - t) + p.nor[b * 3 + 2]! * t).normalize();
    for (let j = 0; j < 3; j++) {
      const base = p.pos[a * 3 + j]! * (1 - t) + p.pos[b * 3 + j]! * t;
      surface.push(base);
      position.push(base + n.getComponent(j) * o);
    }
    normal.push(n.x, n.y, n.z);
    uv.push(ua ? ua.getX(a) * (1 - t) + ua.getX(b) * t : 0, ua ? ua.getY(a) * (1 - t) + ua.getY(b) * t : 0);
    const w = t < 0.5 ? a : b;
    for (let j = 0; j < 4; j++) {
      skinIndex.push(si.getComponent(w, j));
      skinWeight.push(sw.getComponent(w, j));
    }
    // x: position along the limb (arm 0→1 shoulder→wrist, leg 0→1 hip→ankle), y: 1 on arms, 2 on legs.
    const onArm = p.armW[w]! > 0.35, onLeg = p.legW[w]! > 0.3;
    const lt = onArm ? p.armT[a]! * (1 - t) + p.armT[b]! * t : onLeg ? p.legT[a]! * (1 - t) + p.legT[b]! * t : 0;
    limb.push(lt, onArm ? 1 : onLeg ? 2 : 0);
    if (key2 === null) vertexOf.set(a, k);
    else edgeOf.set(key2, k);
    return k;
  };
  for (let t = 0; t < p.index.length; t += 3) {
    const tri = [p.index[t]!, p.index[t + 1]!, p.index[t + 2]!];
    const inside = tri.map((v) => f[v]! >= 0);
    const nIn = inside.filter(Boolean).length;
    if (nIn === 0) continue;
    if (nIn === 3) {
      index.push(emit(tri[0]!, tri[0]!, 0), emit(tri[1]!, tri[1]!, 0), emit(tri[2]!, tri[2]!, 0));
      continue;
    }
    // Clip the triangle against f = 0, keeping the inside part (Sutherland–Hodgman on one triangle).
    const poly: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = tri[k]!, b = tri[(k + 1) % 3]!;
      const fa = f[a]!, fb = f[b]!;
      if (fa >= 0) poly.push(emit(a, a, 0));
      if (fa >= 0 !== fb >= 0) {
        const x = fa / (fa - fb);
        poly.push(a < b ? emit(a, b, x) : emit(b, a, 1 - x));
      }
    }
    for (let k = 1; k + 1 < poly.length; k++) index.push(poly[0]!, poly[k]!, poly[k + 1]!);
  }
  drape(position, normal, surface, index, id === "shoes" ? 0 : 48);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setAttribute("limb", new THREE.Float32BufferAttribute(limb, 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  shellCache.set(key, g);
  return g;
}

/**
 * Cloth bridges the hollows of the body: Taubin smoothing (shrink-free) takes the muscle definition out of
 * the shell, then every vertex is kept at least a few millimetres outside where it started, so the fabric
 * never sinks into the body. Hem (boundary) vertices stay put so cuts remain clean.
 */
function drape(position: number[], normal: number[], surface: number[], index: number[], iterations: number) {
  if (!iterations) return;
  const n = position.length / 3;
  const nbr: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  const edgeUse = new Map<string, number>();
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = index[t + k]!, b = index[t + ((k + 1) % 3)]!;
      nbr[a]!.add(b);
      nbr[b]!.add(a);
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      edgeUse.set(key, (edgeUse.get(key) ?? 0) + 1);
    }
  const boundary = new Uint8Array(n);
  for (const [key, uses] of edgeUse)
    if (uses === 1)
      for (const v of key.split("|")) boundary[Number(v)] = 1;
  const step = (f: number) => {
    const next = position.slice();
    for (let i = 0; i < n; i++) {
      if (boundary[i] || nbr[i]!.size === 0) continue;
      let x = 0, y = 0, z = 0;
      for (const j of nbr[i]!) {
        x += position[j * 3]!;
        y += position[j * 3 + 1]!;
        z += position[j * 3 + 2]!;
      }
      const m = nbr[i]!.size;
      next[i * 3] = position[i * 3]! + f * (x / m - position[i * 3]!);
      next[i * 3 + 1] = position[i * 3 + 1]! + f * (y / m - position[i * 3 + 1]!);
      next[i * 3 + 2] = position[i * 3 + 2]! + f * (z / m - position[i * 3 + 2]!);
    }
    for (let i = 0; i < position.length; i++) position[i] = next[i]!;
  };
  for (let it = 0; it < iterations; it++) {
    step(0.55);
    step(-0.58);
  }
  // Never closer to the body than the fabric's thickness (5 mm): peaks keep a thin layer, hollows fill in.
  const MIN = 0.005;
  for (let i = 0; i < n; i++) {
    const d = (position[i * 3]! - surface[i * 3]!) * normal[i * 3]! + (position[i * 3 + 1]! - surface[i * 3 + 1]!) * normal[i * 3 + 1]! + (position[i * 3 + 2]! - surface[i * 3 + 2]!) * normal[i * 3 + 2]!;
    if (d < MIN) for (let k = 0; k < 3; k++) position[i * 3 + k] = position[i * 3 + k]! + (MIN - d) * normal[i * 3 + k]!;
  }
}

const bodyIndexCache = new Map<string, THREE.BufferGeometry>();

/** The body with the triangles hidden that sit well inside the worn garments (no skin poking through). */
function bodyGeometry(p: Prep, garments: string[]): THREE.BufferGeometry {
  const key = `${p.sex}|${garments.join(",")}`;
  const hit = bodyIndexCache.get(key);
  if (hit) return hit;
  const cuts = garments.map((id) => cutFor(p, id));
  const hidden = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) hidden[i] = cuts.some((c) => c.field(i) > 0.02) ? 1 : 0;
  const tris: number[] = [];
  for (let t = 0; t < p.index.length; t += 3) {
    const a = p.index[t]!, b = p.index[t + 1]!, c = p.index[t + 2]!;
    if (hidden[a]! && hidden[b]! && hidden[c]!) continue;
    tris.push(a, b, c);
  }
  const src = p.body.geometry;
  const g = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(src.attributes)) g.setAttribute(name, attr);
  g.setIndex(tris);
  g.boundingSphere = src.boundingSphere;
  g.boundingBox = src.boundingBox;
  bodyIndexCache.set(key, g);
  return g;
}

// The fabric shader: one program for every garment. A person's clothes are one mesh; each vertex carries its
// garment's kind, print and colours (attributes fab, fcol, facc), so a whole outfit is a single draw call.
const FABRIC_VERT_HEAD = "#include <common>\nattribute vec2 limb;\nattribute vec2 fab;\nattribute vec3 fcol;\nattribute vec3 facc;\nvarying vec3 vBind;\nvarying vec3 vBindN;\nvarying vec2 vLimb;\nvarying vec2 vFab;\nvarying vec3 vCol;\nvarying vec3 vAcc;";
const FABRIC_VERT_BODY = "#include <begin_vertex>\nvBind = position;\nvBindN = normal;\nvLimb = limb;\nvFab = fab;\nvCol = fcol;\nvAcc = facc;";
const FABRIC_FRAG_HEAD = `#include <common>
varying vec3 vBind;
varying vec3 vBindN;
varying vec2 vLimb;
varying vec2 vFab;
varying vec3 vCol;
varying vec3 vAcc;
uniform float uNeckY;
uniform float uWaistY;
uniform float uPelvisY;
float band(float x, float a, float b) { return step(a, x) * step(x, b); }
float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`;
const FABRIC_FRAG_BODY = `#include <color_fragment>
{
  int uKind = int(vFab.x + 0.5);
  int uPattern = int(vFab.y + 0.5);
  vec3 uAccent = vAcc;
  vec3 c = diffuseColor.rgb * vCol;
  float y = vBind.y;
  float front = step(0.0, vBindN.z);
  float t = vLimb.x;
  bool arm = vLimb.y > 0.5 && vLimb.y < 1.5;
  bool leg = vLimb.y > 1.5;
  // Knit / weave: a fine tone variation so flat colour reads as cloth.
  float weave = sin(vBind.x * 900.0) * sin(vBind.y * 900.0) * 0.025;
  if (uKind == 9) weave = (fract((vBind.y + vBind.x * 0.7 + vBind.z * 0.7) * 260.0) < 0.5 ? 0.05 : -0.03);
  c *= 1.0 + weave;
  if (uKind <= 5) {
    // Neckline rib and hem shading.
    float neck = band(y, uNeckY - 0.06, uNeckY);
    if (!arm && neck > 0.0 && uKind != 3 && uKind != 2) c *= mix(1.0, 0.86, smoothstep(uNeckY - 0.06, uNeckY - 0.035, y));
    if (uKind == 2 || uKind == 3) {
      // Placket down the front with buttons: two for the polo, the full length for the shirt.
      float plTop = uNeckY - 0.03;
      float plBot = uKind == 2 ? plTop - 0.12 : uWaistY - 0.2;
      if (!arm && front > 0.5 && abs(vBind.x) < 0.012 && y < plTop && y > plBot) {
        c *= 0.9;
        float step_ = uKind == 2 ? 0.055 : 0.085;
        float m = mod(plTop - 0.025 - y, step_);
        if (abs(vBind.x) < 0.006 && (m < 0.008 || m > step_ - 0.002)) c = mix(c, uAccent, 0.85);
      }
      if (!arm && front > 0.5 && abs(vBind.x) < 0.0015 && y < plTop && y > plBot) c *= 0.75;
    }
    // Cuffs: ribbed band at the end of the sleeve.
    float cuffEnd = uKind == 2 ? 0.25 : uKind == 1 ? 0.27 : 0.95;
    if (arm && t > cuffEnd - 0.035) c *= uKind == 2 || uKind == 3 || uKind == 5 ? 0.82 : 0.92;
    if (uPattern == 1) {
      // Hi-vis: two reflective bands round the body and one on each sleeve.
      float b1 = band(y, uWaistY + 0.02, uWaistY + 0.06) + band(y, uWaistY + 0.14, uWaistY + 0.18);
      if ((!arm && b1 > 0.0) || (arm && t > 0.15 && t < 0.2)) c = vec3(0.82, 0.84, 0.86);
    } else if (uPattern == 2) {
      // Ankara: bold wax-print circles and diamonds in the accent colour.
      vec2 q = vec2(vBind.x + vBind.z, y) * 22.0;
      vec2 cell = fract(q) - 0.5;
      float circle = step(length(cell), 0.32) - step(length(cell), 0.2);
      float diamond = step(abs(cell.x) + abs(cell.y), 0.12);
      c = mix(c, uAccent, clamp(circle + diamond, 0.0, 1.0));
    } else if (uPattern == 3) {
      // Lace: an open floral mesh, lighter where the fabric is thin.
      vec2 q = vec2(vBind.x + vBind.z, y) * 70.0;
      float hole = step(length(fract(q) - 0.5), 0.22);
      c = mix(c, c * 1.35 + 0.06, hole * 0.6);
    }
  } else if (uKind <= 10) {
    // Waistband (and a belt with a buckle on trousers and jeans).
    float wb = band(y, uWaistY - 0.04, uWaistY + 0.01);
    if (!leg && wb > 0.0) c *= uKind == 10 ? 0.86 : 0.8;
    if ((uKind == 8 || uKind == 9) && !leg && band(y, uWaistY - 0.032, uWaistY - 0.006) > 0.0) {
      c = vec3(0.13, 0.09, 0.07);
      if (front > 0.5 && abs(vBind.x) < 0.02) c = vec3(0.72, 0.62, 0.38);
    }
    float len = uKind == 6 ? 0.42 : uKind == 7 ? 0.32 : uKind == 10 ? 0.95 : 0.97;
    if (leg && t > len - 0.04) c *= uKind == 10 ? 0.8 : 0.88; // hem / cuff
    if (uKind == 7 && leg && abs(vBindN.x) > 0.93 && sign(vBindN.x) == sign(vBind.x)) c = mix(c, uAccent, 0.9); // side stripe
    if (uKind == 9) {
      // Jeans: outer seam, front fade on the thighs.
      if (leg && abs(vBindN.x) > 0.97) c *= 0.85;
    }
  } else if (uKind == 11) {
    // Trainers: white sole, coloured upper, darker laces over the instep.
    if (y < 0.022) c = vec3(0.93, 0.92, 0.9);
    else if (front > 0.5 && abs(vBind.x - sign(vBind.x) * 0.09) < 0.02 && y > 0.05) c *= 0.7;
  }
  diffuseColor.rgb = c;
}`;

const fabricCache = new Map<BodyType, THREE.MeshStandardMaterial>();
/** The one fabric material per body (it only needs that body's neckline and waist heights). */
function fabric(p: Prep): THREE.MeshStandardMaterial {
  let m = fabricCache.get(p.sex);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.82, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
  const uniforms = { uNeckY: { value: p.neckY - 0.012 }, uWaistY: { value: p.pelvisY + 0.075 }, uPelvisY: { value: p.pelvisY } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", FABRIC_VERT_HEAD).replace("#include <begin_vertex>", FABRIC_VERT_BODY);
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", FABRIC_FRAG_HEAD).replace("#include <color_fragment>", FABRIC_FRAG_BODY);
  };
  m.customProgramCacheKey = () => "phlife-fabric-v2";
  fabricCache.set(p.sex, m);
  return m;
}

const outfitCache = new Map<string, THREE.BufferGeometry>();
const PATTERN: Record<ResolvedLook["topPattern"], number> = { none: 0, hivis: 1, ankara: 2, lace: 3 };
/** A whole outfit as one mesh: each garment's shell, tagged per vertex with its kind, print and colours. */
function outfitGeometry(p: Prep, pieces: { id: string; color: string; accent: string; pattern: ResolvedLook["topPattern"] }[]): THREE.BufferGeometry {
  const key = `${p.sex}|${pieces.map((x) => `${x.id}:${x.color}:${x.accent}:${x.pattern}`).join(",")}`;
  const hit = outfitCache.get(key);
  if (hit) return hit;
  const parts = pieces.map((x) => {
    const shell = shellGeometry(p, x.id);
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(shell.attributes)) g.setAttribute(name, attr);
    g.setIndex(shell.index);
    const n = shell.getAttribute("position").count;
    const col = new THREE.Color(x.color); // three.js keeps colours in linear space already
    const acc = new THREE.Color(x.accent);
    const fab = new Float32Array(n * 2), fcol = new Float32Array(n * 3), facc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      fab[i * 2] = KIND[x.id] ?? 1;
      fab[i * 2 + 1] = PATTERN[x.pattern];
      fcol.set([col.r, col.g, col.b], i * 3);
      facc.set([acc.r, acc.g, acc.b], i * 3);
    }
    g.setAttribute("fab", new THREE.BufferAttribute(fab, 2));
    g.setAttribute("fcol", new THREE.BufferAttribute(fcol, 3));
    g.setAttribute("facc", new THREE.BufferAttribute(facc, 3));
    return g;
  });
  const merged = mergeGeometries(parts)!;
  merged.computeBoundingSphere();
  if (outfitCache.size > 64) {
    const first = outfitCache.keys().next().value as string;
    outfitCache.get(first)?.dispose();
    outfitCache.delete(first);
  }
  outfitCache.set(key, merged);
  return merged;
}

// ------------------------------------------------------------------------------------------- skin

const skinCache = new Map<string, THREE.MeshStandardMaterial>();

/** Average colour of the body texture's skin, measured once, so each tone is a faithful multiply of it. */
function skinMean(p: Prep): THREE.Color {
  if (p.skinMean) return p.skinMean;
  const mat = p.body.material as THREE.MeshStandardMaterial;
  const img = mat.map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  const out = new THREE.Color("#8d5a3b");
  try {
    if (img && typeof document !== "undefined") {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const ctx = c.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) {
        const l = (d[i]! + d[i + 1]! + d[i + 2]!) / 3;
        // Skin pixels only: skip underwear, lips and the dark atlas background.
        if (l < 60 || l > 230 || d[i]! < d[i + 2]!) continue;
        r += d[i]!;
        g += d[i + 1]!;
        b += d[i + 2]!;
        n++;
      }
      if (n > 50) out.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
      c.width = c.height = 0;
    }
  } catch {
    // keep the default
  }
  p.skinMean = out;
  return out;
}

function skinMaterial(p: Prep, tone: string): THREE.MeshStandardMaterial {
  const key = `${p.sex}|${tone}`;
  let m = skinCache.get(key);
  if (m) return m;
  const base = p.body.material as THREE.MeshStandardMaterial;
  m = base.clone();
  // The texture carries the painted detail (pores, lips, nails, shading); the tone is a per-channel multiply
  // from the texture's own average to the chosen skin colour.
  const mean = skinMean(p);
  const target = new THREE.Color(tone);
  m.color.setRGB(THREE.MathUtils.clamp(target.r / mean.r, 0.25, 2.2), THREE.MathUtils.clamp(target.g / mean.g, 0.25, 2.2), THREE.MathUtils.clamp(target.b / mean.b, 0.25, 2.2));
  m.roughness = 0.62;
  m.metalness = 0;
  m.envMapIntensity = 0.55;
  skinCache.set(key, m);
  return m;
}

// ------------------------------------------------------------------------------------------- builds

/** Bone thickness (x/z) per build; length is never changed, so faces and hands keep their proportions. */
const BUILDS: Record<BodyType, Record<BodyBuild, Record<string, number>>> = {
  a: {
    // The source body is a bodybuilder; even "broad" is pulled back toward an everyday frame.
    slim: { spine_03: 0.82, spine_02: 0.86, spine_01: 0.88, pelvis: 0.94, clavicle: 0.9, upperarm: 0.74, lowerarm: 0.82, thigh: 0.8, calf: 0.86, neck_01: 0.8 },
    regular: { spine_03: 0.88, spine_02: 0.91, spine_01: 0.94, pelvis: 0.97, clavicle: 0.94, upperarm: 0.8, lowerarm: 0.87, thigh: 0.86, calf: 0.9, neck_01: 0.84 },
    broad: { spine_03: 0.96, spine_02: 1.02, spine_01: 1.08, pelvis: 1.03, upperarm: 0.9, lowerarm: 0.94, thigh: 0.95, calf: 0.97, neck_01: 0.92 },
  },
  b: {
    // The source body is athletic too: arms, shoulders and neck are brought back to an everyday frame.
    slim: { pelvis: 0.88, thigh: 0.84, calf: 0.88, spine_03: 0.9, spine_02: 0.9, spine_01: 0.9, clavicle: 0.92, upperarm: 0.78, lowerarm: 0.84, neck_01: 0.84 },
    regular: { pelvis: 0.94, thigh: 0.9, calf: 0.93, spine_03: 0.94, spine_02: 0.95, spine_01: 0.96, clavicle: 0.95, upperarm: 0.84, lowerarm: 0.89, neck_01: 0.88 },
    broad: { pelvis: 1.0, thigh: 0.97, calf: 0.98, spine_03: 0.98, spine_02: 1.03, spine_01: 1.08, upperarm: 0.92, lowerarm: 0.95, neck_01: 0.94 },
  },
};

function applyBuild(skeleton: THREE.Skeleton, sex: BodyType, build: BodyBuild) {
  const table = BUILDS[sex][build];
  for (const b of skeleton.bones) b.scale.set(1, 1, 1);
  for (const b of skeleton.bones) {
    const key = Object.keys(table).find((k) => b.name === k || b.name === `${k}_l` || b.name === `${k}_r`);
    if (!key) continue;
    const s = table[key]!;
    b.scale.set(s, 1, s);
    // Only this segment gets thicker or thinner: children undo the parent's thickness.
    for (const c of b.children) if ((c as THREE.Bone).isBone) c.scale.set(c.scale.x / s, c.scale.y, c.scale.z / s);
  }
}

// ------------------------------------------------------------------------------------------- clips

const clipCache = new Map<string, Map<string, THREE.AnimationClip>>();

/** The kit's clips for this body: the pelvis height converted from "per metre" to this body's legs. */
function clipsFor(kit: PeopleKit, p: Prep, template: THREE.Object3D): Map<string, THREE.AnimationClip> {
  const hit = clipCache.get(p.sex);
  if (hit) return hit;
  let rest = new THREE.Vector3(0, 0, 0.95);
  template.traverse((o) => {
    if ((o as THREE.Bone).isBone && o.name === "pelvis") rest = o.position.clone();
  });
  const h = rest.z;
  const out = new Map<string, THREE.AnimationClip>();
  for (const [k, name] of Object.entries(PERSON_CLIPS)) {
    const src = kit.clips.find((c) => c.name === name);
    if (!src) continue;
    const clip = src.clone();
    for (const t of clip.tracks) {
      if (t.name !== "pelvis.position") continue;
      const v = t.values;
      for (let i = 0; i < v.length; i += 3) {
        v[i] = rest.x + v[i]! * h;
        v[i + 1] = rest.y + v[i + 1]! * h;
        v[i + 2] = rest.z + v[i + 2]! * h;
      }
    }
    out.set(k, clip);
  }
  clipCache.set(p.sex, out);
  return out;
}

// ------------------------------------------------------------------------------------------- hair & head

const MALE_SOURCE = new Set(["Hair_Buzzed", "Hair_SimpleParted", "Hair_Beard", "Eyebrows_Regular"]);

/** Head-only skin weights so a static mesh follows the head exactly like the face does. */
function headSkinned(geo: THREE.BufferGeometry, headIndex: number, weights?: { index: number; w: number }[]) {
  const n = geo.getAttribute("position").count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const ws = weights ?? [{ index: headIndex, w: 1 }];
  for (let i = 0; i < n; i++)
    ws.forEach((x, k) => {
      si[i * 4 + k] = x.index;
      sw[i * 4 + k] = x.w;
    });
  geo.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  return geo;
}

const hairGeoCache = new Map<string, THREE.BufferGeometry>();
const headPreps = new Map<BodyType, Prep>();

/** An authored hair/brow mesh moved from its source head onto this body's head (scaled to fit). */
function fittedHair(kit: PeopleKit, p: Prep, name: string, opts: { thicken?: number } = {}): THREE.BufferGeometry | null {
  const key = `${p.sex}|${name}|${opts.thicken ?? 1}`;
  const hit = hairGeoCache.get(key);
  if (hit) return hit;
  const mesh = kit.hair.get(name);
  if (!mesh) return null;
  const srcSex: BodyType = MALE_SOURCE.has(name) ? "a" : "b";
  const src = headPreps.get(srcSex) ?? p;
  // Float copies first: the kit's attributes are quantised integers, which can't hold transformed metres.
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const a = mesh.geometry.getAttribute(name);
    if (!a) continue;
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  if (mesh.geometry.index) g.setIndex(Array.from(mesh.geometry.index.array as ArrayLike<number>));
  mesh.updateWorldMatrix(true, false);
  g.applyMatrix4(mesh.matrixWorld);
  // Source head → this head: centre to centre, scaled by the ratio of head sizes.
  const s = new THREE.Vector3(p.head.size.x / src.head.size.x, p.head.size.y / src.head.size.y, p.head.size.z / src.head.size.z);
  if (opts.thicken && opts.thicken !== 1) {
    const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute);
    const c = box.getCenter(new THREE.Vector3());
    g.translate(-c.x, -c.y, -c.z).scale(1, opts.thicken, 1).translate(c.x, c.y, c.z);
  }
  g.translate(-src.head.centre.x, -src.head.centre.y, -src.head.centre.z).scale(s.x, s.y, s.z).translate(p.head.centre.x, p.head.centre.y, p.head.centre.z);
  headSkinned(g, p.bi("Head"));
  hairGeoCache.set(key, g);
  return g;
}

/** Deterministic smooth noise on a direction (for hair volume). */
function noise3(x: number, y: number, z: number) {
  return Math.sin(x * 7.1 + y * 3.3) * 0.5 + Math.sin(y * 9.7 + z * 4.1) * 0.3 + Math.sin(z * 11.3 + x * 5.9) * 0.2;
}

/** Fuller Afro-textured styles grown from the fitted scalp (the buzzed cap), so they sit on the real head. */
function grownHair(kit: PeopleKit, p: Prep, style: string): THREE.BufferGeometry | null {
  const key = `${p.sex}|grown|${style}`;
  const hit = hairGeoCache.get(key);
  if (hit) return hit;
  const scalp = fittedHair(kit, p, p.sex === "b" ? "Hair_BuzzedFemale" : "Hair_Buzzed");
  if (!scalp) return null;
  const sp = scalp.getAttribute("position");
  const sn = scalp.getAttribute("normal");
  const c = p.head.centre;
  const r = Math.max(p.head.size.x, p.head.size.z) / 2;
  const parts: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const browY = Math.max(p.eyeL.y, p.eyeR.y) + 0.035;
  if (style === "afro") {
    // A rounded, even volume around the head (centred a little up and back), cut away over the face and below
    // the temples, with a fine coil texture in the surface. The scalp underneath fills the hairline.
    parts.push(scalp.clone());
    // Sized from the fitted scalp: from ear level to a few centimetres above the crown, wider than the head.
    const sb = new THREE.Box3().setFromBufferAttribute(sp as THREE.BufferAttribute);
    const ss = sb.getSize(new THREE.Vector3());
    const topY = sb.max.y + 0.065;
    const bottomY = browY - 0.06;
    const o = new THREE.Vector3((sb.min.x + sb.max.x) / 2, (topY + bottomY) / 2, (sb.min.z + sb.max.z) / 2 - 0.01);
    // Close at the hairline (1.5 cm off the forehead), full at the back and sides.
    const R = { x: ss.x / 2 + 0.045, y: (topY - bottomY) / 2, zf: sb.max.z - o.z + 0.015, zb: o.z - sb.min.z + 0.055 };
    // A smooth, indexed sphere displaced per vertex (so normals stay smooth), then trimmed along a hairline
    // that runs from the forehead, down past the temples, to the nape.
    const eyeY = Math.max(p.eyeL.y, p.eyeR.y);
    const sph = new THREE.SphereGeometry(1, 72, 48);
    const pa = sph.getAttribute("position");
    const keepV = new Uint8Array(pa.count);
    for (let i = 0; i < pa.count; i++) {
      const dir = new THREE.Vector3().fromBufferAttribute(pa, i);
      const coil = noise3(dir.x * 22, dir.y * 22, dir.z * 22) * 0.004 + noise3(dir.x * 61, dir.y * 61, dir.z * 61) * 0.0018;
      // Narrower toward the bottom, so the sides come down close to the head instead of bulging.
      const taper = dir.y < 0 ? 1 - 0.35 * dir.y * dir.y : 1;
      const w = new THREE.Vector3(o.x + dir.x * R.x * taper, o.y + dir.y * R.y, o.z + dir.z * (dir.z > 0 ? R.zf : R.zb) * taper).addScaledVector(dir, coil);
      pa.setXYZ(i, w.x, w.y, w.z);
      // Hairline: highest over the forehead, down past the temples and ears, lowest at the nape.
      const fz = THREE.MathUtils.clamp((dir.z + 1) / 2, 0, 1); // 0 back → 1 front
      const fringe = fz > 0.62 ? THREE.MathUtils.clamp(1 - Math.abs(dir.x) / 0.55, 0, 1) : 0;
      const sides = THREE.MathUtils.lerp(eyeY - 0.075, eyeY + 0.0, Math.min(1, fz / 0.75));
      const hairline = THREE.MathUtils.lerp(sides, browY + 0.025, Math.min(1, fringe * 1.6));
      keepV[i] = w.y >= hairline ? 1 : 0;
    }
    const idx = sph.index!.array;
    const tris: number[] = [];
    for (let t = 0; t < idx.length; t += 3) if (keepV[idx[t]!] && keepV[idx[t + 1]!] && keepV[idx[t + 2]!]) tris.push(idx[t]!, idx[t + 1]!, idx[t + 2]!);
    sph.setIndex(tris);
    sph.deleteAttribute("uv");
    sph.computeVertexNormals();
    parts.push(sph);
  } else if (style === "curls") {
    // Close-cropped curls: the scalp lifted a little, with tight coils over it (kept off the brow).
    const g = new THREE.BufferGeometry();
    const out = new Float32Array(sp.count * 3);
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i);
      n.fromBufferAttribute(sn, i).normalize();
      const d = v.clone().sub(c);
      const up = THREE.MathUtils.clamp(d.y / r + 0.3, 0, 1.3);
      const low = THREE.MathUtils.clamp((browY + 0.015 - v.y) / 0.04, 0, 1);
      v.addScaledVector(n, (0.012 + 0.01 * up) * (1 - 0.8 * low));
      out.set([v.x, v.y, v.z], i * 3);
    }
    g.setAttribute("position", new THREE.BufferAttribute(out, 3));
    if (scalp.index) g.setIndex(scalp.index);
    g.computeVertexNormals();
    parts.push(g);
    for (let i = 0; i < sp.count; i += 2) {
      v.set(out[i * 3]!, out[i * 3 + 1]!, out[i * 3 + 2]!);
      const d = v.clone().sub(c);
      if (d.z / r > 0.35 && v.y < browY + 0.01) continue;
      parts.push(new THREE.IcosahedronGeometry(0.0085, 1).translate(v.x, v.y, v.z));
    }
  } else {
    parts.push(scalp.clone());
    // Strand roots: scalp vertices above the hairline, spread evenly.
    const roots: { p: THREE.Vector3; n: THREE.Vector3 }[] = [];
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i);
      const d = v.clone().sub(c);
      if (d.z / r > 0.5 && d.y / r < 0.45) continue; // forehead
      if (d.y / r < -0.25) continue; // nape
      if (roots.some((q) => q.p.distanceToSquared(v) < (style === "locs" ? 0.00055 : 0.00035))) continue;
      roots.push({ p: v.clone(), n: n.fromBufferAttribute(sn, i).clone().normalize() });
    }
    for (const { p: q, n: nn } of roots) {
      if (style === "twists") {
        // Short two-strand twists: out from the scalp, then falling under their own weight.
        if (nn.z > 0.25 && q.y < c.y + r * 0.7) continue; // none falling over the face
        const len = 0.045 + Math.abs(Math.sin(q.x * 91 + q.z * 57)) * 0.03;
        // Twists at the front fall back over the crown rather than down over the face.
        const fall = new THREE.Vector3(0, -1, nn.z > 0 ? -1.2 * nn.z : 0).normalize();
        const pts = [q.clone(), q.clone().addScaledVector(nn, 0.018), q.clone().addScaledVector(nn, 0.026).addScaledVector(fall, len * 0.6), q.clone().addScaledVector(nn, 0.03).addScaledVector(fall, len)];
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 5, 0.0055, 5, false));
      } else if (style === "locs") {
        // Out from the scalp, then falling: a short curve per loc, hanging to the neck.
        const pts = [q.clone(), q.clone().addScaledVector(nn, 0.02), q.clone().addScaledVector(nn, 0.03).add(new THREE.Vector3(0, -0.06, 0)), q.clone().addScaledVector(nn, 0.035).add(new THREE.Vector3(0, -0.16 - (q.y - c.y) * 0.4, -0.01))];
        if (nn.z > 0.4) continue; // none over the face
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 6, 0.0065, 5, false));
      } else if (style === "braids") {
        // Cornrows: raised ridges from front to back, the strands' roots giving their path.
        if (Math.abs(q.x - c.x) % 0.022 > 0.007) continue;
        parts.push(new THREE.SphereGeometry(0.0062, 5, 4).translate(q.x + nn.x * 0.002, q.y + nn.y * 0.002, q.z + nn.z * 0.002));
      }
    }
    if (style === "braids") {
      // Two plaits falling at the back.
      for (const sx of [-1, 1]) {
        const top = new THREE.Vector3(c.x + sx * 0.03, c.y - r * 0.25, c.z - r * 0.9);
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([top, top.clone().add(new THREE.Vector3(sx * 0.01, -0.08, -0.02)), top.clone().add(new THREE.Vector3(sx * 0.015, -0.18, -0.01))]), 8, 0.009, 6, false));
      }
    }
  }
  const merged = mergeGeometries(parts.map((g) => {
    const x = g.index ? g.toNonIndexed() : g;
    for (const n2 of Object.keys(x.attributes)) if (!["position", "normal"].includes(n2)) x.deleteAttribute(n2);
    if (!x.getAttribute("normal")) x.computeVertexNormals();
    return x;
  }))!;
  headSkinned(merged, p.bi("Head"));
  hairGeoCache.set(key, merged);
  return merged;
}

const plainCache = new Map<string, THREE.MeshStandardMaterial>();
const plain = (color: string, roughness = 0.7, metalness = 0, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
  const key = `${color}|${roughness}|${metalness}|${JSON.stringify(extra)}`;
  let m = plainCache.get(key);
  if (!m) plainCache.set(key, (m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra })));
  return m;
};

const hairMatCache = new Map<string, THREE.MeshStandardMaterial>();
/** The authored hair material (strand texture and normal map) tinted to the chosen colour. */
function hairMaterial(kit: PeopleKit, source: string, color: string, textured: boolean): THREE.MeshStandardMaterial {
  const key = `${source}|${color}|${textured}`;
  let m = hairMatCache.get(key);
  if (m) return m;
  const base = kit.hair.get(source)?.material as THREE.MeshStandardMaterial | undefined;
  if (base && textured) {
    m = base.clone();
    // The strand texture is light grey, made to be tinted: the chosen colour multiplies it directly.
    m.color = new THREE.Color(color).multiplyScalar(1.25);
    m.roughness = 0.78;
    m.metalness = 0;
    m.side = THREE.DoubleSide;
  } else {
    m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, normalMap: base?.normalMap ?? null, normalScale: new THREE.Vector2(0.6, 0.6) });
  }
  hairMatCache.set(key, m);
  return m;
}

// ------------------------------------------------------------------------------------------- accessories

const accCache = new Map<string, THREE.BufferGeometry>();

/** A glasses arm from the hinge back to the ear. Built along +Z: lookAt turns a geometry's +Z towards the
 *  target (built along -Z, the arms pointed forward and out, as if the glasses were on back to front). */
export function templeArm(hinge: THREE.Vector3, ear: THREE.Vector3): THREE.BufferGeometry {
  const len = hinge.distanceTo(ear);
  const arm = new THREE.BoxGeometry(0.0022, 0.0035, len).translate(0, 0, len / 2);
  arm.lookAt(ear.clone().sub(hinge));
  return arm.translate(hinge.x, hinge.y, hinge.z);
}

function glassesGeometry(p: Prep, sun: boolean): { frame: THREE.BufferGeometry; lens: THREE.BufferGeometry } {
  const key = `${p.sex}|glasses|${sun}`;
  const hit = accCache.get(key);
  const lensHit = accCache.get(`${key}|lens`);
  if (hit && lensHit) return { frame: hit, lens: lensHit };
  const w = Math.max(0.026, p.eyeR0 * 2.25);
  const h = w * (sun ? 0.78 : 0.68);
  const rr = h * 0.42;
  const rim = 0.0028;
  const z = Math.max(p.eyeL.z, p.eyeR.z) + 0.016;
  const rounded = (cw: number, ch: number, r: number) => {
    const s = new THREE.Shape();
    s.moveTo(-cw / 2 + r, -ch / 2);
    s.lineTo(cw / 2 - r, -ch / 2);
    s.quadraticCurveTo(cw / 2, -ch / 2, cw / 2, -ch / 2 + r);
    s.lineTo(cw / 2, ch / 2 - r);
    s.quadraticCurveTo(cw / 2, ch / 2, cw / 2 - r, ch / 2);
    s.lineTo(-cw / 2 + r, ch / 2);
    s.quadraticCurveTo(-cw / 2, ch / 2, -cw / 2, ch / 2 - r);
    s.lineTo(-cw / 2, -ch / 2 + r);
    s.quadraticCurveTo(-cw / 2, -ch / 2, -cw / 2 + r, -ch / 2);
    return s;
  };
  const frames: THREE.BufferGeometry[] = [];
  const lenses: THREE.BufferGeometry[] = [];
  // The arms run back along the side of the head to the top of the ear (just outside the skin there).
  const temple = Math.abs(p.lobeL.x - p.lobeR.x) / 2 + 0.006; // outside the ear line: the temples are wider
  for (const e of [p.eyeL, p.eyeR]) {
    const outer = rounded(w + rim * 2, h + rim * 2, rr + rim);
    outer.holes.push(rounded(w, h, rr));
    frames.push(new THREE.ExtrudeGeometry(outer, { depth: 0.003, bevelEnabled: false, curveSegments: 4 }).translate(e.x, e.y + 0.002, z));
    lenses.push(new THREE.ShapeGeometry(rounded(w, h, rr), 4).translate(e.x, e.y + 0.002, z + 0.0015));
    // Arm from the hinge back to the ear.
    const sx = Math.sign(e.x);
    const hinge = new THREE.Vector3(e.x + sx * (w / 2 + rim), e.y + 0.004, z);
    const ear = new THREE.Vector3(sx * temple, e.y - 0.004, p.head.centre.z - 0.01);
    frames.push(templeArm(hinge, ear));
  }
  const bridgeW = Math.abs(p.eyeL.x - p.eyeR.x) - w - rim * 2;
  frames.push(new THREE.BoxGeometry(Math.max(0.004, bridgeW), 0.0028, 0.003).translate((p.eyeL.x + p.eyeR.x) / 2, p.eyeL.y + h * 0.18, z + 0.0015));
  const frame = mergeGeometries(frames.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => (g.deleteAttribute("uv"), g)))!;
  const lens = mergeGeometries(lenses.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => (g.deleteAttribute("uv"), g)))!;
  headSkinned(frame, p.bi("Head"));
  headSkinned(lens, p.bi("Head"));
  accCache.set(key, frame);
  accCache.set(`${key}|lens`, lens);
  return { frame, lens };
}

function capGeometry(p: Prep): { crown: THREE.BufferGeometry; brim: THREE.BufferGeometry } {
  const key = `${p.sex}|cap`;
  const hit = accCache.get(key);
  if (hit) return { crown: hit, brim: accCache.get(`${key}|brim`)! };
  const c = p.head.centre;
  const sz = p.head.size;
  const browY = (p.eyeL.y + p.eyeR.y) / 2 + 0.03;
  // Crown: a six-panel dome fitted to the head, its rim on the brow at the front and lower at the back. Snug at
  // the sides (wider stood off like a helmet); the crown keeps room for cornrow tips, the fullest style a cap
  // is allowed over (CAP_BLOCKED_HAIR).
  const rx = sz.x / 2 + 0.008, rz = sz.z / 2 + 0.009;
  const top = c.y + sz.y / 2 + 0.012;
  const ry = top - browY;
  const crown = new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(rx, ry, rz).rotateX(0.1).translate(c.x, browY, c.z - 0.004);
  const button = new THREE.SphereGeometry(0.007, 8, 6).translate(c.x, top + 0.004, c.z - 0.01);
  // Brim: a curved peak, slightly drooping, reaching out from the front of the rim.
  const s = new THREE.Shape();
  const bw = rx * 0.92;
  s.moveTo(-bw, 0);
  s.quadraticCurveTo(0, 0.012, bw, 0);
  s.quadraticCurveTo(bw * 0.85, 0.07, 0, 0.078);
  s.quadraticCurveTo(-bw * 0.85, 0.07, -bw, 0);
  const brim = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: false, curveSegments: 12 });
  brim.rotateX(Math.PI / 2 + 0.22).translate(c.x, browY + 0.004, c.z + rz * 0.86);
  const crownAll = mergeGeometries([crown, button].map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => (g.deleteAttribute("uv"), g)))!;
  brim.deleteAttribute("uv");
  headSkinned(crownAll, p.bi("Head"));
  headSkinned(brim, p.bi("Head"));
  accCache.set(key, crownAll);
  accCache.set(`${key}|brim`, brim);
  return { crown: crownAll, brim };
}

function earringGeometry(p: Prep, hoops: boolean): THREE.BufferGeometry {
  const key = `${p.sex}|ear|${hoops}`;
  const hit = accCache.get(key);
  if (hit) return hit;
  const parts = [p.lobeL, p.lobeR].map((l) => {
    const out = new THREE.Vector3(Math.sign(l.x) * 0.003, 0, 0);
    return hoops ? new THREE.TorusGeometry(0.011, 0.0013, 6, 20).rotateY(Math.PI / 2).translate(l.x + out.x, l.y - 0.011, l.z) : new THREE.SphereGeometry(0.0045, 10, 8).translate(l.x + out.x * 1.3, l.y, l.z + 0.002);
  });
  const g = mergeGeometries(parts.map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => (x.deleteAttribute("uv"), x)))!;
  headSkinned(g, p.bi("Head"));
  accCache.set(key, g);
  return g;
}

function chainGeometry(p: Prep): THREE.BufferGeometry {
  const key = `${p.sex}|chain`;
  const hit = accCache.get(key);
  if (hit) return hit;
  const { centre, rx, rz } = p.neckRing;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const front = Math.max(0, Math.sin(a));
    // Rests on the collarbones: lower and further out at the front.
    pts.push(new THREE.Vector3(centre.x + Math.cos(a) * (rx + 0.008), centre.y - 0.022 - front * 0.012, centre.z + Math.sin(a) * (rz + 0.009 + front * 0.008)));
  }
  const ring = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, 0.0018, 5, true);
  const pend = new THREE.CylinderGeometry(0.007, 0.007, 0.002, 12).rotateX(Math.PI / 2).translate(centre.x, centre.y - 0.043, centre.z + rz + 0.02);
  const g = mergeGeometries([ring, pend].map((x) => (x.index ? x.toNonIndexed() : x)).map((x) => (x.deleteAttribute("uv"), x)))!;
  headSkinned(g, p.bi("spine_03"), [{ index: p.bi("spine_03"), w: 0.75 }, { index: p.bi("neck_01"), w: 0.25 }]);
  accCache.set(key, g);
  return g;
}

function watchGeometry(p: Prep): { band: THREE.BufferGeometry; face: THREE.BufferGeometry } {
  const key = `${p.sex}|watch`;
  const hit = accCache.get(key);
  if (hit) return { band: hit, face: accCache.get(`${key}|face`)! };
  const { centre, axis, r } = p.wrist;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis);
  const band = new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.018, 20, 1, true).applyQuaternion(q).translate(centre.x, centre.y, centre.z);
  // The face sits on the back of the wrist (up, in the rest pose with palms down).
  const face = new THREE.CylinderGeometry(0.012, 0.012, 0.006, 20).applyQuaternion(q).translate(0, 0, 0);
  face.translate(centre.x, centre.y + r + 0.004, centre.z);
  for (const g of [band, face]) {
    g.deleteAttribute("uv");
    headSkinned(g, p.bi("lowerarm_l"), [{ index: p.bi("lowerarm_l"), w: 0.6 }, { index: p.bi("hand_l"), w: 0.4 }]);
  }
  accCache.set(key, band);
  accCache.set(`${key}|face`, face);
  return { band, face };
}

// ------------------------------------------------------------------------------------------- body

export interface PersonBody {
  model: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  look: ResolvedLook;
  setLook(a: Appearance, outfit: string): void;
  dispose(): void;
}

/** Can this kit build a body of this type? */
export const peopleReady = (kit: PeopleKit | null): kit is PeopleKit => !!kit && !!kit.male && !!kit.female;

export function buildPerson(kit: PeopleKit, a: Appearance, outfit: string): PersonBody {
  const sex: BodyType = a.body === "b" ? "b" : "a";
  const template = sex === "b" ? kit.female : kit.male;
  // Both heads are measured once (hair moves between them).
  if (!headPreps.has("a")) headPreps.set("a", prepare(kit.male, "a"));
  if (!headPreps.has("b")) headPreps.set("b", prepare(kit.female, "b"));
  const p = prepare(template, sex);
  const model = cloneSkinned(template);
  model.updateMatrixWorld(true);
  const meshes = meshesOf(model);
  const body = meshes.reduce((x, y) => (y.geometry.getAttribute("position").count > x.geometry.getAttribute("position").count ? y : x));
  for (const m of meshes) {
    m.castShadow = true;
    m.frustumCulled = false; // skinned bounds don't follow the animation
  }
  const eyes = meshes.find((m) => m !== body);
  if (eyes) {
    const em = (eyes.material as THREE.MeshStandardMaterial).clone();
    em.roughness = 0.25;
    em.envMapIntensity = 0.8;
    eyes.material = em;
  }
  const extras = new THREE.Group();
  extras.name = "look";
  body.parent!.add(extras);
  const skinned = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.SkinnedMesh(geo, mat);
    m.bind(body.skeleton, body.bindMatrix);
    m.castShadow = true;
    m.frustumCulled = false;
    extras.add(m);
    return m;
  };

  const clips = clipsFor(kit, p, template);
  let look = resolveLook(a, outfit);

  const setLook = (app: Appearance, outfitId: string) => {
    look = resolveLook(app, outfitId);
    applyBuild(body.skeleton, sex, look.build);
    extras.clear(); // geometry and materials are shared caches: nothing to dispose here
    const garments = [look.top, look.bottom, "shoes"];
    body.geometry = bodyGeometry(p, garments);
    body.material = skinMaterial(p, look.skin);
    const accent = look.topPattern === "ankara" ? "#0f5132" : look.top === "shirt" && look.topPattern === "none" ? "#e8e2d4" : "#f5f1e8";
    const shoe = look.bottom === "sport_shorts" || look.bottom === "joggers" ? "#f2f2f2" : "#2b2b2b";
    skinned(
      outfitGeometry(p, [
        { id: look.top, color: look.topColor, accent, pattern: look.topPattern },
        { id: look.bottom, color: look.bottomColor, accent: "#f5f1e8", pattern: "none" },
        { id: "shoes", color: shoe, accent: "#ffffff", pattern: "none" },
      ]),
      fabric(p),
    );

    // Hair and brows.
    const authored: Record<string, string> = { lowcut: sex === "b" ? "Hair_BuzzedFemale" : "Hair_Buzzed", parted: "Hair_SimpleParted", long: "Hair_Long", bun: "Hair_Buns" };
    const src = authored[look.hair];
    if (src) {
      const g = fittedHair(kit, p, src);
      if (g) skinned(g, hairMaterial(kit, src, look.hairColor, true));
    } else if (look.hair !== "bald") {
      const g = grownHair(kit, p, look.hair);
      if (g) skinned(g, hairMaterial(kit, sex === "b" ? "Hair_BuzzedFemale" : "Hair_Buzzed", look.hairColor, false));
    }
    const brows = look.brows === "arched" ? "Eyebrows_Female" : "Eyebrows_Regular";
    const bg = fittedHair(kit, p, brows, { thicken: look.brows === "full" ? 1.35 : 1 });
    if (bg) skinned(bg, hairMaterial(kit, brows, look.hairColor, true));
    if (look.facialHair === "beard") {
      const g = fittedHair(kit, p, "Hair_Beard");
      if (g) skinned(g, hairMaterial(kit, "Hair_Beard", look.hairColor, true));
    }

    // Accessories.
    for (const id of look.accessories) {
      if (id === "glasses" || id === "sunglasses") {
        const { frame, lens } = glassesGeometry(p, id === "sunglasses");
        skinned(frame, plain(id === "sunglasses" ? "#141414" : "#2b2118", 0.35, 0.1));
        skinned(lens, id === "sunglasses" ? plain("#0b0d10", 0.08, 0.6, { transparent: true, opacity: 0.88 }) : plain("#dfe9ee", 0.05, 0, { transparent: true, opacity: 0.12, depthWrite: false }));
      } else if (id === "cap") {
        const cap = capGeometry(p);
        const col = look.topColor === "#f4f1ea" ? "#1f2937" : look.topColor;
        skinned(cap.crown, plain(col, 0.85, 0, { side: THREE.DoubleSide }));
        skinned(cap.brim, plain(col, 0.85, 0, { side: THREE.DoubleSide }));
      } else if (id === "earrings" || id === "hoops") {
        skinned(earringGeometry(p, id === "hoops"), plain("#d4af37", 0.3, 0.9));
      } else if (id === "chain") {
        skinned(chainGeometry(p), plain("#d4af37", 0.3, 0.9));
      } else if (id === "watch") {
        const w = watchGeometry(p);
        skinned(w.band, plain("#1c1c1c", 0.6, 0.1, { side: THREE.DoubleSide }));
        skinned(w.face, plain("#c9ccd1", 0.25, 0.8));
      }
    }
  };
  setLook(a, outfit);
  return {
    model,
    clips,
    get look() {
      return look;
    },
    setLook,
    dispose() {
      extras.clear();
      model.removeFromParent();
    },
  };
}
