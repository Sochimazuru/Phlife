// PHLife game catalogue. All prices are in whole ₦ of fictional game money.
// Values are documented in docs/GAMEPLAY_AND_ECONOMY.md; this file is authoritative.

export type PathId = "employee" | "freelance" | "business";
export type HomeId = "selfcon" | "room_parlour" | "flat2";
export type StandTierId = "stand" | "kiosk" | "canteen";
export type PolicyId = "status_quo" | "market_relief" | "data_subsidy" | "yard_overtime";
export type StockId = "plantain" | "fish" | "pepper";

export const STARTING_CASH = 15_000;
export const STARTER_OUTFIT = "plain_tee";
export const MAX_NEED = 100;

export interface Food {
  id: string;
  name: string;
  price: number;
  fullness: number;
  energy: number;
  blurb: string;
}

export const FOODS: readonly Food[] = [
  { id: "corn_ube", name: "Roasted corn & ube", price: 600, fullness: 15, energy: 0, blurb: "Small chop for the road." },
  { id: "bole_fish", name: "Bole & fish with pepper sauce", price: 1_500, fullness: 35, energy: 5, blurb: "Mama Ibiere's speciality. The pepper no dey play." },
  { id: "native_soup", name: "Native soup & eba", price: 2_500, fullness: 60, energy: 10, blurb: "Seafood native soup that will hold you till evening." },
];

export interface Home {
  id: HomeId;
  name: string;
  weeklyRent: number;
  decorSlots: number;
  restEnergy: number;
}

export const HOMES: readonly Home[] = [
  { id: "selfcon", name: "Self-con room", weeklyRent: 7_000, decorSlots: 4, restEnergy: 30 },
  { id: "room_parlour", name: "Room & parlour", weeklyRent: 15_000, decorSlots: 6, restEnergy: 45 },
  { id: "flat2", name: "2-bedroom flat", weeklyRent: 35_000, decorSlots: 9, restEnergy: 60 },
];

export const RENT_PERIOD_DAYS = 7;
export const MAX_RENT_PREPAY_WEEKS = 2;
export const REST_COOLDOWN_MS = 30 * 60_000;

export interface Rank {
  title: string;
  xp: number;
  pay: number;
}

export const EMPLOYEE_RANKS: readonly Rank[] = [
  { title: "Yard Assistant", xp: 0, pay: 3_000 },
  { title: "Dispatch Clerk", xp: 100, pay: 4_500 },
  { title: "Logistics Coordinator", xp: 300, pay: 6_500 },
  { title: "Operations Supervisor", xp: 700, pay: 9_000 },
];

export const SHIFT = { energy: 25, fullness: 15, xp: 20, cooldownMs: 10 * 60_000 } as const;

export const FREELANCE_LEVELS: readonly number[] = [0, 80, 250, 600];
export const DATA_BUNDLE = { price: 1_200, credits: 5 } as const;

export interface Gig {
  id: string;
  name: string;
  minLevel: number;
  energy: number;
  fullness: number;
  basePay: number;
  xp: number;
}

export const GIGS: readonly Gig[] = [
  { id: "flyer", name: "Design a flyer for a buka", minLevel: 1, energy: 15, fullness: 8, basePay: 2_000, xp: 15 },
  { id: "social", name: "Run a week of social posts", minLevel: 2, energy: 18, fullness: 10, basePay: 3_500, xp: 20 },
  { id: "website", name: "Fix a small business website", minLevel: 3, energy: 22, fullness: 12, basePay: 6_000, xp: 30 },
];

export const GIG_COOLDOWN_MS = 5 * 60_000;

export interface StockItem {
  id: StockId;
  name: string;
  price: number;
}

export const STOCK: readonly StockItem[] = [
  { id: "plantain", name: "Plantain", price: 800 },
  { id: "fish", name: "Fish", price: 1_200 },
  { id: "pepper", name: "Pepper-sauce kit", price: 300 },
];

export const STAND_RECIPE: Readonly<Record<StockId, number>> = { plantain: 2, fish: 2, pepper: 1 };
export const STAND_SESSION = { energy: 20, fullness: 10, xp: 25, baseRevenue: 6_000, cooldownMs: 8 * 60_000 } as const;
export const BUSINESS_LEVELS: readonly number[] = [0, 100, 300, 700];
export const MAX_STOCK_PER_ITEM = 50;

export interface StandTier {
  id: StandTierId;
  name: string;
  upgradeCost: number;
  minLevel: number;
  multiplier: number;
}

