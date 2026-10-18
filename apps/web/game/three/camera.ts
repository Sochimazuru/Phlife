// Elevated city camera: a perspective camera orbiting a ground target at a fixed-ish pitch.
// Drag pans, wheel/pinch zooms (towards the cursor), right-drag or two-finger twist rotates, and the
// rig eases back to following the player when asked. Taps are reported separately from drags.
import * as THREE from "three";

export interface CameraLimits {
  minDist: number;
  maxDist: number;
  bounds: { x0: number; z0: number; x1: number; z1: number };
}

export interface TapEvent {
  x: number;
  y: number;
}

const TAP_SLOP = 8; // px a pointer may move and still count as a tap

export class CameraRig {
  readonly camera: THREE.PerspectiveCamera;
  /** Ground point the camera looks at. */
  readonly target = new THREE.Vector3();
  private goal = new THREE.Vector3();
  dist = 70;
  private goalDist = 70;
  yaw = THREE.MathUtils.degToRad(-28);
  private goalYaw = this.yaw;
  following = true;
  private followPoint = new THREE.Vector3();
  private pointers = new Map<number, { x: number; y: number; startX: number; startY: number; button: number }>();
  private pinch: { dist: number; angle: number; mx: number; my: number; twist: number; rotating: boolean } | null = null;
  /** While a zoom eases, the ground point that must stay under the cursor or fingers (screen px). */
  private zoomAnchor: { world: THREE.Vector3; sx: number; sy: number } | null = null;
  private dragging = false;
  private raycaster = new THREE.Raycaster();
  private ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** "follow": after you drag to look around, the view eases back to you; "free": it stays where you leave it. */
  mode: "follow" | "free" = "follow";
  /** When the user last moved the camera by hand (ms, performance clock). */
  private lastUserMove = 0;
  onTap: ((e: TapEvent) => void) | null = null;
  onUserMove: (() => void) | null = null;
  enabled = true;
  /** Embedded in a scrolling page: a plain wheel scrolls the page; Ctrl/⌘ + wheel (or a trackpad pinch) zooms. */
  wheelNeedsModifier = false;

