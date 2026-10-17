// Ground: one painted texture for the whole district (2–3 px per metre by graphics tier) on a land mesh that leaves the
// water open. Natural surfaces blend softly; paving stays crisp; buildings, walls and trees darken the
// ground around them (baked contact occlusion); grass verges next to roads are worn to red laterite.
import * as THREE from "three";
import { COAST, FACING_DEG, MAP_H, MAP_W, S, SCATTER, SURFACE, WORLD, footprint, rng, type Rect } from "@phlife/shared";
import { freeSourceAfterUpload, releaseCanvas } from "./palette";
import { groundDetailTexture, paverTexture } from "./textures";

// Texture pixels per metre, by graphics tier. The map is 760 × 760 m, so 4 px/m was a 3040² canvas plus a
// texture of the same size with mipmaps (≈90 MB together); the tiled detail texture supplies close-up grain.
export const GROUND_PPM = { high: 3, medium: 2.5, low: 2 } as const;

/** Cells whose base is water (bridges and jetties sit above these). */
export function waterBaseMask(): Uint8Array {
  const m = new Uint8Array(MAP_W * MAP_H);
  const fill = (r: Rect, v: number) => {
    for (let z = Math.max(0, Math.round(r.z)); z < Math.min(MAP_H, Math.round(r.z + r.d)); z++)
      for (let x = Math.max(0, Math.round(r.x)); x < Math.min(MAP_W, Math.round(r.x + r.w)); x++) m[z * MAP_W + x] = v;
  };
  for (const z of WORLD.zones) if (z.kind === "water") fill(z.rect, 1);
  for (const z of WORLD.zones) if (z.kind !== "water" && z.kind !== "plank") fill(z.rect, 0);
  return m;
}

const NATURAL: Partial<Record<number, string>> = {
  [S.Grass]: "#7aa84b",
  [S.Soil]: "#a95f37",
  [S.Sand]: "#dcc795",
  [S.Water]: "#6b6247",
  [S.Asphalt]: "#55534d",
  [S.Sidewalk]: "#8f8a7f",
  [S.Plank]: "#6b6247",
};

