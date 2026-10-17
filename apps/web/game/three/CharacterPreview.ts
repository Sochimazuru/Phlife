// A small turntable render of the player's 3D character for the creator screen. Loads only the
// character kit; the same Avatar class and recolouring as in the world, so what you pick is what walks.
import * as THREE from "three";
import type { Appearance } from "@phlife/shared";
import { AssetLibrary } from "./assets";
import { Avatar } from "./avatar";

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
    this.renderer.domElement.style.display = "block";
    this.scene.add(new THREE.HemisphereLight("#e6f2ff", "#8a6a4a", 1.6));
    const sun = new THREE.DirectionalLight("#ffe6c2", 2.2);
    sun.position.set(3, 6, 5);
    this.scene.add(sun);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#0d1421", transparent: true, opacity: 0.12 }));
    this.scene.add(disc);
    // Framed so the whole character (head to shoes) fills most of the box.
    this.camera.position.set(0, 1.35, 4.3);
    this.camera.lookAt(0, 0.98, 0);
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
    if (this.still) this.avatar.update(0);
    this.drawSoon();
  }

  private fit() {
    const w = this.host.clientWidth || 220;
    const h = this.host.clientHeight || 240;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.drawSoon();
  }

  private frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 0.1);
    if (this.avatar) {
      const m = this.avatar.root.children[0]!;
      if (!this.userTurned && this.dragX === null) this.avatar.setHeading(m.rotation.y + dt * 0.6);
      this.avatar.update(dt);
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
