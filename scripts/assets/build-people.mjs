// Build PHLife's human characters from Quaternius's "Universal Base Characters" (CC0) and the Unreal-named
// variant of his "Universal Animation Library" (CC0, same 65-bone rig).
//
//   node scripts/assets/fetch.mjs          # once (animation library)
//   node scripts/assets/build-people.mjs   # writes apps/web/public/assets/models/people-*.glb
//
// The base characters are fetched by hand (itch.io "name your own price", free Standard tier) into
// .asset-cache/ubc/ubc.zip; the expected SHA-256 is checked below. Outputs:
//   people-male.glb    male body, eyes, eyebrows, skeleton + the game's animation clips
//   people-female.glb  female body, eyes, eyebrows, skeleton
//   people-hair.glb    authored hairstyles and beard as static meshes in body (bind) space, one node each
// Textures are resized to 1024² (the source is 2048²: four times the GPU memory) and the unused UV and
// colour sets are dropped. Animation clips keep bone rotations only, plus the pelvis height as a delta per
// metre of leg so each body can scale it to its own proportions at runtime.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Document, NodeIO } from "@gltf-transform/core";
import { KHRMeshQuantization, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, prune, quantize, textureCompress } from "@gltf-transform/functions";
import sharp from "sharp";
import { unzipSync } from "fflate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(root, ".asset-cache");
const outDir = path.join(root, "apps/web/public/assets/models");
const UBC_SHA = "fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40";
const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTTextureWebP]).registerDependencies({ "sharp": sharp });

// --- source files ------------------------------------------------------------------------------------
const zipPath = path.join(cache, "ubc/ubc.zip");
if (!fs.existsSync(zipPath)) throw new Error("Missing .asset-cache/ubc/ubc.zip (Universal Base Characters [Standard], quaternius.itch.io).");
const zipBuf = fs.readFileSync(zipPath);
const sha = createHash("sha256").update(zipBuf).digest("hex");
if (sha !== UBC_SHA) throw new Error(`ubc.zip checksum mismatch (got ${sha}); review the new upstream file before updating UBC_SHA.`);
const ubcDir = path.join(cache, "ubc/x");
if (!fs.existsSync(path.join(ubcDir, ".ok"))) {
  for (const [rel, data] of Object.entries(unzipSync(new Uint8Array(zipBuf)))) {
    if (rel.endsWith("/")) continue;
    const out = path.resolve(ubcDir, rel);
    if (!out.startsWith(ubcDir + path.sep)) throw new Error(`unsafe path in zip: ${rel}`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, data);
  }
  fs.writeFileSync(path.join(ubcDir, ".ok"), sha);
}
const base = path.join(ubcDir, "Universal Base Characters[Standard]");
const bodyDir = path.join(base, "Base Characters/Godot - UE");
const hairDir = path.join(base, "Hairstyles/Origin at 0/glTF (Godot)");
// Some glTFs reference "X_png.png" where the pack ships "X.png": point those names at the real files.
for (const dir of [bodyDir, hairDir])
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".gltf"))) {
    const json = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    for (const img of json.images ?? []) {
      if (!img.uri || fs.existsSync(path.join(dir, img.uri))) continue;
      const real = [img.uri.replace(/_png\.png$/, ".png"), path.join("../Textures", path.basename(img.uri).replace(/_png\.png$/, ".png"))].find((c) => fs.existsSync(path.join(dir, c)));
      if (real) fs.copyFileSync(path.join(dir, real), path.join(dir, img.uri));
    }
  }
const animFbx = path.join(cache, "universal-animation-library/Animation Library[Standard]/Unreal Engine/AL_Standard.fbx");

// Clips the game uses (same names as the Godot kit used before).
const CLIPS = ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Dance_Loop", "Sitting_Idle_Loop", "Idle_Talking_Loop", "Interact", "PickUp_Table", "Driving_Loop", "Walk_Formal_Loop"];

