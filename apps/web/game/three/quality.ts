// Graphics tiers and the starting tier for a device (kept free of DOM/analytics imports so it can be tested).

export type Quality = "high" | "medium" | "low";

/** A sensible starting tier: software rendering → Low; ≤ 2 GB → Low; touch-first devices (phones and tablets,
 *  including touch tablets with a pen or keyboard trackpad) or ≤ 4 GB → Medium; otherwise High. Only the
 *  starting tier: every tier stays available in Settings. Tablets used to get High because only small touch
 *  screens were stepped down (and iPads, which don't report their memory, always got High); a touch tablet
 *  with a pen still got High because the pen counted as a fine pointer, and loading at High was what crashed
 *  one (an Adreno 830 tablet at a 4 MP canvas, 18 Oct 2026). */
export function recommendedQuality(softwareGL: boolean, env: { deviceMemory?: number; coarseSmall?: boolean; coarse?: boolean } = browserEnv()): Quality {
  if (softwareGL) return "low";
  const mem = env.deviceMemory;
  if (mem !== undefined && mem <= 2) return "low";
  if (mem !== undefined && mem <= 4) return "medium";
  if (env.coarseSmall || env.coarse) return "medium";
  return "high";
}

/** Most pixels (in millions) each tier draws per frame, whatever the screen's density. */
export const PIXEL_BUDGET: Record<Quality, number> = { high: 4.2, medium: 1.6, low: 0.75 };

/**
 * The canvas pixel ratio for a tier: the tier's density cap (high 2, medium 1.25, low 0.8), then lowered if
 * needed so the drawing buffer stays within the tier's pixel budget. A large high-density tablet screen is
 * the case this guards: 1280 × 800 CSS px at DPR 2 is a 4.1 MP buffer before anti-aliasing.
 */
export function renderPixelRatio(q: Quality, dpr: number, cssW: number, cssH: number): number {
  const cap = q === "high" ? Math.min(dpr, 2) : q === "medium" ? Math.min(dpr, 1.25) : Math.min(dpr, 1) * 0.8;
  const area = Math.max(1, cssW * cssH);
  const fit = Math.sqrt((PIXEL_BUDGET[q] * 1e6) / area);
  return Math.max(0.5, Math.min(cap, fit));
}

/** One tier lighter (used after an interrupted load). */
export const lighterQuality = (q: Quality): Quality => (q === "high" ? "medium" : "low");

/**
 * Touch-first: the primary pointer is a finger. A pen, keyboard trackpad or mouse attached to a touch tablet
 * doesn't change that (they only add a fine pointer). A touchscreen laptop or a desktop reports a fine primary
 * pointer, so it isn't touch-first even when it also has a touchscreen.
 */
export function touchFirst(m: { primaryCoarse: boolean; anyFine: boolean }): boolean {
  return m.primaryCoarse;
}

function browserEnv(): { deviceMemory?: number; coarseSmall?: boolean; coarse?: boolean } {
  if (typeof window === "undefined") return {};
  return {
    // Chrome reports RAM rounded down to 0.25–8 GB (capped at 8); other browsers leave it undefined.
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    coarseSmall: !!window.matchMedia?.("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 700,
    // Touch-first, any size, with or without a pen. iPadOS reports a desktop user agent, so this is a media
    // query, not a UA check.
    coarse: touchFirst({ primaryCoarse: !!window.matchMedia?.("(pointer: coarse)").matches, anyFine: !!window.matchMedia?.("(any-pointer: fine)").matches }),
  };
}

export type GpuFamily = "apple" | "adreno" | "mali" | "powervr" | "intel" | "nvidia" | "amd" | "software" | "other";
/** A coarse GPU family from the WebGL renderer string (enough to group crash reports, not to identify a device). */
export function gpuFamily(renderer: string): GpuFamily {
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|software/.test(r)) return "software";
  for (const f of ["apple", "adreno", "mali", "powervr", "intel", "nvidia", "amd"] as const) if (r.includes(f)) return f;
  if (r.includes("radeon")) return "amd";
  if (r.includes("geforce")) return "nvidia";
  return "other";
}

/** What a load-failure report carries about the device: no identifiers, just what the renderer was asked to do. */
export interface DeviceDiag {
  quality?: Quality;
  gpu?: GpuFamily;
  dpr?: number;
  mp?: number;
  maxTex?: number;
  touch?: 0 | 1;
  /** A fine pointer (pen, mouse, trackpad) is present too: why a touch tablet can count as not touch-first. */
  fine?: 0 | 1;
}
const DIAG_KEY = "phlife.deviceDiag";
let lastDiag: DeviceDiag = {};
/** Kept in storage too: when a tab is killed mid-load, the next visit reports what the dead one was drawing. */
export function setDeviceDiag(d: DeviceDiag) {
  lastDiag = { ...lastDiag, ...d };
  try {
    localStorage.setItem(DIAG_KEY, JSON.stringify(lastDiag));
  } catch {
    // storage blocked: this visit's reports still carry it
  }
}
export function deviceDiag(): DeviceDiag {
  return { ...lastDiag };
}
/** The previous visit's device details (for an interrupted-load report). */
export function previousDeviceDiag(): DeviceDiag {
  try {
    const v = JSON.parse(localStorage.getItem(DIAG_KEY) ?? "{}") as DeviceDiag;
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
