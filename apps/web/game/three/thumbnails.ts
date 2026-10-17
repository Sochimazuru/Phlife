// Small 3D previews of catalogue items (furniture, appliances, creator gear), rendered once per model with
// a dedicated tiny offscreen renderer and cached as data URLs. Uses the same models the game places.
import * as THREE from "three";
import type { AssetLibrary } from "./assets";
import { makeProp } from "./interior";

const SIZE = 160;
let renderer: THREE.WebGLRenderer | null = null;
const cache = new Map<string, string>();
const queue: (() => void)[] = [];
let busy = false;

function ensureRenderer() {
  if (renderer) return renderer;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(SIZE, SIZE, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  return renderer;
}

function renderOne(lib: AssetLibrary, model: string): string {
  const r = ensureRenderer();
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a7a6a", 2.2));
  const sun = new THREE.DirectionalLight("#fff4e0", 2.2);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const obj = makeProp(lib, model);
  obj.rotation.y = -0.6;
  scene.add(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  const centre = box.getCenter(new THREE.Vector3());
  const radius = Math.max(size.x, size.y, size.z) * 0.75 + 0.05;
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  const dist = radius / Math.sin((30 * Math.PI) / 360);
  cam.position.copy(centre).add(new THREE.Vector3(0.55, 0.45, 1).normalize().multiplyScalar(dist));
  cam.lookAt(centre);
  r.render(scene, cam);
  return r.domElement.toDataURL("image/png");
}

/** A preview image for a model (rendered lazily, one at a time, so the UI stays responsive). */
export function thumbnail(lib: AssetLibrary, model: string): Promise<string> {
  const hit = cache.get(model);
  if (hit) return Promise.resolve(hit);
  return new Promise((resolve) => {
    queue.push(() => {
      let url = "";
      try {
        url = renderOne(lib, model);
      } catch {
        url = "";
      }
      cache.set(model, url);
      resolve(url);
    });
    pump();
  });
}

let idleTimer: ReturnType<typeof setTimeout> | null = null;

/** Drop the offscreen renderer once the queue has been empty for a while: a second live WebGL context costs
 *  GPU memory (and on software GL slows every other canvas on the page). Cached images stay. */
function releaseWhenIdle() {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    idleTimer = null;
    if (busy || queue.length || !renderer) return;
    renderer.dispose();
    renderer.forceContextLoss();
    renderer = null;
  }, 3000);
}

function pump() {
  if (busy) return;
  const job = queue.shift();
  if (!job) return releaseWhenIdle();
  busy = true;
  requestAnimationFrame(() => {
    job();
    busy = false;
    pump();
  });
}
