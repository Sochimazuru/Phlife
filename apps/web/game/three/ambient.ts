// Ambient pedestrians (client-only, cosmetic): townspeople walking the sidewalks, traders at the market,
// customers at the bole spot, keke drivers waiting and people resting on promenade benches. They have
// no names, no collision and are never sent to or validated by the server.
import * as THREE from "three";
import { BODY_BUILDS, BOTTOMS, BOTTOM_COLORS, DENIM_COLORS, HAIR_COLORS, HAIR_STYLES, NEW_CREEK_OFFSET, OUTFITS, SKIN_TONES, TOPS, TOP_COLORS, WORLD, rng, sidewalks, type Appearance, type Rect } from "@phlife/shared";

/** New Creek coordinates below are authored in its local frame; this moves them into the city. */
const OZ = NEW_CREEK_OFFSET.z;
import type { AssetLibrary } from "./assets";
import { Avatar } from "./avatar";
import { KERB_H } from "./coords";

interface Walker {
  /** Built the first time the camera comes near (see update): startup never pays for distant people. */
  avatar: Avatar | null;
  look: [Appearance, string];
  a: THREE.Vector2;
  b: THREE.Vector2;
  t: number;
  dir: 1 | -1;
  speed: number;
  len: number;
  y: number;
}

export interface AmbientHandle {
  group: THREE.Group;
  update(dt: number, focus: THREE.Vector3): void;
}

export function buildAmbient(lib: AssetLibrary, count = 16): AmbientHandle {
  const group = new THREE.Group();
  group.name = "ambient-people";
  const rand = rng(2024);
  const pick = <T>(l: readonly T[]) => l[Math.floor(rand() * l.length)]!;
  // Everyday clothes chosen from the same wardrobe as players; now and then a shop outfit (hi-vis, Ankara…).
  const look = (): [Appearance, string] => {
    const bottom = pick(BOTTOMS).id;
    return [
      {
        body: rand() < 0.5 ? "a" : "b",
        build: pick(BODY_BUILDS),
        skin: pick(SKIN_TONES),
        hair: pick(HAIR_STYLES),
        hairColor: pick(HAIR_COLORS.slice(0, 2)),
        top: pick(TOPS).id,
        topColor: pick(TOP_COLORS),
        bottom,
        bottomColor: bottom === "jeans" ? pick(DENIM_COLORS) : pick(BOTTOM_COLORS),
        accessories: rand() < 0.25 ? [pick(["sunglasses", "watch", "chain", "earrings"])] : [],
      },
      rand() < 0.25 ? pick(OUTFITS).id : "plain_tee",
    ];
  };
  const person = ([a, o]: [Appearance, string]) => {
    const av = new Avatar(lib, a, o);
    av.setShadow(false);
    group.add(av.root);
    return av;
  };
  /** People are created lazily, a couple per frame, only when the camera is near enough to see them. */
  const PER_FRAME = 2;
  let built = 0;

  // Walkers: along the centre line of the longer sidewalks, back and forth.
  const lanes: Rect[] = WORLD.roads.flatMap((r) => sidewalks(r, WORLD.roads)).filter((r) => Math.max(r.w, r.d) > 24 && Math.min(r.w, r.d) >= 1.4);
  const walkers: Walker[] = [];
  for (let i = 0; i < count; i++) {
    const r = lanes[Math.floor(rand() * lanes.length)]!;
    const alongX = r.w > r.d;
    const off = (rand() - 0.5) * Math.min(r.w, r.d) * 0.5;
    const a = alongX ? new THREE.Vector2(r.x + 1, r.z + r.d / 2 + off) : new THREE.Vector2(r.x + r.w / 2 + off, r.z + 1);
    const b = alongX ? new THREE.Vector2(r.x + r.w - 1, r.z + r.d / 2 + off) : new THREE.Vector2(r.x + r.w / 2 + off, r.z + r.d - 1);
    walkers.push({ avatar: null, look: look(), a, b, t: rand(), dir: rand() < 0.5 ? 1 : -1, speed: 1.2 + rand() * 0.5, len: a.distanceTo(b), y: KERB_H });
  }
  // Promenade strollers.
  for (let i = 0; i < 5; i++) {
    const z = OZ + 142 + rand() * 6;
    walkers.push({ avatar: null, look: look(), a: new THREE.Vector2(22, z), b: new THREE.Vector2(182, z), t: rand(), dir: rand() < 0.5 ? 1 : -1, speed: 1.0 + rand() * 0.4, len: 160, y: 0 });
  }

  // Idle groups: [x, z, facing radians, pose]
  const idle: [number, number, number, string | null][] = [
    [129.5, 108.5, Math.PI, null], // bole spot customers
    [131, 112, 0, "sit"],
    [135.5, 112.4, 0, "sit"],
    [127, 104, 0, null], // the griller
    [34, 125.6, Math.PI, null], // market traders behind tables
    [56, 125.6, Math.PI, null],
    [78, 125.6, Math.PI, null],
    [45, 134.6, 0, null],
    [124, 125, Math.PI, null], // keke drivers chatting
    [126, 124.4, -Math.PI / 2, null],
    [62, 147.4, 0, "sit"], // resting on promenade benches
    [94.5, 147.4, 0, "sit"],
    [143.5, 147.4, 0, "sit"],
  ];
  const idlers: { at: THREE.Vector3; heading: number; pose: string | null; look: [Appearance, string]; avatar: Avatar | null; phase: number }[] = idle.map(([x, lz, heading, pose]) => ({
    at: new THREE.Vector3(x, pose === "sit" ? 0.05 : 0, lz + OZ),
    heading,
    pose,
    look: look(),
    avatar: null,
    phase: rand() * 2,
  }));

  const tmp = new THREE.Vector2();
  return {
    group,
    update(dt: number, focus: THREE.Vector3) {
      built = 0;
      for (const w of walkers) {
        w.t += (w.dir * w.speed * dt) / w.len;
        if (w.t > 1) {
          w.t = 1;
          w.dir = -1;
        } else if (w.t < 0) {
          w.t = 0;
          w.dir = 1;
        }
        tmp.lerpVectors(w.a, w.b, w.t);
        // Animate only people near the camera; distant ones still move but skip skinning updates.
        const near = Math.hypot(tmp.x - focus.x, tmp.y - focus.z) < 110;
        if (!w.avatar) {
          if (!near || built >= PER_FRAME) continue;
          w.avatar = person(w.look);
          built++;
          w.avatar.setPosition(tmp.x, tmp.y, w.y);
          w.avatar.update(0); // first step registers the position, not a walk
        }
        w.avatar.setPosition(tmp.x, tmp.y, w.y);
        w.avatar.root.visible = near;
        if (near) w.avatar.update(dt);
      }
      for (const a of idlers) {
        const near = Math.hypot(a.at.x - focus.x, a.at.z - focus.z) < 110;
        if (!a.avatar) {
          if (!near || built >= PER_FRAME) continue;
          a.avatar = person(a.look);
          built++;
          a.avatar.setPosition(a.at.x, a.at.z, a.at.y);
          a.avatar.setHeading(a.heading);
          a.avatar.setPose(a.pose);
          a.avatar.update(a.phase);
        }
        a.avatar.root.visible = near;
        if (near) a.avatar.update(dt);
      }
    },
  };
}
