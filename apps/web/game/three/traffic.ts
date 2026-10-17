// Ambient, purely cosmetic traffic (client-only, never sent to the server): kekes, danfos, okadas and cars
// driving the shared road graph in the right-hand lane (Nigeria drives on the right) — so they follow real
// streets and never cut through buildings — plus a canoe paddling the creek.
import * as THREE from "three";
import { NEW_CREEK_OFFSET, WORLD, buildRoadGraph, pointAlong, polylineLength, rng, routeBetween, type Pt } from "@phlife/shared";
import type { AssetLibrary, KitName } from "./assets";
import { prefab } from "./prefabs";
import { blobShadowTexture } from "./textures";

export interface TrafficHandle {
  group: THREE.Group;
  update(dt: number): void;
}

const solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const roofMat = new THREE.MeshLambertMaterial({ vertexColors: true });
const blobMat = new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false, opacity: 0.8 });

/** A vehicle (kit model or procedural prefab) as one object, front facing +z, with a soft blob shadow. */
export function makeVehicle(lib: AssetLibrary, model: string, variant = 0, shadow = true): THREE.Object3D {
  const o = new THREE.Group();
  if (model.startsWith("pf.")) {
    const g = prefab(model, variant);
    o.add(new THREE.Mesh(g.solid, solidMat));
    if (g.roof) o.add(new THREE.Mesh(g.roof, roofMat));
    if (g.glow) o.add(new THREE.Mesh(g.glow, glowMat));
  } else {
    const mdl = lib.model(model);
    for (const p of mdl.parts) o.add(new THREE.Mesh(p.geometry, p.material ?? lib.kitMaterial(mdl.kit as KitName, variant)));
  }
  if (shadow) {
    const size = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(size.x * 1.3 + 0.3, size.z * 1.2 + 0.3).rotateX(-Math.PI / 2), blobMat);
    blob.position.y = 0.03;
    blob.renderOrder = 1;
    o.add(blob);
  }
  return o;
}

interface Driver {
  obj: THREE.Object3D;
  speed: number;
  route: Pt[];
  length: number;
  s: number;
  node: number;
  /** Through traffic: shuttles between the far ends of the East–West Road (so the flyover gets used). */
  corridor?: boolean;
}

const FLEET: [string, number, number][] = [
  ["pf.keke", 0, 9],
  ["pf.keke", 1, 8.5],
  ["pf.keke", 2, 9],
  ["pf.keke", 3, 8],
  ["pf.danfo", 0, 10],
  ["pf.danfo", 1, 10],
  ["pf.okada", 0, 11],
  ["pf.okada", 1, 11],
  ["veh.taxi", 0, 11],
  ["veh.sedan", 2, 12],
  ["veh.van", 0, 10],
  ["veh.suv", 1, 12.5],
  ["veh.delivery", 0, 10],
  ["veh.sedan", 4, 12],
];
/** Extra vehicles that run the East–West Road end to end (over the flyover) in both directions. */
const THROUGH: [string, number, number][] = [
  ["veh.sedan", 3, 13],
  ["veh.suv", 2, 12.5],
  ["pf.danfo", 2, 11],
  ["veh.taxi", 1, 12],
];

export function buildTraffic(lib: AssetLibrary, count = FLEET.length): TrafficHandle {
  const group = new THREE.Group();
  group.name = "traffic";
  const graph = buildRoadGraph(WORLD);
  const rand = rng(31);
  // Only nodes on the connected network make useful trip ends.
  const nodes = graph.nodes.map((_, i) => i).filter((i) => (graph.adj.get(i)?.length ?? 0) > 0);

  const hwy = WORLD.roads.find((r) => r.id === "hwy");
  const hwyEnds = hwy ? nodes.filter((i) => Math.abs(graph.nodes[i]!.z - (hwy.rect.z + hwy.rect.d / 2)) < 1 && (graph.nodes[i]!.x < 200 || graph.nodes[i]!.x > 480)) : [];
  const newTrip = (d: Driver) => {
    for (let tries = 0; tries < 6; tries++) {
      const here = graph.nodes[d.node]!;
      const pool = d.corridor && hwyEnds.length ? hwyEnds.filter((i) => (here.x < 340 ? graph.nodes[i]!.x > 480 : graph.nodes[i]!.x < 200)) : nodes;
      const to = pool[Math.floor(rand() * pool.length)]!;
      if (to === d.node) continue;
      const r = routeBetween(graph, graph.nodes[d.node]!, graph.nodes[to]!);
      if (!r || r.length < 40) continue;
      d.route = r.points;
      d.length = polylineLength(r.points);
      d.s = 0;
      d.node = to;
      return;
    }
    d.s = 0;
  };

  const drivers: Driver[] = [];
  const fleet: [string, number, number, boolean][] = [...FLEET.slice(0, count).map((v): [string, number, number, boolean] => [...v, false]), ...THROUGH.slice(0, Math.max(1, Math.round(count / 4))).map((v): [string, number, number, boolean] => [...v, true])];
  for (const [model, variant, speed, corridor] of fleet) {
    let obj: THREE.Object3D;
    try {
      obj = makeVehicle(lib, model, variant);
    } catch {
      continue; // model missing: skip this one
    }
    group.add(obj);
    const startPool = corridor && hwyEnds.length ? hwyEnds : nodes;
    const d: Driver = { obj, speed, route: [], length: 0, s: 0, node: startPool[Math.floor(rand() * startPool.length)]!, corridor };
    obj.rotation.order = "YXZ"; // heading, then pitch on ramps
    newTrip(d);
    d.s = rand() * d.length; // spread out along their first trips
    drivers.push(d);
  }

  // A canoe paddling up and down the creek (authored in New Creek's local frame).
  let canoe: THREE.Object3D | null = null;
  let canoeS = 0;
  try {
    canoe = makeVehicle(lib, "nat.canoe", 0, false);
    group.add(canoe);
  } catch {
    canoe = null;
  }

  return {
    group,
    update(dt: number) {
      for (const d of drivers) {
        d.s += d.speed * dt;
        if (d.s >= d.length) newTrip(d);
        if (!d.route.length) continue;
        const p = pointAlong(d.route, d.s);
        // On the flyover the road surface is raised; pitch the nose to the slope (frame-rate independent).
        const y = p.y; // the route carries the deck height (ground traffic under the deck stays at 0)
        const ahead = pointAlong(d.route, Math.min(d.length, d.s + 2));
        const pitch = -Math.atan2(ahead.y - y, 2);
        d.obj.position.set(p.x, y, p.z);
        d.obj.rotation.x += (pitch - d.obj.rotation.x) * Math.min(1, dt * 10);
        // Ease the heading so corners read as turns, not snaps.
        const dh = Math.atan2(Math.sin(p.heading - d.obj.rotation.y), Math.cos(p.heading - d.obj.rotation.y));
        d.obj.rotation.y += dh * Math.min(1, dt * 8);
      }
      if (canoe) {
        canoeS = (canoeS + 1.6 * dt) % 220;
        const t = canoeS / 220;
        const up = t < 0.5;
        const k = up ? t * 2 : 2 - t * 2;
        canoe.position.set(190 + Math.sin(k * 6) * 1.2, -0.95, NEW_CREEK_OFFSET.z + 165 - k * 120);
        canoe.rotation.y = up ? Math.PI : 0;
      }
    },
  };
}
