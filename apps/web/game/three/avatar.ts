// Classic avatars: Kenney "Mini Characters" (CC0, rigged, animated) cloned per player, with the player's
// chosen skin tone, hair colour and outfit painted into a per-look copy of the swatch atlas. Kept as the
// low-cost fallback (?avatars=classic, or if the human kit fails to load). See humanAvatar.ts for the
// default human-proportioned avatar.
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { OUTFITS, type Appearance } from "@phlife/shared";
import type { AssetLibrary } from "./assets";
import { buildHumanBody, type HumanBody } from "./humanAvatar";
import { canvasTexture, recolorCells, type Cell } from "./palette";

/** Which atlas cells play which role on each model (found by inspecting each model's UV usage). */
interface Roles {
  skin: Cell[];
  hair: Cell[];
  top: Cell[];
  bottom: Cell[];
}

export const CHARACTER_ROLES: Record<string, Roles> = {
  "chr.character-male-a": { skin: ["12,3", "13,3"], hair: ["1,3"], top: ["3,2", "2,2"], bottom: ["11,2", "10,2"] },
  "chr.character-male-b": { skin: ["14,3", "15,3"], hair: ["11,3", "10,3"], top: ["9,2", "8,2"], bottom: ["11,2", "10,2"] },
  "chr.character-male-c": { skin: ["15,3", "14,3"], hair: ["11,3"], top: ["11,2"], bottom: ["1,3"] },
  "chr.character-male-d": { skin: ["14,3", "15,3"], hair: ["11,3", "10,3"], top: ["1,3", "0,3"], bottom: [] },
  "chr.character-male-e": { skin: ["14,3", "15,3"], hair: ["13,3", "12,3"], top: ["9,3", "8,3"], bottom: ["5,2", "4,2"] },
  "chr.character-male-f": { skin: ["10,3", "11,3"], hair: ["1,3", "0,3"], top: ["3,2", "2,2"], bottom: ["15,3", "14,3"] },
  "chr.character-female-a": { skin: ["12,3", "13,3"], hair: ["1,3", "0,3"], top: ["15,2", "14,2"], bottom: ["11,2", "10,2"] },
  "chr.character-female-b": { skin: ["14,3", "15,3"], hair: ["11,3", "10,3"], top: ["5,2", "4,2"], bottom: ["15,2", "14,2"] },
  "chr.character-female-c": { skin: ["10,3", "11,3"], hair: ["3,3", "2,3"], top: ["11,2", "10,2"], bottom: ["9,2", "8,2"] },
  "chr.character-female-d": { skin: ["14,3", "15,3"], hair: ["11,3", "10,3"], top: ["3,3", "2,3"], bottom: ["1,3", "0,3"] },
  "chr.character-female-e": { skin: ["14,3", "15,3"], hair: ["1,3", "0,3"], top: ["9,3", "8,3"], bottom: ["11,2", "10,2"] },
  "chr.character-female-f": { skin: ["14,3", "15,3"], hair: ["13,3", "12,3"], top: ["5,2", "4,2"], bottom: ["11,2", "10,2"] },
};

/** Hair style → base model (the closest hairstyle in the pack; uniforms are avoided). */
const MODEL_BY_LOOK: Record<string, Record<string, string>> = {
  a: { lowcut: "chr.character-male-a", afro: "chr.character-male-f", braids: "chr.character-male-d", bun: "chr.character-male-e", bald: "chr.character-male-b", twists: "chr.character-male-f" },
  b: { lowcut: "chr.character-female-e", afro: "chr.character-female-d", braids: "chr.character-female-a", bun: "chr.character-female-b", bald: "chr.character-female-e", twists: "chr.character-female-f" },
};

export function modelFor(a: Appearance): string {
  return MODEL_BY_LOOK[a.body]?.[a.hair] ?? (a.body === "b" ? "chr.character-female-a" : "chr.character-male-a");
}

const textureCache = new Map<string, THREE.Texture>();

function lookTexture(lib: AssetLibrary, modelId: string, a: Appearance, outfitId: string): THREE.Texture | null {
  const key = `${modelId}|${a.skin}|${a.hairColor}|${outfitId}`;
  const hit = textureCache.get(key);
  if (hit) return hit;
  const canvas = lib.kitCanvas("characters");
  if (!canvas) return null;
  const roles = CHARACTER_ROLES[modelId];
  const outfit = OUTFITS.find((o) => o.id === outfitId) ?? OUTFITS[0]!;
  if (roles) {
    const map: Partial<Record<Cell, string>> = {};
    for (const c of roles.top) map[c] = outfit.top;
    for (const c of roles.bottom) map[c] = outfit.bottom;
    for (const c of roles.hair) map[c] = a.hairColor;
    for (const c of roles.skin) map[c] = a.skin; // skin last: wins if a cell is shared
    recolorCells(canvas, map);
  }
  const t = canvasTexture(canvas);
  textureCache.set(key, t);
  return t;
}

/** Stylised readability boost: avatars read at city-camera distance (~2.4 m tall). */
const SCALE_UP = 1.3;

