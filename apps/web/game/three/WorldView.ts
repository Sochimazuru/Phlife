// The 3D world renderer. Owns the three.js scene, camera rig, local-player prediction and remote-player
// interpolation, the current space (the city, a building interior, a home, an arrivals hall), and the
// presentation of server-driven journeys (rides, helicopter hops, flights). Authority stays on the server:
// this class only sends movement intents through the RealtimeClient and accepts "correct"/"space"/
// "journey" messages. React talks to it through a small API plus DOM anchors for markers and labels.
import * as THREE from "three";
import {
  CITY_NAV,
  FURNITURE_USE,
  INTERIORS,
  footprint,
  furnitureById,
  furnitureByModel,
  MAP_H,
  MAP_W,
  MOVE_SPEED,
  TILE,
  VENUES,
  WORLD,
  daylight,
  doorPx,
  flightStage,
  interiorNav,
  isWalkableTile,
  navTile,
  buildRoadGraph,
  placementProblem,
  pointAlong,
  routeBetween,
  polylineLength,
  tileAt,
  venueNear,
  type Appearance,
  type InteriorDef,
  type InteriorSpot,
  type JourneyView,
  type NavGrid,
  type PlacedFurniture,
  type PlayerView,
  type ServerMessage,
  type SpaceInfo,
  type Venue,
  type VenueKind,
} from "@phlife/shared";
import { advance, findPath, pathToPoints, type Point } from "../movement";
import type { RealtimeClient } from "../net";
import { CruiseScene } from "./cruise";
import { PLAYER_STAND, applyPose, buildAirport, landingPose, taxiInPath, taxiOutPath, taxiPose, takeoffPose, type AirportHandle, type Pose } from "./airport3d";
import { buildAmbient, type AmbientHandle } from "./ambient";
import { AssetLibrary, KIT_FILES } from "./assets";
import { Avatar } from "./avatar";
import { CameraRig, type CameraLimits } from "./camera";
import { trackUi } from "@/lib/analytics";
import { buildCity, type CityHandle, type PlayerAd } from "./city";
import { mToPx, pxToM } from "./coords";
import { GROUND_PPM, buildGround } from "./ground";
import { deviceDiag, gpuFamily, lighterQuality, recommendedQuality, renderPixelRatio, setDeviceDiag, type Quality } from "./quality";
import { buildInterior, type InteriorHandle } from "./interior";
import { buildRoads } from "./roads";
import { buildStructures, flyoverHeight, type StructuresHandle } from "./structures";
import { buildTraffic, makeVehicle, type TrafficHandle } from "./traffic";
import { buildWater, type WaterHandle } from "./water";
import { blobShadowTexture } from "./textures";

export interface JourneyState {
  journey: JourneyView;
  /** 0–1 through the trip. */
  fraction: number;
  /** Flights: boarding | taxi | takeoff | climb | cruise | descent | approach | touchdown | rollout | taxiIn. Rides: riding. */
  phase: string;
  /** Flights: where the cinematic is (over Port Harcourt, or in the sky scene) and illustrative instruments. */
  where?: "city" | "sky";
  instruments?: { altitudeFt: number; speedKt: number };
}

export interface PlacementState {
  model: string;
  x: number;
  z: number;
  rot: number;
  problem: string | null;
}

export interface WorldBridge {
  net: RealtimeClient;
  meId: string;
  onNear(v: Venue | null): void;
  onPlayerTap(id: string): void;
  onPlayers(players: { id: string; name: string }[]): void;
  serverOffsetMs(): number;
  onReady(): void;
  onProgress?(fraction: number, label: string): void;
  /** A real startup stage began (models: detail is "loaded of total"). */
  onStage?(stage: WorldStage, detail?: string): void;
  onGraphicsLost?(): void;
  /** Camera left the player (so the UI can show "recentre"). */
  onFollowChange?(following: boolean): void;
  /** The district the player is in changed. */
  onArea?(name: string): void;
  /** Entered a new space (city, interior, home, arrivals hall). */
  onSpace?(space: SpaceInfo): void;
  /** Indoors: the activity spot you're standing at, and whether you're at the exit. */
  onSpot?(spot: InteriorSpot | null, atExit: boolean): void;
  /** A journey's progress (null when it ends). Called ~5×/s. */
  onJourney?(state: JourneyState | null): void;
  /** Furnish mode: the ghost moved or rotated. */
  onPlacement?(state: PlacementState | null): void;
  /** Standing at one of the doors given to setDoors (your home, a neighbour you're visiting), or none. */
  onDoor?(key: string | null): void;
  /** A vehicle held up by the local player sounded its horn (already rate-limited). */
  onHorn?(): void;
  /** One footstep (about every 1.6 m walked; never per frame, never while travelling or in map view). */
  onFootstep?(): void;
  /** Graphics tier chosen in Settings (null = not chosen: use the recommended tier for this device). */
  quality?: Quality | null;
  /** Camera behaviour from Settings. */
  cameraMode?: "follow" | "free";
  /** Frames have been slow for a while on a tier the player didn't choose: suggest a lower one (never applied silently). */
  onSlow?(suggested: Quality): void;
  /** The previous attempt to open the world never finished (the tab may have crashed): start one tier lower
   *  unless the player chose a tier themselves. */
  lighter?: boolean;
  /** The logged-out city view on the welcome page: no player, a free overview camera, lighter scene,
   *  wheel zoom only with Ctrl/⌘ (or a trackpad pinch) so the page still scrolls. */
  preview?: boolean;
}

/** Startup stages, in order. Each one is real work (no timers). */
export type WorldStage = "models" | "building" | "graphics" | "ready";

export { lighterQuality, recommendedQuality } from "./quality";

interface Actor {
  id: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  avatar: Avatar;
  shadow: THREE.Mesh;
  /** Target position in world px (remote players). */
  tx: number;
  ty: number;
  /** Current position in world px. */
  x: number;
  y: number;
  /** Vehicle mode shown instead of the walking avatar (ride / helicopter). */
  veh?: string;
  vehicle?: THREE.Object3D;
  rotor?: THREE.Object3D;
  heading: number;
}

const LOCAL_SPEED = MOVE_SPEED * 0.92; // stay safely under the server's limit
export type { Quality } from "./quality";

/** Clustering keeps the more important places on top: landmarks (tier A) before others. */
const TIER_RANK: Record<string, number> = { A: 0, B: 1, C: 2 };
/** Height (m above the feet) of the point the player's location pin marks: just above the head. */
const ME_PIN_Y = 2.15;
const CITY_LIMITS: CameraLimits = { minDist: 16, maxDist: 260, bounds: { x0: -10, z0: -10, x1: MAP_W + 10, z1: MAP_H } };
const VEHICLE_MODEL: Record<string, [string, number]> = {
  keke: ["pf.keke", 0],
  okada: ["pf.okada", 0],
  bus: ["pf.danfo", 0],
  taxi: ["veh.taxi", 0],
  premium: ["veh.suv", 3],
  transfer: ["veh.suv", 1],
  chopper: ["pf.helicopter", 0],
};
const CHOPPER_ALT = 28;

interface Anchor {
  el: HTMLElement;
  pos: () => THREE.Vector3 | null;
  maxDist?: number;
  minY?: number;
  shown?: boolean;
  x?: number;
  y?: number;
  far?: string;
}

export class WorldView {
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private rig!: CameraRig;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private lib!: AssetLibrary;
  private city!: CityHandle;
  private water!: WaterHandle;
  private traffic!: TrafficHandle;
  private ambient!: AmbientHandle;
  private airport!: AirportHandle;
  /** Test hook: pin the ambient airport schedule to this many seconds into its cycle (null = live clock). */
  debugAirportS: number | null = null;
  private strideM = 0;
  private structures!: StructuresHandle;
  /** Everything that belongs to the outdoor city (hidden indoors). */
  private outdoor: THREE.Object3D[] = [];
  private me: Actor | null = null;
  private others = new Map<string, Actor>();
  private path: Point[] = [];
  private near: Venue | null = null;
  private controlsEnabled = true;
  private keys = new Set<string>();
  private unsub: (() => void) | null = null;
  private clock = new THREE.Timer();
  private anchors = new Map<string, Anchor>();
  private marker!: THREE.Mesh;
  private blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private blobMat!: THREE.MeshBasicMaterial;
  private resizeObs: ResizeObserver | null = null;
  private disposed = false;
  private running = false;
  private frameTimes: number[] = [];
  private quality: Quality = "high";
  private qualityPinned = false;
  private drawScale = 1;
  private slowSuggested = false;
  private lastNightUpdate = 0;
  private lastFollowing = true;
  private fps = 0;
  private area = "";
  private night = 0;
  // Spaces
  private space: SpaceInfo = { id: "city", title: "Port Harcourt" };
  private nav: NavGrid = CITY_NAV;
  private interior: InteriorHandle | null = null;
  private spot: InteriorSpot | null = null;
  private atExit = false;
  // Journeys
  private journey: JourneyView | null = null;
  private aircraft: THREE.Object3D | null = null;
  private lastJourneyEmit = 0;
  private journeyPhase = "";
  /** Flight cinematic away from Port Harcourt (built when a flight starts, disposed when it ends). */
  private cruise: CruiseScene | null = null;
  private cruiseOn = false;
  // Map mode
  private mapView: { saved: ReturnType<CameraRig["saveView"]>; indoors: boolean } | null = null;
  private routeLine: THREE.Line | null = null;
  // Furnish mode
  private placement: PlacementState | null = null;
  private furniture: PlacedFurniture[] = [];
  lastStop = "none";
  corrections = 0;

  /** Messages that arrive while assets load are queued and replayed once the scene exists. */
  private pending: ServerMessage[] | null = [];

  constructor(
    private readonly host: HTMLElement,
    private readonly bridge: WorldBridge,
  ) {
    this.unsub = bridge.net.on((m) => {
      if (this.pending) {
        // Only the latest welcome matters; snapshots before it are stale.
        if (m.t === "welcome") this.pending = [];
        this.pending.push(m);
      } else this.onNet(m);
    });
  }

  // ---------------------------------------------------------------- lifecycle

