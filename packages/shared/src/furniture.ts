// Home furniture, appliances, electronics and creator gear. Prices are game naira. Placement is validated
// on the server against the room's walls, doorway, activity spots and other furniture, using the same
// footprints the renderer uses. Some items sit on a surface (tabletop) or mount on a wall.

import { footprint, rectsOverlap } from "./world/geometry";
import type { InteriorDef } from "./world/interiors";
import type { Rect } from "./world/types";

export type FurnitureCategory = "appliances" | "living" | "bedroom" | "kitchen" | "bathroom" | "electronics" | "creator" | "decor" | "accessories";

export const FURNITURE_CATEGORIES: readonly { id: FurnitureCategory; name: string }[] = [
  { id: "appliances", name: "Home appliances" },
  { id: "living", name: "Living room" },
  { id: "bedroom", name: "Bedroom" },
  { id: "kitchen", name: "Kitchen" },
  { id: "bathroom", name: "Bathroom" },
  { id: "electronics", name: "Electronics" },
  { id: "creator", name: "Creator studio" },
  { id: "decor", name: "Decor" },
  { id: "accessories", name: "Accessories" },
];

/** What using a placed item does (server: services/home.ts useFurniture). */
export type FurnitureUse = "cook" | "snack" | "tv" | "laundry" | "shower" | "music" | "coffee" | "read";

export interface FurnitureItem {
  id: string;
  model: string;
  name: string;
  category: FurnitureCategory;
  price: number;
  /** Placement: on the floor (default), on top of a surface, or mounted on a wall. */
  mount?: "floor" | "surface" | "wall";
  /** Can hold tabletop items: the height of its top surface (m). */
  surfaceHeight?: number;
  /** Wall-mounted items: height of their centre above the floor (m). */
  mountHeight?: number;
  /** Interactive use. */
  use?: FurnitureUse;
  /** Passive effects while placed in your current home (applied when you rest). */
  rest?: { energy?: number; mood?: number };
  /** Creator setup score (streams need a computer and a microphone). */
  creator?: { kind: "computer" | "mic" | "camera" | "light" | "chair" | "audio" | "internet"; score: number };
  /** Short honest description of what it does in the game. */
  effect: string;
}