  constructor(
    private readonly dom: HTMLElement,
    private limits: CameraLimits,
  ) {
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 900);
    dom.addEventListener("pointerdown", this.onDown);
    dom.addEventListener("pointermove", this.onMove);
    dom.addEventListener("pointerup", this.onUp);
    dom.addEventListener("pointercancel", this.onUp);
    dom.addEventListener("wheel", this.onWheel, { passive: false });
    dom.addEventListener("contextmenu", this.onContext);
  }

  dispose() {
    this.dom.removeEventListener("pointerdown", this.onDown);
    this.dom.removeEventListener("pointermove", this.onMove);
    this.dom.removeEventListener("pointerup", this.onUp);
    this.dom.removeEventListener("pointercancel", this.onUp);
    this.dom.removeEventListener("wheel", this.onWheel);
    this.dom.removeEventListener("contextmenu", this.onContext);
  }

  /**
   * View: "above" (elevated overview, drag pans), "follow" (behind the character; drag turns the view and it
   * settles behind you as you walk) or "eyes" (first person at eye height; drag looks around).
   */
  view: "above" | "follow" | "eyes" = "above";
  /** Touch drags rotate (joystick layout) instead of panning. */
  touchRotate = false;
  /** Journeys, map view and furniture placement always use the overview camera. */
  forceAbove = false;
  /** The view actually in use this frame. */
  get activeView(): "above" | "follow" | "eyes" {
    return this.forceAbove || this.pitchOverride !== null ? "above" : this.view;
  }
  /** Follow/Eyes: look pitch in radians (positive looks down). */
  private lookPitch = 0.32;
  private goalLookPitch = 0.32;
  /** Follow: distance behind the character. */
  private chase = 6.5;
  private goalChase = 6.5;
  /** Character facing (radians, atan2(dx, dz)) for the follow view. */
  private heading = 0;
  private moving = false;
  /** Pulls the camera in front of walls: returns the largest safe fraction (0–1) of the way from a to b. */
  occlusion: ((ax: number, ay: number, az: number, bx: number, by: number, bz: number) => number) | null = null;

  setView(v: "above" | "follow" | "eyes") {
    if (v === this.view) return;
    this.view = v;
    this.following = true;
    this.lastUserMove = 0;
    if (v === "follow") {
      this.goalYaw = this.yaw = this.heading + Math.PI;
      this.goalLookPitch = this.lookPitch = 0.32;
    } else if (v === "eyes") {
      this.goalYaw = this.yaw = this.heading + Math.PI;
      this.goalLookPitch = this.lookPitch = 0.08;
    }
  }

  /** The character's facing and whether they're walking (follow view settles behind them). */
  setHeading(h: number, moving: boolean) {
    this.heading = h;
    this.moving = moving;
  }

  /** Map mode: a fixed steep pitch (degrees) instead of the zoom-dependent one. */
  pitchOverride: number | null = null;

  /** Pitch eases from ~44° (close, street level) to ~62° (district overview). */
  private pitch(d: number) {
    if (this.pitchOverride !== null) return THREE.MathUtils.degToRad(this.pitchOverride);
    const t = THREE.MathUtils.clamp((d - this.limits.minDist) / (this.limits.maxDist - this.limits.minDist), 0, 1);
    return THREE.MathUtils.degToRad(44 + 18 * t);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / Math.max(1, h);
    // Narrow portrait screens need a wider vertical FOV to keep the street in view.
    this.camera.fov = this.camera.aspect < 0.8 ? 42 : 34;
    this.camera.updateProjectionMatrix();
  }

  /** Follow a point; y lifts the look-at target (aircraft, helicopters). */
  setFollowPoint(x: number, z: number, y = 0) {
    this.followPoint.set(x, y, z);
  }

  /** Current view, to restore later (map mode). */
  saveView() {
    return { target: this.target.clone(), goal: this.goal.clone(), dist: this.dist, goalDist: this.goalDist, yaw: this.yaw, goalYaw: this.goalYaw, following: this.following, limits: this.limits };
  }
  restoreView(v: ReturnType<CameraRig["saveView"]>) {
    this.limits = v.limits;
    this.target.copy(v.target);
    this.goal.copy(v.goal);
    this.dist = v.dist;
    this.goalDist = v.goalDist;
    this.yaw = v.yaw;
    this.goalYaw = v.goalYaw;
    this.following = v.following;
  }
  /** Ease to a point (map mode: framing a selected destination). */
  flyTo(x: number, z: number, dist?: number) {
    this.following = false;
    this.zoomAnchor = null;
    this.goal.set(x, 0, z);
    if (dist) this.goalDist = THREE.MathUtils.clamp(dist, this.limits.minDist, this.limits.maxDist);
    this.clampGoal();
  }

  /** Switch limits (city ↔ interior) and optionally jump the zoom. */
  setLimits(limits: CameraLimits, dist?: number) {
    this.limits = limits;
    if (dist !== undefined) this.dist = this.goalDist = THREE.MathUtils.clamp(dist, limits.minDist, limits.maxDist);
    else this.goalDist = THREE.MathUtils.clamp(this.goalDist, limits.minDist, limits.maxDist);
    this.clampGoal();
  }

  snapTo(x: number, z: number) {
    this.target.set(x, 0, z);
    this.goal.copy(this.target);
    this.followPoint.copy(this.target);
  }

  recenter() {
    this.following = true;
    this.zoomAnchor = null;
  }

  /** Debug/tests: jump the camera. */
  look(x: number, z: number, dist?: number, yawDeg?: number) {
    this.following = false;
    this.zoomAnchor = null;
    this.snapTo(x, z);
    if (dist) this.dist = this.goalDist = dist;
    if (yawDeg !== undefined) this.yaw = this.goalYaw = THREE.MathUtils.degToRad(yawDeg);
  }

  zoomBy(factor: number) {
    if (this.activeView === "follow") {
      this.goalChase = THREE.MathUtils.clamp(this.goalChase * factor, 3, 14);
      return;
    }
    if (this.activeView === "eyes") return;
    this.goalDist = THREE.MathUtils.clamp(this.goalDist * factor, this.limits.minDist, this.limits.maxDist);
  }

  rotateBy(rad: number) {
    this.goalYaw += rad;
  }

  /** Zoom by `factor` keeping the ground under the screen point (sx, sy) fixed (wheel, pinch). */
  zoomAt(factor: number, sx: number, sy: number) {
    if (this.activeView !== "above") return this.zoomBy(factor);
    const g = this.groundAt(sx, sy);
    this.zoomBy(factor);
    if (g) this.zoomAnchor = { world: g, sx, sy };
  }

  /** Unit vectors for screen-up and screen-right on the ground (for keyboard movement). */
  groundAxes() {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    return { forward, right };
  }

  update(dt: number) {
    // While a panel or the phone has the input, hold the "you looked around" clock: closing it must show the
    // view you left, not one that drifted back to the player behind the phone.
    if (!this.enabled && this.lastUserMove > 0) this.lastUserMove = performance.now();
    // Follow mode: a few seconds after you stop looking around, ease back to the player — in the close views
    // only. The Above view is for exploring the city: it stays where you pan it ("Centre on me" brings you
    // back). It used to spring back 2.5 s after every pan, so you could never move far across the map.
    if (this.mode === "follow" && this.activeView !== "above" && !this.following && this.pitchOverride === null && this.pointers.size === 0 && this.lastUserMove > 0 && performance.now() - this.lastUserMove > 2500) {
      this.following = true;
      this.lastUserMove = 0;
    }
    if (this.activeView !== "above") return this.updateClose(dt);
    if (this.following) {
      // Look a little ahead of the player (screen-up) so the city, not the ground at their feet, fills the view.
      // On a tall portrait screen the bottom holds the place cards and controls, so the player is kept a
      // little above the middle instead (they used to stand right behind the cards on phones).
      const ahead = THREE.MathUtils.clamp(this.dist * 0.16, 2, 14) * (this.camera.aspect < 0.75 ? -0.9 : 1);
      this.goal.set(this.followPoint.x - Math.sin(this.yaw) * ahead, this.followPoint.y, this.followPoint.z - Math.cos(this.yaw) * ahead);
    }
    const k = 1 - Math.exp(-dt * (this.following ? 5 : 12));
    this.target.lerp(this.goal, k);
    this.dist += (this.goalDist - this.dist) * (1 - Math.exp(-dt * 10));
    this.yaw += (this.goalYaw - this.yaw) * (1 - Math.exp(-dt * 10));
    this.placeAbove();
    if (this.zoomAnchor && !this.following) {
      // Shift the view so the anchored ground point is back under the cursor/fingers, then place again.
      const g = this.groundAt(this.zoomAnchor.sx, this.zoomAnchor.sy);
      if (g) {
        const d = this.zoomAnchor.world.clone().sub(g);
        d.y = 0;
        this.target.add(d);
        this.goal.add(d);
        this.placeAbove();
      }
      if (Math.abs(this.goalDist - this.dist) < this.goalDist * 0.002) this.zoomAnchor = null;
    }
  }

  private placeAbove() {
    const p = this.pitch(this.dist);
    const horiz = Math.cos(p) * this.dist;
    this.camera.position.set(this.target.x + Math.sin(this.yaw) * horiz, this.target.y + Math.sin(p) * this.dist, this.target.z + Math.cos(this.yaw) * horiz);
    this.camera.lookAt(this.target.x, this.target.y + 1, this.target.z);
    // Depth precision: the near plane follows the distance. A fixed 0.5 m near plane left a 24-bit depth buffer
    // only ~0.7 m of resolution at the map's 2.4 km (and ~1 cm at 260 m), so the airport's layered surfaces
    // (6–30 mm apart) and the shoreline water shimmered against each other as the camera moved.
    const near = THREE.MathUtils.clamp(this.dist * 0.15, 0.5, 300);
    if (Math.abs(near - this.camera.near) > this.camera.near * 0.05) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    // Keep matrices current even on frames that aren't drawn (picking and DOM anchors project with them).
    this.camera.updateMatrixWorld();
  }

  /** Follow and Eyes views: camera tied to the character. */
  private updateClose(dt: number) {
    if (this.camera.near !== 0.5) {
      this.camera.near = 0.5; // close to the character: the default near plane
      this.camera.updateProjectionMatrix();
    }
    const fp = this.followPoint;
    this.target.set(fp.x, fp.y, fp.z);
    this.goal.copy(this.target);
    const idle = this.lastUserMove === 0 || performance.now() - this.lastUserMove > 1500;
    // Follow: drift behind the character while walking (unless you've just turned the view yourself).
    if (this.view === "follow" && this.moving && idle) {
      let d = this.heading + Math.PI - this.goalYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.goalYaw += d * (1 - Math.exp(-dt * 2.2));
    }
    this.yaw += (this.goalYaw - this.yaw) * (1 - Math.exp(-dt * 12));
    this.lookPitch += (this.goalLookPitch - this.lookPitch) * (1 - Math.exp(-dt * 12));
    this.chase += (this.goalChase - this.chase) * (1 - Math.exp(-dt * 10));
    const cam = this.camera;
    if (this.view === "eyes") {
      const eye = new THREE.Vector3(fp.x, fp.y + 1.62, fp.z);
      cam.position.copy(eye);
      const fwd = new THREE.Vector3(-Math.sin(this.yaw) * Math.cos(this.lookPitch), -Math.sin(this.lookPitch), -Math.cos(this.yaw) * Math.cos(this.lookPitch));
      cam.lookAt(eye.add(fwd));
    } else {
      const head = new THREE.Vector3(fp.x, fp.y + 1.5, fp.z);
      const horiz = Math.cos(this.lookPitch) * this.chase;
      let px = head.x + Math.sin(this.yaw) * horiz;
      let py = head.y + Math.sin(this.lookPitch) * this.chase;
      let pz = head.z + Math.cos(this.yaw) * horiz;
      const f = this.occlusion ? this.occlusion(head.x, head.y, head.z, px, py, pz) : 1;
      if (f < 1) {
        const k = Math.max(0.12, f);
        px = head.x + (px - head.x) * k;
        py = head.y + (py - head.y) * k;
        pz = head.z + (pz - head.z) * k;
      }
      cam.position.set(px, Math.max(0.4, py), pz);
      cam.lookAt(head.x, head.y - 0.15, head.z);
    }
    cam.updateMatrixWorld();
  }

  /** Ground point under a screen position (client px), or null. */
  groundAt(clientX: number, clientY: number, y = 0): THREE.Vector3 | null {
    this.rayFrom(clientX, clientY);
    this.ground.constant = -y;
    return this.raycaster.ray.intersectPlane(this.ground, new THREE.Vector3());
  }

  rayFrom(clientX: number, clientY: number): THREE.Ray {
    const r = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray;
  }

  private clampGoal() {
    const b = this.limits.bounds;
    this.goal.x = THREE.MathUtils.clamp(this.goal.x, b.x0, b.x1);
    this.goal.z = THREE.MathUtils.clamp(this.goal.z, b.z0, b.z1);
  }

  // ---------------------------------------------------------------- input

  private onContext = (e: Event) => e.preventDefault();

  private twoPointers() {
    const [a, b] = [...this.pointers.values()];
    return [a!, b!] as const;
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    try {
      this.dom.setPointerCapture?.(e.pointerId);
    } catch {
      // a pointer handed over from a map pin may not be capturable; moves still arrive while over the canvas
    }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, button: e.button });
    if (this.pointers.size === 2) {
      const [a, b] = this.twoPointers();
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, twist: 0, rotating: false };
      this.dragging = true;
    }
  };

  private onMove = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    if (!p || !this.enabled) return;
    const prev = { x: p.x, y: p.y };
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 2 && this.pinch) {
      const [a, b] = this.twoPointers();
      const pin = this.pinch;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      // Both fingers moving together pan the map (above view), keeping the ground under them.
      if (this.activeView === "above") {
        const g0 = this.groundAt(pin.mx, pin.my);
        const g1 = this.groundAt(mx, my);
        if (g0 && g1) {
          this.following = false;
          this.goal.add(g0.sub(g1));
          this.clampGoal();
          this.target.copy(this.goal);
        }
      }
      // Pinch zooms towards the point between the fingers (see the zoom anchor in update()).
      if (pin.dist > 0 && dist > 0) this.zoomAt(pin.dist / dist, mx, my);
      // Twisting turns the view only once it's deliberate (about 9°): small wobbles of the fingers used to
      // rotate the map back and forth on every move, which read as the map shaking while zooming.
      let da = angle - pin.angle;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      pin.twist += da;
      if (!pin.rotating && Math.abs(pin.twist) > 0.16) pin.rotating = true;
      if (pin.rotating) this.rotateBy(-da);
      this.pinch = { ...pin, dist, angle, mx, my };
      this.lastUserMove = performance.now();
      return;
    }
    if (!this.dragging && Math.hypot(p.x - p.startX, p.y - p.startY) > TAP_SLOP) this.dragging = true;
    if (!this.dragging) return;
    if (this.activeView !== "above") {
      // Follow/Eyes: drag turns the view (left/right) and tilts it (up/down).
      this.rotateBy((p.x - prev.x) * -0.006);
      this.goalLookPitch = THREE.MathUtils.clamp(this.goalLookPitch + (p.y - prev.y) * 0.004, this.view === "eyes" ? -0.9 : 0.05, this.view === "eyes" ? 0.9 : 1.1);
      this.lastUserMove = performance.now();
      return;
    }
    if (p.button === 2 || e.shiftKey || (this.touchRotate && e.pointerType === "touch" && this.pitchOverride === null)) {
      this.rotateBy((p.x - prev.x) * -0.006);
      this.lastUserMove = performance.now();
      return;
    }
    // Pan: keep the ground point under the cursor fixed.
    const a = this.groundAt(prev.x, prev.y);
    const b = this.groundAt(p.x, p.y);
    if (a && b) {
      this.following = false;
      this.zoomAnchor = null; // a one-finger pan takes over from any easing zoom
      this.goal.add(a.sub(b));
      this.clampGoal();
      this.target.copy(this.goal);
      this.lastUserMove = performance.now();
      this.onUserMove?.();
    }
  };

  private onUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    if (!p) return;
    const wasTap = !this.dragging && p.button === 0 && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) <= TAP_SLOP;
    if (this.pointers.size === 0) this.dragging = false;
    if (wasTap && this.enabled) this.onTap?.({ x: e.clientX, y: e.clientY });
  };

  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    if (this.wheelNeedsModifier && !e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0012);
    // Zoom towards the cursor: the ground under it stays under it while the zoom eases (no drift and return).
    if (this.following) this.zoomBy(factor);
    else this.zoomAt(factor, e.clientX, e.clientY);
  };
}