function paintGround(PPM: number): HTMLCanvasElement {
  const W = Math.round(MAP_W * PPM);
  const H = Math.round(MAP_H * PPM);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const rand = rng(404);

  // 1) Natural layer at 1 px/m, upscaled with smoothing → soft transitions.
  const low = document.createElement("canvas");
  low.width = MAP_W;
  low.height = MAP_H;
  const lctx = low.getContext("2d")!;
  // Written as pixels in one pass: one fillRect per cell was ~580k canvas calls queued on the GPU.
  const img = lctx.createImageData(MAP_W, MAP_H);
  const rgb = new Map<number, [number, number, number]>();
  for (let i = 0; i < MAP_W * MAP_H; i++) {
    const s = SURFACE[i]!;
    let c = rgb.get(s);
    if (!c) {
      const hex = NATURAL[s] ?? NATURAL[S.Grass]!;
      c = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
      rgb.set(s, c);
    }
    img.data.set(c, i * 4);
    img.data[i * 4 + 3] = 255;
  }
  lctx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.filter = `blur(${PPM * 1.5}px)`;
  ctx.drawImage(low, 0, 0, W, H);
  ctx.filter = "none";
  releaseCanvas(low);

  // 2) Large-scale variation: lush and dry grass, bare laterite.
  const blot = (x: number, y: number, r: number, color: string) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const isNatural = (x: number, z: number) => {
    const s = SURFACE[Math.floor(z) * MAP_W + Math.floor(x)];
    return s === S.Grass || s === S.Soil;
  };
  for (let i = 0; i < 1400; i++) {
    const x = rand() * MAP_W;
    const z = rand() * MAP_H;
    if (!isNatural(x, z)) continue;
    const k = rand();
    const color = k < 0.35 ? "rgba(104,160,66,0.35)" : k < 0.6 ? "rgba(168,164,92,0.28)" : k < 0.8 ? "rgba(84,128,52,0.3)" : "rgba(170,100,58,0.28)";
    blot(x * PPM, z * PPM, (2 + rand() * 7) * PPM, color);
  }
  // Worn verges: laterite showing where grass meets sidewalks, roads and paving.
  for (let z = 1; z < MAP_H - 1; z++)
    for (let x = 1; x < MAP_W - 1; x++) {
      if (SURFACE[z * MAP_W + x] !== S.Grass) continue;
      const near = [SURFACE[z * MAP_W + x + 1], SURFACE[z * MAP_W + x - 1], SURFACE[(z + 1) * MAP_W + x], SURFACE[(z - 1) * MAP_W + x]].some(
        (s) => s === S.Sidewalk || s === S.Asphalt || s === S.Paved || s === S.Promenade,
      );
      if (near && rand() < 0.55) blot((x + 0.5) * PPM, (z + 0.5) * PPM, (0.8 + rand() * 1.6) * PPM, "rgba(156,88,52,0.5)");
    }
  // Fine speckle (grass blades, grit): the same density per square metre at every resolution.
  const specks = Math.round(160000 * ((PPM * PPM) / 16));
  for (let i = 0; i < specks; i++) {
    const x = rand() * W;
    const y = rand() * H;
    ctx.fillStyle = rand() < 0.5 ? "rgba(40,70,25,0.16)" : "rgba(220,214,150,0.14)";
    ctx.fillRect(x, y, 1.5, 1.5);
  }

  // 3) Hard surfaces, crisp.
  const pattern = (base: string, seed: number, scaleM: number) => {
    const t = paverTexture(base, seed).image as HTMLCanvasElement;
    const p = ctx.createPattern(t, "repeat")!;
    p.setTransform(new DOMMatrix().scale((scaleM * PPM) / t.width));
    return p;
  };
  const fills: Partial<Record<number, CanvasPattern | string>> = {
    [S.Paved]: pattern("#c2baab", 3, 2.4),
    [S.Compound]: pattern("#d6c3a5", 5, 1.6),
    [S.Promenade]: pattern("#d6c9b0", 7, 3),
  };
  // One rectangle per horizontal run of the same surface (not one per cell).
  for (let z = 0; z < MAP_H; z++) {
    let x = 0;
    while (x < MAP_W) {
      const f = fills[SURFACE[z * MAP_W + x]!];
      let end = x + 1;
      while (end < MAP_W && fills[SURFACE[z * MAP_W + end]!] === f) end++;
      if (f) {
        ctx.fillStyle = f;
        ctx.fillRect(x * PPM, z * PPM, (end - x) * PPM, PPM);
      }
      x = end;
    }
  }
  // Grime and stains on paving.
  for (let i = 0; i < 500; i++) {
    const x = rand() * MAP_W;
    const z = rand() * MAP_H;
    const s = SURFACE[Math.floor(z) * MAP_W + Math.floor(x)];
    if (s === S.Paved || s === S.Compound || s === S.Promenade) blot(x * PPM, z * PPM, (1 + rand() * 4) * PPM, "rgba(70,60,45,0.18)");
  }

  // 4) Baked contact occlusion around buildings, walls and tree trunks.
  ctx.filter = `blur(${PPM * 0.9}px)`;
  ctx.fillStyle = "rgba(20,16,10,0.42)";
  for (const lot of WORLD.lots) {
    if (lot.model === "pf.shed" || lot.model === "pf.stilt") continue;
    const f = footprint(lot.model, lot.x, lot.z, FACING_DEG[lot.facing]);
    ctx.fillRect((f.x - 0.5) * PPM, (f.z - 0.5) * PPM, (f.w + 1) * PPM, (f.d + 1) * PPM);
  }
  for (const w of WORLD.walls) {
    const { x, z, w: ww, d } = w.rect;
    ctx.fillRect((x - 0.3) * PPM, (z - 0.3) * PPM, (ww + 0.6) * PPM, 0.9 * PPM);
    ctx.fillRect((x - 0.3) * PPM, (z + d - 0.6) * PPM, (ww + 0.6) * PPM, 0.9 * PPM);
    ctx.fillRect((x - 0.3) * PPM, (z - 0.3) * PPM, 0.9 * PPM, (d + 0.6) * PPM);
    ctx.fillRect((x + ww - 0.6) * PPM, (z - 0.3) * PPM, 0.9 * PPM, (d + 0.6) * PPM);
  }
  ctx.filter = "none";
  for (const t of SCATTER) if (t.trunk) blot(t.x * PPM, t.z * PPM, 2.6 * t.scale * PPM, "rgba(20,30,10,0.28)");
  return canvas;
}

