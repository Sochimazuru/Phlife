// Loads the runtime kits (one GLB each, built by scripts/assets/build.mjs) and turns every model into
// render-ready parts: float geometry recentred on its footprint (origin = footprint centre at ground
// level, front facing +z), grouped by material so the world can instance it.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PeopleKit } from "./people";
import { KIT_CELLS, ROOFS, TRIMS, WALLS, canvasTexture, imageToCanvas, recolorCells, windowGlowTexture, type Cell } from "./palette";

/** "characters" is the Kenney fallback avatar kit; people-* are the human bodies, hair and animations. */
export const KIT_FILES = ["commercial", "suburban", "industrial", "street", "vehicles", "nature", "furniture", "characters", "people-male", "people-female", "people-hair"] as const;
export const PEOPLE_KITS = ["people-male", "people-female", "people-hair"] as const;
export type KitName = (typeof KIT_FILES)[number];
export const PALETTE_VARIANTS = 8;

export interface ModelPart {
  geometry: THREE.BufferGeometry;
  /** Kit-texture parts use the kit's (possibly recoloured) material; others carry their own. */
  material: THREE.Material | null;
}

export interface StaticModel {
  id: string;
  kit: KitName;
  parts: ModelPart[];
  size: THREE.Vector3;
}

export interface CharacterTemplate {
  id: string;
  object: THREE.Object3D;
}

/** Copy quantised / interleaved attributes into plain float arrays so transforms can be baked in. */
function toFloatGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const a = src.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) arr[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>));
  return g;
}

/** Nature-kit colours re-tuned from Kenney's teal stylisation to Niger Delta greens and timber. */
const NATURE_COLORS: Record<string, string> = {
  leafsGreen: "#4f9a3a",
  leafsDark: "#2f6f37",
  grass: "#6aa340",
  woodBark: "#7a5434",
  woodBarkDark: "#5a3d27",
  wood: "#9a6a42",
  woodInner: "#d8b98a",
  corn: "#d4ad4a",
  leafsFall: "#b98a35",
  _defaultMat: "#a49e92",
};

const sharedLambert = new Map<string, THREE.MeshLambertMaterial>();
const lambertFrom = (m: THREE.Material): THREE.MeshLambertMaterial => {
  const std = m as THREE.MeshStandardMaterial;
  const key = `${std.name}|${std.color?.getHexString()}`;
  let out = sharedLambert.get(key);
  if (!out) {
    const color = NATURE_COLORS[std.name] ? new THREE.Color(NATURE_COLORS[std.name]) : (std.color?.clone() ?? new THREE.Color("#ffffff"));
    out = new THREE.MeshLambertMaterial({ color, name: std.name });
    sharedLambert.set(key, out);
  }
  return out;
};

export class AssetLibrary {
  readonly models = new Map<string, StaticModel>();
  readonly characters = new Map<string, CharacterTemplate>();
  animations: THREE.AnimationClip[] = [];
  /** Human bodies, hair and clips (Quaternius CC0 base characters), once all three people kits are loaded. */
  people: PeopleKit | null = null;
  private peopleParts: Partial<{ male: THREE.Object3D; female: THREE.Object3D; hair: Map<string, THREE.Mesh>; clips: THREE.AnimationClip[] }> = {};
  private kitImages = new Map<KitName, HTMLCanvasElement>();
  private kitMaterials = new Map<string, THREE.MeshLambertMaterial>();

  static async load(onProgress?: (fraction: number) => void, kits: readonly KitName[] = KIT_FILES): Promise<AssetLibrary> {
    const lib = new AssetLibrary();
    const loader = new GLTFLoader();
    let done = 0;
    await Promise.all(
      kits.map(async (kit) => {
        const gltf = await loader.loadAsync(`/assets/models/${kit}.glb?v=${process.env.NEXT_PUBLIC_ASSET_VERSION ?? "dev"}`);
        lib.ingest(kit, gltf.scene, gltf.animations);
        onProgress?.(++done / kits.length);
      }),
    );
    return lib;
  }