// --- helpers -------------------------------------------------------------------------------------------
/** Drop extra UV and colour sets the shaders never read. */
function stripAttributes(doc) {
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives())
      for (const sem of prim.listSemantics()) if (/^(TEXCOORD_[1-9]|COLOR_\d)$/.test(sem)) prim.setAttribute(sem, null);
}

/** Resize every texture to at most `size` px and re-encode (WebP: smaller than PNG/JPEG at equal quality). */
async function shrinkTextures(doc, size = 1024) {
  await doc.transform(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [size, size], quality: 86 }));
}

/** Bake a node's own transform into its mesh, so hair meshes are all in metre body space. */
function bakeNode(node) {
  const m = node.getMatrix();
  const identity = m.every((v, i) => Math.abs(v - (i % 5 === 0 ? 1 : 0)) < 1e-9);
  if (identity || !node.getMesh()) return;
  for (const prim of node.getMesh().listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const nor = prim.getAttribute("NORMAL");
    const p = pos.getArray().slice();
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i], p[i + 1], p[i + 2]];
      p[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
      p[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
      p[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    pos.setArray(p);
    if (nor) {
      const n = nor.getArray().slice();
      for (let i = 0; i < n.length; i += 3) {
        const [x, y, z] = [n[i], n[i + 1], n[i + 2]];
        const nx = m[0] * x + m[4] * y + m[8] * z, ny = m[1] * x + m[5] * y + m[9] * z, nz = m[2] * x + m[6] * y + m[10] * z;
        const l = Math.hypot(nx, ny, nz) || 1;
        n[i] = nx / l; n[i + 1] = ny / l; n[i + 2] = nz / l;
      }
      nor.setArray(n);
    }
  }
  node.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
}

// --- animations (FBX → plain data, via three.js's own loader) -------------------------------------------
async function loadClips() {
  globalThis.self = globalThis;
  globalThis.window ??= globalThis;
  globalThis.document ??= { createElementNS: () => ({ style: {} }), createElement: () => ({ style: {} }) };
  const warn = console.warn;
  console.warn = () => {};
  const { FBXLoader } = await import("three/examples/jsm/loaders/FBXLoader.js");
  const buf = fs.readFileSync(animFbx);
  const obj = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
  console.warn = warn;
  let pelvisRest = null;
  obj.traverse((o) => {
    if (o.isBone && o.name === "pelvis") pelvisRest = o.position.toArray();
  });
  const clips = [];
  for (const name of CLIPS) {
    const clip = obj.animations.find((a) => a.name === `Rig|${name}`);
    if (!clip) throw new Error(`clip ${name} missing from AL_Standard.fbx`);
    const tracks = [];
    for (const t of clip.tracks) {
      const [bone, prop] = t.name.split(".");
      if (bone === "root") continue; // axis conversion lives on the root; each body keeps its own
      if (/^(thumb|index|middle|ring|pinky)_/.test(bone)) continue; // fingers hold their rest curl
      if (prop === "quaternion") tracks.push({ bone, prop: "rotation", times: Array.from(t.times), values: Array.from(t.values) });
      else if (prop === "position" && bone === "pelvis") {
        // Stored as an offset from the animation rig's rest, per metre of its pelvis height.
        const h = pelvisRest[2];
        const v = Array.from(t.values);
        for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) v[i + k] = (v[i + k] - pelvisRest[k]) / h;
        tracks.push({ bone, prop: "translation", times: Array.from(t.times), values: v });
      }
    }
    clips.push({ name, duration: clip.duration, tracks });
  }
  return clips;
}

function addClips(doc, clips) {
  const buffer = doc.getRoot().listBuffers()[0];
  const nodes = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n]));
  for (const c of clips) {
    const anim = doc.createAnimation(c.name);
    for (const t of c.tracks) {
      const node = nodes.get(t.bone);
      if (!node) continue;
      const input = doc.createAccessor().setType("SCALAR").setArray(new Float32Array(t.times)).setBuffer(buffer);
      const output = doc.createAccessor().setType(t.prop === "rotation" ? "VEC4" : "VEC3").setArray(new Float32Array(t.values)).setBuffer(buffer);
      const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
      anim.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(t.prop).setSampler(sampler));
    }
  }
}

