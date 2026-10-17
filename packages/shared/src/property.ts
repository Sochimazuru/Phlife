// Property market: original listings on existing lots. Ownership is exclusive and server-validated.
// Prices are fictional game-naira values, not real estate prices.
import type { VenueKind } from "./world/types";

export interface PropertyListing {
  id: string;
  /** World lot id whose building this is. */
  lot: string;
  name: string;
  district: string;
  tier: "mid" | "luxury";
  price: number;
  /** Weekly rent if renting is offered. */
  weeklyRent?: number;
  bedrooms: number;
  interior: string;
  /** Door point (metres) used to enter or view. */
  door: { x: number; z: number };
  /** Where the listing is sold (estate office or any). */
  soldAt?: VenueKind;
  restEnergy: number;
  decorSlots: number;
  /** Gated estate the home belongs to (ids match the estate's sales-office venue). */
  estate?: "estate" | "naf" | "rivtaf" | "reef";
  /** Short house type shown in listings. */
  kind?: string;
}

const duplex = (
  estate: "naf" | "rivtaf" | "reef",
  district: string,
  id: string,
  name: string,
  kind: string,
  tier: "mid" | "luxury",
  price: number,
  bedrooms: number,
  door: { x: number; z: number },
  weeklyRent?: number,
): PropertyListing => ({
  id,
  lot: id,
  name,
  district,
  tier,
  price,
  weeklyRent,
  bedrooms,
  interior: tier === "luxury" ? "home_villa" : "home_flat",
  door,
  soldAt: estate,
  estate,
  kind,
  restEnergy: tier === "luxury" ? 90 : 75,
  decorSlots: 9,
});
const NAF = "NAF Harmony Estate";
const RIV = "RivTaf Golf Estate";
const REEF = "Reef Court Estate";

