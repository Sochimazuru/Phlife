// Human-proportioned player avatars. Base: Quaternius's CC0 humanoid mannequin (1.83 m, 53-joint rig, real
// idle/walk/jog/dance/sit/drive clips — scripts/assets/catalog.mjs "humans"). PHLife's own look is built on
// top at runtime:
//   • skin and clothing are painted per vertex from each vertex's dominant bone (head/hands = skin,
//     torso/upper arms = top, hips/legs = trousers, feet = shoes), so garments move with the body;
//   • original procedural hair (low cut, afro, braids, bun, twists), facial features and accessories are
//     parented to the head/neck bones so they follow the animation.
// Geometry with a given look is shared between avatars wearing the same look.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { OUTFITS, type Appearance } from "@phlife/shared";

type Region = "skin" | "top" | "bottom" | "shoes" | "joint";

/** Which clothing region a bone's vertices belong to. Bone names are GLTFLoader-sanitised (no dots). */
function regionFor(bone: string): Region {
  if (/head|neck/.test(bone)) return "skin";
  if (/hand|f_|thumb|forearm/.test(bone)) return "skin"; // short sleeves: forearms and hands are skin
  if (/foot|toe/.test(bone)) return "shoes";
  if (/thigh|shin|hips/.test(bone)) return "bottom";
  return "top";
}

interface Look {
  skin: THREE.Color;
  top: THREE.Color;
  bottom: THREE.Color;
  shoes: THREE.Color;
}

const lookOf = (a: Appearance, outfitId: string): Look => {
  const o = OUTFITS.find((x) => x.id === outfitId) ?? OUTFITS[0]!;
  return { skin: new THREE.Color(a.skin), top: new THREE.Color(o.top), bottom: new THREE.Color(o.bottom), shoes: new THREE.Color(outfitId === "etibo" ? "#5b3a22" : "#1f2937") };
};

const geoCache = new Map<string, THREE.BufferGeometry>();

/** A copy of the mesh geometry with vertex colours for this look (cached per look). */
function coloured(mesh: THREE.SkinnedMesh, key: string, look: Look): THREE.BufferGeometry {
  const k = `${mesh.name}|${key}`;
  const hit = geoCache.get(k);
  if (hit) return hit;
  const src = mesh.geometry;
  const g = src.clone();
  const idx = src.getAttribute("skinIndex") as THREE.BufferAttribute;
  const wt = src.getAttribute("skinWeight") as THREE.BufferAttribute;
  const n = src.getAttribute("position").count;
  const col = new Float32Array(n * 3);
  const names = mesh.skeleton.bones.map((b) => b.name);
  for (let i = 0; i < n; i++) {
    let best = 0;
    let bw = -1;
    for (let k2 = 0; k2 < 4; k2++) {
      const w = wt.getComponent(i, k2);
      if (w > bw) {
        bw = w;
        best = idx.getComponent(i, k2);
      }
    }
    const c = look[regionFor(names[best] ?? "") === "joint" ? "top" : (regionFor(names[best] ?? "") as Exclude<Region, "joint">)];
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  if (geoCache.size > 96) {
    const first = geoCache.keys().next().value as string;
    geoCache.get(first)?.dispose();
    geoCache.delete(first);
  }
  geoCache.set(k, g);
  return g;
}

/** Head frame in mesh (bind) space: centre and radius from the vertices the head bone drives, across all
 *  meshes of the body (the mannequin's joint-ball mesh alone would only give the neck ball). */
function headFrame(meshes: THREE.SkinnedMesh[], boneName: string): { centre: THREE.Vector3; r: number; ry: number } {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const mesh of meshes) {
    const bi = mesh.skeleton.bones.findIndex((b) => b.name === boneName);
    if (bi < 0) continue;
    const g = mesh.geometry;
    const pos = g.getAttribute("position");
    const idx = g.getAttribute("skinIndex");
    const wt = g.getAttribute("skinWeight");
    for (let i = 0; i < pos.count; i++)
      for (let k = 0; k < 4; k++)
        if (idx.getComponent(i, k) === bi && wt.getComponent(i, k) > 0.6) {
          box.expandByPoint(v.fromBufferAttribute(pos, i));
          break;
        }
  }
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // r: half the head's width/depth (faces and accessories are placed from it); ry: half its height. The
  // mannequin's head is taller than it is wide, so hair built on a sphere of radius r left the crown bare.
  return { centre, r: Math.max(size.x, size.z) / 2, ry: size.y / 2 };
}

