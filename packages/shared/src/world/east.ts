// The eastern district (x 520–760): Peter Odili Road and the estates and places around it.
// Real names are used only where they could be checked (see docs/PORT_HARCOURT_LOCATION_RESEARCH.md):
// NAF Harmony Estate (Eliozu), RivTaf Golf Estate and Reef Court Estate (both off Peter Odili Road,
// Trans-Amadi), Port Harcourt Pleasure Park (Aba Road, between Rumuomasi and Rumuola), Asia Town
// (restaurant & event centre, Forces Avenue, Old GRA) and Wenex Kitchen (address supplied for this project:
// 17 Woji Road, GRA Phase 3 — not independently verified). Geography is compressed: these sit together on
// one in-game road. Layouts, houses, menus and prices are original and fictional; no affiliation is implied.
// "The Blackbox" could not be verified as a Port Harcourt venue, so the in-game lounge is fictional.
import type { Billboard, District, Lot, Prop, Rect, Road, Scatter, VenueDef, Wall, Zone } from "./types";

const r = (x: number, z: number, w: number, d: number): Rect => ({ x, z, w, d });

export const EAST_WIDTH = 760;

export const roads: Road[] = [
  { id: "odili", name: "Peter Odili Road", rect: r(606, 0, 14, 406), axis: "z", sidewalk: 3, median: 2, markings: "dual", drains: true },
  { id: "woji", name: "Woji Road", rect: r(520, 66, 86, 6), axis: "x", sidewalk: 2, markings: "centre" },
  { id: "harmony", name: "Harmony Drive", rect: r(620, 108, 130, 7), axis: "x", sidewalk: 2, markings: "centre" },
  { id: "road21", name: "Road 21", rect: r(686, 12, 7, 204), axis: "z", sidewalk: 1.5, markings: "none" },
  { id: "golf", name: "Golf Drive", rect: r(620, 282, 130, 7), axis: "x", sidewalk: 2, markings: "centre" },
  { id: "reef", name: "Reef Close", rect: r(540, 294, 66, 7), axis: "x", sidewalk: 2, markings: "none" },
];

export const zones: Zone[] = [
  { kind: "water", rect: r(520, 410, 240, 30) },
  { kind: "sand", rect: r(520, 404, 240, 6) },
  { kind: "soil", rect: r(520, 363.5, 84, 40.5) },
  // Pleasure Park: lawns and paths
  { kind: "grass", rect: r(524, 100, 78, 124) },
  { kind: "promenade", rect: r(560, 100, 6, 124) },
  { kind: "promenade", rect: r(528, 178, 70, 5) },
  // Estates
  { kind: "grass", rect: r(626.5, 6.5, 129, 215) }, // NAF Harmony: lawns
  { kind: "grass", rect: r(626.5, 256.5, 129, 58) }, // RivTaf homes: lawns
  { kind: "grass", rect: r(628, 318, 126, 84) }, // RivTaf golf course
  { kind: "sand", rect: r(668, 350, 6, 4) },
  { kind: "sand", rect: r(712, 384, 7, 4) },
  { kind: "compound", rect: r(526.5, 256.5, 75, 83) }, // Reef Court
  { kind: "paved", rect: r(526, 74, 74, 2) },
];

// House rows: NAF Harmony along Harmony Drive and Road 21; RivTaf along Golf Drive; Reef Court along Reef Close.
const nafSouthFacing = [642, 664, 708, 730].map((x, i): Lot => ({ id: `naf-n${i + 1}`, model: "pf.duplex", x, z: 96, facing: "S", palette: i % 2 }));
const nafNorthFacing = [642, 664, 708, 730].map((x, i): Lot => ({ id: `naf-s${i + 1}`, model: "pf.duplex", x, z: 127, facing: "N", palette: (i + 1) % 2 }));
const nafRoad21 = [40, 70, 160, 190].flatMap((z, i): Lot[] => [
  { id: `naf-w${i + 1}`, model: "pf.duplex", x: 674, z, facing: "E", palette: i % 2 },
  { id: `naf-e${i + 1}`, model: "pf.duplex", x: 705, z, facing: "W", palette: (i + 1) % 2 },
]);
const rivNorth = [642, 666, 690, 714, 738].map((x, i): Lot => ({ id: `riv-n${i + 1}`, model: "pf.duplex", x, z: 270.5, facing: "S", palette: 2 + (i % 2) }));
const rivSouth = [642, 666, 690, 714].map((x, i): Lot => ({ id: `riv-s${i + 1}`, model: "pf.duplex", x, z: 300.5, facing: "N", palette: 2 + ((i + 1) % 2) }));
const reefLots: Lot[] = [
  { id: "reef-n1", model: "pf.duplex", x: 554, z: 282.5, facing: "S", palette: 4 },
  { id: "reef-n2", model: "pf.duplex", x: 576, z: 282.5, facing: "S", palette: 5 },
  { id: "reef-s1", model: "pf.duplex", x: 554, z: 312.5, facing: "N", palette: 5 },
  { id: "reef-s2", model: "pf.duplex", x: 576, z: 312.5, facing: "N", palette: 4 },
  { id: "reef-s3", model: "pf.duplex", x: 594, z: 312.5, facing: "N", palette: 4 },
];

