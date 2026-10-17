// Airport rendering: runway 03/21 with markings, the parallel taxiway, apron stands, approach lights,
// a windsock, parked aircraft, and one airliner that loops through a full day-in-the-life — parked → taxi →
// line up → take-off roll → climb-out → (far away, beyond the fog) → approach → touchdown → roll-out →
// taxi back. Every transition is continuous, so aircraft never pop in or out near the camera.
// The same path functions drive the player's own flights.
import * as THREE from "three";
import type { AssetLibrary } from "./assets";
import {
  A,
  APRON_JOIN,
  CYCLE_S,
  PARKED_STAND,
  TAXILANE_OFFSET,
  PLAYER_STAND,
  RWY_C,
  RWY_DIR,
  RWY_END,
  THRESHOLD,
  TWY_A,
  TWY_B,
  TWY_C,
  ambientState,
  landingPose,
  takeoffPose,
  taxiInPath,
  taxiOutPath,
  taxiPose,
  yawOf,
  type Pose,
} from "./flightPaths";
import { makeVehicle } from "./traffic";

export { PLAYER_STAND, RWY_DIR, THRESHOLD, landingPose, takeoffPose, taxiInPath, taxiOutPath, taxiPose, type Pose };
const DEG = Math.PI / 180;
type V2 = THREE.Vector2;

// ---------------------------------------------------------------- static airport dressing