  async init(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const q = params.get("quality");
    const chosen = q === "low" || q === "medium" || q === "high" ? q : (this.bridge.quality ?? null);
    this.quality = chosen ?? "high";
    this.qualityPinned = chosen !== null;
    const canvas = document.createElement("canvas");
    canvas.className = "world-canvas";
    this.host.appendChild(canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality !== "low", powerPreference: "high-performance", preserveDrawingBuffer: params.has("capture") });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    {
      const gl = this.renderer.getContext();
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      this.softwareGL = /swiftshader|llvmpipe|software/i.test(name);
      // The welcome-page city isn't a game load: it never writes the stored record (a homepage visit after a
      // crashed load would otherwise overwrite what the dead tab was drawing with the preview's own tier).
      if (!this.bridge.preview) setDeviceDiag({ gpu: gpuFamily(name), maxTex: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || undefined, touch: matchMedia("(pointer: coarse)").matches ? 1 : 0, fine: matchMedia("(any-pointer: fine)").matches ? 1 : 0 });
    }
    if (!this.qualityPinned) this.quality = recommendedQuality(this.softwareGL);
    if (!this.qualityPinned && this.bridge.lighter) this.quality = lighterQuality(this.quality);
    // The welcome-page city never asks for more than Medium: it's a view, not the game.
    if (!this.qualityPinned && this.bridge.preview && this.quality === "high") this.quality = "medium";
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Shadows come from static geometry only (people and vehicles use blob shadows), so the shadow map is
    // re-rendered only when the snapped shadow frustum moves or resizes.
    this.renderer.shadowMap.autoUpdate = false;
    canvas.addEventListener("webglcontextlost", this.onContextLost);

    this.rig = new CameraRig(canvas, CITY_LIMITS);
    this.rig.mode = this.bridge.preview ? "free" : (this.bridge.cameraMode ?? "follow");
    this.rig.wheelNeedsModifier = !!this.bridge.preview;
    this.rig.occlusion = (ax, ay, az, bx, by, bz) => this.occlusion(ax, ay, az, bx, by, bz);
    this.rig.onTap = (e) => this.onTap(e.x, e.y);

    this.scene.background = new THREE.Color("#b9d2dc");
    this.scene.environment = skyEnvironment(this.renderer);
    this.scene.fog = new THREE.Fog("#bcd3d8", 120, 420);
    this.hemi = new THREE.HemisphereLight("#d6ebff", "#8a6a4a", 1.25);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight("#ffe6c2", 2.6);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.035;
    this.scene.add(this.sun, this.sun.target);
    this.applyQuality();