export const FURNITURE: readonly FurnitureItem[] = [
  // Appliances
  { id: "fridge", model: "fur.kitchenFridge", name: "Fridge", category: "appliances", price: 120_000, use: "snack", effect: "Grab a cold snack at home: +12 fullness (every 30 min)." },
  { id: "fridge_large", model: "fur.kitchenFridgeLarge", name: "Double-door fridge", category: "appliances", price: 210_000, use: "snack", effect: "Grab a cold snack at home: +12 fullness (every 30 min)." },
  { id: "stove", model: "fur.kitchenStove", name: "Gas cooker", category: "appliances", price: 55_000, use: "cook", effect: "Cook a pot of jollof or pepper soup: ₦600 ingredients, +40 fullness, +5 mood (hourly)." },
  { id: "stove_electric", model: "fur.kitchenStoveElectric", name: "Electric cooker", category: "appliances", price: 85_000, use: "cook", effect: "Cook at home: ₦600 ingredients, +40 fullness, +5 mood (hourly)." },
  { id: "microwave", model: "fur.kitchenMicrowave", name: "Microwave", category: "appliances", price: 45_000, mount: "surface", use: "snack", effect: "Warm up leftovers: +12 fullness (every 30 min). Needs a counter or table." },
  { id: "kettle", model: "pf.kettle", name: "Electric kettle", category: "appliances", price: 9_000, mount: "surface", use: "coffee", effect: "Tea or coffee: +6 energy, +2 mood (every 30 min). Needs a counter or table." },
  { id: "toaster", model: "fur.toaster", name: "Toaster", category: "appliances", price: 12_000, mount: "surface", use: "snack", effect: "Toast and egg: +12 fullness (every 30 min). Needs a counter or table." },
  { id: "washer", model: "fur.washer", name: "Washing machine", category: "appliances", price: 150_000, use: "laundry", effect: "Do laundry: +6 mood (every 6 h)." },
  { id: "washer_dryer", model: "fur.washerDryerStacked", name: "Washer-dryer stack", category: "appliances", price: 260_000, use: "laundry", effect: "Do laundry: +6 mood (every 6 h)." },
  { id: "aircon", model: "pf.aircon", name: "Split air-conditioner", category: "appliances", price: 230_000, mount: "wall", mountHeight: 2.2, rest: { mood: 8 }, effect: "Cool nights: +8 mood when you rest at home. Wall-mounted." },
  { id: "standfan", model: "pf.standfan", name: "Standing fan", category: "appliances", price: 18_000, rest: { mood: 3 }, effect: "A breeze in the heat: +3 mood when you rest at home." },
  { id: "ceiling_fan", model: "fur.ceilingFan", name: "Ceiling fan (floor-standing display)", category: "appliances", price: 25_000, rest: { mood: 3 }, effect: "+3 mood when you rest at home." },
  // Living room
  { id: "sofa", model: "fur.loungeSofa", name: "Three-seater sofa", category: "living", price: 45_000, rest: { mood: 2 }, effect: "+2 mood when you rest at home." },
  { id: "sofa_long", model: "fur.loungeSofaLong", name: "Long sofa", category: "living", price: 65_000, rest: { mood: 3 }, effect: "+3 mood when you rest at home." },
  { id: "sofa_corner", model: "fur.loungeSofaCorner", name: "Corner sofa", category: "living", price: 80_000, rest: { mood: 3 }, effect: "+3 mood when you rest at home." },
  { id: "armchair", model: "fur.loungeChair", name: "Armchair", category: "living", price: 18_000, effect: "Decorative seating." },
  { id: "recliner", model: "fur.loungeChairRelax", name: "Recliner", category: "living", price: 38_000, rest: { energy: 3 }, effect: "+3 energy when you rest at home." },
  { id: "coffee_table", model: "fur.tableCoffee", name: "Coffee table", category: "living", price: 12_000, surfaceHeight: 0.42, effect: "Holds tabletop items." },
  { id: "coffee_table_glass", model: "fur.tableCoffeeGlass", name: "Glass coffee table", category: "living", price: 22_000, surfaceHeight: 0.42, effect: "Holds tabletop items." },
  { id: "bookcase", model: "fur.bookcaseOpen", name: "Bookcase", category: "living", price: 22_000, use: "read", effect: "Read for an hour: +4 study skill, +2 mood (hourly)." },
  // Bedroom
  { id: "bed_single", model: "fur.bedSingle", name: "Single bed", category: "bedroom", price: 38_000, rest: { energy: 5 }, effect: "+5 energy when you rest at home." },
  { id: "bed_double", model: "fur.bedDouble", name: "Double bed", category: "bedroom", price: 70_000, rest: { energy: 10, mood: 2 }, effect: "+10 energy and +2 mood when you rest at home." },
  { id: "bed_bunk", model: "fur.bedBunk", name: "Bunk bed", category: "bedroom", price: 48_000, rest: { energy: 5 }, effect: "+5 energy when you rest at home." },
  { id: "wardrobe", model: "fur.bookcaseClosedDoors", name: "Wardrobe", category: "bedroom", price: 42_000, effect: "Storage (decorative)." },
  { id: "side_table", model: "fur.sideTable", name: "Bedside table", category: "bedroom", price: 7_000, surfaceHeight: 0.55, effect: "Holds tabletop items." },
  // Kitchen
  { id: "counter", model: "fur.kitchenCabinet", name: "Kitchen counter", category: "kitchen", price: 20_000, surfaceHeight: 0.92, effect: "Holds tabletop appliances." },
  { id: "kitchen_bar", model: "fur.kitchenBar", name: "Kitchen island", category: "kitchen", price: 45_000, surfaceHeight: 0.92, effect: "Holds tabletop appliances." },
  { id: "sink", model: "fur.kitchenSink", name: "Kitchen sink", category: "kitchen", price: 30_000, effect: "Decorative fitting." },
  { id: "dining", model: "fur.tableRound", name: "Round dining table", category: "kitchen", price: 25_000, surfaceHeight: 0.75, effect: "Holds tabletop items." },
  { id: "table", model: "fur.table", name: "Dining table", category: "kitchen", price: 28_000, surfaceHeight: 0.75, effect: "Holds tabletop items." },
  { id: "dining_chair", model: "fur.chairModernCushion", name: "Dining chair", category: "kitchen", price: 9_000, effect: "Decorative seating." },
  { id: "coffee_machine", model: "fur.kitchenCoffeeMachine", name: "Coffee machine", category: "kitchen", price: 35_000, mount: "surface", use: "coffee", effect: "Coffee: +6 energy, +2 mood (every 30 min). Needs a counter or table." },
  // Bathroom
  { id: "shower", model: "fur.shower", name: "Shower", category: "bathroom", price: 60_000, use: "shower", effect: "Shower: +8 mood, +4 energy (every 2 h)." },
  { id: "bathtub", model: "fur.bathtub", name: "Bathtub", category: "bathroom", price: 140_000, use: "shower", effect: "Long soak: +8 mood, +4 energy (every 2 h)." },
  { id: "toilet", model: "fur.toilet", name: "Toilet", category: "bathroom", price: 35_000, effect: "A proper bathroom fitting." },
  { id: "basin", model: "fur.bathroomSink", name: "Wash basin", category: "bathroom", price: 22_000, effect: "Bathroom fitting." },
  { id: "mirror", model: "fur.bathroomMirror", name: "Bathroom mirror", category: "bathroom", price: 9_000, mount: "wall", mountHeight: 1.5, effect: "Wall-mounted mirror." },
  // Electronics
  { id: "tv_stand", model: "fur.cabinetTelevision", name: "TV & stand", category: "electronics", price: 85_000, use: "tv", effect: "Watch TV: +6 mood (every 30 min)." },
  { id: "tv_modern", model: "fur.televisionModern", name: "Flat-screen TV", category: "electronics", price: 120_000, use: "tv", effect: "Watch TV: +6 mood (every 30 min)." },
  { id: "tv_vintage", model: "fur.televisionVintage", name: "Vintage TV", category: "electronics", price: 30_000, use: "tv", effect: "Watch TV: +6 mood (every 30 min)." },
  { id: "radio", model: "fur.radio", name: "Radio", category: "electronics", price: 8_000, mount: "surface", use: "music", effect: "Music: +4 mood (every 30 min). Needs a table." },
  { id: "speaker", model: "fur.speaker", name: "Floor speaker", category: "electronics", price: 30_000, use: "music", creator: { kind: "audio", score: 6 }, effect: "Music: +4 mood (every 30 min); +6 stream setup." },
  { id: "router", model: "pf.router", name: "Wi-Fi router", category: "electronics", price: 25_000, mount: "surface", creator: { kind: "internet", score: 12 }, effect: "+12 stream setup (a steadier connection). Needs a table or desk." },
  // Creator studio
  { id: "desk", model: "fur.desk", name: "Work desk", category: "creator", price: 28_000, surfaceHeight: 0.75, creator: { kind: "chair", score: 5 }, effect: "Holds a laptop, router or radio; +5 stream setup." },
  { id: "desk_corner", model: "fur.deskCorner", name: "Corner desk", category: "creator", price: 38_000, surfaceHeight: 0.75, creator: { kind: "chair", score: 6 }, effect: "Holds tabletop items; +6 stream setup." },
  { id: "pc", model: "fur.computerScreen", name: "Desktop computer", category: "creator", price: 180_000, creator: { kind: "computer", score: 30 }, effect: "Required to stream; +30 stream setup." },
  { id: "laptop", model: "fur.laptop", name: "Laptop", category: "creator", price: 95_000, mount: "surface", creator: { kind: "computer", score: 18 }, effect: "Streams on the go; +18 setup. Needs a desk or table." },
  { id: "mic", model: "pf.micstand", name: "Studio microphone", category: "creator", price: 35_000, creator: { kind: "mic", score: 15 }, effect: "Required to stream; +15 stream setup." },
  { id: "ringlight", model: "pf.ringlight", name: "Ring light", category: "creator", price: 18_000, creator: { kind: "light", score: 10 }, effect: "+10 stream setup." },
  { id: "camera", model: "pf.camera", name: "Camera on tripod", category: "creator", price: 75_000, creator: { kind: "camera", score: 20 }, effect: "+20 stream setup." },
  { id: "gaming_chair", model: "pf.gamingchair", name: "Gaming chair", category: "creator", price: 40_000, creator: { kind: "chair", score: 8 }, effect: "+8 stream setup." },
  // Decor
  { id: "rug", model: "fur.rugRectangle", name: "Woven rug", category: "decor", price: 9_000, effect: "Decor." },
  { id: "rug_round", model: "fur.rugRound", name: "Round rug", category: "decor", price: 8_000, effect: "Decor." },
  { id: "plant", model: "fur.pottedPlant", name: "Potted palm", category: "decor", price: 6_000, rest: { mood: 1 }, effect: "+1 mood when you rest at home." },
  { id: "plant_small", model: "fur.plantSmall1", name: "Small plant", category: "decor", price: 3_000, mount: "surface", effect: "Decor for a table or counter." },
  { id: "floor_lamp", model: "fur.lampRoundFloor", name: "Floor lamp", category: "decor", price: 9_500, effect: "Decor." },
  { id: "table_lamp", model: "fur.lampSquareTable", name: "Table lamp", category: "decor", price: 6_500, mount: "surface", effect: "Decor for a table." },
  // Accessories
  { id: "coat_rack", model: "fur.coatRackStanding", name: "Coat rack", category: "accessories", price: 7_000, effect: "Decor." },
  { id: "bin", model: "fur.trashcan", name: "Bin", category: "accessories", price: 3_000, effect: "Keeps the place tidy (decor)." },
  { id: "stool", model: "fur.stoolBar", name: "Bar stool", category: "accessories", price: 6_000, effect: "Decorative seating." },
];