export const lots: Lot[] = [
  // Woji Road strip
  { id: "wenex", model: "pf.eatery", x: 540, z: 52, facing: "S", palette: 0, venue: "wenex", sign: { text: "WENEX KITCHEN", bg: "#78350f" } },
  { id: "asiatown", model: "pf.eatery", x: 580, z: 52, facing: "S", palette: 1, venue: "asiatown", sign: { text: "ASIA TOWN", bg: "#991b1b" } },
  { id: "blackbox", model: "pf.eatery", x: 540, z: 82, facing: "N", palette: 2, venue: "blackbox", sign: { text: "THE BLACKBOX", bg: "#0a0a0a" } },
  // Estates: sales offices at the gates
  { id: "naf-office", model: "pf.gatehouse", x: 632, z: 100, facing: "W", venue: "naf", sign: { text: "NAF HARMONY ESTATE", bg: "#1e3a8a" } },
  { id: "riv-office", model: "pf.gatehouse", x: 632, z: 274, facing: "W", venue: "rivtaf", sign: { text: "RIVTAF GOLF ESTATE", bg: "#14532d" } },
  { id: "reef-office", model: "pf.gatehouse", x: 596, z: 286, facing: "E", venue: "reef", sign: { text: "REEF COURT ESTATE", bg: "#0c4a6e" } },
  { id: "riv-club", model: "pf.clubhouse", x: 740, z: 302, facing: "N", palette: 0 },
  ...nafSouthFacing,
  ...nafNorthFacing,
  ...nafRoad21,
  ...rivNorth,
  ...rivSouth,
  ...reefLots,
];

export const walls: Wall[] = [
  { rect: r(626, 6, 130, 216), height: 2.8, color: "#efe3c8", gates: [{ side: "W", at: 101, width: 9, color: "#1e3a8a" }] },
  { rect: r(626, 256, 130, 148), height: 2.4, color: "#e7e5e4", gates: [{ side: "W", at: 25, width: 9, color: "#14532d" }] },
  { rect: r(526, 256, 76, 84), height: 3.2, color: "#d6d3d1", gates: [{ side: "E", at: 37, width: 9, color: "#0c4a6e" }] },
];