/** Multiply a tiling greyscale detail texture (world-space) over a Lambert material's colour. */
export function addDetail(material: THREE.MeshLambertMaterial, detail: THREE.Texture, metresPerRepeat: number, strength = 1) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.detailMap = { value: detail };
    shader.uniforms.detailScale = { value: 1 / metresPerRepeat };
    shader.uniforms.detailStrength = { value: strength };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vDetailWorld;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvDetailWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D detailMap;\nuniform float detailScale;\nuniform float detailStrength;\nvarying vec3 vDetailWorld;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\nfloat dtl = texture2D(detailMap, vDetailWorld.xz * detailScale).r * 2.0;\ndiffuseColor.rgb *= mix(1.0, dtl, detailStrength);",
      );
  };
  material.customProgramCacheKey = () => `detail:${metresPerRepeat}:${strength}`;
}

export function buildGround(ppm: number = GROUND_PPM.high): THREE.Group {
  const group = new THREE.Group();
  group.name = "ground";
  const map = freeSourceAfterUpload(new THREE.CanvasTexture(paintGround(ppm)));
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 8;
  const detail = groundDetailTexture();
  const mat = new THREE.MeshLambertMaterial({ map });
  addDetail(mat, detail, 3.2, 0.55);

  // Land mesh: one quad per horizontal run of non-water cells.
  const water = waterBaseMask();
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const quad = (x0: number, z0: number, x1: number, z1: number) => {
    const b = pos.length / 3;
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const) {
      pos.push(x, 0, z);
      uv.push(x / MAP_W, z / MAP_H);
    }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  for (let z = 0; z < MAP_H; z++) {
    let start = -1;
    for (let x = 0; x <= MAP_W; x++) {
      const land = x < MAP_W && !water[z * MAP_W + x];
      if (land && start < 0) start = x;
      if (!land && start >= 0) {
        quad(start, z, x, z + 1);
        start = -1;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(idx);
  const land = new THREE.Mesh(g, mat);
  land.receiveShadow = true;
  land.name = "land";
  group.add(land);

  // The mainland: a ring of land COAST.mainlandGap out from the city on every side, beyond open water, so
  // the city reads as an island in the creeks and climbing aircraft never see the void.
  const skirtMat = new THREE.MeshLambertMaterial({ color: "#5f8a3d" });
  addDetail(skirtMat, detail, 5, 0.7);
  const skirt = (x0: number, z0: number, x1: number, z1: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), skirtMat);
    m.position.set((x0 + x1) / 2, 0.3, (z0 + z1) / 2);
    m.receiveShadow = true;
    group.add(m);
  };
  const G = COAST.mainlandGap;
  const F = 3000;
  skirt(-G - F, -G - F, MAP_W + G + F, -G); // north
  skirt(-G - F, MAP_H + G, MAP_W + G + F, MAP_H + G + F); // south
  skirt(-G - F, -G, -G, MAP_H + G); // west
  skirt(MAP_W + G, -G, MAP_W + G + F, MAP_H + G); // east
  return group;
}