export const furnitureById = (id: string) => FURNITURE.find((f) => f.id === id);
export const furnitureByModel = (model: string) => FURNITURE.find((f) => f.model === model);
export const MAX_FURNITURE_PER_HOME = 40;
/** Placement grid snap (metres) and allowed rotations. */
export const PLACE_SNAP = 0.25;
export const PLACE_ROTATIONS = [0, 90, 180, 270] as const;

/** Cooldowns (minutes) and effects for using placed items; the server applies them. */
export const FURNITURE_USE: Record<FurnitureUse, { label: string; cooldownMin: number; cost?: number; fullness?: number; energy?: number; mood?: number; study?: number }> = {
  cook: { label: "Cook a meal", cooldownMin: 60, cost: 600, fullness: 40, mood: 5 },
  snack: { label: "Grab a snack", cooldownMin: 30, fullness: 12 },
  coffee: { label: "Make tea or coffee", cooldownMin: 30, energy: 6, mood: 2 },
  tv: { label: "Watch TV", cooldownMin: 30, mood: 6 },
  music: { label: "Play music", cooldownMin: 30, mood: 4 },
  laundry: { label: "Do laundry", cooldownMin: 360, mood: 6 },
  shower: { label: "Take a shower", cooldownMin: 120, mood: 8, energy: 4 },
  read: { label: "Read a book", cooldownMin: 60, mood: 2, study: 4 },
};

