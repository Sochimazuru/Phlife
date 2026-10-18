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
  /** Advance traffic. `people` are standing/walking players (metres); vehicles stop for them and for each other.
   *  `me` is the local player: a vehicle held up by them sounds its horn (rate-limited) via `onHorn`. */
  update(dt: number, ctx?: { people?: readonly { x: number; z: number }[]; me?: { x: number; z: number } | null; onHorn?: () => void }): void;
  /** Is (x, z) inside a vehicle's body (plus `r`)? Players can't walk through vehicles. */
  occupied(x: number, z: number, r?: number): boolean;
  /** Diagnostics: vehicles, how many are moving or held up, horns sounded, and overlapping vehicle pairs. */
  stats(): { vehicles: number; moving: number; heldByPerson: number; heldByVehicle: number; horns: number; overlaps: number; positions: { x: number; z: number; v: number }[] };
}

/** Car-following: a vehicle keeps its length plus this gap to whatever is in its lane ahead. */
const GAP_M = 2.5;
const LOOK_M = 18;
const LANE_HALF_M = 1.6;
/** Waiting longer than this on another vehicle (not a person) at a junction: the lower-priority one goes. */
const DEADLOCK_S = 6;
const HORN_AFTER_S = 1.2;
const HORN_EVERY_S = 10;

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
  /** Cruising speed (m/s) and current speed. */
  speed: number;
  v: number;
  /** Body half-length and half-width (m), from the model's bounds. */
  halfL: number;
  halfW: number;
  /** Seconds spent held up by another vehicle / by a person; when the horn may sound next. */
  waitCar: number;
  waitPerson: number;
  hornAt: number;
  id: number;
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
    const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
    const d: Driver = { obj, speed, v: speed, halfL: Math.max(0.6, size.z / 2.6), halfW: Math.max(0.4, size.x / 2.6), waitCar: 0, waitPerson: 0, hornAt: 0, id: drivers.length, route: [], length: 0, s: 0, node: startPool[Math.floor(rand() * startPool.length)]!, corridor };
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

  let clock = 0;
  let lastHorn = -99;
  let horns = 0;
  /** Distance along `d`'s heading to the nearest thing in its lane ahead, or Infinity. */
  const clearance = (d: Driver, hx: number, hz: number, px: number, pz: number, r: number) => {
    const dx = px - d.obj.position.x;
    const dz = pz - d.obj.position.z;
    const along = dx * hx + dz * hz;
    if (along <= 0 || along > LOOK_M) return Infinity;
    const side = Math.abs(dx * hz - dz * hx);
    return side <= LANE_HALF_M + r ? along - r : Infinity;
  };

  return {
    group,
    stats() {
      let overlaps = 0;
      for (let i = 0; i < drivers.length; i++)
        for (let j = i + 1; j < drivers.length; j++) {
          const a = drivers[i]!;
          const b = drivers[j]!;
          if (Math.abs(a.obj.position.y - b.obj.position.y) > 2) continue; // one on the flyover deck, one under it
          if (a.obj.position.distanceTo(b.obj.position) < Math.min(a.halfW, b.halfW) * 1.6) overlaps++;
        }
      return {
        vehicles: drivers.length,
        moving: drivers.filter((d) => d.v > 0.3).length,
        heldByPerson: drivers.filter((d) => d.waitPerson > 0).length,
        heldByVehicle: drivers.filter((d) => d.waitCar > 0).length,
        horns,
        overlaps,
        positions: drivers.map((d) => ({ x: d.obj.position.x, z: d.obj.position.z, v: d.v })),
      };
    },
    occupied(x: number, z: number, r = 0.3) {
      for (const d of drivers) {
        const h = d.obj.rotation.y;
        const dx = x - d.obj.position.x;
        const dz = z - d.obj.position.z;
        // Into the vehicle's frame (front is +z at heading 0).
        const lz = dx * Math.sin(h) + dz * Math.cos(h);
        const lx = dx * Math.cos(h) - dz * Math.sin(h);
        if (Math.abs(lx) < d.halfW + r && Math.abs(lz) < d.halfL + r) return true;
      }
      return false;
    },
    update(dt: number, ctx = {}) {
      clock += dt;
      const people = ctx.people ?? [];
      for (const d of drivers) {
        if (!d.route.length) continue;
        const h = d.obj.rotation.y;
        const hx = Math.sin(h);
        const hz = Math.cos(h);
        // Nearest obstacle ahead in this lane: a person (always waited for) or a vehicle.
        let person = Infinity;
        let meAhead = false;
        for (const p of people) {
          const c = clearance(d, hx, hz, p.x, p.z, 0.4);
          if (c < person) {
            person = c;
            meAhead = !!ctx.me && p === ctx.me;
          }
        }
        let car = Infinity;
        let carId = -1;
        for (const o of drivers) {
          if (o === d) continue;
          const c = clearance(d, hx, hz, o.obj.position.x, o.obj.position.z, o.halfW) - o.halfL;
          // A vehicle crossing a junction ahead of us yields to the lower id after a long wait (no deadlock).
          if (c < car && !(d.waitCar > DEADLOCK_S && d.id < o.id)) {
            car = c;
            carId = o.id;
          }
        }
        const stopAt = d.halfL + GAP_M;
        const gap = Math.min(person, car);
        // Ease towards a speed that stops `stopAt` short of the obstacle; brake harder than we accelerate.
        const target = gap <= stopAt ? 0 : gap >= LOOK_M ? d.speed : d.speed * Math.min(1, (gap - stopAt) / (LOOK_M - stopAt));
        d.v += (target - d.v) * Math.min(1, dt * (target < d.v ? 6 : 1.5));
        if (d.v < 0.05 && target === 0) d.v = 0;
        const held = d.v < 0.3 && gap <= stopAt + 0.5;
        d.waitPerson = held && person <= car ? d.waitPerson + dt : 0;
        d.waitCar = held && car < person && carId >= 0 ? d.waitCar + dt : 0;
        // Held up by the local player: a short horn, then again only after a pause (and one horn at a time city-wide).
        if (meAhead && d.waitPerson > HORN_AFTER_S && clock >= d.hornAt && clock - lastHorn > 2.5) {
          d.hornAt = clock + HORN_EVERY_S;
          lastHorn = clock;
          horns += 1;
          ctx.onHorn?.();
        }
        d.s += d.v * dt;
        if (d.s >= d.length) newTrip(d);
        if (!d.route.length) continue;
        if (d.v === 0 && d.s > 0) continue; // stopped: hold position and heading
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
