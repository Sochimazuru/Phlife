// Build the runtime 3D asset kits from the cached source packs.
//
//   node scripts/assets/fetch.mjs   # once: download + verify packs into .asset-cache/
//   node scripts/assets/build.mjs   # write apps/web/public/assets/models/*.glb + manifest
//
// Each kit becomes one GLB: every model is a top-level node named by its id, scaled to metres, with
// the kit texture embedded once and vertex data quantised (KHR_mesh_quantization). The manifest
// records each model's metre-space bounds; the same footprints are written to the shared package so
// the server's collision grid and the renderer agree on building sizes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, getBounds, mergeDocuments, prune, quantize, resample, unpartition } from "@gltf-transform/functions";
import { KITS } from "./catalog.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(root, ".asset-cache");
const outDir = path.join(root, "apps/web/public/assets/models");
const io = new NodeIO().registerExtensions([KHRMeshQuantization]);
const round = (n) => Math.round(n * 1000) / 1000;
const analyze = process.argv.includes("--analyze");

fs.mkdirSync(outDir, { recursive: true });
const manifest = { generated: "scripts/assets/build.mjs", unit: "metre", kits: {}, models: {} };

for (const [kitName, kit] of Object.entries(KITS)) {
  const srcDir = path.join(cache, kit.pack, kit.dir);
  if (!fs.existsSync(srcDir)) throw new Error(`Missing ${srcDir}. Run node scripts/assets/fetch.mjs first.`);
  const target = new Document();
  target.createBuffer();
  const scene = target.createScene(kitName);
  let keptAnimations = false;

  for (const model of kit.models) {
    const src = await io.read(path.join(srcDir, `${model.id}.glb`));
    const srcScene = src.getRoot().listScenes()[0];
    const raw = getBounds(srcScene);
    const size = raw.max.map((v, i) => v - raw.min[i]);
    const scale = model.scale ?? (model.height ? model.height / size[1] : model.length / Math.max(size[0], size[2]));
    const wrapper = src.createNode(`${kit.prefix}.${model.id}`).setScale([scale, scale, scale]);
    for (const child of srcScene.listChildren()) {
      srcScene.removeChild(child);
      wrapper.addChild(child);
    }
    srcScene.addChild(wrapper);
    if (kit.animations) {
      for (const anim of src.getRoot().listAnimations()) {
        if (keptAnimations || !kit.animations.includes(anim.getName())) {
          // Dispose samplers too, or their keyframe accessors linger in the output.
          for (const s of anim.listSamplers()) s.dispose();
          for (const ch of anim.listChannels()) ch.dispose();
          anim.dispose();
        }
      }
      keptAnimations = true;
      // Optional: drop animation channels for joints that don't need to move (e.g. finger bones).
      if (kit.dropChannels) {
        for (const anim of src.getRoot().listAnimations())
          for (const ch of anim.listChannels()) {
            const node = ch.getTargetNode();
            if (node && kit.dropChannels.test(node.getName())) {
              ch.getSampler()?.dispose();
              ch.dispose();
            }
          }
      }
    }
    if (analyze && kitName === "characters") printCells(model.id, src);
    if (analyze && kitName !== "characters") printUsage(`${kit.prefix}.${model.id}`, src);
    const map = mergeDocuments(target, src);
    const merged = map.get(srcScene);
    for (const child of merged.listChildren()) {
      merged.removeChild(child);
      scene.addChild(child);
    }
    merged.dispose();
  }

  await target.transform(unpartition(), resample({ tolerance: 1e-3 }), dedup(), prune({ keepLeaves: true }), quantize({ quantizePosition: 14 }));
  // Accessors left behind by dropped animations/channels (referenced only by the root) are dead weight.
  let dead = 0;
  for (const a of target.getRoot().listAccessors()) {
    if (a.listParents().every((p) => p.propertyType === "Root")) {
      a.dispose();
      dead++;
    }
  }
  if (dead) console.log(`[assets] ${kitName}: dropped ${dead} unused accessors`);
  const file = `${kitName}.glb`;
  await io.write(path.join(outDir, file), target);
  const bytes = fs.statSync(path.join(outDir, file)).size;
  manifest.kits[kitName] = { file: `/assets/models/${file}`, pack: kit.pack, bytes };

  for (const node of scene.listChildren()) {
    const b = getBounds(node);
    manifest.models[node.getName()] = {
      kit: kitName,
      size: b.max.map((v, i) => round(v - b.min[i])),
      min: b.min.map(round),
      max: b.max.map(round),
    };
  }
  console.log(`[assets] ${kitName}: ${kit.models.length} models, ${(bytes / 1024).toFixed(0)} KB`);
}

fs.writeFileSync(path.join(root, "apps/web/public/assets/manifest.json"), JSON.stringify(manifest, null, 1) + "\n");

// Footprints for the shared world/collision code (x = width, z = depth, y = height), metres.
const dims = Object.fromEntries(Object.entries(manifest.models).map(([id, m]) => [id, m.size]));
fs.writeFileSync(
  path.join(root, "packages/shared/src/world/assetDims.generated.ts"),
  `// Generated by scripts/assets/build.mjs — do not edit. Model sizes in metres: [x, y, z].\n` +
    `export const ASSET_DIMS: Record<string, readonly [number, number, number]> = ${JSON.stringify(dims, null, 1)};\n`,
);
console.log("[assets] wrote manifest.json and assetDims.generated.ts");

/** --analyze: which 32×128 px colormap cells each character mesh uses, with average height. */
function printCells(id, doc) {
  const cells = new Map();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute("TEXCOORD_0");
      const pos = prim.getAttribute("POSITION");
      if (!uv || !pos) continue;
      const a = [];
      const p = [];
      for (let i = 0; i < uv.getCount(); i++) {
        uv.getElement(i, a);
        pos.getElement(i, p);
        const key = `${Math.floor(a[0] * 16)},${Math.floor(a[1] * 4)}`;
        const c = cells.get(key) ?? { n: 0, y: 0, mesh: mesh.getName() };
        c.n += 1;
        c.y += p[1];
        cells.set(key, c);
      }
    }
  }
  const rows = [...cells.entries()].map(([k, c]) => `${k}:${c.mesh.replace("-mesh", "")}:n${c.n}:y${(c.y / c.n).toFixed(2)}`);
  console.log(id, rows.join("  "));
}

/** --analyze: colormap cell usage (by triangle area share) for building models, to find wall/roof cells. */
function printUsage(id, doc) {
  const cells = new Map();
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const uv = prim.getAttribute("TEXCOORD_0");
      const pos = prim.getAttribute("POSITION");
      const idx = prim.getIndices();
      if (!uv || !pos || !idx) continue;
      const P = [[], [], []];
      const a = [];
      for (let t = 0; t < idx.getCount(); t += 3) {
        for (let k = 0; k < 3; k++) pos.getElement(idx.getScalar(t + k), P[k]);
        const u = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]];
        const v = [P[2][0] - P[0][0], P[2][1] - P[0][1], P[2][2] - P[0][2]];
        const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
        uv.getElement(idx.getScalar(t), a);
        const key = `${Math.floor(a[0] * 16)},${Math.floor(a[1] * 4)}`;
        cells.set(key, (cells.get(key) ?? 0) + area);
      }
    }
  }
  const total = [...cells.values()].reduce((x, y) => x + y, 0);
  console.log(id, [...cells.entries()].sort((x, y) => y[1] - x[1]).slice(0, 7).map(([k, n]) => `${k}:${Math.round((n / total) * 100)}%`).join(" "));
}