function runwayTexture(): THREE.CanvasTexture {
  const W = 128;
  const H = 1024;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#3b3d40";
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},0.05)`;
    g.fillRect(Math.random() * W, Math.random() * H, 2, 2);
  }
  g.fillStyle = "#f1f5f9";
  // Edge lines, centreline dashes, threshold piano keys and the designators.
  g.fillRect(4, 0, 2, H);
  g.fillRect(W - 6, 0, 2, H);
  for (let y = 90; y < H - 90; y += 36) g.fillRect(W / 2 - 1, y, 2, 18);
  for (const y0 of [8, H - 38]) for (let x = 12; x < W - 12; x += 13) if (Math.abs(x + 4 - W / 2) > 8) g.fillRect(x, y0, 8, 30);
  g.font = "bold 34px system-ui, sans-serif";
  g.textAlign = "center";
  g.save();
  g.translate(W / 2, H - 52);
  // Each end shows the number aircraft read as they approach it: "03" at the south-west threshold
  // (landing towards 030°), "21" at the north-east end.
  g.fillText("21", 0, 0);
  g.restore();
  g.save();
  g.translate(W / 2, 52);
  g.rotate(Math.PI);
  g.fillText("03", 0, 0);
  g.restore();
  // Touchdown zone bars.
  for (const y of [H - 130, H - 170, 130, 170]) {
    g.fillRect(24, y, 10, 22);
    g.fillRect(W - 34, y, 10, 22);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Surface stack (no two coplanar): apron 0.02 < private pad 0.026 < runway shoulders 0.029 < connectors 0.032 < taxiway 0.038 <
// taxiway line / stand lines 0.044 < runway 0.05. Markings also use polygon offset so they never shimmer.
const Y = { apron: 0.02, pad: 0.026, shoulder: 0.029, connector: 0.032, taxiway: 0.038, line: 0.044, runway: 0.05 } as const;
const decal = <T extends THREE.Material>(m: T): T => {
  m.polygonOffset = true;
  m.polygonOffsetFactor = -1;
  m.polygonOffsetUnits = -1;
  return m;
};

function strip(len: number, width: number, centre: V2, mat: THREE.Material, y: number) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len).rotateX(-Math.PI / 2), mat);
  m.position.set(centre.x, y, centre.y);
  // Plane's long axis is z; point it along the runway direction.
  m.rotation.y = yawOf(RWY_DIR.x, RWY_DIR.y);
  m.receiveShadow = true;
  return m;
}

export interface AirportHandle {
  group: THREE.Group;
  update(dt: number, night: number, focus?: THREE.Vector3, nowMs?: number): void;
}

export function buildAirport(lib: AssetLibrary): AirportHandle {
  const group = new THREE.Group();
  group.name = "airport";
  const rwyMat = new THREE.MeshLambertMaterial({ map: runwayTexture() });
  group.add(strip(A.runway.length, A.runway.width, RWY_C, rwyMat, Y.runway));
  // Runway shoulders (lighter, 3 m each side) so the edge reads against the grass.
  const shoulderMat = new THREE.MeshLambertMaterial({ color: "#6b6f74" });
  group.add(strip(A.runway.length, A.runway.width + 6, RWY_C, shoulderMat, Y.shoulder));
  const twyMat = new THREE.MeshLambertMaterial({ color: "#45484c" });
  const conMat = new THREE.MeshLambertMaterial({ color: "#45484c" });
  group.add(strip(A.taxiway.length, A.taxiway.width, TWY_C, twyMat, Y.taxiway));
  // Yellow taxiway centreline.
  const yellow = decal(new THREE.MeshBasicMaterial({ color: "#facc15" }));
  group.add(strip(A.taxiway.length, 0.35, TWY_C, yellow, Y.line));
  // Connectors: apron ↔ taxiway, taxiway ends ↔ runway.
  const connect = (a: V2, b: V2, w: number) => {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2), conMat);
    const c = a.clone().add(b).multiplyScalar(0.5);
    m.position.set(c.x, Y.connector, c.y);
    m.rotation.y = yawOf(b.x - a.x, b.y - a.y);
    m.receiveShadow = true;
    group.add(m);
    // Centreline on the connector too.
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.35, len).rotateX(-Math.PI / 2), yellow);
    l.position.set(c.x, Y.line, c.y);
    l.rotation.y = m.rotation.y;
    group.add(l);
  };
  connect(APRON_JOIN, new THREE.Vector2(A.apron.x + 14, A.apron.z + 12), 14);
  connect(TWY_A, THRESHOLD, 14);
  connect(TWY_B, RWY_END.clone().addScaledVector(RWY_DIR, -24), 14);
  // Apron concrete with stand markings.
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(A.apron.w, A.apron.d).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#a8a59d" }));
  apron.position.set(A.apron.x + A.apron.w / 2, Y.apron, A.apron.z + A.apron.d / 2);
  apron.receiveShadow = true;
  group.add(apron);
  // Stand lead-in lines (from the taxilane to the stop bar) and the taxilane itself.
  const lineMat = yellow;
  for (const s of A.stands) {
    const len = 30;
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.3, len).rotateX(-Math.PI / 2), lineMat);
    l.position.set(s.x, Y.line, s.z - len / 2 + 6);
    group.add(l);
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(4, 0.4).rotateX(-Math.PI / 2), lineMat);
    bar.position.set(s.x, Y.line, s.z + 6);
    group.add(bar);
  }
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(A.apron.w - 8, 0.3).rotateX(-Math.PI / 2), lineMat);
  lane.position.set(A.apron.x + A.apron.w / 2 + 4, Y.line, A.stands[0]!.z - TAXILANE_OFFSET);
  group.add(lane);
  for (const s of A.privateStands) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 14).rotateX(-Math.PI / 2), lineMat);
    l.position.set(s.x, Y.line, s.z);
    l.rotation.y = Math.PI - s.heading * DEG;
    group.add(l);
  }
  // Private-aviation pad (concrete under the private stands).
  const pa = new THREE.Mesh(new THREE.PlaneGeometry(26, 56).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#9c9a93" }));
  pa.position.set(A.privateStands[1]!.x, Y.pad, A.privateStands[1]!.z);
  pa.receiveShadow = true;
  group.add(pa);

  // Approach lights and runway edge lights (glow after dark).
  const lightMat = new THREE.MeshBasicMaterial({ color: "#fde68a", transparent: true, opacity: 0.3 });
  const lightGeo = new THREE.BoxGeometry(0.4, 0.25, 0.4);
  const lights = new THREE.InstancedMesh(lightGeo, lightMat, 64);
  let n = 0;
  const m4 = new THREE.Matrix4();
  for (let i = 1; i <= 8; i++) {
    const p = THRESHOLD.clone().addScaledVector(RWY_DIR, -i * 8);
    m4.makeTranslation(p.x, 0.15, p.y);
    lights.setMatrixAt(n++, m4);
  }
  const side = new THREE.Vector2(-RWY_DIR.y, RWY_DIR.x);
  for (let i = 0; i <= 13; i++) {
    for (const sgn of [-1, 1]) {
      const p = THRESHOLD.clone().addScaledVector(RWY_DIR, (i * A.runway.length) / 13).addScaledVector(side, (sgn * A.runway.width) / 2 + sgn * 0.6);
      m4.makeTranslation(p.x, 0.15, p.y);
      if (n < 64) lights.setMatrixAt(n++, m4);
    }
  }
  lights.count = n;
  group.add(lights);

  // Windsock beside the threshold.
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 6, 8), new THREE.MeshLambertMaterial({ color: "#e5e7eb" }));
  const wsPos = THRESHOLD.clone().addScaledVector(side, -24).addScaledVector(RWY_DIR, 30);
  pole.position.set(wsPos.x, 3, wsPos.y);
  const sock = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.6, 10, 1, true).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#f97316", side: THREE.DoubleSide }));
  sock.position.set(wsPos.x + 1.3, 5.7, wsPos.y);
  group.add(pole, sock);

  // Parked aircraft: two private jets and one airliner at the gate.
  const parked = (model: string, x: number, z: number, headingDeg: number, variant = 0) => {
    try {
      const o = makeVehicle(lib, model, variant);
      o.position.set(x, 0, z);
      o.rotation.y = Math.PI - headingDeg * DEG;
      group.add(o);
    } catch {
      /* prefab missing */
    }
  };
  parked("pf.bizjet", A.privateStands[0]!.x, A.privateStands[0]!.z, A.privateStands[0]!.heading, 1);
  parked("pf.bizjet", A.privateStands[2]!.x, A.privateStands[2]!.z, A.privateStands[2]!.heading, 2);
  // A second airliner parked nose-in at stand 1 (another livery); stand 2 is for player flights.
  parked("pf.airliner", A.stands[PARKED_STAND]!.x, A.stands[PARKED_STAND]!.z, A.stands[PARKED_STAND]!.heading, 1);

  // The looping airliner.
  let jet: THREE.Object3D | null = null;
  try {
    jet = makeVehicle(lib, "pf.airliner", 0, false);
    group.add(jet);
  } catch {
    jet = null;
  }
  // Schedule time comes from the server-corrected clock passed in by the caller (so every viewer sees the
  // same aircraft at the same moment, and returning to the airport after a while shows it where it should
  // be — never a teleport on screen). Tests can pin it to any point in the cycle.
  let yaw: number | null = null;
  let wasVisible = false;
  return {
    group,
    update(dt: number, night: number, focus?: THREE.Vector3, nowMs = Date.now()) {
      lightMat.opacity = 0.25 + night * 0.75;
      sock.rotation.y = Math.sin(performance.now() / 2400) * 0.25;
      if (!jet) return;
      // Far from the airport: skip the pose work (the schedule keeps running from the clock).
      if (focus && Math.hypot(focus.x - A.runway.x, focus.z - A.runway.z) > 700) {
        wasVisible = false;
        return;
      }
      const st = ambientState(nowMs / 1000);
      jet.visible = st.visible;
      // Ease heading changes so taxiway corners turn smoothly; snap when the airport has just come into view.
      if (yaw === null || !wasVisible) yaw = st.pose.yaw;
      const rate = st.phase === "takeoff" || st.phase === "landing" ? 8.8 : 2.2;
      yaw += Math.atan2(Math.sin(st.pose.yaw - yaw), Math.cos(st.pose.yaw - yaw)) * Math.min(1, dt * rate);
      applyPose(jet, { ...st.pose, yaw });
      wasVisible = true;
    },
  };
}

/** Place an aircraft object at a pose. */
export function applyPose(o: THREE.Object3D, p: Pose) {
  o.position.set(p.x, p.y, p.z);
  o.rotation.set(0, 0, 0);
  o.rotateY(p.yaw);
  o.rotateX(-p.pitch);
}

export { CYCLE_S };