export const props: Prop[] = [
  // Pleasure Park
  { model: "pf.ferris", x: 545, z: 140, rot: 90, block: 6 },
  { model: "pf.fountain", x: 563, z: 180.5, rot: 0, block: 4.6 },
  { model: "pf.playground", x: 585, z: 140, rot: 0, block: 0 },
  { model: "pf.arch", x: 563, z: 221, rot: 0 },
  ...[535, 547, 579, 591].flatMap((x): Prop[] => [
    { model: "pf.bench", x, z: 176, rot: 180 },
    { model: "pf.bench", x, z: 185, rot: 0 },
  ]),
  { model: "pf.kiosk", x: 590, z: 210, rot: 270, solid: true, variant: 1 },
  { model: "pf.stall", x: 536, z: 210, rot: 90, block: 0.9, variant: 2 },
  { model: "pf.stall", x: 536, z: 114, rot: 90, block: 0.9, variant: 0 },
  // Woji Road
  { model: "veh.sedan", x: 528, z: 60, rot: 90, solid: true, variant: 3 },
  { model: "veh.suv-luxury", x: 596, z: 60, rot: 270, solid: true, variant: 1 },
  { model: "pf.generator", x: 552, z: 44, block: 0.8 },
  // NAF Harmony: barrier, flag-free gate, tidy palm verges
  { model: "pf.gatebarrier", x: 624, z: 111.5, rot: 90 },
  ...[650, 676, 720, 744].flatMap((x): Prop[] => [
    { model: "nat.tree_palmTall", x, z: 105, rot: x % 360, block: 0.6, scale: 0.8 },
    { model: "nat.tree_palmTall", x, z: 118, rot: (x * 7) % 360, block: 0.6, scale: 0.8 },
  ]),
  ...[642, 664, 708, 730].map((x, i): Prop => ({ model: i % 2 ? "veh.sedan" : "veh.suv-luxury", x: x + 5, z: 84, rot: 0, solid: true, variant: i + 1 })),
  // RivTaf: barrier, golf greens, clubhouse cars, broad shade trees
  { model: "pf.gatebarrier", x: 624, z: 285.5, rot: 90 },
  ...([[660, 338], [700, 356], [736, 334], [652, 384], [722, 392]] as const).map(([x, z], i): Prop => ({ model: "pf.golfgreen", x, z, rot: (i * 47) % 360, block: 0, variant: i })),
  ...[654, 678, 702, 726].map((x, i): Prop => ({ model: "pf.pool", x, z: 262, rot: 0, block: 0, variant: i })),
  { model: "veh.suv-luxury", x: 724, z: 293, rot: 90, solid: true, variant: 2 },
  // Reef Court: high gate, pool and children's park
  { model: "pf.gatebarrier", x: 600, z: 297.5, rot: 90 },
  { model: "pf.playground", x: 532, z: 270, rot: 90, block: 0 },
  { model: "pf.pool", x: 532, z: 318, rot: 90, block: 0 },
  { model: "veh.sedan", x: 565, z: 287, rot: 0, solid: true, variant: 4 },
];

// Street lights along Peter Odili Road's median.
for (let z = 10; z < 400; z += 20) {
  if ((z > 60 && z < 76) || (z > 100 && z < 120) || (z > 222 && z < 258) || (z > 276 && z < 304) || (z > 340 && z < 364)) continue;
  props.push({ model: "st.light-curved-double", x: 613, z, rot: 90 });
}

export const billboards: Billboard[] = [
  { x: 580, z: 221, rot: 0, ad: 1, w: 9 },
  { x: 700, z: 223.5, rot: 0, ad: 2, w: 8 },
  { x: 601, z: 380, rot: 90, ad: 4, w: 8 },
];

const TREES = ["pf.tree-broad", "pf.tree-flame", "nat.tree_detailed"] as const;
const PALMS = ["nat.tree_palmTall", "nat.tree_palmDetailedTall", "nat.tree_palmBend"] as const;
const BUSH = ["nat.plant_bush", "nat.plant_bushLarge", "pf.croton", "nat.plant_bushDetailed"] as const;
const TUFT = ["nat.grass", "nat.grass_large", "nat.grass_leafs", "nat.flower_redA", "nat.flower_yellowA"] as const;

export const scatter: Scatter[] = [
  { models: [...TREES, ...PALMS], rect: r(526, 102, 74, 70), count: 10, seed: 51, spacing: 8, trunk: true },
  { models: TUFT, rect: r(524, 100, 78, 124), count: 50, seed: 52, spacing: 1.6 },
  { models: ["pf.tree-broad", "pf.tree-flame"], rect: r(630, 320, 122, 80), count: 12, seed: 53, spacing: 12, trunk: true },
  { models: BUSH, rect: r(628, 8, 126, 212), count: 30, seed: 54, spacing: 3 },
  { models: ["pf.croton", "nat.plant_bushLarge"], rect: r(528, 258, 72, 80), count: 16, seed: 55, spacing: 2.5 },
  { models: TUFT, rect: r(520, 363, 86, 40), count: 30, seed: 56, spacing: 1.6 },
];

