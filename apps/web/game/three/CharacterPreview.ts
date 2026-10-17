// A small turntable render of the player's 3D character for the creator screen. Loads only the
// character kit; the same Avatar class and recolouring as in the world, so what you pick is what walks.
import * as THREE from "three";
import type { Appearance } from "@phlife/shared";
import { AssetLibrary } from "./assets";
import { Avatar } from "./avatar";

const DISC_R = 0.85;
const POP_MS = 220;
const REDUCED_MOTION = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export class CharacterPreview {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  private avatar: Avatar | null = null;
  private lib: AssetLibrary | null = null;
  private timer = new THREE.Timer();
  private look: { a: Appearance; outfit: string } | null = null;
  private resize: ResizeObserver;

  constructor(private readonly host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    host.appendChild(this.renderer.domElement);
    // The canvas fills the host and never sizes it: sizing the host from the canvas (as a grid item did)
    // fed the canvas width back into itself and left it at 300 or 600 px whatever the box was.
    Object.assign(this.renderer.domElement.style, { display: "block", position: "absolute", inset: "0", width: "100%", height: "100%" });
    this.scene.add(new THREE.HemisphereLight("#e6f2ff", "#8a6a4a", 1.6));
    const sun = new THREE.DirectionalLight("#ffe6c2", 2.2);
    sun.position.set(3, 6, 5);
    this.scene.add(sun);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(DISC_R, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#0d1421", transparent: true, opacity: 0.12 }));
    this.scene.add(disc);
    this.frameCamera();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
    // Drag to turn the character a full 360° (pointer capture keeps it working outside the box).
    const el = this.renderer.domElement;
    el.style.touchAction = "pan-y";
    el.style.cursor = "grab";
    el.addEventListener("pointerdown", this.onDown);
    el.addEventListener("pointermove", this.onMove);
    el.addEventListener("pointerup", this.onUp);
    el.addEventListener("pointercancel", this.onUp);
  }

  private dragX: number | null = null;
  /** Once you've turned the character yourself, the idle spin stops (it stays where you leave it). */
  private userTurned = false;
  private onDown = (e: PointerEvent) => {
    this.dragX = e.clientX;
    this.renderer.domElement.setPointerCapture(e.pointerId);
    this.renderer.domElement.style.cursor = "grabbing";
  };
  private onMove = (e: PointerEvent) => {
    if (this.dragX === null || !this.avatar) return;
    const dx = e.clientX - this.dragX;
    this.dragX = e.clientX;
    this.userTurned = true;
    const m = this.avatar.root.children[0]!;
    this.avatar.setHeading(m.rotation.y + dx * 0.012);
    if (this.still) {
      this.avatar.update(0);
      this.drawSoon();
    }
  };
  private onUp = () => {
    this.dragX = null;
    this.renderer.domElement.style.cursor = "grab";
  };
  /** Face the camera again. */
  resetView() {
    this.userTurned = false;
    this.avatar?.setHeading(0.4);
    this.avatar?.update(0);
    this.drawSoon();
  }

  /** still: draw only when something changes (no idle spin) — for in-game use next to the city's own renderer. */
  still = false;
  private drawSoon() {
    if (this.still && !this.disposed && this.lib) requestAnimationFrame(() => !this.disposed && this.renderer.render(this.scene, this.camera));
  }

  async init() {
    const lib = await AssetLibrary.load(undefined, ["humans", "characters"]);
    // Closed while the models were loading: don't start a render loop on a disposed renderer.
    if (this.disposed) return;
    this.lib = lib;
    if (this.look) this.setLook(this.look.a, this.look.outfit);
    this.timer.reset();
    if (this.still) this.drawSoon();
    else this.renderer.setAnimationLoop(() => this.frame());
  }

  setLook(a: Appearance, outfit: string) {
    this.look = { a, outfit };
    if (!this.lib) return;
    if (this.avatar && this.avatar.setLook(a, outfit)) return this.drawSoon(); // same body: recoloured in place
    const heading = this.avatar?.root.children[0]?.rotation.y ?? 0.4;
    this.avatar?.dispose();
    this.avatar = new Avatar(this.lib, a, outfit);
    this.avatar.setShadow(false);
    this.avatar.setHeading(heading);
    this.scene.add(this.avatar.root);
    const box = new THREE.Box3().setFromObject(this.avatar.root);
    if (Number.isFinite(box.max.y) && box.max.y > 0.5) {
      this.height = box.max.y - Math.min(0, box.min.y);
      this.frameCamera();
    }
    if (!this.still && heading !== 0.4) this.popUntil = performance.now() + POP_MS;
    if (this.still) this.avatar.update(0);
    this.drawSoon();
  }

  private fit() {
    const w = this.host.clientWidth || 220;
    const h = this.host.clientHeight || 240;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.frameCamera();
    this.drawSoon();
  }

  /** Character height in metres (from its bounding box once loaded). */
  private height = 1.8;
  /**
   * Fit the whole character, head to shoes, plus the floor disc, whatever the box's shape: the camera backs off
   * until both the height (with headroom) and the disc's width fit, and looks at the character's middle.
   */
  private frameCamera() {
    const half = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const tanV = Math.tan(half);
    const tanH = tanV * this.camera.aspect;
    const cy = this.height * 0.5;
    const byHeight = (this.height * 0.5 * 1.16) / tanV + DISC_R * 0.5;
    const byWidth = (DISC_R * 1.08) / tanH;
    const dist = Math.max(byHeight, byWidth);
    this.camera.position.set(0, cy + dist * 0.07, dist);
    this.camera.lookAt(0, cy - this.height * 0.03, 0);
    this.camera.updateProjectionMatrix();
  }

  /** New body: settle it in with a short ease instead of an instant swap (skipped in still mode). */
  private popUntil = 0;

  private frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    if (this.avatar) {
      const m = this.avatar.root.children[0]!;
      if (!this.userTurned && this.dragX === null) this.avatar.setHeading(m.rotation.y + dt * 0.6);
      this.avatar.update(dt);
      const left = this.popUntil - performance.now();
      const t = left > 0 && !REDUCED_MOTION() ? 1 - left / POP_MS : 1;
      const k = 0.94 + 0.06 * (1 - (1 - t) ** 3);
      this.avatar.root.scale.setScalar(k);
    }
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
    this.renderer.dispose();
    // Release the WebGL context now rather than whenever the GC gets to it (browsers cap live contexts).
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
