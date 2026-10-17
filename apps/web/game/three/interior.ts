// Interior scenes. Each enterable building (and every home) is a real 3D room built from a shared
// template (packages/shared/src/world/interiors.ts): floor, walls with a door gap, furniture from the
// Kenney Furniture Kit or original prefabs, activity spots and placed furniture. Walls between the camera
// and the room centre drop to a low stub (a "cut-away"), so the room stays readable from any angle.
// Interiors are built at the world origin and shown while the city is hidden.
import * as THREE from "three";
import { footprint, placementHeight, type InteriorDef, type InteriorItem, type PlacedFurniture } from "@phlife/shared";
import type { AssetLibrary, KitName } from "./assets";
import { isPrefab, prefab } from "./prefabs";

const WALL_H = 3.2;
const STUB_H = 0.45;
const WALL_T = 0.2;

const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const roofMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });

function floorTexture(kind: InteriorDef["floor"], color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  const shade = (a: number) => `rgba(0,0,0,${a})`;
  const light = (a: number) => `rgba(255,255,255,${a})`;
  if (kind === "wood") {
    for (let y = 0; y < 256; y += 32) {
      g.fillStyle = shade(0.12);
      g.fillRect(0, y, 256, 2);
      const off = (y / 32) % 2 ? 0 : 96;
      for (let x = off; x < 256 + 192; x += 192) g.fillRect(x % 256, y, 2, 32);
      for (let i = 0; i < 18; i++) {
        g.fillStyle = (i % 2 ? shade : light)(0.04);
        g.fillRect(Math.random() * 256, y + 4 + Math.random() * 24, 30 + Math.random() * 60, 1);
      }
    }
  } else if (kind === "tile" || kind === "marble" || kind === "terrazzo") {
    const n = kind === "tile" ? 4 : 2;
    const s = 256 / n;
    g.fillStyle = shade(kind === "tile" ? 0.14 : 0.06);
    for (let i = 0; i <= n; i++) {
      g.fillRect(i * s - 1, 0, 2, 256);
      g.fillRect(0, i * s - 1, 256, 2);
    }
    if (kind !== "tile")
      for (let i = 0; i < 400; i++) {
        g.fillStyle = (i % 3 ? shade : light)(kind === "terrazzo" ? 0.18 : 0.05);
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
  } else if (kind === "carpet") {
    for (let i = 0; i < 2000; i++) {
      g.fillStyle = (i % 2 ? shade : light)(0.05);
      g.fillRect(Math.random() * 256, Math.random() * 256, 1, 1);
    }
  } else {
    for (let i = 0; i < 600; i++) {
      g.fillStyle = (i % 2 ? shade : light)(0.06);
      g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** One furniture/prop object (kit model or prefab), front facing +z, origin at its footprint centre. */
export function makeProp(lib: AssetLibrary, model: string, variant = 0): THREE.Object3D {
  const o = new THREE.Group();
  if (isPrefab(model)) {
    const g = prefab(model, variant);
    const m = new THREE.Mesh(g.solid, solidMat);
    m.castShadow = true;
    m.receiveShadow = true;
    o.add(m);
    if (g.roof) o.add(new THREE.Mesh(g.roof, roofMat));
    if (g.glow) o.add(new THREE.Mesh(g.glow, glowMat));
  } else {
    const mdl = lib.model(model);
    for (const p of mdl.parts) {
      const m = new THREE.Mesh(p.geometry, p.material ?? lib.kitMaterial(mdl.kit as KitName, variant));
      m.castShadow = true;
      m.receiveShadow = true;
      o.add(m);
    }
  }
  return o;
}

export interface InteriorHandle {
  group: THREE.Group;
  def: InteriorDef;
  /** Cut away the walls facing the camera. */
  update(camPos: THREE.Vector3, dt: number): void;
  setFurniture(list: PlacedFurniture[]): void;
  /** Placement ghost for furnish mode (null hides it). */
  setGhost(model: string | null, x?: number, z?: number, rot?: number, ok?: boolean): void;
  dispose(): void;
}

export function buildInterior(lib: AssetLibrary, def: InteriorDef, furniture: PlacedFurniture[] = []): InteriorHandle {
  const group = new THREE.Group();
  group.name = `interior:${def.id}`;
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // Floor (+ an outside apron so the cut-away edge isn't a void).
  const tex = track(floorTexture(def.floor, def.floorColor));
  tex.repeat.set(def.w / 4, def.d / 4);
  const floor = new THREE.Mesh(track(new THREE.PlaneGeometry(def.w, def.d).rotateX(-Math.PI / 2)), track(new THREE.MeshLambertMaterial({ map: tex })));
  floor.position.set(def.w / 2, 0, def.d / 2);
  floor.receiveShadow = true;
  floor.name = "floor";
  group.add(floor);
  const apron = new THREE.Mesh(track(new THREE.PlaneGeometry(def.w + 40, def.d + 40).rotateX(-Math.PI / 2)), track(new THREE.MeshLambertMaterial({ color: "#2a2620" })));
  apron.position.set(def.w / 2, -0.02, def.d / 2);
  group.add(apron);
  // Skirting/accent strip and a doormat that marks the exit.
  const mat = new THREE.Mesh(track(new THREE.PlaneGeometry(1.6, 1.0).rotateX(-Math.PI / 2)), track(new THREE.MeshBasicMaterial({ color: def.accent })));
  mat.position.set(def.doorX + 0.5, 0.012, def.d - 1.4);
  group.add(mat);

  // Walls: N, S (with the door gap), W, E — each as full + stub so we can cut away.
  const wallMat = track(new THREE.MeshLambertMaterial({ color: def.wallColor }));
  const trimMat = track(new THREE.MeshLambertMaterial({ color: def.accent }));
  type Wall = { full: THREE.Group; stub: THREE.Group; normal: THREE.Vector3; centre: THREE.Vector3; blend: number };
  const walls: Wall[] = [];
  const box = (w: number, h: number, d: number, x: number, z: number, m: THREE.Material) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0)), m);
    mesh.position.set(x, 0, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };
  const addWall = (segments: { x: number; z: number; w: number; d: number }[], normal: THREE.Vector3, centre: THREE.Vector3) => {
    const full = new THREE.Group();
    const stub = new THREE.Group();
    for (const s of segments) {
      full.add(box(s.w, WALL_H, s.d, s.x, s.z, wallMat));
      full.add(box(s.w + 0.02, 0.12, s.d + 0.02, s.x, s.z, trimMat));
      stub.add(box(s.w, STUB_H, s.d, s.x, s.z, wallMat));
    }
    stub.visible = false;
    group.add(full, stub);
    walls.push({ full, stub, normal, centre, blend: 1 });
  };
  const { w, d } = def;
  const t = WALL_T;
  addWall([{ x: w / 2, z: t / 2, w: w + t, d: t }], new THREE.Vector3(0, 0, 1), new THREE.Vector3(w / 2, 0, 0));
  const dx0 = def.doorX - 0.1;
  const dx1 = def.doorX + 1.1;
  addWall(
    [
      { x: dx0 / 2, z: d - t / 2, w: dx0, d: t },
      { x: (dx1 + w) / 2, z: d - t / 2, w: w - dx1, d: t },
    ],
    new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(w / 2, 0, d),
  );
  addWall([{ x: t / 2, z: d / 2, w: t, d: d }], new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, d / 2));
  addWall([{ x: w - t / 2, z: d / 2, w: t, d: d }], new THREE.Vector3(-1, 0, 0), new THREE.Vector3(w, 0, d / 2));
  // Door frame (always visible) with a lintel and an exit sign.
  const frame = new THREE.Group();
  frame.add(box(0.15, 2.4, 0.3, dx0, d - t / 2, trimMat), box(0.15, 2.4, 0.3, dx1, d - t / 2, trimMat));
  const exit = new THREE.Mesh(track(new THREE.BoxGeometry(0.7, 0.22, 0.05)), track(new THREE.MeshBasicMaterial({ color: "#22c55e" })));
  exit.position.set(def.doorX + 0.5, 2.7, d - t - 0.05);
  frame.add(exit);
  group.add(frame);

  // Static items.
  const addItem = (it: InteriorItem, into: THREE.Object3D) => {
    try {
      const o = makeProp(lib, it.model, Math.abs(Math.round(it.x * 3 + it.z)) % 5);
      o.position.set(it.x, it.y ?? 0, it.z);
      o.rotation.y = THREE.MathUtils.degToRad(it.rot ?? 0);
      into.add(o);
      return o;
    } catch {
      return null; // unknown model: skip (collision still comes from the shared grid)
    }
  };
  for (const it of def.items) addItem(it, group);

  // Activity spots: soft glowing rings on the floor.
  const ringGeo = track(new THREE.RingGeometry(0.42, 0.55, 28).rotateX(-Math.PI / 2));
  const ringMat = track(new THREE.MeshBasicMaterial({ color: "#fbbf24", transparent: true, opacity: 0.85, depthWrite: false }));
  const rings: THREE.Mesh[] = [];
  for (const s of def.spots) {
    const r = new THREE.Mesh(ringGeo, ringMat);
    r.position.set(s.x, 0.02, s.z);
    r.renderOrder = 2;
    group.add(r);
    rings.push(r);
  }

  // Interior light: a warm key light inside the room plus a fill.
  const light = new THREE.PointLight(def.light.color, 18 * def.light.intensity, Math.max(w, d) * 1.4, 1.6);
  light.position.set(w / 2, WALL_H - 0.3, d / 2);
  group.add(light);

  // Placed furniture.
  const placed = new THREE.Group();
  group.add(placed);
  let current: PlacedFurniture[] = furniture;
  const setFurniture = (list: PlacedFurniture[]) => {
    current = list;
    placed.clear();
    // Tabletop items sit on their counter/table; wall items at their mount height.
    for (const f of list) addItem({ model: f.model, x: f.x, z: f.z, rot: f.rot, y: placementHeight(f, list) }, placed);
  };
  setFurniture(furniture);

  // Furnish-mode ghost.
  let ghost: THREE.Object3D | null = null;
  let ghostModel: string | null = null;
  const ghostOk = track(new THREE.MeshBasicMaterial({ color: "#22c55e", transparent: true, opacity: 0.35, depthWrite: false }));
  const ghostBad = track(new THREE.MeshBasicMaterial({ color: "#ef4444", transparent: true, opacity: 0.35, depthWrite: false }));
  const footprintMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), ghostOk);
  footprintMesh.visible = false;
  footprintMesh.position.y = 0.03;
  group.add(footprintMesh);

  let time = 0;
  return {
    group,
    def,
    update(camPos: THREE.Vector3, dt: number) {
      time += dt;
      for (const wl of walls) {
        // Wall faces the camera (camera is on its outer side) → cut it down.
        const toCam = camPos.clone().sub(wl.centre).setY(0);
        const facing = toCam.dot(wl.normal) < -0.5;
        wl.full.visible = !facing;
        wl.stub.visible = facing;
      }
      ringMat.opacity = 0.55 + Math.sin(time * 3) * 0.3;
    },
    setFurniture,
    setGhost(model, x = 0, z = 0, rot = 0, ok = true) {
      if (model !== ghostModel) {
        ghost?.removeFromParent();
        ghost = model ? makeProp(lib, model) : null;
        if (ghost)
          ghost.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) m.material = ghostOk;
          });
        if (ghost) group.add(ghost);
        ghostModel = model;
      }
      if (!ghost || !model) {
        footprintMesh.visible = false;
        return;
      }
      ghost.position.set(x, placementHeight({ model, x, z, rot }, current), z);
      ghost.rotation.y = THREE.MathUtils.degToRad(rot);
      const m = ok ? ghostOk : ghostBad;
      ghost.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) mesh.material = m;
      });
      try {
        const f = footprint(model, x, z, rot);
        footprintMesh.scale.set(f.w, 1, f.d);
        footprintMesh.position.set(f.x + f.w / 2, 0.03, f.z + f.d / 2);
        footprintMesh.material = m;
        footprintMesh.visible = true;
      } catch {
        footprintMesh.visible = false;
      }
    },
    dispose() {
      group.removeFromParent();
      for (const x of disposables) x.dispose();
    },
  };
}
