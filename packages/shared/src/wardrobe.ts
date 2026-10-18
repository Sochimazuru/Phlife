// What a character can look like and wear when they're created: body, build, hair, clothing and
// accessories. Every item here is something the 3D renderer really builds (garments are meshes fitted to
// the body and skinned to its skeleton; accessories are attached to bones). All fields added to
// Appearance are optional, so older characters (and older clients) stay valid: resolveLook() fills them in.
import { OUTFITS } from "./catalog";
import type { Appearance } from "./types";

export type BodyType = "a" | "b";
/** Body types: real male and female models (stored as "a" / "b" for compatibility with older characters). */
export const BODY_LABELS: Record<BodyType, string> = { a: "Male", b: "Female" };

/** Builds change the skeleton's proportions (shoulders, chest, waist, hips, limbs), not just a scale. */
export const BODY_BUILDS = ["slim", "regular", "broad"] as const;
export type BodyBuild = (typeof BODY_BUILDS)[number];
export const BUILD_LABELS: Record<BodyBuild, string> = { slim: "Slim", regular: "Regular", broad: "Broad" };

export const FACIAL_HAIR = ["none", "beard"] as const;
export type FacialHair = (typeof FACIAL_HAIR)[number];

export type GarmentCategory = "tops" | "shorts" | "bottoms";
export interface Garment {
  id: string;
  name: string;
  category: GarmentCategory;
  /** One-line description shown under the swatches. */
  note: string;
}

export const TOPS: readonly Garment[] = [
  { id: "tee", name: "T-shirt", category: "tops", note: "Crew neck, short sleeves." },
  { id: "polo", name: "Polo shirt", category: "tops", note: "Collar, two buttons, ribbed cuffs." },
  { id: "shirt", name: "Button shirt", category: "tops", note: "Long sleeves, collar and a button placket." },
  { id: "tank", name: "Singlet", category: "tops", note: "Sleeveless, for the heat." },
  { id: "longsleeve", name: "Long-sleeve tee", category: "tops", note: "Crew neck, full sleeves." },
];

export const BOTTOMS: readonly Garment[] = [
  { id: "shorts", name: "Casual shorts", category: "shorts", note: "Above the knee, turned-up hem." },
  { id: "sport_shorts", name: "Sport shorts", category: "shorts", note: "Shorter, with a side stripe." },
  { id: "trousers", name: "Trousers", category: "bottoms", note: "Straight leg, belted." },
  { id: "jeans", name: "Jeans", category: "bottoms", note: "Denim, five-pocket seams." },
  { id: "joggers", name: "Joggers", category: "bottoms", note: "Tapered, with cuffed ankles." },
];

/** Fabric colours. Bottoms keep to darker, everyday shades; jeans have their own denim range. */
export const TOP_COLORS = ["#f4f1ea", "#1f2937", "#2563a8", "#0f766e", "#b91c1c", "#d97706", "#7c3aed", "#6b7f3a"] as const;
export const BOTTOM_COLORS = ["#1f2937", "#334155", "#78593a", "#4b5d3a", "#d6cbb5", "#5b1e1e"] as const;
export const DENIM_COLORS = ["#2b4a75", "#1e2f4d", "#5b7fa8", "#2a2a2e"] as const;

export type AccessorySlot = "eyes" | "head" | "ears" | "neck" | "wrist";
export interface AccessoryItem {
  id: string;
  name: string;
  slot: AccessorySlot;
}
/** One item per slot, so nothing can be worn on top of something else in the same place. */
export const ACCESSORY_ITEMS: readonly AccessoryItem[] = [
  { id: "glasses", name: "Glasses", slot: "eyes" },
  { id: "sunglasses", name: "Sunglasses", slot: "eyes" },
  { id: "cap", name: "Cap", slot: "head" },
  { id: "earrings", name: "Gold studs", slot: "ears" },
  { id: "hoops", name: "Hoop earrings", slot: "ears" },
  { id: "chain", name: "Chain", slot: "neck" },
  { id: "watch", name: "Watch", slot: "wrist" },
];
export const ACCESSORY_IDS = ACCESSORY_ITEMS.map((a) => a.id) as readonly string[];