export const venues: VenueDef[] = [
  { id: "wenex", name: "Wenex Kitchen", short: "Wenex Kitchen", category: "food", tier: "B", interior: "dining_wenex", realness: "real", description: "A real Port Harcourt restaurant (address as supplied: 17 Woji Road, GRA Phase 3 — not independently verified). In-game: order a meal at the counter. Menu and prices are fictional; no affiliation.", icon: "utensils", emoji: "🍲", color: "#b45309", door: { x: 540, z: 64 }, marker: { x: 540, y: 8, z: 52 }, rect: r(533, 46, 14, 12), district: "Woji Road" },
  { id: "asiatown", name: "Asia Town (in-game)", short: "Asia Town", category: "food", tier: "B", interior: "dining_asia", realness: "real", description: "Named after the real Asian-fusion restaurant and event centre on Forces Avenue, Old GRA. Placed here on the compressed map; menu and prices are fictional; no affiliation.", icon: "utensils", emoji: "🥢", color: "#b91c1c", door: { x: 580, z: 64 }, marker: { x: 580, y: 8, z: 52 }, rect: r(573, 46, 14, 12), district: "Woji Road" },
  { id: "blackbox", name: "The Blackbox (fictional lounge)", short: "The Blackbox", category: "nightlife", tier: "B", interior: "lounge_blackbox", realness: "fictional", description: "A fictional lounge: a DJ, a small dance floor and a mocktail bar. Not a real Port Harcourt venue.", icon: "disc-3", emoji: "🖤", color: "#3f3f46", door: { x: 540, z: 72 }, marker: { x: 540, y: 8, z: 82 }, rect: r(533, 76, 14, 12), district: "Woji Road" },
  { id: "pleasure", name: "Port Harcourt Pleasure Park (in-game)", short: "Pleasure Park", category: "leisure", tier: "C", realness: "inspired", description: "Inspired by the real public park on Aba Road (between Rumuomasi and Rumuola). Ride the wheel, stroll the lawns. Stylised; prices are fictional.", icon: "ferris-wheel", emoji: "🎡", color: "#0d9488", door: { x: 563, z: 225 }, marker: { x: 545, y: 18, z: 140 }, rect: r(524, 100, 78, 124), district: "Pleasure Park" },
  { id: "naf", name: "NAF Harmony Estate (sales office)", short: "NAF Harmony", category: "property", tier: "C", realness: "inspired", description: "Named after the real estate in Eliozu. In-game layout, homes and prices are fictional; no affiliation with the Nigerian Air Force or its housing cooperative.", icon: "key-round", emoji: "🏡", color: "#1e3a8a", door: { x: 621, z: 102 }, marker: { x: 632, y: 6, z: 100 }, rect: r(629, 97, 6, 6), district: "NAF Harmony Estate" },
  { id: "rivtaf", name: "RivTaf Golf Estate (sales office)", short: "RivTaf Golf", category: "property", tier: "C", realness: "inspired", description: "Named after the real golf estate off Peter Odili Road, Trans-Amadi. In-game layout, homes and prices are fictional; no affiliation.", icon: "key-round", emoji: "⛳", color: "#166534", door: { x: 621, z: 276 }, marker: { x: 632, y: 6, z: 274 }, rect: r(629, 271, 6, 6), district: "RivTaf Golf Estate" },
  { id: "reef", name: "Reef Court Estate (sales office)", short: "Reef Court", category: "property", tier: "C", realness: "inspired", description: "Named after the real gated estate off Peter Odili Road, Trans-Amadi. In-game layout, homes and prices are fictional; no affiliation.", icon: "key-round", emoji: "🔐", color: "#0c4a6e", door: { x: 604, z: 290 }, marker: { x: 596, y: 6, z: 286 }, rect: r(593, 283, 6, 6), district: "Reef Court Estate" },
];

export const districts: District[] = [
  { id: "woji", name: "WOJI ROAD", label: { x: 562, z: 30 }, rect: r(520, 0, 86, 96) },
  { id: "pleasure", name: "PLEASURE PARK", label: { x: 563, z: 160 }, rect: r(520, 96, 86, 132) },
  { id: "naf", name: "NAF HARMONY ESTATE", label: { x: 690, z: 150 }, rect: r(620, 0, 140, 228) },
  { id: "rivtaf", name: "RIVTAF GOLF ESTATE", label: { x: 690, z: 360 }, rect: r(620, 252, 140, 156) },
  { id: "reef", name: "REEF COURT", label: { x: 562, z: 330 }, rect: r(520, 252, 86, 94) },
];