const hairMatCache = new Map<string, THREE.MeshLambertMaterial>();
const mat = (color: string) => {
  let m = hairMatCache.get(color);
  if (!m) hairMatCache.set(color, (m = new THREE.MeshLambertMaterial({ color })));
  return m;
};

/**
 * Original hairstyles, built around a head centred at the origin (front = +z) that is r wide (half-width)
 * and ry tall (half-height). The base cap is an ellipsoid fitted to those extents, so the crown is always
 * covered whatever the head shape; only "bald" leaves the scalp showing, deliberately.
 */
function hairGeometry(style: string, r: number, ry = r): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const k = ry / r; // how much taller than wide the head is
  // A hair cap tilted back about x: the hairline sits high at the front (above the brows) and low at the
  // nape, like a real hairline. The tilt is applied to a unit sphere before scaling, so the cap stays on
  // the ellipsoid's surface.
  const cap = (scale = 1.06, lower = 0.55) =>
    new THREE.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * lower)
      .rotateX(-0.52)
      .scale(r * scale, ry * (scale - 0.01), r * scale)
      .translate(0, ry * 0.05, -r * 0.03);
  switch (style) {
    case "bald":
      return null;
    case "lowcut":
      parts.push(cap(1.07, 0.54));
      break;
    case "afro":
      // Big and round but set back and up, so it frames the face instead of covering it.
      parts.push(cap(1.05, 0.55), new THREE.SphereGeometry(r * 1.4, 18, 14).scale(1.02, 0.92 * Math.max(1, k * 0.85), 0.9).translate(0, ry * 0.62, -r * 0.46));
      break;
    case "bun":
      parts.push(cap(1.06, 0.58), new THREE.SphereGeometry(r * 0.48, 14, 10).translate(0, ry * 0.98, -r * 0.62));
      break;
    case "braids": {
      parts.push(cap(1.07, 0.6));
      // Cornrow ridges over the crown, from the hairline back to the nape, following the cap's surface.
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.17;
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= 10; j++) {
          const t = 0.85 - (j / 10) * 2.45; // +z (front, above the brows) → over the top → back
          const d = new THREE.Vector3(x, Math.cos(t), Math.sin(t)).normalize();
          pts.push(new THREE.Vector3(d.x * r * 1.08, d.y * ry * 1.07 + ry * 0.05, d.z * r * 1.08 - r * 0.03));
        }
        parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, r * 0.04, 4, false));
      }
      for (let n = 0; n < 9; n++) {
        const a = Math.PI * 0.55 + (n / 8) * Math.PI * 0.9; // around the back and sides
        const len = r * 2.1;
        parts.push(new THREE.CylinderGeometry(r * 0.07, r * 0.05, len, 6).translate(Math.cos(a) * r * 0.92, -len / 2 + ry * 0.2, -Math.abs(Math.sin(a)) * r * 0.88 + r * 0.05));
      }
      break;
    }
    case "twists": {
      parts.push(cap(1.05, 0.56));
      for (let i = 0; i < 22; i++) {
        const t = i / 22;
        const phi = Math.acos(1 - t * 0.9); // upper hemisphere
        const th = i * 2.4;
        const dir = new THREE.Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th) - 0.15).normalize();
        if (dir.z > 0.5 && dir.y < 0.75) continue; // nothing sticking out of the forehead
        const cone = new THREE.ConeGeometry(r * 0.12, r * 0.5, 6);
        cone.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
        cone.translate(dir.x * r * 1.1, dir.y * ry * 1.08 + ry * 0.04, dir.z * r * 1.1);
        parts.push(cone);
      }
      break;
    }
    case "locs": {
      // Full scalp cap, then thick locs falling from the crown around the sides and back (none over the face).
      parts.push(cap(1.08, 0.6));
      for (let n = 0; n < 16; n++) {
        const a = Math.PI * 0.42 + (n / 15) * Math.PI * 1.16; // from beside one temple, round the back, to the other
        const len = r * (2.4 + (n % 3) * 0.25);
        const x = Math.cos(a) * r * 0.98;
        const z = -Math.abs(Math.sin(a)) * r * 0.9 + r * 0.12;
        parts.push(new THREE.CylinderGeometry(r * 0.1, r * 0.08, len, 6).translate(x, -len / 2 + ry * 0.35, z));
      }
      break;
    }
    case "curls": {
      // Cap plus tight curls over the upper head (an ellipsoid shell), kept off the forehead and face.
      parts.push(cap(1.08, 0.58));
      for (let i = 0; i < 46; i++) {
        const t = (i + 0.5) / 46;
        const phi = Math.acos(1 - t * 1.15);
        const th = i * 2.39996;
        const dir = new THREE.Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
        if (dir.z > 0.45 && dir.y < 0.7) continue;
        parts.push(new THREE.IcosahedronGeometry(r * 0.17, 0).translate(dir.x * r * 1.12, dir.y * ry * 1.1 + ry * 0.05, dir.z * r * 1.12 - r * 0.04));
      }
      break;
    }
    default:
      parts.push(cap());
  }
  const merged = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
  return merged;
}

