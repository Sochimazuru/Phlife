// Graphics tiers and the starting tier for a device (kept free of DOM/analytics imports so it can be tested).

export type Quality = "high" | "medium" | "low";

/** A sensible starting tier: software rendering → Low; small touch screens or ≤ 4 GB devices → Medium;
 *  ≤ 2 GB → Low; otherwise High. */
export function recommendedQuality(softwareGL: boolean, env: { deviceMemory?: number; coarseSmall?: boolean } = browserEnv()): Quality {
  if (softwareGL) return "low";
  const mem = env.deviceMemory;
  if (mem !== undefined && mem <= 2) return "low";
  if (mem !== undefined && mem <= 4) return "medium";
  if (env.coarseSmall) return "medium";
  return "high";
}

/** One tier lighter (used after an interrupted load). */
export const lighterQuality = (q: Quality): Quality => (q === "high" ? "medium" : "low");

function browserEnv(): { deviceMemory?: number; coarseSmall?: boolean } {
  if (typeof window === "undefined") return {};
  return {
    // Chrome reports RAM rounded down to 0.25–8 GB (capped at 8); other browsers leave it undefined.
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    coarseSmall: !!window.matchMedia?.("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 700,
  };
}