export const PROPERTIES: readonly PropertyListing[] = [
  { id: "gra-1", lot: "gra-1", name: "4-bed duplex, Ibiapu Close", district: "New Creek GRA", tier: "mid", price: 950_000, weeklyRent: 22_000, bedrooms: 4, interior: "home_flat", door: { x: 16, z: 293 }, restEnergy: 70, decorSlots: 9 },
  { id: "gra-2", lot: "gra-2", name: "3-bed bungalow, Ibiapu Close", district: "New Creek GRA", tier: "mid", price: 700_000, weeklyRent: 18_000, bedrooms: 3, interior: "home_flat", door: { x: 48, z: 293 }, restEnergy: 65, decorSlots: 9 },
  { id: "gra-3", lot: "gra-3", name: "Detached house, Ibiapu Close", district: "New Creek GRA", tier: "mid", price: 820_000, weeklyRent: 20_000, bedrooms: 3, interior: "home_flat", door: { x: 70, z: 293 }, restEnergy: 65, decorSlots: 9 },
  { id: "gra-5", lot: "gra-5", name: "Family home, south Ibiapu", district: "New Creek GRA", tier: "mid", price: 880_000, weeklyRent: 21_000, bedrooms: 4, interior: "home_flat", door: { x: 14, z: 305 }, restEnergy: 70, decorSlots: 9 },
  { id: "villa-1", lot: "villa-1", name: "Garden Crest Villa 1", district: "Garden Crest Estate", tier: "luxury", price: 3_200_000, bedrooms: 5, interior: "home_villa", door: { x: 400, z: 287 }, soldAt: "estate", estate: "estate", restEnergy: 90, decorSlots: 9 },
  { id: "villa-2", lot: "villa-2", name: "Garden Crest Villa 2", district: "Garden Crest Estate", tier: "luxury", price: 2_800_000, bedrooms: 4, interior: "home_villa", door: { x: 440, z: 287 }, soldAt: "estate", estate: "estate", restEnergy: 90, decorSlots: 9 },
  { id: "villa-3", lot: "villa-3", name: "Garden Crest Villa 3", district: "Garden Crest Estate", tier: "luxury", price: 3_600_000, bedrooms: 5, interior: "home_villa", door: { x: 480, z: 287 }, soldAt: "estate", estate: "estate", restEnergy: 90, decorSlots: 9 },
  { id: "villa-4", lot: "villa-4", name: "Garden Crest Villa 4", district: "Garden Crest Estate", tier: "luxury", price: 3_000_000, bedrooms: 4, interior: "home_villa", door: { x: 400, z: 300 }, soldAt: "estate", estate: "estate", restEnergy: 90, decorSlots: 9 },
  { id: "villa-5", lot: "villa-5", name: "Garden Crest Villa 5", district: "Garden Crest Estate", tier: "luxury", price: 3_400_000, bedrooms: 5, interior: "home_villa", door: { x: 440, z: 300 }, soldAt: "estate", estate: "estate", restEnergy: 90, decorSlots: 9 },
  { id: "villa-6", lot: "villa-6", name: "Garden Crest Villa 6", district: "Garden Crest Estate", tier: "luxury", price: 4_500_000, bedrooms: 6, interior: "home_villa", door: { x: 478, z: 300 }, soldAt: "estate", estate: "estate", restEnergy: 95, decorSlots: 9 },
  // NAF Harmony Estate: uniform cooperative-style duplexes; several also let weekly.
  duplex("naf", NAF, "naf-n1", "Harmony Drive 1", "4-bed detached duplex", "mid", 1_900_000, 4, { x: 642, z: 106 }, 38_000),
  duplex("naf", NAF, "naf-n2", "Harmony Drive 3", "4-bed detached duplex", "mid", 2_050_000, 4, { x: 664, z: 106 }, 40_000),
  duplex("naf", NAF, "naf-n3", "Harmony Drive 5", "5-bed detached duplex", "luxury", 2_200_000, 5, { x: 708, z: 106 }),
  duplex("naf", NAF, "naf-n4", "Harmony Drive 7", "5-bed duplex with BQ", "luxury", 2_400_000, 5, { x: 730, z: 106 }),
  duplex("naf", NAF, "naf-s1", "Harmony Drive 2", "4-bed detached duplex", "mid", 1_800_000, 4, { x: 642, z: 115 }, 36_000),
  duplex("naf", NAF, "naf-s2", "Harmony Drive 4", "4-bed detached duplex", "mid", 2_000_000, 4, { x: 664, z: 115 }, 39_000),
  duplex("naf", NAF, "naf-w1", "Road 21, house 4", "4-bed detached duplex", "mid", 1_750_000, 4, { x: 684, z: 40 }, 35_000),
  duplex("naf", NAF, "naf-e1", "Road 21, house 5", "4-bed detached duplex", "mid", 1_850_000, 4, { x: 693, z: 40 }, 37_000),
  // RivTaf Golf Estate: white villas and cheaper terraced duplexes; the south row backs onto the course.
  duplex("rivtaf", RIV, "riv-n1", "Golf Drive 1", "5-bed villa duplex", "luxury", 3_200_000, 5, { x: 642, z: 280 }),
  duplex("rivtaf", RIV, "riv-n2", "Golf Drive 3", "4-bed terraced duplex", "mid", 1_650_000, 4, { x: 666, z: 280 }, 34_000),
  duplex("rivtaf", RIV, "riv-n3", "Golf Drive 5", "5-bed villa duplex", "luxury", 3_400_000, 5, { x: 690, z: 280 }),
  duplex("rivtaf", RIV, "riv-n4", "Golf Drive 7", "4-bed terraced duplex", "mid", 1_700_000, 4, { x: 714, z: 280 }, 35_000),
  duplex("rivtaf", RIV, "riv-n5", "Golf Drive 9", "5-bed villa duplex", "luxury", 3_600_000, 5, { x: 738, z: 280 }),
  duplex("rivtaf", RIV, "riv-s1", "Golf Drive 2 (course view)", "4-bed terraced duplex", "mid", 1_900_000, 4, { x: 642, z: 289 }, 38_000),
  duplex("rivtaf", RIV, "riv-s2", "Golf Drive 4 (course view)", "6-bed villa duplex", "luxury", 4_200_000, 6, { x: 666, z: 289 }),
  duplex("rivtaf", RIV, "riv-s3", "Golf Drive 6 (course view)", "4-bed terraced duplex", "mid", 1_950_000, 4, { x: 690, z: 289 }, 39_000),
  duplex("rivtaf", RIV, "riv-s4", "Golf Drive 8 (course view)", "5-bed villa duplex", "luxury", 4_000_000, 5, { x: 714, z: 289 }),
  // Reef Court Estate: compact, high-walled, 4-bed duplexes with BQ; sale only.
  duplex("reef", REEF, "reef-n1", "Reef Close 1", "4-bed modern duplex + BQ", "luxury", 3_000_000, 4, { x: 554, z: 292 }),
  duplex("reef", REEF, "reef-n2", "Reef Close 3", "4-bed classic duplex + BQ", "luxury", 2_800_000, 4, { x: 576, z: 292 }),
  duplex("reef", REEF, "reef-s1", "Reef Close 2", "4-bed classic duplex + BQ", "luxury", 2_900_000, 4, { x: 554, z: 301 }),
  duplex("reef", REEF, "reef-s2", "Reef Close 4", "4-bed modern duplex + BQ", "luxury", 3_300_000, 4, { x: 576, z: 301 }),
  duplex("reef", REEF, "reef-s3", "Reef Close 6", "4-bed modern duplex + BQ", "luxury", 3_500_000, 4, { x: 594, z: 301 }),
];

export const propertyById = (id: string) => PROPERTIES.find((p) => p.id === id);
export const RENT_WEEKS_MAX = 2;