// --- build ---------------------------------------------------------------------------------------------
fs.mkdirSync(outDir, { recursive: true });
const clips = await loadClips();
const report = {};

for (const [sex, file] of [["male", "Superhero_Male_FullBody.gltf"], ["female", "Superhero_Female_FullBody.gltf"]]) {
  const doc = await io.read(path.join(bodyDir, file));
  if (doc.getRoot().listBuffers().length > 1) for (const b of doc.getRoot().listBuffers().slice(1)) b.dispose();
  stripAttributes(doc);
  // Eyebrows come from people-hair.glb (shared textures, and the brow shape becomes a choice).
  for (const n of doc.getRoot().listNodes()) if (n.getMesh()?.listPrimitives().some((p) => /Hair/.test(p.getMaterial()?.getName() ?? ""))) n.dispose();
  // Roughness maps add memory for little visible gain at game distance; the material sets roughness.
  for (const m of doc.getRoot().listMaterials()) m.setMetallicRoughnessTexture(null);
  const scene = doc.getRoot().listScenes()[0];
  const wrapper = doc.createNode(`ppl.${sex}`);
  for (const child of scene.listChildren()) {
    scene.removeChild(child);
    wrapper.addChild(child);
  }
  scene.addChild(wrapper);
  doc.getRoot().setExtras({ pelvisEncoding: "delta-per-metre", source: "Quaternius, Universal Base Characters (CC0)" });
  if (sex === "male") addClips(doc, clips);
  await doc.transform(prune(), dedup());
  await shrinkTextures(doc, 1024);
  // Positions stay float: garments are fitted to the body in metres at runtime, in the mesh's own space.
  await doc.transform(quantize({ pattern: /^(NORMAL|TEXCOORD_0|JOINTS_0|WEIGHTS_0)$/, quantizeNormal: 10, quantizeTexcoord: 12, quantizeWeight: 8 }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const out = path.join(outDir, `people-${sex}.glb`);
  await io.write(out, doc);
  report[sex] = fs.statSync(out).size;
}

{
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene("hair");
  for (const f of ["Hair_Buzzed", "Hair_BuzzedFemale", "Hair_SimpleParted", "Hair_Long", "Hair_Buns", "Hair_Beard", "Eyebrows_Regular", "Eyebrows_Female"]) {
    const src = await io.read(path.join(hairDir, `${f}.gltf`));
    for (const n of src.getRoot().listNodes()) bakeNode(n);
    stripAttributes(src);
    for (const b of src.getRoot().listBuffers()) b.setURI("");
    const { mergeDocuments } = await import("@gltf-transform/functions");
    const map = mergeDocuments(doc, src);
    const srcScene = src.getRoot().listScenes()[0];
    const node = map.get(srcScene.listChildren()[0]);
    node.setName(`hair.${f}`);
    scene.addChild(node);
  }
  for (const b of doc.getRoot().listBuffers()) if (b !== buffer) {
    for (const a of doc.getRoot().listAccessors()) if (a.getBuffer() === b) a.setBuffer(buffer);
    b.dispose();
  }
  for (const s of doc.getRoot().listScenes()) if (s !== scene) s.dispose();
  for (const m of doc.getRoot().listMaterials()) m.setMetallicRoughnessTexture(null);
  await doc.transform(prune(), dedup());
  await shrinkTextures(doc, 1024);
  await doc.transform(quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }));
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const out = path.join(outDir, "people-hair.glb");
  await io.write(out, doc);
  report.hair = fs.statSync(out).size;
}

console.log("[people]", Object.entries(report).map(([k, v]) => `${k} ${(v / 1024).toFixed(0)} KB`).join(" · "), `· ${clips.length} clips`);