    const mark = (stage: string) => {
      const now = performance.now();
      this.timings[stage] = Math.round(now - this.stageStart);
      this.stageStart = now;
    };
    this.stageStart = performance.now();
    this.bridge.onStage?.("models", `0 of ${KIT_FILES.length}`);
    this.bridge.onProgress?.(0.05, "Loading 3D models");
    this.lib = await AssetLibrary.load((f) => {
      this.bridge.onProgress?.(0.05 + f * 0.6, "Loading 3D models");
      this.bridge.onStage?.("models", `${Math.round(f * KIT_FILES.length)} of ${KIT_FILES.length}`);
    });
    if (this.disposed) return;
    mark("models");
    this.bridge.onStage?.("building");
    this.bridge.onProgress?.(0.7, "Building Port Harcourt");
    await nextFrame();
    const ground = buildGround(GROUND_PPM[this.quality]);
    const roads = buildRoads();
    this.water = buildWater();
    await nextFrame();
    if (this.disposed) return;
    this.city = buildCity(this.lib);
    this.airport = buildAirport(this.lib);
    this.structures = buildStructures(this.lib);
    const low = this.quality === "low";
    const preview = !!this.bridge.preview;
    this.traffic = buildTraffic(this.lib, low || preview ? 8 : 14);
    // Fewer pedestrians than with the old mannequins: each is now a full human body with fitted clothes.
    this.ambient = buildAmbient(this.lib, preview ? 6 : low ? 8 : this.quality === "medium" ? 12 : 18);
    this.outdoor = [ground, roads, this.water.group, this.city.group, this.airport.group, this.structures.group, this.traffic.group, this.ambient.group];
    if (params.get("debug") === "routes") {
      const { buildDebugRoutes } = await import("./debugRoutes");
      this.outdoor.push(buildDebugRoutes());
    }
    this.scene.add(...this.outdoor);
    this.blobMat = new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false });

    this.marker = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: "#10b981", transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.marker.visible = false;
    this.marker.renderOrder = 3;
    this.scene.add(this.marker);

    // Billboard pins (map view only, when the Billboards filter is on).
    WORLD.billboards.forEach((b, i) => this.anchorPositions.set(`board:${i}`, () => (this.mapView ? new THREE.Vector3(b.x, (b.height ?? 4.2) + 5, b.z) : null)));
    // The player's own marker on the map: at the character's real position (map view only).
    this.anchorPositions.set("me:pin", () => {
      if (!this.me) return null;
      // Overhead city view: right above the head (the pin's tip marks you). Close views don't show it.
      if (!this.mapView) {
        if (this.interior || this.rig.activeView !== "above" || this.journey) return null;
        const r = this.me.avatar.root.position;
        return new THREE.Vector3(r.x, r.y + ME_PIN_Y, r.z);
      }
      if (this.interior && this.spaceDoor) return new THREE.Vector3(this.spaceDoor.x, 3, this.spaceDoor.z);
      if (this.interior) return null;
      const r = this.me.vehicle && this.me.veh ? this.me.vehicle.position : this.me.avatar.root.position;
      return new THREE.Vector3(r.x, r.y + ME_PIN_Y, r.z);
    });
    // Venue markers are anchored above each venue building (outdoors only).
    for (const v of VENUES) this.anchorPositions.set(`venue:${v.id}`, () => (this.space.id === "city" || this.mapView ? new THREE.Vector3(v.marker.x, v.marker.y, v.marker.z) : null));

    this.updateNight(true);
    this.rig.snapTo(WORLD.spawn.x, WORLD.spawn.z);
    this.onResize();
    this.resizeObs = new ResizeObserver(() => this.onResize());
    this.resizeObs.observe(this.host);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    document.addEventListener("visibilitychange", this.onVisibility);

    const queued = this.pending ?? [];
    this.pending = null;
    for (const m of queued) this.onNet(m);
    mark("building");
    this.bridge.onStage?.("graphics");
    this.bridge.onProgress?.(0.85, "Preparing graphics");
    if (!params.has("render")) await this.warmUp();
    if (this.disposed) return;
    mark("graphics");
    if (params.has("debug")) console.info("[phlife] world startup (ms)", JSON.stringify(this.timings));
    this.bridge.onStage?.("ready");
    this.bridge.onProgress?.(1, "Ready");
    this.captureMode = params.has("capture");
    this.renderOff = params.get("render") === "off";
    if (!this.captureMode) this.start();
    this.bridge.onReady();
  }

  /** Startup stage durations in ms (diagnostics: shown with ?debug). */
  readonly timings: Record<string, number> = {};
  private stageStart = 0;

  /**
   * Upload textures and compile shaders before the first frame, a few at a time with a frame in between, so
   * the loading screen stays responsive. Done all at once inside the first render, this was one ~6 s block
   * on the main thread while the GPU process worked through it.
   */
  private async warmUp() {
    const textures = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) for (const v of Object.values(m)) if (v instanceof THREE.Texture && !(v as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture) textures.add(v);
    });
    let n = 0;
    for (const t of textures) {
      if (this.disposed) return;
      this.renderer.initTexture(t);
      // Big canvases (ground, water, atlases) take one frame each; small swatches go in batches.
      const img = t.image as { width?: number; height?: number } | null;
      if ((img?.width ?? 0) * (img?.height ?? 0) >= 1024 * 1024 || ++n % 8 === 0) await nextFrame();
    }
    if (this.disposed) return;
    // Parallel compilation where the browser supports it (KHR_parallel_shader_compile); otherwise this still
    // resolves once every program is ready, without a long blocking compile() call.
    await this.renderer.compileAsync(this.scene, this.rig.camera).catch(() => this.renderer.compile(this.scene, this.rig.camera));
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.unsub?.();
    this.resizeObs?.disconnect();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.rig?.dispose();
    for (const a of [...this.others.values(), ...(this.me ? [this.me] : [])]) a.avatar.dispose();
    this.interior?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
      for (const mat of mats) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.renderer?.dispose();
    // Give the GPU memory back now (a later /play visit creates a new context; browsers cap live contexts).
    // This loss is intentional, so it isn't reported as a graphics failure.
    this.renderer?.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    this.renderer?.forceContextLoss();
    this.renderer?.domElement.remove();
  }

  /** ?capture: no animation loop; tests step frames explicitly (software GL is too slow for a loop). */
  private captureMode = false;
  /** ?render=off: simulate everything but skip drawing (automated tests on software GL). */
  private renderOff = false;
  /** WebGL runs on a CPU rasteriser: avoid extra live 3D contexts (previews, thumbnails). */
  softwareGL = false;
  step(frames = 1, dt = 1 / 30) {
    for (let i = 0; i < frames; i++) this.frame(dt);
  }

  private start() {
    if (this.running || this.disposed || this.captureMode) return;
    this.running = true;
    this.clock.reset();
    // ?render=off (automated tests on software GL): simulate at ~10 Hz so several test pages can share a
    // CPU. Movement uses real elapsed time, so walking speed is unchanged.
    let last = 0;
    this.renderer.setAnimationLoop((t) => {
      if (this.renderOff && t - last < 100) return;
      last = t;
      this.frame();
    });
  }

  private stop() {
    this.running = false;
    this.renderer?.setAnimationLoop(null);
  }

  /** Stop drawing while the view is off screen (welcome page scrolled past it); resume when it's back. */
  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.stop();
    else if (!document.hidden) this.start();
  }
  private paused = false;

  /** Quality tiers. high: DPR ≤ 2 within 4.2 MP, 2048 shadows. medium: DPR ≤ 1.25 within 1.6 MP, 1024 shadows.
   *  low: 80% of DPR 1 within 0.75 MP,
   *  no real-time shadows, fewer ambient people and cars. */
  private applyQuality() {
    const q = this.quality;
    this.applyPixelRatio();
    const shadows = q !== "low";
    const changed = this.renderer.shadowMap.enabled !== shadows;
    this.renderer.shadowMap.enabled = shadows;
    this.sun.castShadow = shadows;
    const size = q === "high" ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    this.renderer.shadowMap.needsUpdate = true;
    // Draw distance: Low clips the far city sooner (fog hides the edge); the map view always sees everything.
    this.drawScale = q === "low" ? 0.7 : q === "medium" ? 0.85 : 1;
    if (this.rig && !this.mapView) {
      this.rig.camera.far = 900 * this.drawScale;
      this.rig.camera.updateProjectionMatrix();
    }
    // Toggling shadows changes shader variants.
    if (changed)
      this.scene.traverse((o) => {
        const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) m.needsUpdate = true;
      });
  }

  /** Density for the tier, kept within its pixel budget for the current canvas size (see renderPixelRatio). */
  private applyPixelRatio() {
    const w = this.host.clientWidth || window.innerWidth;
    const h = this.host.clientHeight || window.innerHeight;
    const r = renderPixelRatio(this.quality, window.devicePixelRatio || 1, w, h);
    if (Math.abs(this.renderer.getPixelRatio() - r) > 0.01) this.renderer.setPixelRatio(r);
    if (!this.bridge.preview) setDeviceDiag({ quality: this.quality, dpr: Math.round(r * 100) / 100, mp: Math.round(w * h * r * r / 1e4) / 100 });
  }

  private onResize = () => {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    // An orientation change or a resized window can change the budgeted density; the scene itself is kept.
    this.applyPixelRatio();
    this.renderer.setSize(w, h, false);
    this.rig.resize(w, h);
    this.cruise?.resize(w, h);
  };

  private onVisibility = () => {
    if (document.hidden) this.stop();
    else if (!this.paused) this.start();
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
    console.warn("[phlife] WebGL context lost");
    trackUi("client.error", { kind: "webgl_context_lost", ...deviceDiag() });
    this.stop();
    this.bridge.onGraphicsLost?.();
  };

  // ---------------------------------------------------------------- public API (used by React)

  setControlsEnabled(on: boolean) {
    this.controlsEnabled = on;
    // Movement pauses behind panels, but the map is a panel whose whole point is the camera: it keeps drag,
    // pinch and wheel. (Opening the map used to switch the camera off too, so only its buttons zoomed.)
    this.rig.enabled = on || this.placement !== null || this.mapView !== null;
    if (!on) {
      this.stopPath("panel-opened");
      this.keys.clear();
      this.stick = null;
    }
  }

  get spaceId() {
    return this.space.id;
  }

  walkToVenue(id: VenueKind) {
    if (this.space.id !== "city") return;
    const v = VENUES.find((x) => x.id === id);
    if (!v) return;
    const d = doorPx(v);
    this.walkToPoint(d.x, d.y);
  }

  /** Walk to a city cell given in metres (homes, helipads, property doors). */
  walkToMetres(x: number, z: number) {
    if (this.space.id !== "city") return;
    this.walkToPoint(mToPx(x + 0.5), mToPx(z + 0.5));
  }

  /** Indoors: walk to an activity spot or to the exit. */
  walkToSpot(id: string) {
    const def = this.interior?.def;
    if (!def) return;
    if (id === "exit") return this.walkToPoint(mToPx(def.doorX + 0.5), mToPx(def.d - 1.4));
    const s = [...def.spots, ...this.furnitureSpots()].find((x) => x.id === id);
    if (s) this.walkToPoint(mToPx(s.x), mToPx(s.z));
  }

  recenter() {
    this.rig.recenter();
  }

  /** Settings → Graphics. Applied live; an explicit choice is never changed automatically. */
  setQuality(q: Quality) {
    this.quality = q;
    this.qualityPinned = true;
    this.slowWindows = 0;
    if (!this.renderer) return;
    this.applyQuality();
    this.onResize();
  }
  get qualityTier(): Quality {
    return this.quality;
  }
  /** The tier suggested for this device (shown as "Recommended" in Settings). */
  get recommended(): Quality {
    return recommendedQuality(this.softwareGL);
  }
  /** Camera view: Above (overview), Follow (behind you) or Eyes (first person). Position is unchanged. */
  setView(v: "above" | "follow" | "eyes") {
    this.rig.setView(v);
    this.updateSelfVisibility();
  }
  get view() {
    return this.rig?.view ?? "above";
  }
  /** Your own avatar is hidden only in the Eyes view (so its head never blocks the camera). */
  private updateSelfVisibility() {
    const me = this.me;
    if (!me || this.journey || me.veh || (this.mapView && this.interior)) return;
    const hide = this.rig.activeView === "eyes" && !this.mapView;
    me.avatar.root.visible = !hide;
    me.shadow.visible = !hide;
  }

  /**
   * How far (0–1) the camera may sit along head → camera before something is in the way: interior walls and
   * ceiling indoors; buildings (~8 m) and walls (~2.5 m) outdoors. A cheap march over the collision grid.
   */
  private occlusion(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const def = this.interior?.def;
    const steps = 24;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const z = az + (bz - az) * t;
      if (def) {
        if (x < 0.3 || z < 0.3 || x > def.w - 0.3 || z > def.d - 0.3 || y > 2.75) return (i - 1) / steps;
      } else {
        const tile = tileAt(Math.floor(x), Math.floor(z));
        if ((tile === 3 && y < 8) || (tile === 9 && y < 2.5)) return (i - 1) / steps;
      }
    }
    return 1;
  }

  /**
   * On-screen joystick: x right, y up (−1…1, already past the dead zone) and a speed fraction (0.3–1).
   * null stops. Movement stays within the normal walking speed the server allows.
   */
  setStick(v: { x: number; y: number; speed: number } | null) {
    this.stick = v && (v.x || v.y) ? v : null;
    if (this.stick) {
      this.stopPath("stick");
      this.rig.recenter();
    }
  }
  private stick: { x: number; y: number; speed: number } | null = null;

  /** Doors outside venues that the UI cares about (metres, cell coordinates); also anchor points for labels. */
  setDoors(doors: { key: string; x: number; z: number }[]) {
    this.doors = doors;
    for (const d of doors) this.anchorPositions.set(`door:${d.key}`, () => (this.space.id === "city" && !this.mapView ? new THREE.Vector3(d.x + 0.5, 3.2, d.z + 0.5) : null));
    this.doorKey = undefined;
  }
  private doors: { key: string; x: number; z: number }[] = [];
  private doorKey: string | null | undefined = undefined;

  /** Approved My Ads campaigns for the billboards. */
  setPlayerAds(ads: PlayerAd[]) {
    this.city?.setPlayerAds(ads);
  }
  /** What a billboard shows right now. */
  boardNow(slot: number) {
    return this.city?.boardNow(slot) ?? null;
  }

  /** A photo of the current view (PNG data URL), without the HUD. */
  photo(): string | null {
    if (!this.renderer) return null;
    this.renderer.render(this.scene, this.rig.camera);
    try {
      return this.renderer.domElement.toDataURL("image/png");
    } catch {
      return null;
    }
  }
  /** Touch drags turn the camera instead of panning it (used while the joystick is shown). */
  setTouchRotate(on: boolean) {
    if (this.rig) this.rig.touchRotate = on;
  }

  /** Settings → Camera: follow the player (eases back after you look around) or stay where you leave it. */
  setCameraMode(mode: "follow" | "free") {
    if (this.rig) this.rig.mode = mode;
  }
  /** Re-light the city now (after the clock the bridge reports was changed, e.g. the welcome page's Day/Night). */
  refreshLighting() {
    if (this.renderer) this.updateNight(true);
  }
  /** Debug/visual tests: point the camera somewhere (metres). */
  debugLook(x: number, z: number, dist?: number, yawDeg?: number) {
    this.rig.look(x, z, dist, yawDeg);
  }
  zoomBy(f: number) {
    this.rig.zoomBy(f);
  }
  rotateBy(deg: number) {
    this.rig.rotateBy(THREE.MathUtils.degToRad(deg));
  }

  /** Walking distance in metres from the player to a venue door (null if unknown/unreachable/indoors). */
  distanceTo(id: VenueKind): number | null {
    const v = VENUES.find((x) => x.id === id);
    if (!v || !this.me || this.space.id !== "city") return null;
    const path = findPath(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE), v.door.x, v.door.y);
    if (!path) return null;
    let d = 0;
    let px = this.me.x / TILE;
    let py = this.me.y / TILE;
    for (const [x, y] of path) {
      d += Math.hypot(x + 0.5 - px, y + 0.5 - py);
      px = x + 0.5;
      py = y + 0.5;
    }
    return d;
  }

  // ---------------------------------------------------------------- map mode (whole-city overview)

  get inMapMode() {
    return this.mapView !== null;
  }

  /** Fit the entire city in view from above. Works from indoors too (the city shows while the map is open). */
  /** Fit the entire city in the part of the screen the map panel leaves free (insets in CSS px). */
  enterMapMode(insets: { right?: number; bottom?: number } = {}) {
    if (this.mapView) return;
    this.mapView = { saved: this.rig.saveView(), indoors: !!this.interior };
    this.rig.enabled = true;
    if (this.interior) {
      this.interior.group.visible = false;
      for (const o of this.outdoor) o.visible = true;
      for (const a of [...this.others.values(), ...(this.me ? [this.me] : [])]) a.avatar.root.visible = a.shadow.visible = false;
    }
    const cam = this.rig.camera;
    this.mapInsets = insets;
    const f = this.mapFrame(insets);
    this.rig.pitchOverride = f.pitch;
    this.applyMapFrame(f);
    this.rig.look(f.cx, f.cz, f.dist, 0);
    cam.far = 4000;
    cam.updateProjectionMatrix();
    this.renderer.shadowMap.needsUpdate = true;
    this.updateNight(true);
  }

  /**
   * Map mode: the side panel opened, closed or the window resized. The camera stays exactly where it is (a
   * panel only covers or reveals the map); only the "whole city" framing used by fitCity() is updated.
   */
  setMapInsets(insets: { right?: number; bottom?: number } = {}) {
    if (!this.mapView) return;
    const before = this.mapFrame(this.mapInsets);
    const after = this.mapFrame(insets);
    this.mapInsets = insets;
    this.applyMapFrame(after);
    // Keep what you were looking at in the middle of the part of the screen that is now free. If the view was
    // still the whole-city fit, refit for the new space (closing the list used to leave the city squeezed into
    // the top of the screen over a band of mainland green).
    const t = this.rig.target;
    const wasFit = Math.abs(this.rig.dist - before.dist) < before.dist * 0.04 && Math.hypot(t.x - before.cx, t.z - before.cz) < 12;
    if (wasFit) this.rig.flyTo(after.cx, after.cz, after.dist);
    else this.rig.flyTo(t.x + (after.cx - before.cx), t.z + (after.cz - before.cz));
  }
  /** The camera target that shows ground point (x, z) at the centre of the area left free by the map panel. */
  private freeAreaTarget(x: number, z: number, dist: number) {
    const cam = this.rig.camera;
    const el = this.renderer.domElement;
    const fr = Math.min(0.6, Math.max(0, (this.mapInsets.right ?? 0) / Math.max(1, el.clientWidth)));
    const fb = Math.min(0.6, Math.max(0, (this.mapInsets.bottom ?? 0) / Math.max(1, el.clientHeight)));
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * dist * Math.sin(THREE.MathUtils.degToRad(this.rig.pitchOverride ?? 72));
    const { forward, right } = this.rig.groundAxes();
    // Move the target down-screen (and right) by half the covered fraction, so the point rises into view.
    const down = (viewH * fb) / 2;
    const side = (viewH * cam.aspect * fr) / 2;
    return { x: x - forward.x * down + right.x * side, z: z - forward.z * down + right.z * side };
  }
  /** Map mode: ease to the player (the "you" marker's action). */
  centreMapOnMe() {
    if (!this.mapView || !this.me) return;
    const p = this.me.avatar.root.position;
    const d = Math.min(this.rig.dist, 260);
    const c = this.freeAreaTarget(p.x, p.z, d);
    this.rig.flyTo(c.x, c.z, d);
  }
  /** Map mode: zoom into a cluster of place pins so they separate. */
  zoomToCluster(key: string) {
    const members = this.clusters.get(key);
    if (!this.mapView || !members?.length) return;
    let x = 0;
    let z = 0;
    for (const m of members) {
      x += m.x;
      z += m.z;
    }
    this.rig.flyTo(x / members.length, z / members.length, Math.max(70, this.rig.dist * 0.42));
  }
  /** Place-pin clusters of the last frame, by representative anchor key (world positions of every member). */
  private clusters = new Map<string, { x: number; z: number }[]>();
  private mapInsets: { right?: number; bottom?: number } = {};

  /** Where the camera must look from so the whole map (plus a margin) fits the part of the screen left free. */
  private mapFrame(insets: { right?: number; bottom?: number }) {
    const cam = this.rig.camera;
    const el = this.renderer.domElement;
    const fr = Math.min(0.6, Math.max(0, (insets.right ?? 0) / Math.max(1, el.clientWidth)));
    const fb = Math.min(0.6, Math.max(0, (insets.bottom ?? 0) / Math.max(1, el.clientHeight)));
    const fov = THREE.MathUtils.degToRad(cam.fov);
    const pitch = 72;
    const spanZ = (MAP_H * 1.08) / (1 - fb);
    const spanX = (MAP_W * 1.08) / (1 - fr) / cam.aspect;
    const dist = Math.max(spanZ, spanX) / 2 / Math.tan(fov / 2) / Math.sin(THREE.MathUtils.degToRad(pitch)) + 20;
    // Shift the look-at point so the city's centre sits in the middle of the free area.
    const viewH = 2 * Math.tan(fov / 2) * dist * Math.sin(THREE.MathUtils.degToRad(pitch));
    return { pitch, dist, cx: MAP_W / 2 + (viewH * cam.aspect * fr) / 2, cz: MAP_H / 2 + 12 + (viewH * fb) / 2 };
  }

  private applyMapFrame(f: { dist: number; cx: number; cz: number }) {
    this.mapCentre = { x: f.cx, z: f.cz };
    this.mapFitDist = f.dist;
    // Generous, inset-independent limits: a panel opening or closing must never clamp (and so move) the camera.
    this.rig.setLimits({ minDist: 40, maxDist: Math.max(1600, f.dist * 1.6), bounds: { x0: -300, z0: -300, x1: MAP_W + 600, z1: MAP_H + 600 } });
  }
  private mapCentre = { x: MAP_W / 2, z: MAP_H / 2 + 12 };
  private mapFitDist = 600;

  /** Map mode: zoom back out to the whole city (framed for whatever the panel leaves free right now). */
  fitCity() {
    if (!this.mapView) return;
    this.applyMapFrame(this.mapFrame(this.mapInsets));
    this.rig.flyTo(this.mapCentre.x, this.mapCentre.z, this.mapFitDist);
  }

  /** Map mode: frame a destination and preview the road route to it from where you are. */
  previewDestination(x: number, z: number) {
    if (!this.mapView) return;
    // Put the place in the middle of the part of the screen the Places panel leaves free (it used to sit at
    // the screen's centre, which on a phone is right under the open place card).
    const c = this.freeAreaTarget(x, z, 160);
    this.rig.flyTo(c.x, c.z, 160);
    this.routeLine?.removeFromParent();
    this.routeLine = null;
    const me = this.lastCityPos();
    if (!me) return;
    const g = (this.roadGraph ??= buildRoadGraph(WORLD));
    const r = routeBetween(g, me, { x, z });
    if (!r) return;
    const pts = [new THREE.Vector3(me.x, 1.2, me.z), ...r.points.map((p) => new THREE.Vector3(p.x, 1.2, p.z)), new THREE.Vector3(x, 1.2, z)];
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: "#f59e0b", depthTest: false, transparent: true, opacity: 0.95 }));
    line.renderOrder = 20;
    this.scene.add(line);
    this.routeLine = line;
  }
  private roadGraph: ReturnType<typeof buildRoadGraph> | null = null;

  /** Where you are in the city (your building's door if you're indoors). */
  private lastCityPos(): { x: number; z: number } | null {
    if (!this.me) return null;
    if (!this.interior) return { x: pxToM(this.me.x), z: pxToM(this.me.y) };
    return this.spaceDoor;
  }
  /** City door of the current interior (set by the realtime "space" exit point when known). */
  private spaceDoor: { x: number; z: number } | null = null;

  exitMapMode() {
    if (!this.mapView) return;
    const { saved, indoors } = this.mapView;
    this.mapView = null;
    this.rig.enabled = this.controlsEnabled || this.placement !== null;
    this.routeLine?.removeFromParent();
    this.routeLine = null;
    this.rig.pitchOverride = null;
    this.rig.restoreView(saved);
    this.rig.camera.far = 900 * this.drawScale;
    this.rig.camera.updateProjectionMatrix();
    this.updateNight(true);
    if (indoors && this.interior) {
      for (const o of this.outdoor) o.visible = false;
      this.interior.group.visible = true;
      for (const a of [...this.others.values(), ...(this.me ? [this.me] : [])]) a.avatar.root.visible = a.shadow.visible = true;
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** A 3D preview image of a catalogue model (furniture, appliances, creator gear). */
  async thumbnail(model: string): Promise<string> {
    if (!this.lib || this.softwareGL) return ""; // cards fall back to an icon placeholder
    const { thumbnail } = await import("./thumbnails");
    return thumbnail(this.lib, model);
  }

  /** Player position in metres (city only). */
  position(): { x: number; z: number } | null {
    return this.me && this.space.id === "city" ? { x: pxToM(this.me.x), z: pxToM(this.me.y) } : null;
  }

  /** Bind a DOM element to a world position (venue markers, spot labels, name tags, chat bubbles). */
  bindAnchor(key: string, el: HTMLElement | null, opts: { maxDist?: number } = {}) {
    if (!el) {
      this.anchors.delete(key);
      return;
    }
    const pos = this.anchorPositions.get(key) ?? (() => (key.startsWith("spot:") ? this.spotAnchor(key.slice(5)) : this.actorAnchor(key)));
    this.anchors.set(key, { el, pos, maxDist: opts.maxDist, minY: key.startsWith("venue:") ? 84 : 0 });
  }
  private anchorPositions = new Map<string, () => THREE.Vector3 | null>();
  private actorAnchor(key: string): THREE.Vector3 | null {
    const id = key.split(":")[1]!;
    const a = id === this.bridge.net.you || id === "me" ? this.me : this.others.get(id);
    if (!a) return null;
    if (this.mapView && this.interior) {
      // Map open from indoors: "you" are at your building's door; others indoors aren't shown.
      if (a !== this.me || !this.spaceDoor || key.startsWith("bubble:")) return null;
      return new THREE.Vector3(this.spaceDoor.x, 3, this.spaceDoor.z);
    }
    if (a === this.me && this.journey && (this.journey.kind === "flight" || this.journey.kind === "jet")) return null;
    // Close-up views: your own name tag would float in front of the camera.
    if (a === this.me && !key.startsWith("bubble:") && this.rig.activeView !== "above") return null;
    // Wherever your location pin shows (the map, overhead outdoors), it replaces your name tag; indoors the tag stays.
    if (a === this.me && key.startsWith("player:") && (this.mapView || (!this.interior && !this.journey))) return null;
    const riding = !!a.vehicle && !!a.veh;
    const base = riding ? a.vehicle!.position : a.avatar.root.position;
    const lift = riding ? (a.veh === "bus" ? 3.4 : a.veh === "chopper" ? 3.6 : 2.6) : key.startsWith("bubble:") ? 3.0 : 2.35;
    return new THREE.Vector3(base.x, base.y + lift, base.z);
  }
  private spotAnchor(id: string): THREE.Vector3 | null {
    const def = this.interior?.def;
    if (!def) return null;
    if (id === "exit") return new THREE.Vector3(def.doorX + 0.5, 2.9, def.d - 0.6);
    const s = [...def.spots, ...this.furnitureSpots()].find((x) => x.id === id);
    return s ? new THREE.Vector3(s.x, 1.7, s.z) : null;
  }

  /**
   * Diagnostics only (?debug=1 scripts): play the flight presentation locally at a given point of the timeline
   * (no server booking, money or arrival; ends with debugEndFlight). Used for visual checks of every phase.
   */
  debugFlight(from: string, to: string, fraction: number, durationMs = 60_000) {
    const startedAt = this.serverNow() - fraction * durationMs;
    if (!this.journey || this.journey.id !== "debug") this.startJourney({ kind: "flight", id: "debug", mode: "economy", startedAt, durationMs: durationMs * 1000, from, to, dest: to, flightNo: "PL 000" });
    // Freeze the timeline at this fraction: a very long duration keeps it nearly still between screenshots.
    this.journey!.startedAt = this.serverNow() - fraction * durationMs * 1000;
  }
  debugEndFlight() {
    if (this.journey?.id === "debug") this.endJourney(true);
  }

  /** Diagnostics: camera position and look-at target (metres). */
  /** Diagnostics (?debug=1): how each player's avatar is dressed, as this client renders it. */
  debugPeople() {
    const out: Record<string, unknown> = {};
    for (const a of [...this.others.values(), ...(this.me ? [this.me] : [])]) out[a.id] = { name: a.name, model: a.avatar.modelId, look: a.avatar.look };
    return out;
  }

  /** Diagnostics (?debug=1): a world point's screen position (px) after the latest camera update. */
  debugProject(x: number, y: number, z: number) {
    const v = new THREE.Vector3(x, y, z).project(this.rig.camera);
    return [((v.x + 1) / 2) * this.host.clientWidth, ((1 - v.y) / 2) * this.host.clientHeight, this.rig.dist, this.rig.yaw];
  }
  /** Diagnostics (?debug=1): the character's on-screen position (px), for checking the map's "you" marker. */
  debugProjectMe() {
    if (!this.me) return null;
    const v = this.me.avatar.root.position.clone().setY(this.me.avatar.root.position.y + ME_PIN_Y).project(this.rig.camera);
    return [((v.x + 1) / 2) * this.host.clientWidth, ((1 - v.y) / 2) * this.host.clientHeight];
  }
  /** Diagnostics (?debug=1): traffic state, for checks of stopping, horns and overlaps. */
  debugTraffic() {
    return this.traffic.stats();
  }
  debugCamera() {
    const c = this.rig.camera.position;
    const t = this.rig.target;
    return { x: c.x, y: c.y, z: c.z, tx: t.x, tz: t.z, dist: this.rig.dist, yaw: this.rig.yaw };
  }

  debugInfo(): string {
    const me = this.me;
    const info = this.renderer.info;
    return `fps ${this.fps} pos ${me ? `${Math.round(me.x)},${Math.round(me.y)}` : "-"} space ${this.space.id} path ${this.path.length} controls ${this.controlsEnabled} stop ${this.lastStop} corr ${this.corrections} journey ${this.journey ? `${this.journey.kind}:${this.journeyPhase}` : "-"} draws ${info.render.calls} tris ${Math.round(info.render.triangles / 1000)}k q ${this.quality}`;
  }

  // ---------------------------------------------------------------- furnish mode

  /** Start (model) or stop (null) placing furniture at home. */
  setPlacement(model: string | null) {
    if (!model || !this.interior) {
      const was = this.placement !== null;
      this.placement = null;
      this.interior?.setGhost(null);
      if (was) this.bridge.onPlacement?.(null);
      if (this.rig) this.rig.enabled = this.controlsEnabled;
      return;
    }
    const def = this.interior.def;
    const me = this.me;
    const x = me ? Math.round(pxToM(me.x) * 2) / 2 : def.w / 2;
    const z = me ? Math.round((pxToM(me.y) - 1.5) * 2) / 2 : def.d / 2;
    this.placement = { model, x, z, rot: 0, problem: null };
    this.rig.enabled = true;
    this.updateGhost();
  }
  /** Nudge (metres) and/or rotate (degrees) the ghost. */
  movePlacement(dx: number, dz: number, drot = 0) {
    if (!this.placement) return;
    this.placement.x += dx;
    this.placement.z += dz;
    this.placement.rot = (((this.placement.rot + drot) % 360) + 360) % 360;
    this.updateGhost();
  }
  private updateGhost() {
    const p = this.placement;
    const def = this.interior?.def;
    if (!p || !def) return;
    p.x = THREE.MathUtils.clamp(p.x, 0.5, def.w - 0.5);
    p.z = THREE.MathUtils.clamp(p.z, 0.5, def.d - 0.5);
    p.problem = placementProblem(def, this.furniture, { model: p.model, x: p.x, z: p.z, rot: p.rot });
    this.interior!.setGhost(p.model, p.x, p.z, p.rot, !p.problem);
    this.bridge.onPlacement?.({ ...p });
  }

  // ---------------------------------------------------------------- actors

  private makeActor(p: PlayerView): Actor {
    const avatar = new Avatar(this.lib, p.appearance, p.outfit);
    avatar.setShadow(false);
    const shadow = new THREE.Mesh(this.blobGeo, this.blobMat);
    shadow.scale.setScalar(1.3);
    shadow.renderOrder = 1;
    this.scene.add(avatar.root, shadow);
    const a: Actor = { id: p.id, name: p.name, appearance: p.appearance, outfit: p.outfit, avatar, shadow, tx: p.x, ty: p.y, x: p.x, y: p.y, heading: 0 };
    this.place(a);
    return a;
  }

  private removeActor(a: Actor) {
    a.avatar.dispose();
    a.shadow.removeFromParent();
    a.vehicle?.removeFromParent();
  }

  private place(a: Actor) {
    const x = pxToM(a.x);
    const z = pxToM(a.y);
    if (a.veh) return this.placeVehicle(a, x, z);
    const y = this.groundY(x, z);
    a.avatar.setPosition(x, z, y);
    a.shadow.position.set(x, y + 0.03, z);
  }

  /** Standing height: on a raised sidewalk or a timber deck (outdoors only). */
  private groundY(x: number, z: number) {
    if (this.space.id !== "city") return 0;
    const t = tileAt(Math.floor(x), Math.floor(z));
    return t === 7 ? 0.16 : t === 4 ? 0.13 : 0;
  }

  /** Riding: show the vehicle at the player's position, heading along their movement. */
  /** `roadY`: the road height from the route (flyover deck), when known; else estimated from the position. */
  private placeVehicle(a: Actor, x: number, z: number, heading?: number, roadY?: number) {
    if (!a.vehicle) this.attachVehicle(a);
    const v = a.vehicle!;
    const dx = x - v.position.x;
    const dz = z - v.position.z;
    if (heading !== undefined) a.heading = heading;
    else if (dx * dx + dz * dz > 0.0004) a.heading = Math.atan2(dx, dz);
    const y = a.veh === "chopper" ? this.chopperAltitude(x, z) : (roadY ?? this.roadHeight(x, z));
    v.position.set(x, y, z);
    const d = Math.atan2(Math.sin(a.heading - v.rotation.y), Math.cos(a.heading - v.rotation.y));
    v.rotation.y += d * 0.25;
    a.avatar.root.visible = false;
    a.avatar.setPosition(x, z, y);
    a.shadow.visible = false;
  }

  /** Helicopters climb out of and descend into helipads: altitude follows distance from the nearest pad. */
  private chopperAltitude(x: number, z: number) {
    let near = Infinity;
    for (const h of WORLD.helipads ?? []) near = Math.min(near, Math.hypot(h.x - x, h.z - z));
    return Math.min(CHOPPER_ALT, Math.max(0, (near - 2) * 0.7));
  }

  /** Vehicles on the flyover ride its deck; elsewhere the ground. */
  /** Other players' vehicles (no route here): on the deck lanes away from the junction under it, else ground. */
  private roadHeight(x: number, z: number) {
    for (const f of WORLD.flyovers ?? []) {
      const r = f.rect;
      if (x >= r.x && x <= r.x + r.w && z >= r.z && z <= r.z + r.d) {
        const underJunction = WORLD.roads.some((o) => o.axis !== f.axis && x >= o.rect.x && x <= o.rect.x + o.rect.w && z >= o.rect.z && z <= o.rect.z + o.rect.d);
        return underJunction ? 0 : flyoverHeight(f, f.axis === "x" ? x - r.x : z - r.z);
      }
    }
    return 0;
  }

  private attachVehicle(a: Actor) {
    const [model, variant] = VEHICLE_MODEL[a.veh ?? ""] ?? ["veh.taxi", 0];
    try {
      a.vehicle = makeVehicle(this.lib, model, variant);
      if (a.veh === "chopper") {
        a.rotor = makeVehicle(this.lib, "pf.rotor", 0, false);
        a.rotor.position.y = 2.4;
        a.vehicle.add(a.rotor);
      }
    } catch {
      a.vehicle = new THREE.Group();
    }
    a.vehicle.position.set(pxToM(a.x), 0, pxToM(a.y));
    this.scene.add(a.vehicle);
  }

  private setVehicle(a: Actor, veh: string | undefined) {
    if (a.veh === veh) return;
    a.vehicle?.removeFromParent();
    a.vehicle = undefined;
    a.rotor = undefined;
    a.veh = veh;
    if (!veh) {
      a.avatar.root.visible = true;
      a.shadow.visible = true;
    }
    this.place(a);
  }

  private emitPlayers() {
    this.bridge.onPlayers([...this.others.values()].map((a) => ({ id: a.id, name: a.name })));
  }

  private resetActors(players: PlayerView[], meId: string, mePos: { x: number; y: number }) {
    for (const a of this.others.values()) this.removeActor(a);
    this.others.clear();
    if (this.me) this.removeActor(this.me);
    this.me = null;
    for (const p of players) {
      if (p.id === meId) this.me = this.makeActor({ ...p, x: mePos.x, y: mePos.y });
      else this.others.set(p.id, this.makeActor(p));
    }
    if (this.me) {
      this.rig.snapTo(pxToM(this.me.x), pxToM(this.me.y));
      this.rig.recenter();
    }
    this.emitPlayers();
  }

  // ---------------------------------------------------------------- spaces

  /** Switch the scene to a space: the city, or an interior built from its template. */
  private enterSpace(space: SpaceInfo) {
    this.exitMapMode();
    if (space.id !== "city" && this.space.id === "city" && this.me) this.spaceDoor = { x: pxToM(this.me.x), z: pxToM(this.me.y) };
    this.stopPath("space");
    this.setPlacement(null);
    this.interior?.dispose();
    this.interior = null;
    this.space = space;
    const def: InteriorDef | undefined = space.interior ? INTERIORS[space.interior] : undefined;
    if (!def) {
      this.nav = CITY_NAV;
      for (const o of this.outdoor) o.visible = true;
      this.rig.setLimits(CITY_LIMITS, 70);
      this.furniture = [];
    } else {
      this.furniture = space.furniture ?? [];
      this.nav = interiorNav(def, this.furnitureItems());
      for (const o of this.outdoor) o.visible = false;
      this.interior = buildInterior(this.lib, def, this.furniture);
      this.scene.add(this.interior.group);
      const big = Math.max(def.w, def.d);
      this.rig.setLimits({ minDist: 8, maxDist: Math.max(24, big * 1.9), bounds: { x0: 0, z0: 0, x1: def.w, z1: def.d } }, Math.max(15, big * 1.3));
    }
    this.renderer.shadowMap.needsUpdate = true;
    this.shadowKey = "";
    this.updateNight(true);
    this.spot = null;
    this.atExit = false;
    this.bridge.onSpot?.(null, false);
    if (this.doorKey) this.bridge.onDoor?.(null);
    this.doorKey = undefined;
    if (this.near) {
      this.near = null;
      this.bridge.onNear(null);
    }
    this.bridge.onSpace?.(space);
  }

  private furnitureItems() {
    return this.furniture.map((f) => ({ model: f.model, x: f.x, z: f.z, rot: f.rot, block: blocksFloor(f.model) }));
  }

  /** Usable placed items (cooker, fridge, TV …) act as activity spots in your home. */
  private furnitureSpots(): InteriorSpot[] {
    // Only in your own home: visitors can't use the owner's things.
    if (this.space.id !== `home:${this.bridge.meId}` && this.space.id !== `home:${this.bridge.net.you}`) return [];
    const out: InteriorSpot[] = [];
    for (const f of this.furniture) {
      const item = furnitureById(f.itemId);
      if (!item?.use) continue;
      // Stand in front of it (the side facing into the room).
      const a = (f.rot * Math.PI) / 180;
      const d = Math.max(...footprintSize(f.model)) / 2 + 0.7;
      out.push({ id: `fur:${f.id}`, label: `${FURNITURE_USE[item.use].label} (${item.name})`, x: f.x + Math.sin(a) * d, z: f.z + Math.cos(a) * d, action: `use:${f.id}` });
    }
    return out;
  }

  // ---------------------------------------------------------------- network

  private onNet(m: ServerMessage) {
    switch (m.t) {
      case "welcome": {
        this.endJourney(false);
        this.enterSpace(m.space ?? { id: "city", title: "Port Harcourt" });
        const mine = m.players.find((p) => p.id === m.you);
        this.resetActors(m.players, m.you, { x: m.x ?? mine?.x ?? 0, y: m.y ?? mine?.y ?? 0 });
        if (m.journey) this.startJourney(m.journey);
        break;
      }
      case "space":
        this.enterSpace(m.space);
        this.resetActors(m.players, this.bridge.net.you ?? this.bridge.meId, { x: m.x, y: m.y });
        break;
      case "furniture":
        if (this.interior) {
          this.furniture = m.furniture;
          this.interior.setFurniture(m.furniture);
          this.nav = interiorNav(this.interior.def, this.furnitureItems());
          if (this.placement) this.updateGhost();
        }
        break;
      case "journey":
        this.startJourney(m.journey);
        break;
      case "journey_end":
        this.endJourney(true);
        break;
      case "join":
        if (m.player.id !== this.bridge.net.you && !this.others.has(m.player.id)) {
          this.others.set(m.player.id, this.makeActor(m.player));
          this.emitPlayers();
        }
        break;
      case "leave": {
        const a = this.others.get(m.id);
        if (a) {
          this.removeActor(a);
          this.others.delete(m.id);
          this.emitPlayers();
        }
        break;
      }
      case "snap":
        for (const [id, x, y, veh] of m.p) {
          const a = this.others.get(id);
          if (a) {
            a.tx = x;
            a.ty = y;
            if (a.veh !== veh) this.setVehicle(a, veh);
          }
        }
        break;
      case "correct":
        if (this.me && !this.journey) {
          this.me.x = m.x;
          this.me.y = m.y;
          this.place(this.me);
          this.corrections += 1;
          this.stopPath("server-correct");
        } else if (this.me) {
          // Arrival position: applied once the journey presentation ends. Kept aside, because the ride animation
          // keeps writing the player's position every frame until journey_end arrives; a frame landing between
          // the two messages used to leave the player mid-route instead of at the destination.
          this.me.x = m.x;
          this.me.y = m.y;
          this.arrivalAt = { x: m.x, y: m.y };
        }
        break;
      case "look": {
        const isMe = m.id === this.bridge.net.you;
        const a = isMe ? this.me : this.others.get(m.id);
        if (!a) break;
        a.name = m.name;
        a.appearance = m.appearance;
        a.outfit = m.outfit;
        if (!a.avatar.setLook(m.appearance, m.outfit)) {
          // Different base model: rebuild the avatar in place.
          a.avatar.dispose();
          a.avatar = new Avatar(this.lib, m.appearance, m.outfit);
          a.avatar.setShadow(false);
          this.scene.add(a.avatar.root);
          this.place(a);
        }
        if (!isMe) this.emitPlayers();
        break;
      }
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- journeys

  private startJourney(j: JourneyView) {
    this.journey = j;
    this.arrivalAt = null;
    this.stopPath("journey");
    this.journeyPhase = "";
    if (!this.me) return;
    if (j.kind === "ride" || j.kind === "chopper") {
      this.setVehicle(this.me, j.mode);
    } else {
      // Flights: hide yourself; an aircraft carries the camera while it's over Port Harcourt.
      this.rig.setLimits(CITY_LIMITS, 120);
      this.me.avatar.root.visible = false;
      this.me.shadow.visible = false;
      try {
        this.aircraft = makeVehicle(this.lib, j.kind === "jet" ? "pf.bizjet" : "pf.airliner", 0, false);
        this.aircraft.visible = false;
        this.scene.add(this.aircraft);
        this.cruise?.dispose();
        this.cruise = new CruiseScene(makeVehicle(this.lib, j.kind === "jet" ? "pf.bizjet" : "pf.airliner", 0, false), { low: this.quality === "low" });
        this.cruise.resize(this.host.clientWidth, this.host.clientHeight);
      } catch {
        this.aircraft = null;
      }
    }
    this.rig.recenter();
  }

  private arrivalAt: { x: number; y: number } | null = null;
  private endJourney(notify: boolean) {
    if (!this.journey) return;
    this.journey = null;
    this.aircraft?.removeFromParent();
    this.aircraft = null;
    this.cruise?.dispose();
    this.cruise = null;
    this.cruiseOn = false;
    if (this.me && this.arrivalAt) {
      this.me.x = this.arrivalAt.x;
      this.me.y = this.arrivalAt.y;
    }
    this.arrivalAt = null;
    if (this.me) {
      this.setVehicle(this.me, undefined);
      this.me.avatar.root.visible = true;
      this.me.shadow.visible = true;
      this.place(this.me);
      this.rig.setFollowPoint(pxToM(this.me.x), pxToM(this.me.y));
    }
    if (notify) this.bridge.onJourney?.(null);
  }

  private instruments: { altitudeFt: number; speedKt: number } | null = null;
  /** Illustrative instrument values for the ground/near-ground stages over Port Harcourt. */
  private flightInstruments(stage: string, f: number) {
    const kt = stage === "taxi" || stage === "taxiIn" ? 18 : stage === "takeoff" ? Math.round(160 * f) : stage === "approach" ? Math.round(170 - 30 * f) : stage === "touchdown" ? 135 : stage === "rollout" ? Math.round(130 * (1 - f)) : 0;
    const ft = stage === "takeoff" ? Math.round(Math.max(0, f - 0.45) * 1800 / 100) * 100 : stage === "approach" ? Math.round((1 - f) * 1500 / 100) * 100 : 0;
    return { altitudeFt: ft, speedKt: kt };
  }

  /** Server time now, ms. */
  private serverNow() {
    return Date.now() + this.bridge.serverOffsetMs();
  }

  /** Advance the journey presentation; returns the camera follow point (metres) or null. */
  private updateJourney(dt: number): THREE.Vector3 | null {
    const j = this.journey;
    const me = this.me;
    if (!j || !me) return null;
    const f = THREE.MathUtils.clamp((this.serverNow() - j.startedAt) / j.durationMs, 0, 1);
    let phase = "riding";
    let follow: THREE.Vector3 | null = null;
    if ((j.kind === "ride" || j.kind === "chopper") && j.route?.length) {
      const len = polylineLength(j.route);
      const p = pointAlong(j.route, f * len);
      me.x = mToPx(p.x);
      me.y = mToPx(p.z);
      this.placeVehicle(me, p.x, p.z, j.kind === "chopper" ? undefined : p.heading, j.kind === "chopper" ? undefined : p.y);
      if (me.rotor) me.rotor.rotation.y += dt * 30;
      phase = j.kind === "chopper" ? (f < 0.15 ? "takeoff" : f > 0.85 ? "landing" : "cruise") : "riding";
      follow = me.vehicle!.position.clone();
    } else if (j.kind === "flight" || j.kind === "jet") {
      const st = flightStage(f, j.from, j.to);
      phase = st.stage;
      const t = (this.serverNow() - j.startedAt) / 1000;
      if (st.where === "city" && this.space.id === "city" && this.aircraft) {
        // Over Port Harcourt: the real stand, taxiway and runway 03, one continuous path.
        this.cruiseOn = false;
        const L = (k: number) => landingPose(k, 900);
        const pose: Pose =
          st.stage === "boarding" ? taxiPose(taxiOutPath(PLAYER_STAND), 0)
          : st.stage === "taxi" ? taxiPose(taxiOutPath(PLAYER_STAND), st.f)
          : st.stage === "takeoff" ? takeoffPose(st.f, 900)
          : st.stage === "approach" ? L(st.f * 0.72) // ends with the wheels at the touchdown point
          : st.stage === "touchdown" ? L(0.72 + st.f * 0.08)
          : st.stage === "rollout" ? L(0.8 + st.f * 0.2)
          : taxiPose(taxiInPath(PLAYER_STAND), st.f);
        this.aircraft.visible = true;
        applyPose(this.aircraft, pose);
        follow = new THREE.Vector3(THREE.MathUtils.clamp(pose.x, 20, MAP_W - 20), Math.min(pose.y, 18), THREE.MathUtils.clamp(pose.z, 20, MAP_H - 20));
      } else if (this.cruise) {
        // In the sky (or at Lagos/Abuja): the cruise scene, posed from the same timeline.
        this.cruiseOn = true;
        if (this.aircraft) this.aircraft.visible = false;
        const map: Record<string, [string, number]> = {
          boarding: ["rollout", 1],
          taxi: ["rollout", 1],
          takeoff: ["takeoff", st.f],
          taxiIn: ["rollout", 1],
        };
        const [stage, ff] = map[st.stage] ?? [st.stage, st.f];
        this.cruise.update({ stage, f: ff, t });
        this.instruments = this.cruise.instruments(stage, ff);
      }
      if (!this.cruiseOn) this.instruments = this.flightInstruments(st.stage, st.f);
    } else {
      // A destination scene (Abuja/Lagos arrivals hall) without the 3D city: overlay only.
      phase = f < 0.1 ? "boarding" : f < 0.25 ? "takeoff" : f < 0.75 ? "cruise" : f < 0.95 ? "descent" : "touchdown";
    }
    this.journeyPhase = phase;
    const now = performance.now();
    if (now - this.lastJourneyEmit > 200) {
      this.lastJourneyEmit = now;
      this.bridge.onJourney?.({ journey: j, fraction: f, phase, where: this.cruiseOn ? "sky" : "city", instruments: this.instruments ?? undefined });
    }
    return follow;
  }

  // ---------------------------------------------------------------- input

  private onTap(cx: number, cy: number) {
    if (this.placement && this.interior) {
      const g = this.rig.groundAt(cx, cy);
      if (g) {
        this.placement.x = Math.round(g.x * 2) / 2;
        this.placement.z = Math.round(g.z * 2) / 2;
        this.updateGhost();
      }
      return;
    }
    if (!this.controlsEnabled || !this.me || this.journey) return;
    const ray = this.rig.rayFrom(cx, cy);
    // Players first (a sphere around each avatar's body).
    let best: { id: string; d: number } | null = null;
    for (const a of this.others.values()) {
      const c = a.avatar.root.position.clone().add(new THREE.Vector3(0, 1, 0));
      if (ray.distanceToPoint(c) < 0.95) {
        const d = ray.origin.distanceTo(c);
        if (!best || d < best.d) best = { id: a.id, d };
      }
    }
    if (best) {
      this.bridge.onPlayerTap(best.id);
      return;
    }
    const g = this.rig.groundAt(cx, cy);
    if (this.space.id === "city") {
      // Then venue buildings: walk to the door.
      let hitVenue: { id: VenueKind; d: number } | null = null;
      const hit = new THREE.Vector3();
      for (const vb of this.city.venueBoxes) {
        if (ray.intersectBox(vb.box, hit)) {
          const d = ray.origin.distanceTo(hit);
          if (!hitVenue || d < hitVenue.d) hitVenue = { id: vb.id, d };
        }
      }
      if (hitVenue && (!g || ray.origin.distanceTo(g) > hitVenue.d)) {
        this.walkToVenue(hitVenue.id);
        return;
      }
    }
    if (g) this.walkToPoint(mToPx(g.x), mToPx(g.z));
  }

  private walkToPoint(wx: number, wy: number) {
    if (!this.me || this.journey) return;
    const nav = this.nav;
    let tx = Math.floor(wx / TILE);
    let ty = Math.floor(wy / TILE);
    if (!isWalkableTile(navTile(nav, tx, ty))) {
      // Snap to the nearest walkable tile within 3 m (taps on a kerb, tree, wall or furniture).
      let found: [number, number] | null = null;
      for (let r = 1; r <= 3 && !found; r++)
        for (let dy = -r; dy <= r && !found; dy++)
          for (let dx = -r; dx <= r && !found; dx++) if (isWalkableTile(navTile(nav, tx + dx, ty + dy))) found = [tx + dx, ty + dy];
      if (!found) return;
      [tx, ty] = found;
    }
    const path = findPath(Math.floor(this.me.x / TILE), Math.floor(this.me.y / TILE), tx, ty, nav);
    if (!path) return;
    this.path = pathToPoints(path);
    const last = this.path[this.path.length - 1];
    if (last) {
      this.marker.position.set(pxToM(last.x), 0.2, pxToM(last.y));
      this.marker.visible = true;
    }
    this.rig.recenter();
  }

  private stopPath(reason: string) {
    if (this.path.length) this.lastStop = reason;
    this.path = [];
    if (this.marker) this.marker.visible = false;
  }

  private typing(): boolean {
    const el = document.activeElement;
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || (el as HTMLElement).isContentEditable);
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.typing()) return;
    const k = e.key.toLowerCase();
    // With a panel or the phone open, keys belong to the UI (arrow keys scroll lists) — don't swallow them.
    if (!this.controlsEnabled && !this.placement) return;
    if (this.placement) {
      const step: Record<string, [number, number]> = { arrowup: [0, -0.5], arrowdown: [0, 0.5], arrowleft: [-0.5, 0], arrowright: [0.5, 0] };
      const s = step[k];
      if (s) {
        e.preventDefault();
        this.movePlacement(s[0], s[1]);
      } else if (k === "r") this.movePlacement(0, 0, 90);
      return;
    }
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(k)) {
      this.keys.add(k);
      if (k.startsWith("arrow")) e.preventDefault();
    }
  };
  private onKeyUp = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private onBlur = () => this.keys.clear();

  // ---------------------------------------------------------------- frame

  private frame = (fixedDt?: number) => {
    // Movement uses real elapsed time (advance() sub-steps up to 500 ms) so walking speed never depends on
    // frame rate; animation and camera smoothing use a clamped step.
    let realDt: number;
    if (typeof fixedDt === "number" && fixedDt < 1) realDt = fixedDt;
    else {
      this.clock.update();
      realDt = this.clock.getDelta();
    }
    const dt = Math.min(realDt, 0.1);
    this.trackPerformance(dt);
    const follow = this.journey ? this.updateJourney(dt) : null;
    if (!this.journey) this.updateMe(realDt);
    for (const a of this.others.values()) {
      const k = 1 - Math.exp(-dt / 0.09);
      a.x += (a.tx - a.x) * k;
      a.y += (a.ty - a.y) * k;
      this.place(a);
      if (a.rotor) a.rotor.rotation.y += dt * 30;
      a.avatar.update(dt);
    }
    if (this.me) {
      this.me.avatar.update(dt);
      this.rig.setHeading(this.me.avatar.facing, this.me.avatar.moving);
      this.rig.forceAbove = !!this.journey || !!this.placement || !!this.mapView;
      this.updateSelfVisibility();
      if (follow) this.rig.setFollowPoint(follow.x, follow.z, Math.max(0, follow.y - 1));
      else this.rig.setFollowPoint(pxToM(this.me.x), pxToM(this.me.y));
    }
    this.rig.update(dt);
    if (this.rig.following !== this.lastFollowing) {
      this.lastFollowing = this.rig.following;
      this.bridge.onFollowChange?.(this.rig.following);
    }
    this.updateLights();
    if (this.space.id === "city" || this.mapView) {
      this.water.update(dt);
      // Vehicles stop for players standing in their lane (and the local player gets a horn if they stay).
      const people: { x: number; z: number }[] = [];
      let mePt: { x: number; z: number } | null = null;
      if (this.space.id === "city" && !this.journey) {
        if (this.me) people.push((mePt = { x: this.me.avatar.root.position.x, z: this.me.avatar.root.position.z }));
        for (const a of this.others.values()) if (!a.vehicle) people.push({ x: a.avatar.root.position.x, z: a.avatar.root.position.z });
      }
      this.traffic.update(dt, { people, me: mePt, onHorn: () => this.bridge.onHorn?.() });
      this.ambient.update(dt, this.rig.target);
      this.airport.update(dt, this.night, this.rig.target, this.debugAirportS !== null ? this.debugAirportS * 1000 : this.serverNow());
      this.structures.update(dt);
      this.city?.tickAds(Date.now());
    } else this.interior?.update(this.rig.camera.position, dt);
    if (this.marker.visible) this.marker.rotation.y += dt;
    const now = performance.now();
    if (now - this.lastNightUpdate > 10_000) this.updateNight();
    if (!this.renderOff) {
      if (this.cruiseOn && this.cruise) this.renderer.render(this.cruise.scene, this.cruise.camera);
      else this.renderer.render(this.scene, this.rig.camera);
    }
    this.positionAnchors();
  };

  private updateMe(realDt: number) {
    const me = this.me;
    if (!me) return;
    let dir: { x: number; y: number } | null = null;
    if (this.controlsEnabled && !this.placement && !this.typing() && this.keys.size) {
      const up = this.keys.has("arrowup") || this.keys.has("w") ? 1 : 0;
      const down = this.keys.has("arrowdown") || this.keys.has("s") ? 1 : 0;
      const left = this.keys.has("arrowleft") || this.keys.has("a") ? 1 : 0;
      const right = this.keys.has("arrowright") || this.keys.has("d") ? 1 : 0;
      const sy = up - down;
      const sx = right - left;
      if (sx || sy) {
        // Screen-relative: "up" walks away from the camera.
        const { forward, right: r } = this.rig.groundAxes();
        dir = { x: forward.x * sy + r.x * sx, y: forward.z * sy + r.z * sx };
        if (this.path.length) this.lastStop = "keys";
        this.marker.visible = false;
        this.rig.recenter();
      }
    }
    let speed = LOCAL_SPEED;
    if (!dir && this.stick && this.controlsEnabled && !this.placement) {
      const { forward, right: rr } = this.rig.groundAxes();
      dir = { x: forward.x * this.stick.y + rr.x * this.stick.x, y: forward.z * this.stick.y + rr.z * this.stick.x };
      speed = LOCAL_SPEED * THREE.MathUtils.clamp(this.stick.speed, 0.3, 1);
      this.marker.visible = false;
    }
    const walker = { x: me.x, y: me.y, path: this.path };
    // Outdoors, moving vehicles are solid too (the walk grid only holds buildings, walls and fixed props).
    const solid = this.space.id === "city" ? (x: number, y: number) => this.traffic.occupied(pxToM(x), pxToM(y), 0.3) : undefined;
    const r = advance(walker, dir, realDt * 1000, speed, this.nav, solid);
    this.path = walker.path;
    if (r.arrived) this.lastStop = "arrived";
    if (r.blocked) this.lastStop = "blocked";
    if (r.arrived || r.blocked) this.marker.visible = false;
    if (r.moved) {
      // Footsteps follow distance walked (a stride), so the cadence matches the pace at any frame rate.
      this.strideM += Math.hypot(walker.x - me.x, walker.y - me.y) / TILE;
      if (this.strideM >= 1.6) {
        this.strideM = 0;
        if (!this.mapView && !this.journey) this.bridge.onFootstep?.();
      }
      me.x = walker.x;
      me.y = walker.y;
      this.place(me);
      this.bridge.net.move(walker.x, walker.y);
    }
    if (this.space.id === "city") {
      let door: string | null = null;
      const mx0 = pxToM(me.x);
      const mz0 = pxToM(me.y);
      for (const d of this.doors) if (Math.hypot(d.x + 0.5 - mx0, d.z + 0.5 - mz0) < 3.5) door = d.key;
      if (door !== this.doorKey) {
        this.doorKey = door;
        this.bridge.onDoor?.(door);
      }
      const near = venueNear(me.x, me.y);
      if (near?.id !== this.near?.id) {
        this.near = near;
        this.bridge.onNear(near);
      }
      if (r.moved || !this.area) {
        const mx = pxToM(me.x);
        const mz = pxToM(me.y);
        const d = WORLD.districts.find((x) => mx >= x.rect.x && mx < x.rect.x + x.rect.w && mz >= x.rect.z && mz < x.rect.z + x.rect.d);
        const name = d ? titleCase(d.name) : "Port Harcourt";
        if (name !== this.area) {
          this.area = name;
          this.bridge.onArea?.(name);
        }
      }
    } else if (this.interior) {
      const def = this.interior.def;
      const mx = pxToM(me.x);
      const mz = pxToM(me.y);
      let best: InteriorSpot | null = null;
      let bd = 1.4;
      for (const s of [...def.spots, ...this.furnitureSpots()]) {
        const d = Math.hypot(s.x - mx, s.z - mz);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
      const atExit = Math.hypot(def.doorX + 0.5 - mx, def.d - 1.2 - mz) < 1.5;
      if (best?.id !== this.spot?.id || atExit !== this.atExit) {
        this.spot = best;
        this.atExit = atExit;
        this.bridge.onSpot?.(best, atExit);
      }
    }
  }

  private shadowKey = "";
  private updateLights() {
    const t = this.rig.target;
    const d = this.rig.dist;
    // Snap the shadow box to a grid so it only moves (and re-renders) every few metres.
    const half = THREE.MathUtils.clamp(Math.ceil((d * 0.95) / 10) * 10, this.interior ? 20 : 30, 140);
    const step = half / 4;
    const cx = Math.round(t.x / step) * step;
    const cz = Math.round(t.z / step) * step;
    const key = `${cx}|${cz}|${half}|${this.sun.intensity.toFixed(2)}|${this.space.id}`;
    if (key !== this.shadowKey) {
      this.shadowKey = key;
      // Sun from the east-south-east, late-afternoon height.
      this.sun.position.set(cx + 70, 95, cz + 38);
      this.sun.target.position.set(cx, 0, cz);
      this.sun.target.updateMatrixWorld();
      const cam = this.sun.shadow.camera;
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.near = 20;
      cam.far = 320;
      cam.updateProjectionMatrix();
      this.renderer.shadowMap.needsUpdate = true;
    }
    const fog = this.scene.fog as THREE.Fog;
    if (this.mapView) {
      fog.near = 3000;
      fog.far = 5000;
    } else if (this.interior) {
      fog.near = 400;
      fog.far = 900;
    } else {
      // Fog scales with zoom so close-ups stay crisp and overviews get atmospheric depth.
      fog.near = d * 2.4 * this.drawScale;
      fog.far = (d * 6 + 160) * this.drawScale;
    }
  }

  /**
   * The interface theme (Settings → Display). It changes only the map view's presentation (a night or day
   * look for the whole-city map); the street-level world keeps following the game's own day/night cycle.
   */
  /** Settings → Night mode (Auto / On / Off): how this player sees the city. Auto follows the game clock. */
  setNightMode(mode: "auto" | "dark" | "light") {
    if (this.lookPref === mode) return;
    this.lookPref = mode;
    if (this.renderer) {
      this.updateNight(true);
      this.renderer.shadowMap.needsUpdate = true;
    }
  }
  private lookPref: "auto" | "dark" | "light" = "auto";
  /** For checks: the night factor the city is lit with (0 day … 1 night). */
  get nightLevel() {
    return this.night;
  }

  setInterfaceTheme(t: "light" | "dark") {
    if (this.uiTheme === t) return;
    this.uiTheme = t;
    if (this.renderer && this.mapView) this.updateNight(true);
  }
  private uiTheme: "light" | "dark" = "light";

  private updateNight(force = false) {
    this.lastNightUpdate = performance.now();
    const day = daylight(Date.now() + this.bridge.serverOffsetMs()); // 0.35 (midnight) … 1 (noon)
    let night = THREE.MathUtils.clamp((0.72 - day) / 0.3, 0, 1);
    // Night mode On/Off (this player's view only; the shared game clock is untouched): On is a full night city,
    // Off keeps it in daylight. Auto follows the clock.
    if (this.lookPref === "dark") night = Math.max(night, 0.92);
    else if (this.lookPref === "light") night = Math.min(night, 0.08);
    // Map view follows the interface theme: a restrained night map when dark, a daylight map when light.
    if (this.mapView) night = this.uiTheme === "dark" ? Math.max(night, 0.72) : Math.min(night, 0.1);
    this.night = night;
    if (this.interior && !this.mapView) {
      // Indoors: soft even light; the room's own point light does the rest.
      this.sun.intensity = 0.9;
      this.sun.color.set("#fff4e0");
      this.hemi.intensity = 1.35;
      this.hemi.color.set("#fff7ed");
      this.hemi.groundColor.set("#5b4a3a");
      (this.scene.background as THREE.Color).set("#1b1a1f");
      (this.scene.fog as THREE.Fog).color.set("#1b1a1f");
      this.scene.environmentIntensity = 1;
      return;
    }
    this.sun.intensity = THREE.MathUtils.lerp(2.6, 0.25, night);
    this.sun.color.copy(new THREE.Color("#ffe6c2").lerp(new THREE.Color("#8fa8ff"), night));
    this.hemi.intensity = THREE.MathUtils.lerp(1.25, 0.38, night);
    this.hemi.color.copy(new THREE.Color("#d6ebff").lerp(new THREE.Color("#4a5d8f"), night));
    this.hemi.groundColor.copy(new THREE.Color("#8a6a4a").lerp(new THREE.Color("#2a2a3a"), night));
    const bg = new THREE.Color("#b9d2dc").lerp(new THREE.Color("#1c2740"), night);
    (this.scene.background as THREE.Color).copy(bg);
    (this.scene.fog as THREE.Fog).color.copy(bg);
    // The sky environment map lights every material too; without dimming it the city stayed half-lit at night.
    this.scene.environmentIntensity = THREE.MathUtils.lerp(1, 0.22, night);
    this.water?.setNight(night);
    this.city?.update(0, night);
    if (force) this.renderer.toneMappingExposure = 1.05;
  }

  private slowWindows = 0;
  private startedAt = performance.now();
  private trackPerformance(dt: number) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length >= 60) {
      const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length;
      this.fps = Math.round(1 / avg);
      this.frameTimes = [];
      // Ignore start-up hitches. A tier chosen in Settings (or ?quality= in the URL) is the player's choice.
      if (performance.now() - this.startedAt < 5000 || this.qualityPinned) return;
      // Never lowered silently: after a sustained slow spell on a tier the player didn't choose, suggest one
      // step down once (Settings → Graphics applies it).
      this.slowWindows = avg > 1 / 26 ? this.slowWindows + 1 : 0;
      if (this.slowWindows >= 3 && this.quality !== "low" && !this.slowSuggested) {
        this.slowSuggested = true;
        this.bridge.onSlow?.(this.quality === "high" ? "medium" : "low");
      }
    }
  }

  private positionAnchors() {
    const cam = this.rig.camera;
    if (this.cruiseOn) {
      // The sky scene has no city: hide every world label.
      for (const [, a] of this.anchors) if (a.shown !== false) {
        a.shown = false;
        a.el.style.visibility = "hidden";
      }
      return;
    }
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const v = new THREE.Vector3();
    for (const [key, a] of this.anchors) {
      const p = a.pos();
      let visible = false;
      if (p) {
        const tooFar = a.maxDist !== undefined && Math.hypot(p.x - this.rig.target.x, p.z - this.rig.target.z) > a.maxDist;
        v.copy(p).project(cam);
        visible = !tooFar && v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.2;
      }
      let sx = Math.round(((v.x + 1) / 2) * w);
      let sy = Math.round(((1 - v.y) / 2) * h);
      if (visible && a.minY && sy < a.minY) visible = false;
      // Your own map marker never leaves the screen: off view, it waits at the nearest edge (tap it to go back).
      if (key === "me:pin" && p && !visible && v.z < 1) {
        const edge = sx < 28 || sx > w - 28 || sy < 90 || sy > h - 28;
        sx = Math.min(w - 28, Math.max(28, sx));
        sy = Math.min(h - 28, Math.max(90, sy));
        visible = true;
        if ((a.el.dataset.edge === "1") !== edge) a.el.dataset.edge = edge ? "1" : "0";
      } else if (key === "me:pin" && a.el.dataset.edge === "1") a.el.dataset.edge = "0";
      if (visible !== a.shown) {
        a.shown = visible;
        a.el.style.visibility = visible ? "visible" : "hidden";
      }
      if (!visible || !p) continue;
      if (sx !== a.x || sy !== a.y) {
        a.x = sx;
        a.y = sy;
        a.el.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
      }
      const far = cam.position.distanceTo(p) > 150 ? "1" : "0";
      if (a.far !== far) {
        a.far = far;
        a.el.dataset.far = far;
      }
      // The player's own map marker turns with them (relative to the camera, so "up" on screen is ahead).
      if (key === "me:pin" && this.me) a.el.style.setProperty("--heading", `${Math.round(THREE.MathUtils.radToDeg(this.rig.yaw - this.me.avatar.root.rotation.y))}deg`);
    }
    this.clusterPins();
  }

  /**
   * Map mode: place pins closer than a finger's width on screen are grouped under the most important of them,
   * which shows a count; tapping it zooms in until they separate. Outside the map nothing is grouped. The
   * player's own marker is never part of a group.
   */
  private clusterPins() {
    const R = 40;
    const pins: { key: string; a: Anchor; rank: number }[] = [];
    for (const [key, a] of this.anchors) if (key.startsWith("venue:")) pins.push({ key, a, rank: TIER_RANK[VENUES.find((v) => `venue:${v.id}` === key)?.tier ?? "C"] ?? 3 });
    const reset = () => {
      for (const { a } of pins) {
        if (a.el.dataset.cluster) delete a.el.dataset.cluster;
        if (a.el.dataset.grouped) {
          delete a.el.dataset.grouped;
          if (a.shown) a.el.style.visibility = "visible";
        }
      }
      this.clusters.clear();
    };
    if (!this.mapView) return reset();
    const shown = pins.filter((p) => p.a.shown && p.a.x !== undefined).sort((p, q) => p.rank - q.rank);
    const reps: { key: string; a: Anchor; members: Anchor[] }[] = [];
    for (const p of shown) {
      const rep = reps.find((r) => Math.hypot(r.a.x! - p.a.x!, r.a.y! - p.a.y!) < R);
      if (rep) rep.members.push(p.a);
      else reps.push({ key: p.key, a: p.a, members: [] });
    }
    this.clusters.clear();
    for (const r of reps) {
      const n = r.members.length + 1;
      if (n > 1) r.a.el.dataset.cluster = String(n);
      else if (r.a.el.dataset.cluster) delete r.a.el.dataset.cluster;
      if (r.a.el.dataset.grouped) {
        delete r.a.el.dataset.grouped;
        r.a.el.style.visibility = "visible";
      }
      const pts = [r.a, ...r.members].map((m) => m.pos()).filter((p): p is THREE.Vector3 => !!p).map((p) => ({ x: p.x, z: p.z }));
      this.clusters.set(r.key, pts);
      for (const m of r.members) {
        m.el.dataset.grouped = "1";
        m.el.style.visibility = "hidden";
        if (m.el.dataset.cluster) delete m.el.dataset.cluster;
      }
    }
  }
}

/** A soft sky gradient prefiltered for reflections (only the water uses a PBR material). */
function skyEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const geo = new THREE.SphereGeometry(10, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {},
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader:
      "varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 sky = mix(vec3(0.80,0.88,0.92), vec3(0.42,0.62,0.85), smoothstep(0.0,0.7,h)); vec3 c = h < 0.0 ? vec3(0.32,0.36,0.30) : sky; gl_FragColor = vec4(c,1.0); }",
  });
  scene.add(new THREE.Mesh(geo, mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.02);
  pmrem.dispose();
  geo.dispose();
  mat.dispose();
  return rt.texture;
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace("Gra", "GRA");

/** Rugs, tabletop and wall-mounted items don't block walking (same rule as the server). */
const blocksFloor = (model: string) => !model.startsWith("fur.rug") && !["surface", "wall"].includes(furnitureByModel(model)?.mount ?? "floor");
const footprintSize = (model: string) => {
  try {
    const f = footprint(model, 0, 0, 0);
    return [f.w, f.d];
  } catch {
    return [1, 1];
  }
};

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