/** Eyes, brows and mouth — subtle, so faces read at street distance without a cartoon look. */
function faceGeometry(style: string, r: number): { dark: THREE.BufferGeometry; white: THREE.BufferGeometry } {
  const eyeR = style === "bright" ? r * 0.12 : r * 0.1;
  const front = r * 0.93;
  const dark: THREE.BufferGeometry[] = [];
  const white: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    white.push(new THREE.SphereGeometry(eyeR, 10, 8).scale(1, 0.72, 0.5).translate(s * r * 0.36, r * 0.12, front));
    dark.push(new THREE.SphereGeometry(eyeR * 0.55, 8, 6).translate(s * r * 0.36, r * 0.12, front + eyeR * 0.3));
    const browW = style === "bold" ? 0.07 : 0.045;
    dark.push(new THREE.BoxGeometry(r * 0.32, r * browW, r * 0.06).rotateZ(s * (style === "bright" ? -0.12 : 0.05)).translate(s * r * 0.36, r * 0.36, front - r * 0.02));
  }
  dark.push(new THREE.BoxGeometry(r * 0.34, r * 0.05, r * 0.05).translate(0, -r * 0.42, front - r * 0.08)); // mouth
  const m = (l: THREE.BufferGeometry[]) => mergeGeometries(l.map((p) => (p.index ? p.toNonIndexed() : p)))!;
  return { dark: m(dark), white: m(white) };
}

export interface HumanBody {
  model: THREE.Object3D;
  clips: Map<string, THREE.AnimationClip>;
  setLook(a: Appearance, outfit: string): void;
  dispose(): void;
}