  private ingest(kit: KitName, scene: THREE.Object3D, animations: THREE.AnimationClip[]) {
    scene.updateMatrixWorld(true);
    if (kit === "people-male" || kit === "people-female" || kit === "people-hair") {
      const parts = this.peopleParts;
      if (kit === "people-hair") {
        const hair = new Map<string, THREE.Mesh>();
        // Nodes are named "hair.<Name>"; GLTFLoader drops the "." when it sanitises node names.
        const hairName = (n: string) => /^hair\.?((?:Hair|Eyebrows)_\w+)$/.exec(n)?.[1];
        scene.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          const k = hairName(o.name) ?? hairName(o.parent?.name ?? "");
          if (k) hair.set(k, o as THREE.Mesh);
        });
        parts.hair = hair;
      } else {
        const node = scene.getObjectByName(kit === "people-male" ? "pplmale" : "pplfemale") ?? scene.getObjectByName(kit === "people-male" ? "ppl.male" : "ppl.female") ?? scene;
        if (kit === "people-male") {
          parts.male = node;
          parts.clips = animations;
        } else parts.female = node;
      }
      if (parts.male && parts.female && parts.hair && parts.clips) this.people = { male: parts.male, female: parts.female, hair: parts.hair, clips: parts.clips };
      return;
    }
    if (kit === "characters") {
      this.animations = animations;
      scene.traverse((o) => {
        const tex = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined)?.map;
        if (tex?.image && !this.kitImages.has(kit)) this.kitImages.set(kit, imageToCanvas(tex.image as HTMLImageElement));
      });
      for (const node of [...scene.children]) this.characters.set(nodeId(node), { id: nodeId(node), object: node });
      return;
    }
    for (const node of scene.children) {
      const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
      node.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const g = toFloatGeometry(mesh.geometry);
        g.applyMatrix4(mesh.matrixWorld);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const mat = mats[0]!;
        const tex = (mat as THREE.MeshStandardMaterial).map;
        if (tex?.image && !this.kitImages.has(kit)) this.kitImages.set(kit, imageToCanvas(tex.image as HTMLImageElement));
        const list = byMaterial.get(mat) ?? [];
        list.push(g);
        byMaterial.set(mat, list);
      });
      const parts: ModelPart[] = [];
      const box = new THREE.Box3();
      for (const [mat, geoms] of byMaterial) {
        const merged = geoms.length === 1 ? geoms[0]! : mergeGeometries(geoms.map(stripTo(geoms)), false)!;
        merged.computeBoundingBox();
        box.union(merged.boundingBox!);
        const usesKitTexture = !!(mat as THREE.MeshStandardMaterial).map;
        parts.push({ geometry: merged, material: usesKitTexture ? null : lambertFrom(mat) });
      }
      // Recentre on the footprint centre, base at y = 0.
      const centre = box.getCenter(new THREE.Vector3());
      for (const p of parts) {
        p.geometry.translate(-centre.x, -box.min.y, -centre.z);
        p.geometry.computeBoundingSphere();
        p.geometry.computeBoundingBox();
      }
      this.models.set(nodeId(node), { id: nodeId(node), kit, parts, size: box.getSize(new THREE.Vector3()) });
    }
  }

  model(id: string): StaticModel {
    const m = this.models.get(id);
    if (!m) throw new Error(`Model not loaded: ${id}`);
    return m;
  }

  /** The kit's swatch atlas as a canvas (a fresh copy, safe to recolour). */
  kitCanvas(kit: KitName): HTMLCanvasElement | null {
    const src = this.kitImages.get(kit);
    return src ? imageToCanvas(src) : null;
  }

  /** Shared material for a kit + palette variant: recoloured walls/roofs and night-time window glow. */
  kitMaterial(kit: KitName, variant = 0): THREE.MeshLambertMaterial {
    const cells = KIT_CELLS[kit];
    const key = cells ? `${kit}:${variant % PALETTE_VARIANTS}` : kit;
    let m = this.kitMaterials.get(key);
    if (m) return m;
    const canvas = this.kitCanvas(kit);
    if (canvas && cells) {
      const v = variant % PALETTE_VARIANTS;
      const recolor: Partial<Record<Cell, string>> = {};
      for (const c of cells.walls) recolor[c] = WALLS[v];
      for (const c of cells.trim ?? []) recolor[c] = TRIMS[v];
      for (const c of cells.roof ?? []) recolor[c] = ROOFS[(v * 3 + 1) % ROOFS.length];
      recolorCells(canvas, recolor);
    }
    m = new THREE.MeshLambertMaterial({ map: canvas ? canvasTexture(canvas) : null });
    if (cells && canvas) {
      m.emissiveMap = windowGlowTexture(canvas.width, cells.windows);
      m.emissive = new THREE.Color("#ffffff");
      m.emissiveIntensity = 0;
    }
    m.name = key;
    this.kitMaterials.set(key, m);
    return m;
  }

  /** All kit materials (for the day/night window glow). */
  glowMaterials(): THREE.MeshLambertMaterial[] {
    return [...this.kitMaterials.values()].filter((m) => m.emissiveMap);
  }
}

/** GLTFLoader sanitises node names ("com.building-a" → "combuilding-a"); the original is kept in userData. */
const nodeId = (o: THREE.Object3D): string => (o.userData.name as string | undefined) ?? o.name;

/** mergeGeometries needs identical attribute sets; keep only those every geometry has. */
function stripTo(geoms: THREE.BufferGeometry[]) {
  const common = ["position", "normal", "uv"].filter((n) => geoms.every((g) => g.getAttribute(n)));
  return (g: THREE.BufferGeometry) => {
    for (const name of Object.keys(g.attributes)) if (!common.includes(name)) g.deleteAttribute(name);
    return g;
  };
}