export interface Placement {
  model: string;
  x: number;
  z: number;
  rot: number;
}

/** Tiny inset so pieces can sit flush against each other. */
const shrink = (r: Rect): Rect => ({ x: r.x + 0.02, z: r.z + 0.02, w: r.w - 0.04, d: r.d - 0.04 });
const contains = (outer: Rect, x: number, z: number) => x >= outer.x && x <= outer.x + outer.w && z >= outer.z && z <= outer.z + outer.d;

/** Surface height under a tabletop item at (x, z): the highest placed surface containing that point. */
export function supportHeight(existing: readonly Placement[], x: number, z: number): number | null {
  let best: number | null = null;
  for (const e of existing) {
    const item = furnitureByModel(e.model);
    if (!item?.surfaceHeight) continue;
    let f: Rect;
    try {
      f = footprint(e.model, e.x, e.z, e.rot);
    } catch {
      continue;
    }
    if (contains(f, x, z) && (best === null || item.surfaceHeight > best)) best = item.surfaceHeight;
  }
  return best;
}

/** Height at which a placed item renders: floor, its supporting surface, or its wall mount height. */
export function placementHeight(p: Placement, others: readonly Placement[]): number {
  const item = furnitureByModel(p.model);
  if (item?.mount === "surface") return supportHeight(others, p.x, p.z) ?? 0;
  if (item?.mount === "wall") return (item.mountHeight ?? 1.5) - 0.15;
  return 0;
}