/** Clip names in the kit for each game action. */
export const HUMAN_CLIPS: Record<string, string> = {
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

/** Build a human body for a look. Returns null if the human kit isn't loaded. */
export function buildHumanBody(template: { object: THREE.Object3D; animations: THREE.AnimationClip[] }, a: Appearance, outfit: string): HumanBody {
  const model = cloneSkinned(template.object);
  model.updateMatrixWorld(true);
  const skinMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) {
      m.material = skinMat;
      m.castShadow = true;
      m.frustumCulled = false; // skinned bounds don't follow the animation
      meshes.push(m);
    }
  });
  // Head attachments.
  const main = meshes.reduce((a2, b) => (b.geometry.getAttribute("position").count > a2.geometry.getAttribute("position").count ? b : a2), meshes[0]!);
  const bones = main.skeleton.bones;
  const headI = bones.findIndex((b) => /head/.test(b.name));
  const neckI = bones.findIndex((b) => /neck/.test(b.name));
  const head = bones[headI]!;
  const { centre, r, ry } = headFrame(meshes, head.name);
  const toHead = main.skeleton.boneInverses[headI]!.clone(); // mesh (bind) space → head-bone space
  // Attachments are authored with front = +z, which is also the mannequin's front in mesh (bind) space — the
  // glTF convention, measured from the skeleton (foot → toe points +z). No turn-around needed.
  const flip = new THREE.Matrix4();
  const attach = new THREE.Group();
  attach.applyMatrix4(toHead.clone().multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z)).multiply(flip));
  head.add(attach);
  const neckAttach = new THREE.Group();
  if (neckI >= 0) {
    neckAttach.applyMatrix4(main.skeleton.boneInverses[neckI]!.clone().multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y - r * 1.55, centre.z)).multiply(flip));
    bones[neckI]!.add(neckAttach);
  }

  const clips = new Map<string, THREE.AnimationClip>();
  for (const [k, name] of Object.entries(HUMAN_CLIPS)) {
    const c = template.animations.find((x) => x.name === name);
    if (c) clips.set(k, c);
  }

  const owned: THREE.BufferGeometry[] = [];
  const setLook = (look: Appearance, outfitId: string) => {
    const key = `${look.skin}|${outfitId}`;
    const l = lookOf(look, outfitId);
    for (const m of meshes) m.geometry = coloured(m, key, l);
    for (const g of owned) g.dispose();
    owned.length = 0;
    attach.clear();
    neckAttach.clear();
    const hair = hairGeometry(look.hair, r, ry);
    if (hair) {
      owned.push(hair);
      const h = new THREE.Mesh(hair, mat(look.hairColor));
      h.castShadow = true;
      attach.add(h);
    }
    const face = faceGeometry(look.face ?? "calm", r);
    owned.push(face.dark, face.white);
    attach.add(new THREE.Mesh(face.dark, mat("#1c1410")), new THREE.Mesh(face.white, mat("#f5f1e8")));
    const acc = look.accessory ?? "none";
    if (acc === "glasses") {
      const parts: THREE.BufferGeometry[] = [-1, 1].map((s) => new THREE.TorusGeometry(r * 0.17, r * 0.025, 6, 16).translate(s * r * 0.36, r * 0.12, r * 1.02));
      parts.push(new THREE.BoxGeometry(r * 0.24, r * 0.03, r * 0.03).translate(0, r * 0.14, r * 1.02));
      const g = mergeGeometries(parts.map((p) => p.toNonIndexed()))!;
      owned.push(g);
      attach.add(new THREE.Mesh(g, mat("#111827")));
    } else if (acc === "cap") {
      // Fitted to the head's real height too, so the crown never pokes through the cap.
      const crown = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5).scale(r * 1.1, ry * 1.06, r * 1.1).translate(0, Math.max(r * 0.12, ry * 0.1), -r * 0.02);
      const brim = new THREE.CylinderGeometry(r * 0.75, r * 0.75, r * 0.06, 16, 1, false, -Math.PI / 2, Math.PI).translate(0, Math.max(r * 0.18, ry * 0.15), r * 0.85);
      const g = mergeGeometries([crown.toNonIndexed(), brim.toNonIndexed()])!;
      owned.push(g);
      const o = OUTFITS.find((x) => x.id === outfitId) ?? OUTFITS[0]!;
      attach.add(new THREE.Mesh(g, mat(o.bottom)));
    } else if (acc === "earrings") {
      const g = mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(r * 0.08, 8, 6).translate(s * r * 0.98, -r * 0.25, 0).toNonIndexed()))!;
      owned.push(g);
      attach.add(new THREE.Mesh(g, mat("#d4af37")));
    } else if (acc === "chain" && neckI >= 0) {
      const g = new THREE.TorusGeometry(r * 0.95, r * 0.05, 6, 24).rotateX(Math.PI / 2 - 0.35);
      owned.push(g);
      neckAttach.add(new THREE.Mesh(g, mat("#d4af37")));
    }
  };
  setLook(a, outfit);
  return {
    model,
    clips,
    setLook,
    dispose() {
      for (const g of owned) g.dispose();
      skinMat.dispose();
      model.removeFromParent();
    },
  };
}
