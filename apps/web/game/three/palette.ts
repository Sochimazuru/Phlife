// Port Harcourt colour identity for the Kenney kits. The kits share a 512×512 swatch atlas (16 × 4
// cells of 32×128 px, each a vertical gradient); recolouring a cell recolours every surface mapped to it
// while keeping the baked gradient shading. This lets one CC0 building read as cream plaster with a
// rust-red roofing sheet in one compound and mint plaster with blue roofing next door.
import * as THREE from "three";

export type Cell = `${number},${number}`;

/** Painted plaster colours seen on PH streets: creams, peach, mint, butter, terracotta, sky. */
export const WALLS = ["#f1e4c8", "#f4cfa9", "#cde6d3", "#f3dc96", "#e5b195", "#cde0ee", "#f2efe8", "#eec2b6"] as const;
/** Matching trim/band colours (parapets, window surrounds, ground-floor bands). */
export const TRIMS = ["#a8743f", "#bf5a3a", "#2f7d5b", "#97692e", "#8c3b2e", "#2f5d8a", "#6b7280", "#9c3f4d"] as const;
/** Long-span aluminium / corrugated roofing colours. */
export const ROOFS = ["#9a3f2f", "#3d628f", "#2f6b50", "#6f7479", "#7c4c30", "#a8553f", "#4b5563", "#8f3a3a"] as const;

interface KitCells {
  walls: Cell[];
  trim?: Cell[];
  roof?: Cell[];
  windows: Cell[];
}

/** Swatch roles per kit (found by measuring each kit's UV usage and checking renders). */
export const KIT_CELLS: Record<string, KitCells> = {
  commercial: { walls: ["6,2", "7,2"], trim: ["0,2", "1,2"], windows: ["10,1", "11,1"] },
  suburban: { walls: ["6,2", "7,2"], trim: ["0,2", "1,2"], roof: ["0,1", "1,1"], windows: ["10,1", "11,1"] },
  industrial: { walls: ["14,2", "15,2"], roof: ["8,2", "9,2"], windows: ["8,3", "9,3", "10,3", "11,3"] },
};

const hexToRgb = (hex: string) => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as const;
};
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function cellRect(cell: Cell, size: number) {
  const [cx, cy] = cell.split(",").map(Number) as [number, number];
  const w = size / 16;
  const h = size / 4;
  return { x: cx * w, y: cy * h, w, h };
}

export function imageToCanvas(image: CanvasImageSource & { width: number; height: number }): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  c.getContext("2d", { willReadFrequently: true })!.drawImage(image, 0, 0);
  return c;
}

/** Recolour cells of a swatch atlas in place, preserving each pixel's relative brightness. */
export function recolorCells(canvas: HTMLCanvasElement, recolor: Partial<Record<Cell, string>>) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const size = canvas.width;
  for (const [cell, hex] of Object.entries(recolor)) {
    if (!hex) continue;
    const r = cellRect(cell as Cell, size);
    const img = ctx.getImageData(r.x, r.y, r.w, r.h);
    const d = img.data;
    let mean = 0;
    for (let i = 0; i < d.length; i += 4) mean += lum(d[i]!, d[i + 1]!, d[i + 2]!);
    mean = Math.max(1, mean / (d.length / 4));
    const [tr, tg, tb] = hexToRgb(hex);
    for (let i = 0; i < d.length; i += 4) {
      const k = lum(d[i]!, d[i + 1]!, d[i + 2]!) / mean;
      d[i] = Math.min(255, tr * k);
      d[i + 1] = Math.min(255, tg * k);
      d[i + 2] = Math.min(255, tb * k);
    }
    ctx.putImageData(img, r.x, r.y);
  }
}

/**
 * For textures painted once and never redrawn: after the GPU upload, shrink the source canvas to 0 × 0 so
 * its backing store is freed. Chrome keeps large canvases on the GPU, so otherwise each one is held twice
 * (canvas + texture with mipmaps). The uploaded texture is unaffected. Don't use it on a texture that sets
 * needsUpdate again later (the billboards): a re-upload would read an empty canvas.
 */
export function freeSourceAfterUpload<T extends THREE.Texture>(tex: T): T {
  tex.onUpdate = () => {
    const c = tex.image as HTMLCanvasElement | null;
    if (c && typeof c.getContext === "function") releaseCanvas(c);
    tex.onUpdate = null;
  };
  return tex;
}

/** Free a canvas's pixels now rather than whenever the garbage collector gets to it. */
export function releaseCanvas(c: HTMLCanvasElement) {
  c.width = c.height = 0;
}

export function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false; // glTF UV convention
  t.magFilter = THREE.NearestFilter; // swatches are flat colours; avoid bleeding between cells
  t.minFilter = THREE.NearestMipmapLinearFilter;
  t.anisotropy = 4;
  return t;
}

/** Emissive mask: window cells glow warm at night, everything else black. */
export function windowGlowTexture(size: number, windows: Cell[]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = "#ffcf7a";
  for (const cell of windows) {
    const r = cellRect(cell, size);
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  return canvasTexture(c);
}