export class ClassicAvatar {
  readonly root = new THREE.Group();
  private model: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private materials: THREE.MeshLambertMaterial[] = [];
  private lastPos = new THREE.Vector3();
  private speed = 0;
  private heading = 0;
  modelId: string;

  constructor(
    private readonly lib: AssetLibrary,
    appearance: Appearance,
    outfit: string,
    /** Debug: force a base model and/or skip recolouring. */
    debug?: { modelId?: string; raw?: boolean },
  ) {
    this.modelId = debug?.modelId ?? modelFor(appearance);
    const tpl = lib.characters.get(this.modelId) ?? [...lib.characters.values()][0]!;
    this.model = cloneSkinned(tpl.object);
    this.model.position.set(0, 0, 0);
    this.model.scale.multiplyScalar(SCALE_UP);
    // Bones of every model but the first got unique suffixes from the loader; clips target plain names.
    this.model.traverse((o) => {
      o.name = o.name.replace(/_\d+$/, "");
      const mesh = o as THREE.SkinnedMesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.frustumCulled = false; // skinned bounds don't follow the animation
        const map = debug?.raw ? canvasTexture(lib.kitCanvas("characters")!) : lookTexture(lib, this.modelId, appearance, outfit);
        const mat = new THREE.MeshLambertMaterial({ map });
        this.materials.push(mat);
        mesh.material = mat;
      }
    });
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    for (const clip of lib.animations) this.actions.set(clip.name, this.mixer.clipAction(clip));
    this.play("idle", 0);
  }

  setLook(appearance: Appearance, outfit: string) {
    const id = modelFor(appearance);
    if (id !== this.modelId) return false; // caller rebuilds the avatar
    const tex = lookTexture(this.lib, id, appearance, outfit);
    for (const m of this.materials) {
      m.map = tex;
      m.needsUpdate = true;
    }
    return true;
  }

  private play(name: string, fade = 0.2) {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) next.crossFadeFrom(this.current, fade, false);
    this.current = next;
  }

  /** Emote helper (e.g. interacting at a venue). */
  emote(name: "emote-yes" | "interact-right" | "pick-up") {
    const a = this.actions.get(name);
    if (!a) return;
    a.reset().setLoop(THREE.LoopOnce, 1).play();
    a.clampWhenFinished = false;
  }

  setPosition(x: number, z: number, y = 0) {
    this.root.position.set(x, y, z);
  }

  private pose: string | null = null;
  /** Hold a looping pose (e.g. "sit") instead of choosing idle/walk from speed. */
  setPose(name: string | null) {
    this.pose = name;
    if (name) this.play(name, 0);
  }

  setHeading(rad: number) {
    this.heading = rad;
    this.model.rotation.y = rad;
  }

  setShadow(on: boolean) {
    this.model.traverse((o) => ((o as THREE.Mesh).castShadow = on));
  }

  /** Call once per frame after moving root; picks the animation from actual speed. */
  update(dt: number) {
    if (this.pose) {
      this.mixer.update(dt);
      return;
    }
    const p = this.root.position;
    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
    const inst = dt > 0 ? moved / dt : 0;
    this.speed += (inst - this.speed) * (1 - Math.exp(-dt * 12));
    if (moved > 0.002) {
      const target = Math.atan2(p.x - this.lastPos.x, p.z - this.lastPos.z);
      let d = target - this.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.heading += d * (1 - Math.exp(-dt * 14));
      this.model.rotation.y = this.heading;
    }
    this.lastPos.copy(p);
    if (this.speed > 0.6) {
      const run = this.speed > 3;
      this.play(run ? "sprint" : "walk");
      if (this.current) this.current.timeScale = THREE.MathUtils.clamp(this.speed / (run ? 4.6 : 2.2), 0.6, 1.6);
    } else {
      this.play("idle");
      if (this.current) this.current.timeScale = 1;
    }
    this.mixer.update(dt);
  }

  get facing() {
    return this.heading;
  }

  get moving() {
    return this.speed > 0.6;
  }

  dispose() {
    this.mixer.stopAllAction();
    for (const m of this.materials) m.dispose();
    this.root.removeFromParent();
  }
}

const forceClassic = typeof location !== "undefined" && new URLSearchParams(location.search).get("avatars") === "classic";
/** Slight readability boost at city-camera distance (1.83 m mannequin → ~1.9 m). */
const HUMAN_SCALE = 1.04;

/**
 * Player and pedestrian avatar. Default: the human-proportioned body (humanAvatar.ts). Falls back to the
 * classic Kenney figure when the human kit isn't loaded, or with ?avatars=classic (lower cost).
 */
export class Avatar {
  readonly root: THREE.Group;
  private classic: ClassicAvatar | null = null;
  private body: HumanBody | null = null;
  private inner: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private lastPos = new THREE.Vector3();
  private speed = 0;
  private gait: "walk" | "jog" | "sprint" = "walk";
  private heading = 0;
  private pose: string | null = null;
  modelId: string;