export const STAND_TIERS: readonly StandTier[] = [
  { id: "stand", name: "Roadside stand", upgradeCost: 0, minLevel: 1, multiplier: 1.0 },
  { id: "kiosk", name: "Kiosk", upgradeCost: 25_000, minLevel: 2, multiplier: 1.4 },
  { id: "canteen", name: "Canteen", upgradeCost: 80_000, minLevel: 4, multiplier: 2.0 },
];

export type OutfitPattern = "plain" | "hivis" | "hoodie" | "ankara" | "etibo" | "lace";

export interface Outfit {
  id: string;
  name: string;
  price: number;
  pattern: OutfitPattern;
  top: string;
  bottom: string;
  blurb: string;
}

export const OUTFITS: readonly Outfit[] = [
  { id: "plain_tee", name: "Plain tee", price: 0, pattern: "plain", top: "#3b82f6", bottom: "#334155", blurb: "Everyone starts somewhere." },
  { id: "hivis", name: "Hi-vis work overall", price: 4_000, pattern: "hivis", top: "#f97316", bottom: "#1e3a8a", blurb: "Safety first at the yard." },
  { id: "tech_hoodie", name: "Tech hoodie", price: 5_500, pattern: "hoodie", top: "#111827", bottom: "#4b5563", blurb: "Freelancer uniform. Laptop sold separately." },
  { id: "ankara_shirt", name: "Ankara shirt", price: 6_000, pattern: "ankara", top: "#eab308", bottom: "#1f2937", blurb: "Bold print for bold moves." },
  { id: "etibo", name: "Etibo shirt & wrapper", price: 12_000, pattern: "etibo", top: "#f8fafc", bottom: "#7c2d12", blurb: "Long shirt and wrapper, widely worn in riverine communities for occasions." },
  { id: "owambe_lace", name: "Owambe lace", price: 18_000, pattern: "lace", top: "#be185d", bottom: "#be185d", blurb: "For when the party is serious." },
];

export interface Decor {
  id: string;
  name: string;
  price: number;
  emoji: string;
}

export const DECOR: readonly Decor[] = [
  { id: "lamp", name: "Rechargeable lamp", price: 2_500, emoji: "🔦" },
  { id: "plant", name: "Potted plant", price: 2_000, emoji: "🪴" },
  { id: "chairs", name: "Plastic chairs (set)", price: 3_000, emoji: "🪑" },
  { id: "clock", name: "Wall clock", price: 3_500, emoji: "🕰️" },
  { id: "fan", name: "Standing fan", price: 4_000, emoji: "🌀" },
  { id: "rug", name: "Woven rug", price: 5_000, emoji: "🧶" },
  { id: "painting", name: "Riverfront painting", price: 7_500, emoji: "🖼️" },
  { id: "fridge", name: "Mini fridge", price: 18_000, emoji: "🧊" },
];

export interface Policy {
  id: PolicyId;
  name: string;
  effect: string;
}

export const POLICIES: readonly Policy[] = [
  { id: "status_quo", name: "Status quo", effect: "No change." },
  { id: "market_relief", name: "Market levy relief", effect: "Creek Market stock prices −10%." },
  { id: "data_subsidy", name: "Data subsidy", effect: "Data bundles −20%." },
  { id: "yard_overtime", name: "Yard overtime", effect: "Employee shift pay +10%." },
];

export const COUNCIL = { candidateFee: 5_000, termDays: 7, sloganMax: 60 } as const;

export const TRANSFER = { min: 100, max: 50_000, perDay: 5 } as const;

export interface DailyRewardRule {
  base: number;
  perStreakDay: number;
  maxBonusDays: number;
}

export const DAILY: DailyRewardRule = { base: 1_000, perStreakDay: 250, maxBonusDays: 6 };

// Appearance options for character creation.
export const SKIN_TONES = ["#4a2b1a", "#5c3a24", "#6f4630", "#8a5a3c", "#a9714d", "#c68a62"] as const;
export const HAIR_STYLES = ["lowcut", "afro", "braids", "bun", "bald", "twists", "locs", "curls", "parted", "long"] as const;
export const HAIR_COLORS = ["#111111", "#3b2314", "#6b4423", "#b45309"] as const;
export const BODY_TYPES = ["a", "b"] as const;
export const FACE_STYLES = ["calm", "bright", "bold"] as const;
/** Legacy single-accessory field (older characters); see ACCESSORY_ITEMS in wardrobe.ts. */
export const ACCESSORIES = ["none", "glasses", "cap", "earrings", "chain"] as const;

export const byId = <T extends { id: string }>(list: readonly T[], id: string): T | undefined =>
  list.find((x) => x.id === id);
