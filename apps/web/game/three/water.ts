// Creek water, shorelines and timber decks.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAP_H, MAP_W, S, SURFACE, WORLD } from "@phlife/shared";
import { WATER_Y } from "./coords";
import { waterBaseMask } from "./ground";
import { freeSourceAfterUpload, releaseCanvas } from "./palette";
import { plankTexture, waterNormalTexture } from "./textures";

export interface WaterHandle {
  group: THREE.Group;
  update(dt: number): void;
  /** 0 day … 1 night: the creek darkens to an ink teal under the night sky. */
  setNight(night: number): void;
}

/** Distance-to-shore gradient painted from the water mask (2 px per metre, 20 m margin). */
function shallowsTexture(water: Uint8Array): THREE.CanvasTexture {
  const P = 2;
  const M = 40;
  const W = (MAP_W + 2 * M) * P;
  const H = (MAP_H + 2 * M) * P;
  const land = document.createElement("canvas");
  land.width = W;
  land.height = H;
  const lc = land.getContext("2d")!;
  // Land opaque, water transparent — written as pixels in one pass (one fillRect per cell is ~230k canvas
  // calls, which takes tens of seconds on software-rendered canvases).
  const img = lc.createImageData(W, H);
  for (let z = 0; z < MAP_H; z++)
    for (let x = 0; x < MAP_W; x++) {
      if (water[z * MAP_W + x]) continue;
      for (let dy = 0; dy < P; dy++)
        for (let dx = 0; dx < P; dx++) {
          const o = (((z + M) * P + dy) * W + (x + M) * P + dx) * 4;
          img.data[o] = img.data[o + 1] = img.data[o + 2] = img.data[o + 3] = 255;
        }
    }
  lc.putImageData(img, 0, 0);
  // Beyond the map edges is open water all round (the mainland shore is far out), so no land is added here.
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const ctx = out.getContext("2d")!;
  // Wide soft glow = shallows; tight glow = foam.
  ctx.filter = "blur(14px)";
  ctx.drawImage(land, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.filter = "none";
  ctx.fillStyle = "rgba(92, 190, 170, 0.75)";
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";
  const foam = document.createElement("canvas");
  foam.width = W;
  foam.height = H;
  const fc = foam.getContext("2d")!;
  fc.filter = "blur(2px)";
  fc.drawImage(land, 0, 0);
  fc.globalCompositeOperation = "source-in";
  fc.filter = "none";
  fc.fillStyle = "rgba(235, 245, 240, 0.55)";
  fc.fillRect(0, 0, W, H);
  ctx.drawImage(foam, 0, 0);
  releaseCanvas(land);
  releaseCanvas(foam);
  const t = freeSourceAfterUpload(new THREE.CanvasTexture(out));
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const DAY_WATER = new THREE.Color("#2b6f6a");
const NIGHT_WATER = new THREE.Color("#0f2b31");

export function buildWater(): WaterHandle {
  const group = new THREE.Group();
  group.name = "water";

  // Surface: brackish creek green-teal, gentle ripples, sun glints.
  const normal = waterNormalTexture();
  // One big sheet: the city sits in open creek water that reaches the distant mainland on every side.
  const SIZE = 9000;
  normal.repeat.set((36 * SIZE) / 1200, (36 * SIZE) / 1200);
  const mat = new THREE.MeshStandardMaterial({
    color: "#2b6f6a",
    roughness: 0.32,
    envMapIntensity: 0.7,
    metalness: 0.05,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.4, 0.4),
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2), mat);
  surface.position.set(MAP_W / 2, WATER_Y, MAP_H / 2);
  surface.receiveShadow = true;
  surface.name = "water-surface";
  group.add(surface);

  // Darker bed seen through the shallows near the shore.
  const shallows = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#1d4f4f" }),
  );
  shallows.position.set(MAP_W / 2, WATER_Y - 2.5, MAP_H / 2);
  group.add(shallows);

  // Shallows: turquoise near the banks fading to deep creek green, plus a thin foam line at the edge.
  const shallowsTex = shallowsTexture(waterBaseMask());
  const shallowsMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_W + 80, MAP_H + 80).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shallowsTex, transparent: true, depthWrite: false }),
  );
  shallowsMesh.position.set(MAP_W / 2, WATER_Y + 0.03, MAP_H / 2);
  shallowsMesh.renderOrder = 1;
  group.add(shallowsMesh);

  // Shore walls along every land/water edge, coloured by the land surface they belong to.
  const water = waterBaseMask();
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const top = 0.02;
  const bottom = WATER_Y - 1.4;
  const colours: Record<string, [THREE.Color, THREE.Color]> = {
    quay: [new THREE.Color("#c2bcb0"), new THREE.Color("#4b5a46")],
    sand: [new THREE.Color("#d9c38f"), new THREE.Color("#7a6a45")],
    earth: [new THREE.Color("#8a5a35"), new THREE.Color("#3e3a24")],
  };
  const kindAt = (x: number, z: number) => {
    const s = SURFACE[z * MAP_W + x];
    return s === S.Promenade || s === S.Paved || s === S.Asphalt || s === S.Sidewalk ? "quay" : s === S.Sand ? "sand" : "earth";
  };
  const wall = (ax: number, az: number, bx: number, bz: number, nx: number, nz: number, kind: string) => {
    const [c0, c1] = colours[kind]!;
    const v = [
      [ax, top, az, c0],
      [bx, top, bz, c0],
      [bx, bottom, bz, c1],
      [ax, top, az, c0],
      [bx, bottom, bz, c1],
      [ax, bottom, az, c1],
    ] as const;
    const flip = (bx - ax) * nz - (bz - az) * nx < 0;
    const order = flip ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5];
    for (const i of order) {
      const [x, y, z, c] = v[i]!;
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
      nor.push(nx, 0, nz);
    }
  };
  // Outside the playable map is water on every side, exactly like the collision grid (tileAt → Water), so
  // the embankment runs round the whole city edge.
  const isWater = (x: number, z: number) => (x < 0 || z < 0 || x >= MAP_W || z >= MAP_H ? true : !!water[z * MAP_W + x]);
  for (let z = 0; z < MAP_H; z++)
    for (let x = 0; x < MAP_W; x++) {
      if (isWater(x, z)) continue;
      const k = kindAt(x, z);
      if (isWater(x, z + 1)) wall(x, z + 1, x + 1, z + 1, 0, 1, k);
      if (isWater(x, z - 1)) wall(x + 1, z, x, z, 0, -1, k);
      if (isWater(x + 1, z)) wall(x + 1, z + 1, x + 1, z, 1, 0, k);
      if (isWater(x - 1, z)) wall(x, z, x, z + 1, -1, 0, k);
    }
  const shoreGeo = new THREE.BufferGeometry();
  shoreGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  shoreGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  shoreGeo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  const shore = new THREE.Mesh(shoreGeo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  shore.name = "shore";
  shore.receiveShadow = true;
  group.add(shore);

  // Timber decks (jetty, footbridge, stilt walkways) on posts.
  const decks: THREE.BufferGeometry[] = [];
  const posts: THREE.BufferGeometry[] = [];
  for (const z of WORLD.zones) {
    if (z.kind !== "plank") continue;
    const { x, z: zz, w, d } = z.rect;
    const deck = new THREE.BoxGeometry(w, 0.22, d);
    // World-space UVs on the top so planks run across the deck.
    const uv = deck.getAttribute("uv") as THREE.BufferAttribute;
    const p = deck.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const across = w > d ? p.getX(i) + x + w / 2 : p.getZ(i) + zz + d / 2;
      const along = w > d ? p.getZ(i) + zz + d / 2 : p.getX(i) + x + w / 2;
      uv.setXY(i, along / 3, across / 3);
    }
    deck.translate(x + w / 2, 0.02, zz + d / 2);
    decks.push(deck);
    const step = 2.5;
    for (let a = 0.3; a <= (w > d ? w : d) - 0.3; a += step)
      for (const b of [0.25, (w > d ? d : w) - 0.25]) {
        const px = w > d ? x + a : x + b;
        const pz = w > d ? zz + b : zz + a;
        posts.push(new THREE.CylinderGeometry(0.13, 0.15, 3.2, 6).translate(px, -1.5, pz));
      }
  }
  const plankMat = new THREE.MeshLambertMaterial({ map: plankTexture() });
  const deckMesh = new THREE.Mesh(mergeGeometries(decks)!, plankMat);
  deckMesh.castShadow = deckMesh.receiveShadow = true;
  deckMesh.name = "decks";
  group.add(deckMesh);
  const postMesh = new THREE.Mesh(mergeGeometries(posts)!, new THREE.MeshLambertMaterial({ color: "#4a3522" }));
  postMesh.name = "deck-posts";
  group.add(postMesh);

  let t = 0;
  return {
    group,
    update(dt: number) {
      t += dt;
      normal.offset.set(t * 0.004, t * 0.0025);
    },
    setNight(night: number) {
      mat.color.copy(DAY_WATER).lerp(NIGHT_WATER, night);
    },
  };
}
