// Game-world opening hours (West Africa Time, the game's clock). These are invented for play: they are not
// the real opening hours of any real place, and the UI labels them "game-world hours". They are shown on
// place cards; entering is not restricted by them yet.
import { WAT_OFFSET_MS } from "./rules";
import type { VenueCategory } from "./world/types";

/** [open, close] in hours (close may pass midnight, e.g. [18, 4]); "always" = open around the clock. */
export type Hours = [number, number] | "always";

const BY_CATEGORY: Partial<Record<VenueCategory, Hours>> = {
  food: [8, 22],
  shopping: [9, 21],
  leisure: [6, 22],
  nightlife: [18, 4],
  faith: [6, 21],
  education: [7, 20],
  health: "always",
  safety: "always",
  civic: [8, 17],
  media: [6, 24],
  work: [7, 19],
  transport: "always",
  property: [9, 18],
};

const OVERRIDE: Record<string, Hours | null> = {
  home: null,
  hotel: "always",
  arena: [16, 24],
  gym: [5, 22],
  viewing: [12, 24],
  hub: [7, 23],
  market: [6, 19],
  park: "always",
  pleasure: [8, 21],
  wenex: [8, 22],
  asiatown: [11, 23],
};

/** Game-world hours for a place (null when hours don't apply, e.g. homes). */
export function hoursFor(id: string, category: VenueCategory): Hours | null {
  if (id in OVERRIDE) return OVERRIDE[id]!;
  return BY_CATEGORY[category] ?? null;
}

const hh = (h: number) => `${String(h % 24).padStart(2, "0")}:00`;

/** Open now? With a short label such as "Open now · closes 22:00" or "Closed now · opens 08:00". */
export function openState(h: Hours | null, nowMs: number): { open: boolean; label: string; hours: string } | null {
  if (!h) return null;
  if (h === "always") return { open: true, label: "Open 24 hours", hours: "Open 24 hours" };
  const [o, c] = h;
  const t = (((nowMs + WAT_OFFSET_MS) / 3_600_000) % 24 + 24) % 24;
  const close = c === 24 ? 24 : c;
  const open = o < close ? t >= o && t < close : t >= o || t < close;
  return { open, label: open ? `Open now · closes ${hh(c)}` : `Closed now · opens ${hh(o)}`, hours: `${hh(o)}–${hh(c)}` };
}