/** Hairstyles too full for a fitted cap (the cap would float above the hair). */
export const CAP_BLOCKED_HAIR: readonly string[] = ["afro", "bun", "curls", "locs", "long", "parted", "twists"];

export const HAIR_LABELS: Record<string, string> = {
  lowcut: "Low cut",
  parted: "Side part",
  afro: "Afro",
  curls: "Curls",
  twists: "Twists",
  braids: "Cornrows",
  locs: "Locs",
  bun: "Buns",
  long: "Long",
  bald: "Clean shave",
};

/** A complete, valid look: defaults filled in and incompatible choices removed. */
export interface ResolvedLook {
  body: BodyType;
  build: BodyBuild;
  skin: string;
  hair: string;
  hairColor: string;
  facialHair: FacialHair;
  brows: "natural" | "arched" | "full";
  top: string;
  topColor: string;
  bottom: string;
  bottomColor: string;
  /** Pattern drawn on the top (shop outfits). */
  topPattern: "none" | "hivis" | "ankara" | "lace";
  accessories: string[];
}

const BROWS: Record<string, ResolvedLook["brows"]> = { calm: "natural", bright: "arched", bold: "full" };

/** Keep at most one accessory per slot (the last one chosen wins) and drop combinations that can't fit. */
export function normaliseAccessories(ids: readonly string[], hair: string): string[] {
  const bySlot = new Map<AccessorySlot, string>();
  for (const id of ids) {
    const item = ACCESSORY_ITEMS.find((a) => a.id === id);
    if (!item) continue;
    if (id === "cap" && CAP_BLOCKED_HAIR.includes(hair)) continue;
    bySlot.set(item.slot, id);
  }
  return ACCESSORY_ITEMS.filter((a) => bySlot.get(a.slot) === a.id).map((a) => a.id);
}

/**
 * The look to render. A shop outfit other than the starter tee is worn over the created clothes, so buying
 * the hi-vis overall or the owambe lace still shows; otherwise the clothes chosen at creation are worn.
 */
export function resolveLook(a: Appearance, outfitId = "plain_tee"): ResolvedLook {
  const body: BodyType = a.body === "b" ? "b" : "a";
  const top = TOPS.some((t) => t.id === a.top) ? a.top! : "tee";
  const bottom = BOTTOMS.some((b) => b.id === a.bottom) ? a.bottom! : body === "b" ? "jeans" : "trousers";
  const legacy = a.accessory && a.accessory !== "none" ? [a.accessory] : [];
  const look: ResolvedLook = {
    body,
    build: BODY_BUILDS.includes(a.build as BodyBuild) ? (a.build as BodyBuild) : "regular",
    skin: a.skin,
    hair: a.hair,
    hairColor: a.hairColor,
    facialHair: body === "a" && a.facialHair === "beard" ? "beard" : "none",
    brows: BROWS[a.face ?? "calm"] ?? "natural",
    top,
    topColor: a.topColor ?? "#2563a8",
    bottom,
    bottomColor: a.bottomColor ?? (bottom === "jeans" ? DENIM_COLORS[0] : BOTTOM_COLORS[0]),
    topPattern: "none",
    accessories: normaliseAccessories(a.accessories ?? legacy, a.hair),
  };
  const o = OUTFITS.find((x) => x.id === outfitId);
  if (o && o.id !== "plain_tee") {
    look.topColor = o.top;
    look.bottomColor = o.bottom;
    if (o.pattern === "hivis") Object.assign(look, { top: "tee", bottom: "trousers", topPattern: "hivis" });
    else if (o.pattern === "hoodie") Object.assign(look, { top: "longsleeve", bottom: "joggers" });
    else if (o.pattern === "ankara") Object.assign(look, { top: "shirt", topPattern: "ankara", bottom: "trousers" });
    else if (o.pattern === "etibo") Object.assign(look, { top: "shirt", bottom: "trousers" });
    else if (o.pattern === "lace") Object.assign(look, { top: "shirt", topPattern: "lace", bottom: "trousers" });
  }
  return look;
}