  constructor(lib: AssetLibrary, appearance: Appearance, outfit: string, debug?: { modelId?: string; raw?: boolean }) {
    if (!lib.human || forceClassic || debug) {
      this.classic = new ClassicAvatar(lib, appearance, outfit, debug);
      this.root = this.classic.root;
      this.modelId = this.classic.modelId;
      return;
    }
    this.root = new THREE.Group();
    this.modelId = "hum.base";
    this.body = buildHumanBody(lib.human, appearance, outfit);
    this.inner = new THREE.Group();
    // The mannequin faces +z (glTF convention; foot → toe points +z), which is also the game's heading-0 front,
    // so no extra rotation: a π turn here made everyone run backwards.
    this.inner.add(this.body.model);
    this.applyBuild(appearance);
    this.root.add(this.inner);
    this.mixer = new THREE.AnimationMixer(this.body.model);
    for (const [k, clip] of this.body.clips) this.actions.set(k, this.mixer.clipAction(clip));
    this.play("idle", 0);
  }

  setLook(appearance: Appearance, outfit: string): boolean {
    if (this.classic) return this.classic.setLook(appearance, outfit);
    this.body!.setLook(appearance, outfit);
    this.applyBuild(appearance);
    return true;
  }

  /** The base mannequin is athletic; slim it to everyday proportions. Build "b" is slimmer and shorter. */
  private applyBuild(a: Appearance) {
    const b = a.body === "b";
    // Mild, near-uniform slimming: strong x/z squash also narrowed the head and made it look pinched.
    this.inner!.scale.set(HUMAN_SCALE * (b ? 0.88 : 0.94), HUMAN_SCALE * (b ? 0.96 : 1), HUMAN_SCALE * (b ? 0.9 : 0.95));
  }

  private play(name: string, fade = 0.2) {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.current) next.crossFadeFrom(this.current, fade, false);
    this.current = next;
  }

  emote(name: "emote-yes" | "interact-right" | "pick-up") {
    if (this.classic) return this.classic.emote(name);
    const a = this.actions.get(name);
    if (!a) return;
    a.reset().setLoop(THREE.LoopOnce, 1).play();
    a.clampWhenFinished = false;
  }

  setPosition(x: number, z: number, y = 0) {
    this.root.position.set(x, y, z);
  }

  /** Hold a looping pose ("sit", "dance", "drive") instead of choosing idle/walk from speed. */
  setPose(name: string | null) {
    if (this.classic) return this.classic.setPose(name);
    this.pose = name;
    if (name) this.play(name, 0.25);
  }

  setHeading(rad: number) {
    if (this.classic) return this.classic.setHeading(rad);
    this.heading = rad;
    this.inner!.rotation.y = rad;
  }

  setShadow(on: boolean) {
    if (this.classic) return this.classic.setShadow(on);
    this.root.traverse((o) => ((o as THREE.Mesh).castShadow = on));
  }

  /** Call once per frame after moving root; picks idle/walk/jog/sprint from the actual speed (m/s). */
  update(dt: number) {
    if (this.classic) return this.classic.update(dt);
    const mixer = this.mixer!;
    if (this.pose) {
      mixer.update(dt);
      return;
    }
    const p = this.root.position;
    const moved = Math.hypot(p.x - this.lastPos.x, p.z - this.lastPos.z);
    const inst = dt > 0 ? moved / dt : 0;
    this.speed += (inst - this.speed) * (1 - Math.exp(-dt * 12));
    if (moved > 0.002) {
      const target = Math.atan2(p.x - this.lastPos.x, p.z - this.lastPos.z);
      let d = target - this.heading;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.heading += d * (1 - Math.exp(-dt * 14));
      this.inner!.rotation.y = this.heading;
    }
    this.lastPos.copy(p);
    // Natural clip speeds: walk ≈ 1.4 m/s, jog ≈ 3.4 m/s, sprint ≈ 6 m/s. The gait changes with hysteresis
    // so frame-time jitter in the measured speed (a player's own pace is ~4.6 m/s) never flickers between
    // jog and sprint.
    const s = this.speed;
    if (s > 0.4) {
      const g = this.gait;
      this.gait = g === "sprint" ? (s < 4.9 ? "jog" : "sprint") : s > 5.6 ? "sprint" : g === "jog" ? (s < 2.0 ? "walk" : "jog") : s > 2.4 ? "jog" : "walk";
      const natural = this.gait === "walk" ? 1.4 : this.gait === "jog" ? 3.4 : 6;
      this.play(this.gait);
      if (this.current) this.current.timeScale = THREE.MathUtils.clamp(s / natural, 0.6, 1.5);
    } else {
      this.play("idle");
      if (this.current) this.current.timeScale = 1;
    }
    mixer.update(dt);
  }

  get moving() {
    return this.classic ? this.classic.moving : this.speed > 0.4;
  }

  /** Facing angle (radians, atan2(dx, dz)). */
  get facing() {
    return this.classic ? this.classic.facing : this.heading;
  }

  dispose() {
    if (this.classic) return this.classic.dispose();
    this.mixer?.stopAllAction();
    this.body?.dispose();
    this.root.removeFromParent();
  }
}
