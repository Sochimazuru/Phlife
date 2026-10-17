// The flight cinematic's "away from Port Harcourt" stage: a small, separate scene with a sky dome, soft
// cloud sprites, a distant ground and (for arrivals/departures at Lagos or Abuja) a generic runway. The
// aircraft stays at the origin; clouds and ground move past it, so precision never degrades. Everything is
// driven by a phase fraction from server time (no frame-rate coupling), built lazily when a flight starts
// and disposed when it ends. Low quality uses fewer clouds.
import * as THREE from "three";

export interface CruiseFrame {
  /** "cruise" | "descent" | "approach" | "touchdown" | "rollout" | "takeoff" | "climb" */
  stage: string;
  /** 0–1 within the stage. */
  f: number;
  /** Seconds since the flight started (cloud drift, lights). */
  t: number;
}

const SKY_V = "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";
const SKY_F = `uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 sunDir; varying vec3 vP;
void main(){ vec3 d = normalize(vP); float h = d.y;
  vec3 c = h > 0.0 ? mix(mid, top, smoothstep(0.0, 0.55, h)) : mix(mid, low, smoothstep(0.0, 0.25, -h));
  float s = max(dot(d, normalize(sunDir)), 0.0); c += vec3(1.0, 0.86, 0.6) * pow(s, 64.0) * 0.6 + vec3(1.0,0.9,0.7) * pow(s, 6.0) * 0.12;
  gl_FragColor = vec4(c, 1.0); }`;

function cloudTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  for (let i = 0; i < 9; i++) {
    const x = 30 + Math.random() * 68;
    const y = 44 + Math.random() * 40;
    const r = 22 + Math.random() * 22;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.9)");
    grad.addColorStop(0.6, "rgba(255,255,255,0.45)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class CruiseScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
  private clouds: THREE.Sprite[] = [];
  private ground: THREE.Mesh;
  private runway: THREE.Group;
  private plane: THREE.Object3D;
  private lights: { mesh: THREE.Mesh; kind: "red" | "green" | "strobe" | "beacon" }[] = [];
  private disposables: { dispose(): void }[] = [];

  constructor(aircraft: THREE.Object3D, opts: { low: boolean; arrivalCity?: string }) {
    const sky = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { top: { value: new THREE.Color("#2f6db3") }, mid: { value: new THREE.Color("#a9cbe8") }, low: { value: new THREE.Color("#8fa7b4") }, sunDir: { value: new THREE.Vector3(0.6, 0.35, -0.7) } },
      vertexShader: SKY_V,
      fragmentShader: SKY_F,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 32, 16), sky);
    this.scene.add(dome);
    this.disposables.push(dome.geometry, sky);
    this.scene.fog = new THREE.Fog("#b9d2e4", 900, 3800);
    this.scene.add(new THREE.HemisphereLight("#e8f2ff", "#6b7a5a", 1.4));
    const sun = new THREE.DirectionalLight("#fff1d6", 2.2);
    sun.position.set(300, 400, -200);
    this.scene.add(sun);

    // Distant ground: a big plane far below (fogged), raised during approach.
    const gmat = new THREE.MeshLambertMaterial({ color: "#5d7a43" });
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), gmat);
    this.ground.position.y = -1400;
    this.scene.add(this.ground);
    this.disposables.push(this.ground.geometry, gmat);

    // A generic runway (for non-Port Harcourt airports): asphalt strip with centreline dashes and edge lights.
    this.runway = new THREE.Group();
    const asphalt = new THREE.MeshLambertMaterial({ color: "#3b3d40" });
    const paint = new THREE.MeshBasicMaterial({ color: "#f1f5f9" });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(45, 2400).rotateX(-Math.PI / 2), asphalt);
    strip.position.y = 0.3;
    this.runway.add(strip);
    const dashGeo = new THREE.PlaneGeometry(1, 24).rotateX(-Math.PI / 2);
    for (let z = -1150; z < 1150; z += 60) {
      const d = new THREE.Mesh(dashGeo, paint);
      d.position.set(0, 0.35, z);
      this.runway.add(d);
    }
    this.runway.visible = false;
    this.scene.add(this.runway);
    this.disposables.push(strip.geometry, asphalt, paint, dashGeo);

    // Clouds: two soft layers of sprites, below and around the aircraft.
    const tex = cloudTexture();
    this.disposables.push(tex);
    const n = opts.low ? 18 : 40;
    for (let i = 0; i < n; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.85, fog: true });
      const s = new THREE.Sprite(m);
      const big = 260 + Math.random() * 380;
      s.scale.set(big, big * 0.42, 1);
      s.position.set((Math.random() - 0.5) * 2600, i % 3 === 0 ? 40 + Math.random() * 160 : -120 - Math.random() * 260, (Math.random() - 0.5) * 3600);
      this.clouds.push(s);
      this.scene.add(s);
      this.disposables.push(m);
    }

    this.plane = aircraft;
    this.scene.add(aircraft);
    // Navigation lights: red (left wingtip), green (right), white tail strobe, red beacon on top.
    const add = (kind: "red" | "green" | "strobe" | "beacon", x: number, y: number, z: number, color: string) => {
      const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), mat);
      mesh.position.set(x, y, z);
      aircraft.add(mesh);
      this.lights.push({ mesh, kind });
      this.disposables.push(mesh.geometry, mat);
    };
    // Positions for the regional jet (≈29 m long, ≈21 m span after scaling), nose +z.
    add("red", -10.4, 2.5, -4.2, "#ff2d2d");
    add("green", 10.4, 2.5, -4.2, "#2dff6a");
    add("strobe", 0, 3.3, -14.2, "#ffffff");
    add("beacon", 0, 4.05, 1.5, "#ff3b30");
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /** Pose everything for this moment of the flight. Pure function of the frame (time-based). */
  update(fr: CruiseFrame) {
    const { stage, f, t } = fr;
    const speed = stage === "rollout" ? 60 * (1 - f) : stage === "touchdown" ? 70 : 230; // m/s, illustrative
    // Aircraft attitude: climb nose-up, descent slightly nose-down, flare before touchdown.
    let pitch = 0;
    let altitude = 0; // the ground's offset below the aircraft (m)
    const cruiseAlt = 1400;
    if (stage === "climb") {
      pitch = 0.16 * (1 - f * 0.6);
      altitude = 40 + cruiseAlt * f;
    } else if (stage === "cruise") altitude = cruiseAlt;
    else if (stage === "descent") {
      pitch = -0.05;
      altitude = cruiseAlt - (cruiseAlt - 420) * f;
    } else if (stage === "approach") {
      pitch = f > 0.85 ? 0.06 : -0.03;
      altitude = 420 * (1 - f) * (1 - f) + 0.5 * f; // eases onto the glide path; wheels just above at the end
    } else if (stage === "touchdown") {
      pitch = 0.05 * (1 - f); // main gear first, then the nose comes down
      altitude = 0.5 * (1 - f);
    } else if (stage === "rollout") altitude = 0;
    else if (stage === "takeoff") {
      altitude = Math.max(0, f - 0.65) * 120;
      pitch = f > 0.6 ? Math.min(0.2, (f - 0.6) * 0.6) : 0;
    }
    this.plane.position.set(0, 0, 0);
    this.plane.rotation.set(-pitch, 0, Math.sin(t * 0.35) * (stage === "cruise" ? 0.02 : 0.005));
    const onGround = stage === "approach" || stage === "touchdown" || stage === "rollout" || stage === "takeoff";
    // The model's wheels sit at y = 0, so the runway surface is exactly `altitude` below the aircraft origin.
    this.ground.position.y = -altitude - 0.6;
    this.runway.visible = onGround;
    if (onGround) {
      // Runway moves under the aircraft along −z as it flies forward (+z is the nose).
      const along = stage === "approach" ? -1100 - 2600 * (1 - f) : stage === "takeoff" ? -900 + 1100 * f * f : stage === "touchdown" ? -1000 + 250 * f : -750 + 450 * (1 - (1 - f) * (1 - f));
      this.runway.position.set(0, -altitude - 0.36, -along); // dashes end 1 cm under the tyres, strip 5 cm below them
    }
    // Clouds drift past (wrap around), fading near the ground stages.
    const drift = (t * speed) % 3600;
    for (let i = 0; i < this.clouds.length; i++) {
      const c = this.clouds[i]!;
      const base = (i * 977) % 3600;
      c.position.z = (((base - drift) % 3600) + 3600) % 3600 - 1800;
      (c.material as THREE.SpriteMaterial).opacity = onGround ? 0.2 : stage === "descent" ? 0.85 * (1 - f * 0.6) : 0.85;
    }
    // Cinematic camera: slow orbit from a rear three-quarter to a side view, a little above.
    const a = stage === "cruise" ? 2.4 + Math.sin(t * 0.08) * 0.9 : onGround ? 2.75 : 2.55;
    const dist = stage === "cruise" ? 46 : 38;
    this.camera.position.set(Math.sin(a) * dist, 8 + (stage === "cruise" ? 4 : 2), Math.cos(a) * dist);
    this.camera.lookAt(0, 2, 4);
    // Lights: steady red/green, white strobe double-flash, red beacon pulse.
    const ph = t % 1.2;
    for (const l of this.lights) {
      if (l.kind === "strobe") l.mesh.visible = ph < 0.06 || (ph > 0.14 && ph < 0.2);
      else if (l.kind === "beacon") l.mesh.visible = (t % 1.0) < 0.12;
    }
  }

  /** Illustrative instrument values (not real aviation data). */
  instruments(stage: string, f: number) {
    const alt = stage === "cruise" ? 33000 : stage === "climb" ? Math.round(1500 + 31500 * f) : stage === "descent" ? Math.round(33000 - 27000 * f) : stage === "approach" ? Math.round(6000 * (1 - f)) : stage === "takeoff" ? Math.round(Math.max(0, f - 0.65) * 4000) : 0;
    const kt = stage === "cruise" ? 450 : stage === "climb" ? Math.round(180 + 270 * f) : stage === "descent" ? Math.round(450 - 200 * f) : stage === "approach" ? Math.round(250 - 110 * f) : stage === "takeoff" ? Math.round(150 * f) : stage === "touchdown" ? 135 : Math.round(130 * (1 - f));
    return { altitudeFt: Math.round(alt / 100) * 100, speedKt: kt };
  }

  dispose() {
    this.plane.removeFromParent();
    for (const l of this.lights) l.mesh.removeFromParent();
    for (const d of this.disposables) d.dispose();
    this.scene.clear();
  }
}
