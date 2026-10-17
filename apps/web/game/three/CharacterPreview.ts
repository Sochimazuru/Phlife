// The character on its own stage, for the creator and the in-game mirror. Loads only the people kits; the same
// Avatar as in the world, so what you pick is what walks. The camera frames the whole character (or the face)
// for the box it is in, and moves between front, three-quarter, side and back views with a short ease.
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { Appearance } from "@phlife/shared";
import { AssetLibrary } from "./assets";
import { Avatar } from "./avatar";

const DISC_R = 0.62;
const POP_MS = 220;
const REDUCED_MOTION = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export type PreviewView = "front" | "three" | "side" | "back";
export type PreviewFocus = "full" | "face";
const HEADINGS: Record<PreviewView, number> = { front: 0, three: 0.55, side: Math.PI / 2, back: Math.PI };

export class CharacterPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  private avatar: Avatar | null = null;
  private lib: AssetLibrary | null = null;
  private timer = new THREE.Timer();
  private look: { a: Appearance; outfit: string } | null = null;
  private resize: ResizeObserver;
  private envRT: THREE.WebGLRenderTarget | null = null;
  /** Called once the character is on stage. */
  onReady?: () => void;

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    host.appendChild(this.renderer.domElement);
    // The canvas fills the host and never sizes it: sizing the host from the canvas (as a grid item did)
    // fed the canvas width back into itself and left it at 300 or 600 px whatever the box was.
    Object.assign(this.renderer.domElement.style, { display: "block", position: "absolute", inset: "0", width: "100%", height: "100%" });
    // Soft studio light: a small room environment for the skin and fabric, a warm key, a cool rim.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    pmrem.dispose();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.65;
    this.scene.add(new THREE.HemisphereLight("#eef4ff", "#7a5c40", 0.9));
    const key = new THREE.DirectionalLight("#ffe9d2", 2.3);
    key.position.set(2.2, 4, 4.5);
    const rim = new THREE.DirectionalLight("#cfe6ff", 1.2);
    rim.position.set(-3, 3, -3.5);
    this.scene.add(key, rim);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(DISC_R, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#10201d", transparent: true, opacity: 0.14, depthWrite: false }));
    this.scene.add(disc);
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    // Drag to turn the character a full 360° (pointer capture keeps it working outside the box). Vertical
    // swipes still scroll the page on touch screens (touch-action: pan-y).
    const el = this.renderer.domElement;
    el.style.touchAction = "pan-y";
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
  }

  private dragX: number | null = null;
  private heading = HEADINGS.three;
  private targetHeading = HEADINGS.three;
  private onDown = (e: PointerEvent) => {
    this.dragX = e.clientX;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = "grabbing";
  };
  private onMove = (e: PointerEvent) => {
    if (this.dragX === null || !this.avatar) return;
    const dx = e.clientX - this.dragX;
    this.dragX = e.clientX;
    this.heading += dx * 0.012;
    this.targetHeading = this.heading;
    this.avatar.setHeading(this.heading);
    if (this.still) {
      this.avatar.update(0);
      this.drawSoon();
    }
  };
  private onUp = () => {
    this.dragX = null;
    this.renderer.domElement.style.cursor = "grab";
  };

  /** Turn to a named view (eased; instant with reduced motion). */
  setView(v: PreviewView) {
    // Take the short way round from wherever the player left it.
    let t = HEADINGS[v];
    while (t - this.heading > Math.PI) t -= Math.PI * 2;
    while (this.heading - t > Math.PI) t += Math.PI * 2;
    this.targetHeading = t;
    if (this.still || REDUCED_MOTION()) this.snapHeading();
  }
  /** Face the camera again (three-quarter view). */
  resetView() {
    this.setView("three");
  }
  private snapHeading() {
    this.heading = this.targetHeading;
    this.avatar?.setHeading(this.heading);
    this.avatar?.update(0);
    this.drawSoon();
  }

  private focus: PreviewFocus = "full";
  private camNow = { y: 0.9, look: 0.88, dist: 4 };
  private camTo = { y: 0.9, look: 0.88, dist: 4 };
  /** Frame the whole character or just the head and shoulders. */
  setFocus(f: PreviewFocus) {
    this.focus = f;
    this.frameCamera();
    if (this.still || REDUCED_MOTION()) {
      this.camNow = { ...this.camTo };
      this.applyCamera();
      this.drawSoon();
    }
  }

  /** still: draw only when something changes (no animation loop) — for in-game use beside the city's renderer. */
  still = false;
  private drawSoon() {
    if (this.still && !this.disposed && this.lib) requestAnimationFrame(() => !this.disposed && this.renderer.render(this.scene, this.camera));
  }

  async init() {
    const lib = await AssetLibrary.load(undefined, ["people-male", "people-female", "people-hair", "characters"]);
    // Closed while the models were loading: don't start a render loop on a disposed renderer.
    if (this.disposed) return;
    this.lib = lib;
    if (this.look) this.setLook(this.look.a, this.look.outfit);
    this.timer.reset();
    this.camNow = { ...this.camTo };
    this.applyCamera();
    if (this.still) this.drawSoon();
    else this.renderer.setAnimationLoop(() => this.frame());
    this.onReady?.();
  }

  setLook(a: Appearance, outfit: string) {
    this.look = { a, outfit };
    if (!this.lib) return;
    if (this.avatar && this.avatar.setLook(a, outfit)) {
      this.avatar.update(0);
      return this.drawSoon(); // same body: re-dressed in place
    }
    const swap = !!this.avatar;
    this.avatar?.dispose();
    this.avatar = new Avatar(this.lib, a, outfit);
    this.avatar.setShadow(false);
    // Stand still from the first frame (the avatar picks idle/walk from movement).
    for (let k = 0; k < 4; k++) this.avatar.update(1);
    this.avatar.setHeading(this.heading);
    this.scene.add(this.avatar.root);
    const box = new THREE.Box3().setFromObject(this.avatar.root);
    if (Number.isFinite(box.max.y) && box.max.y > 0.5) this.height = box.max.y - Math.min(0, box.min.y);
    const head = this.avatar.root.getObjectByName("Head");
    if (head) {
      this.avatar.root.updateWorldMatrix(true, true);
      this.headY = head.getWorldPosition(new THREE.Vector3()).y + 0.06; // the bone sits at the base of the skull
    } else this.headY = this.height * 0.9;
    this.frameCamera();
    if (!this.still && swap) this.popUntil = performance.now() + POP_MS;
    this.avatar.update(0.4);
    this.drawSoon();
  }

  private fit() {
    const w = this.host.clientWidth || 220;
    const h = this.host.clientHeight || 240;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.frameCamera();
    this.camNow = { ...this.camTo };
    this.applyCamera();
    this.drawSoon();
  }

  /** Character height in metres (from its bounding box once loaded) and the head bone's height. */
  private height = 1.8;
  private headY = 1.65;
  /** Pixels at the top of the box covered by the stage's own controls (view buttons, name): framed below them. */
  topReserve = 64;
  /**
   * Whole character, head to shoes, plus the floor disc, whatever the box's shape: the camera backs off until
   * both the height (with headroom) and the disc's width fit. Face: head and shoulders, eyes a third down.
   */
  private frameCamera() {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const tanV = Math.tan(half);
    const tanH = tanV * this.camera.aspect;
    // The top strip under the controls is left out: the character fits the rest and is centred in it.
    const r = THREE.MathUtils.clamp(this.topReserve / Math.max(1, this.host.clientHeight || 240), 0, 0.3);
    if (this.focus === "face") {
      // Head and shoulders, aimed at the head bone, with room above for full hair (an afro or locs stand
      // 10–12 cm proud of the head).
      const centre = this.headY + 0.02;
      const span = 0.27;
      const dist = Math.max(span / (tanV * (1 - r)), 0.22 / tanH);
      const lift = dist * tanV * r;
      this.camTo = { y: centre + 0.03 + lift, look: centre + lift, dist };
      return;
    }
    const cy = this.height * 0.5;
    const byHeight = (this.height * 0.5 * 1.07) / (tanV * (1 - r)) + DISC_R * 0.3;
    const byWidth = (DISC_R * 1.15) / tanH;
    const dist = Math.max(byHeight, byWidth);
    const lift = dist * tanV * r;
    this.camTo = { y: cy + dist * 0.06 + lift, look: cy - this.height * 0.02 + lift, dist };
  }

  private applyCamera() {
    this.camera.position.set(0, this.camNow.y, this.camNow.dist);
    this.camera.lookAt(0, this.camNow.look, 0);
    this.camera.updateProjectionMatrix();
  }

  /** New body: settle it in with a short ease instead of an instant swap (skipped in still mode). */
  private popUntil = 0;

  private frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    const k = 1 - Math.exp(-dt * 7);
    if (this.avatar) {
      if (this.dragX === null && Math.abs(this.targetHeading - this.heading) > 1e-4) {
        this.heading += (this.targetHeading - this.heading) * k;
        this.avatar.setHeading(this.heading);
      }
      this.avatar.update(dt);
      // The avatar picks its gait from movement; keep it from treating a heading change as a step.
      const left = this.popUntil - performance.now();
      const t = left > 0 && !REDUCED_MOTION() ? 1 - left / POP_MS : 1;
      this.avatar.root.scale.setScalar(0.94 + 0.06 * (1 - (1 - t) ** 3));
    }
    this.camNow.y += (this.camTo.y - this.camNow.y) * k;
    this.camNow.look += (this.camTo.look - this.camNow.look) * k;
    this.camNow.dist += (this.camTo.dist - this.camNow.dist) * k;
    this.applyCamera();
    this.renderer.render(this.scene, this.camera);
  }

  private disposed = false;

  dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resize.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener("pointerdown", this.onDown);
    el.removeEventListener("pointermove", this.onMove);
    el.removeEventListener("pointerup", this.onUp);
    el.removeEventListener("pointercancel", this.onUp);
    this.avatar?.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
    // Release the WebGL context now rather than whenever the GC gets to it (browsers cap live contexts).
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