/** Why a placement is invalid, or null if it's fine. Shared by the placement preview and the server. */
export function placementProblem(def: InteriorDef, existing: readonly Placement[], next: Placement): string | null {
  if (!PLACE_ROTATIONS.includes(next.rot as (typeof PLACE_ROTATIONS)[number])) return "Pick a rotation of 0, 90, 180 or 270 degrees.";
  let f: Rect;
  try {
    f = footprint(next.model, next.x, next.z, next.rot);
  } catch {
    return "Unknown item.";
  }
  // Walls are the outer 1 m ring of the room.
  if (f.x < 1 - 1e-6 || f.z < 1 - 1e-6 || f.x + f.w > def.w - 1 + 1e-6 || f.z + f.d > def.d - 1 + 1e-6) return "That doesn't fit inside the walls.";
  const item = furnitureByModel(next.model);
  const isRug = (m: string) => m.startsWith("fur.rug");

  if (item?.mount === "surface") {
    // Tabletop items need a counter, table or desk under them — and don't collide with the floor plan.
    if (supportHeight(existing, next.x, next.z) === null) return "Put it on a counter, table or desk.";
    for (const e of existing) {
      if (furnitureByModel(e.model)?.mount !== "surface") continue;
      if (rectsOverlap(shrink(f), footprint(e.model, e.x, e.z, e.rot))) return "Something is already on that spot.";
    }
    return null;
  }
  if (item?.mount === "wall") {
    // Must touch a wall (within 30 cm of the inner wall face) and not overlap other wall items.
    const nearWall = f.x <= 1.3 || f.z <= 1.3 || f.x + f.w >= def.w - 1.3 || f.z + f.d >= def.d - 1.3;
    if (!nearWall) return "Mount it on a wall.";
    if (f.z + f.d >= def.d - 1.3 && Math.abs(next.x - (def.doorX + 0.5)) < 1.6) return "Not above the doorway.";
    for (const e of existing) {
      if (furnitureByModel(e.model)?.mount !== "wall") continue;
      if (rectsOverlap(shrink(f), footprint(e.model, e.x, e.z, e.rot))) return "Another fitting is there.";
    }
    return null;
  }

  if (isRug(next.model)) {
    // Rugs only need to stay inside the room and off other rugs.
    for (const e of existing) if (isRug(e.model) && rectsOverlap(shrink(f), shrink(footprint(e.model, e.x, e.z, e.rot)))) return "There's already a rug there.";
    return null;
  }
  // Keep the door corridor and every activity spot clear so the room stays usable.
  const corridor: Rect = { x: def.doorX - 0.5, z: def.d - 3.2, w: 2, d: 2.2 };
  if (rectsOverlap(shrink(f), corridor)) return "Keep the doorway clear.";
  for (const s of def.spots) if (rectsOverlap(shrink(f), { x: s.x - 0.5, z: s.z - 0.5, w: 1, d: 1 })) return `Keep the ${s.label.toLowerCase()} spot clear.`;
  for (const it of def.items) {
    if (it.block === false) continue;
    try {
      if (rectsOverlap(shrink(f), footprint(it.model, it.x, it.z, it.rot ?? 0))) return "Something is already there.";
    } catch {
      /* decorative item without dims */
    }
  }
  for (const e of existing) {
    const other = furnitureByModel(e.model);
    if (isRug(e.model) || other?.mount === "surface" || other?.mount === "wall") continue;
    if (rectsOverlap(shrink(f), footprint(e.model, e.x, e.z, e.rot))) return "That overlaps another piece of furniture.";
  }
  return null;
}

/** Does removing this piece leave tabletop items floating? Returns the blocked item's name, if any. */
export function removalProblem(existing: readonly (Placement & { id: number })[], id: number): string | null {
  const target = existing.find((e) => e.id === id);
  if (!target || !furnitureByModel(target.model)?.surfaceHeight) return null;
  const rest = existing.filter((e) => e.id !== id);
  for (const e of rest) {
    if (furnitureByModel(e.model)?.mount !== "surface") continue;
    if (supportHeight(rest, e.x, e.z) === null) return `Move the ${furnitureByModel(e.model)?.name.toLowerCase() ?? "item"} off it first.`;
  }
  return null;
}
