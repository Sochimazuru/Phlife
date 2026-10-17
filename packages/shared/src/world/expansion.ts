// The wider fictionalised Port Harcourt around New Creek (world coordinates, metres, x east, z south).
// Geography is compressed but keeps real relationships: the airport and the university campus lie north/
// north-west of the city along the East–West Road (the real airport is at Omagwa, ~30 km from the centre,
// with runway 03/21); Aba Road runs north-east with the city's recreation and civic places; the waterfront
// and industrial areas are to the south and east. See docs/PORT_HARCOURT_LOCATION_RESEARCH.md.
import type { AirportDef, Billboard, District, Flyover, Helipad, Lot, Prop, Rect, Road, Scatter, VenueDef, Wall, Zone } from "./types";

const r = (x: number, z: number, w: number, d: number): Rect => ({ x, z, w, d });

export const roads: Road[] = [
  { id: "hwy", name: "East–West Road", rect: r(0, 228, 760, 24), axis: "x", sidewalk: 3.5, median: 8, markings: "dual", drains: true },
  { id: "aba", name: "Aba Road", rect: r(340, 0, 16, 406), axis: "z", sidewalk: 3, median: 2, markings: "dual", drains: true },
  { id: "creek-north", name: "Creek Road", rect: r(108, 252, 8, 16), axis: "z", sidewalk: 2.5, markings: "centre", drains: true },
  { id: "amadi-north", name: "Amadi Lane", rect: r(206, 252, 8, 16), axis: "z", sidewalk: 2, markings: "centre", drains: true },
  { id: "ave-east", name: "Garden Avenue", rect: r(240, 346, 366, 14), axis: "x", sidewalk: 3.5, median: 2, markings: "dual", drains: true },
  { id: "rumuola", name: "Rumuola Street", rect: r(288, 252, 8, 94), axis: "z", sidewalk: 2, markings: "centre" },
  { id: "civic", name: "Civic Road", rect: r(356, 66, 164, 6), axis: "x", sidewalk: 2, markings: "none" },
  { id: "campus", name: "Campus Drive", rect: r(262, 40, 8, 188), axis: "z", sidewalk: 2, markings: "centre" },
  { id: "faculty", name: "Faculty Road", rect: r(205, 120, 57, 6), axis: "x", sidewalk: 2, markings: "none" },
  { id: "terminal", name: "Terminal Drive", rect: r(55, 214, 127, 8), axis: "x", sidewalk: 2, markings: "centre" },
  { id: "airport-link", name: "Airport Link", rect: r(182, 214, 8, 14), axis: "z", sidewalk: 2, markings: "centre" },
  { id: "crest", name: "Crest Avenue", rect: r(356, 290, 164, 8), axis: "x", sidewalk: 2, markings: "none" },
  { id: "transamadi", name: "Trans-Amadi Link", rect: r(400, 360, 7, 46), axis: "z", sidewalk: 2, markings: "centre" },
];

export const zones: Zone[] = [
  { kind: "water", rect: r(240, 410, 280, 30) },
  { kind: "sand", rect: r(240, 404, 280, 6) },
  { kind: "paved", rect: r(57, 222, 128, 10.5) }, // terminal forecourt + heliport apron
  { kind: "paved", rect: r(50, 184, 40, 30) }, // heliport
  { kind: "paved", rect: r(272, 60, 16, 32) }, // lecture hall plaza
  { kind: "paved", rect: r(205, 140, 57, 20) }, // campus square
  { kind: "paved", rect: r(358, 111, 92, 9) }, // mall forecourt
  { kind: "paved", rect: r(450, 103, 34, 8) }, // hotel forecourt
  { kind: "paved", rect: r(466, 138, 9, 24) }, // arena plaza
  { kind: "paved", rect: r(470, 194, 17, 22) }, // radio forecourt
  { kind: "paved", rect: r(282, 266, 4, 28) }, // mosque path
  { kind: "paved", rect: r(240, 300, 48, 42.5) }, // commercial backlot west
  { kind: "paved", rect: r(298, 306, 39, 36.5) }, // commercial backlot east
  { kind: "paved", rect: r(248, 363.5, 46, 32) }, // mechanic yard
  { kind: "compound", rect: r(362.5, 256.5, 157, 83) }, // Garden Crest Estate
  { kind: "soil", rect: r(358, 363.5, 162, 40.5) }, // industrial yards
  // Freedom Park: lawns with paths
  { kind: "grass", rect: r(370, 124, 96, 96) },
  { kind: "promenade", rect: r(376, 168, 84, 6) },
  { kind: "promenade", rect: r(415, 128, 6, 92) },
  { kind: "promenade", rect: r(414, 218, 8, 15) },
];

export const lots: Lot[] = [
  // Airport (landside)
  { id: "terminal", model: "pf.terminal", x: 140, z: 195, facing: "S", venue: "airport", sign: { text: "PORT HARCOURT AIRPORT", bg: "#0f172a" } },
  { id: "atc", model: "pf.tower", x: 88, z: 192, facing: "S" },
  { id: "hangar", model: "pf.hangar", x: 160, z: 42, facing: "W" },
  // Choba campus
  { id: "senate", model: "pf.senate", x: 240, z: 75, facing: "E", sign: { text: "SENATE BUILDING", bg: "#14532d" } },
  { id: "lecture", model: "pf.lecture", x: 300, z: 75, facing: "W", venue: "university", sign: { text: "UNIPORT LECTURE THEATRE", bg: "#14532d" } },
  { id: "upth", model: "pf.hospital", x: 310, z: 30, facing: "W", venue: "upth", sign: { text: "TEACHING HOSPITAL", bg: "#0e7490" } },
  { id: "library", model: "com.building-n", x: 238, z: 178, facing: "E", palette: 6, sign: { text: "UNIVERSITY LIBRARY", bg: "#14532d" } },
  { id: "hostel-a", model: "com.building-j", x: 300, z: 160, facing: "W", palette: 0 },
  { id: "hostel-b", model: "com.building-j", x: 300, z: 195, facing: "W", palette: 3 },
  { id: "faculty-b", model: "com.building-k", x: 238, z: 210, facing: "E", palette: 2 },
  // Civic quarter
  { id: "hospital", model: "pf.hospital", x: 395, z: 40, facing: "S", venue: "hospital", sign: { text: "GARDEN CITY SPECIALIST HOSPITAL", bg: "#b91c1c" } },
  { id: "police", model: "pf.police", x: 450, z: 44, facing: "S", venue: "police", sign: { text: "NEW CREEK POLICE DIVISION", bg: "#1e3a8a" } },
  { id: "fic", model: "pf.fic", x: 495, z: 42, facing: "S", venue: "fic", sign: { text: "FINANCIAL INTEGRITY COMMISSION", bg: "#14532d" } },
  // Aba Road recreation
  { id: "mall", model: "pf.mall", x: 400, z: 95, facing: "S", venue: "mall", sign: { text: "GARDEN CITY MALL", bg: "#0f766e" } },
  { id: "hotel", model: "pf.hotel", x: 466, z: 92, facing: "S", venue: "hotel", sign: { text: "RIVERSIDE GRAND HOTEL", bg: "#7c2d12" } },
  { id: "arena", model: "pf.arena", x: 497, z: 150, facing: "W", venue: "arena", sign: { text: "CREEK ARENA", bg: "#581c87" } },
  { id: "radio", model: "pf.radio", x: 497, z: 205, facing: "W", venue: "radio", sign: { text: "CREEK FM 101.9", bg: "#0e7490" } },
  // Rumuola strip
  { id: "mosque", model: "pf.mosque", x: 264, z: 280, facing: "E", venue: "mosque" },
  { id: "gym", model: "ind.building-r", x: 262, z: 330, facing: "S", palette: 3, venue: "gym", sign: { text: "IRON RIVERS GYM", bg: "#111827" } },
  { id: "restaurant", model: "com.building-e", x: 280, z: 336.2, facing: "S", palette: 4, awning: "overhang-wide", sign: { text: "OYSTER POINT KITCHEN", bg: "#9a3412" } },
  { id: "salon", model: "com.building-d", x: 306, z: 338, facing: "S", palette: 7, venue: "salon", awning: "awning", sign: { text: "GLOW UP SALON & BARBERS", bg: "#be185d" } },
  { id: "viewing", model: "com.building-a", x: 320, z: 338.3, facing: "S", palette: 2, venue: "viewing", awning: "awning-wide", sign: { text: "GOAL ZONE VIEWING CENTRE", bg: "#166534" } },
  { id: "water-depot", model: "com.building-c", x: 331, z: 337.6, facing: "S", palette: 5, sign: { text: "PURE WATER DEPOT", bg: "#0369a1" } },
  { id: "club", model: "pf.club", x: 318, z: 290, facing: "W", venue: "club", sign: { text: "PULSE LOUNGE", bg: "#1e1b4b" } },
  { id: "strip-1", model: "com.building-h", x: 247, z: 304.5, facing: "S", palette: 1 },
  // South of the avenue
  { id: "mechanic", model: "pf.workshop", x: 268, z: 380, facing: "N", venue: "mechanic", sign: { text: "CREEKSIDE AUTO WORKS", bg: "#c2410c" } },
  { id: "wh-1", model: "ind.building-a", x: 318, z: 384, facing: "N", palette: 1 },
  { id: "wh-2", model: "ind.building-l", x: 430, z: 384, facing: "N", palette: 2 },
  { id: "wh-3", model: "ind.building-b", x: 470, z: 385, facing: "N", palette: 0 },
  { id: "wh-4", model: "ind.building-m", x: 375, z: 384, facing: "N", palette: 3 },
  // Garden Crest Estate (original estate, inspired by secure high-end PH estates)
  { id: "estate-office", model: "pf.gatehouse", x: 371, z: 280, facing: "S", venue: "estate", sign: { text: "GARDEN CREST ESTATE", bg: "#365314" } },
  { id: "villa-1", model: "sub.building-type-n", x: 400, z: 270, facing: "S", palette: 6 },
  { id: "villa-2", model: "sub.building-type-t", x: 440, z: 270, facing: "S", palette: 1 },
  { id: "villa-3", model: "sub.building-type-b", x: 480, z: 270, facing: "S", palette: 2 },
  { id: "villa-4", model: "sub.building-type-f", x: 400, z: 318, facing: "N", palette: 5 },
  { id: "villa-5", model: "sub.building-type-d", x: 440, z: 318, facing: "N", palette: 0 },
  { id: "villa-6", model: "sub.building-type-s", x: 478, z: 318, facing: "N", palette: 3 },
];

export const walls: Wall[] = [
  { rect: r(362, 256, 158, 84), height: 2.6, color: "#e8dcc4", gates: [{ side: "W", at: 33, width: 9, color: "#1f2937" }] },
  // Campus perimeter (gate on the East–West Road)
  { rect: r(200, 2, 136, 222), height: 2.0, color: "#d9cfb8", gates: [{ side: "S", at: 60, width: 12, color: "#14532d" }, { side: "E", at: 62, width: 8, color: "#14532d" }] },
];

const ring = (cx: number, cz: number, n: number, rad: number, model: string, extra: Partial<Prop> = {}): Prop[] =>
  Array.from({ length: n }, (_, i) => ({ model, x: cx + Math.cos((i / n) * Math.PI * 2) * rad, z: cz + Math.sin((i / n) * Math.PI * 2) * rad, rot: (-i / n) * 360 + 90, ...extra }));

export const props: Prop[] = [
  // Airport landside
  { model: "pf.helipad", x: 70, z: 198, rot: 0 },
  { model: "veh.taxi", x: 120, z: 218, rot: 90, solid: true, variant: 0 },
  { model: "veh.suv-luxury", x: 150, z: 219.6, rot: 270, solid: true, variant: 1 },
  { model: "pf.busstop", x: 165, z: 225, rot: 180 },
  // Campus
  { model: "pf.campusgate", x: 266, z: 223.6, rot: 0 },
  { model: "pf.pitch", x: 232, z: 24, rot: 0 },
  ...[214, 226, 238, 250].map((x): Prop => ({ model: "pf.bench", x, z: 158, rot: 180 })),
  { model: "pf.stall", x: 215, z: 146, rot: 0, block: 0.9, variant: 1 },
  { model: "pf.stall", x: 225, z: 146, rot: 0, block: 0.9, variant: 3 },
  // Civic
  { model: "veh.delivery", x: 418, z: 62, rot: 90, solid: true, variant: 0 },
  { model: "veh.police", x: 438, z: 61.5, rot: 90, solid: true },
  { model: "pf.flagpole", x: 470, z: 61, rot: 0, block: 0.4 },
  // Mall and park
  ...[372, 384, 416, 428].map((x): Prop => ({ model: "pf.planter", x, z: 116, rot: x, block: 0.8, variant: x % 5 })),
  { model: "pf.fountain", x: 418, z: 171, rot: 0, block: 4.6 },
  ...ring(418, 171, 8, 9.5, "pf.bench"),
  ...[384, 396, 440, 452].flatMap((x): Prop[] => [
    { model: "pf.bench", x, z: 166.3, rot: 180 },
    { model: "pf.bench", x, z: 175.7, rot: 0 },
  ]),
  { model: "pf.stall", x: 430, z: 214, rot: 180, block: 0.9, variant: 2 },
  { model: "pf.kiosk", x: 404, z: 214, rot: 180, solid: true, variant: 3 },
  // Rumuola strip
  ...[300.5, 304, 312].map((x, i): Prop => ({ model: "pf.kiosk", x, z: 323, rot: 180, solid: true, variant: i })),
  { model: "veh.sedan", x: 292, z: 318, rot: 0, solid: true, variant: 2 },
  { model: "pf.generator", x: 336, z: 316, block: 0.8 },
  { model: "pf.busstop", x: 296, z: 344.5, rot: 0 },
  // Estate
  { model: "pf.helipad", x: 508, z: 322, rot: 0 },
  ...[400, 440, 480].flatMap((x, i): Prop[] => [
    { model: "pf.pool", x: x + 12, z: 262, rot: 0, block: 0 },
    { model: i % 2 ? "veh.suv-luxury" : "veh.sedan", x: x - 13, z: 282, rot: 0, solid: true, variant: i + 2 },
    { model: "pf.pool", x: x + 12, z: 330, rot: 0, block: 0 },
  ]),
  { model: "pf.gatebarrier", x: 364, z: 294, rot: 90 },
  // Mechanic yard
  { model: "veh.sedan", x: 254, z: 392, rot: 30, solid: true, variant: 4 },
  { model: "veh.taxi", x: 258, z: 371, rot: 90, solid: true, variant: 0 },
  { model: "st.construction-cone", x: 286, z: 372 },
  { model: "st.dumpster", x: 290, z: 392, block: 1.2 },
  // Industrial south-east
  ...[0, 1, 2].map((i): Prop => ({ model: `ind.shipping-container-${"abc"[i]}`, x: 445 + i * 3.2, z: 366, rot: 90, solid: true })),
  { model: "ind.detail-tank-large", x: 505, z: 370, block: 6 },
];

// Street furniture along the new roads.
// East–West Road median (z 236–244, centre 240): lamps and palms, but none on the flyover or its paved slip
// lanes (deck x 292–404 plus 14 m merges each side, see FLYOVER_MERGE).
const underFlyover = (x: number) => x > 274 && x < 422;
// East of Aba Road the median continues to Peter Odili Road (junction x 600–626 kept clear).
const atOdili = (x: number) => x > 598 && x < 628;
for (let x = 8; x < 760; x += 18) {
  if (underFlyover(x) || atOdili(x)) continue;
  props.push({ model: "st.light-curved-double", x, z: 240, rot: 0 });
}
for (let x = 18; x < 760; x += 18) {
  if ((x > 100 && x < 124) || (x > 176 && x < 220) || (x > 254 && x < 300) || underFlyover(x) || atOdili(x)) continue;
  props.push({ model: "nat.tree_palmTall", x, z: 240, rot: (x * 37) % 360, block: 0.6, scale: 0.85 });
}
for (let z = 10; z < 400; z += 20) {
  if ((z > 226 && z < 262) || (z > 60 && z < 76) || (z > 336 && z < 368) || (z > 284 && z < 304)) continue;
  props.push({ model: "st.light-curved-double", x: 348, z, rot: 90 });
}
for (let x = 250; x < 600; x += 18) {
  if (x > 330 && x < 366) continue;
  props.push({ model: "nat.tree_palmTall", x, z: 353, rot: (x * 53) % 360, block: 0.6, scale: 0.8 });
}

// The flyover rides in the East–West Road's wide median, carrying through traffic over the Aba Road junction.
export const flyovers: Flyover[] = [{ rect: r(292, 236, 112, 8), axis: "x", height: 6.5, ramp: 40 }];

export const billboards: Billboard[] = [
  { x: 200, z: 221, rot: 0, ad: 3, w: 9 },
  { x: 326, z: 221, rot: 0, ad: 0, w: 9 },
  { x: 318, z: 259, rot: 0, ad: 6, w: 8 },
  { x: 360, z: 120, rot: 90, ad: 7, w: 8 },
];

const TREES = ["pf.tree-broad", "pf.tree-flame", "nat.tree_detailed"] as const;
const PALMS = ["nat.tree_palmTall", "nat.tree_palmDetailedTall", "nat.tree_palmBend"] as const;
const BUSH = ["nat.plant_bush", "nat.plant_bushLarge", "pf.croton", "nat.plant_bushDetailed"] as const;
const TUFT = ["nat.grass", "nat.grass_large", "nat.grass_leafs", "nat.flower_redA", "nat.flower_yellowA"] as const;

export const scatter: Scatter[] = [
  { models: [...TREES, ...PALMS], rect: r(372, 126, 92, 92), count: 18, seed: 31, spacing: 7, trunk: true },
  { models: [...TREES, "nat.tree_palmTall"], rect: r(202, 4, 136, 224), count: 22, seed: 32, spacing: 9, trunk: true, scale: [0.8, 1.1] },
  { models: [...PALMS, "pf.plantain"], rect: r(364, 258, 154, 80), count: 14, seed: 33, spacing: 8, trunk: true },
  { models: PALMS, rect: r(186, 180, 14, 50), count: 3, seed: 34, spacing: 6, trunk: true },
  { models: BUSH, rect: r(186, 0, 334, 222), count: 70, seed: 35, spacing: 3 },
  { models: TUFT, rect: r(186, 0, 334, 222), count: 220, seed: 36, spacing: 1.6 },
  { models: BUSH, rect: r(240, 256, 280, 150), count: 40, seed: 37, spacing: 3 },
  { models: TUFT, rect: r(240, 256, 280, 150), count: 140, seed: 38, spacing: 1.6 },
  { models: ["nat.tree_palmShort", "nat.plant_bushLarge"], rect: r(0, 180, 50, 50), count: 6, seed: 39, spacing: 5, trunk: true },
];

export const helipads: Helipad[] = [
  { id: "airport", name: "Airport Heliport", x: 70, z: 198, venue: "heliport" },
  { id: "estate", name: "Garden Crest Estate helipad", x: 508, z: 322, venue: "estate" },
];

export const airport: AirportDef = {
  runway: { x: 80, z: 90, heading: 30, length: 190, width: 24 },
  taxiway: { x: 106, z: 105, heading: 30, length: 150, width: 12 },
  // Apron runs from the taxilane right up to the terminal's airside face (jet bridges), no grass gap.
  apron: r(108, 118, 76, 62),
  airside: r(0, 0, 186, 177),
  stands: [
    { x: 124, z: 152, heading: 180 },
    { x: 149, z: 152, heading: 180 },
    { x: 172, z: 152, heading: 180 },
  ],
  // 6 m further north than before so a taxiing airliner's wingtips clear the nearest private jet.
  privateStands: [
    { x: 152, z: 66, heading: 270 },
    { x: 152, z: 84, heading: 270 },
    { x: 152, z: 102, heading: 270 },
  ],
};

export const venues: VenueDef[] = [
  { id: "airport", name: "Port Harcourt International Airport (in-game)", short: "Airport", category: "transport", tier: "A", interior: "terminal", realness: "inspired", description: "Book domestic flights, fly your own jet or catch a VIP helicopter. Stylised; the real airport is at Omagwa.", icon: "plane", emoji: "✈️", color: "#0369a1", door: { x: 140, z: 212 }, marker: { x: 140, y: 16, z: 195 }, rect: r(100, 180, 80, 30), district: "Airport" },
  { id: "heliport", name: "Airport Heliport", short: "Heliport", category: "transport", tier: "C", realness: "fictional", description: "VIP helicopter rides across the city.", icon: "helicopter", emoji: "🚁", color: "#0f766e", door: { x: 70, z: 212 }, marker: { x: 70, y: 4, z: 198 }, rect: r(60, 188, 20, 20), district: "Airport" },
  { id: "university", name: "University of Port Harcourt (Uniport), Choba (in-game)", short: "Uniport", category: "education", tier: "A", interior: "lecture_hall", realness: "inspired", description: "Inspired by the University of Port Harcourt's campus at Choba on the East–West Road. Lectures, library study and student jobs. The campus layout is original; not affiliated with the university.", icon: "graduation-cap", emoji: "🎓", color: "#15803d", door: { x: 286, z: 75 }, marker: { x: 300, y: 13, z: 75 }, rect: r(288, 57, 24, 36), district: "Uniport (Choba)" },
  { id: "upth", name: "University of Port Harcourt Teaching Hospital (UPTH, in-game)", short: "UPTH", category: "health", tier: "B", interior: "clinic_upth", realness: "inspired", description: "Inspired by UPTH, the university's teaching hospital on the East–West Road at Alakahia (shown here beside the campus). Check-ups and treatment in game money; not medical advice and not affiliated with the hospital.", icon: "hospital", emoji: "🏥", color: "#0e7490", door: { x: 289, z: 30 }, marker: { x: 310, y: 20, z: 30 }, rect: r(292, 8, 36, 44), district: "Uniport (Choba)" },
  { id: "hospital", name: "Garden City Specialist Hospital", short: "Hospital", category: "health", tier: "B", interior: "clinic", realness: "fictional", description: "Check-ups and treatment that restore energy and mood.", icon: "hospital", emoji: "🏥", color: "#dc2626", door: { x: 395, z: 64 }, marker: { x: 395, y: 21, z: 40 }, rect: r(373, 22, 44, 36), district: "Civic Quarter" },
  { id: "police", name: "New Creek Police Division", short: "Police", category: "safety", tier: "B", interior: "police", realness: "fictional", description: "Report an in-game incident or join a community safety talk. Fictional; not a real police service.", icon: "shield", emoji: "🛡️", color: "#1d4ed8", door: { x: 450, z: 64 }, marker: { x: 450, y: 13, z: 44 }, rect: r(433, 31, 34, 26), district: "Civic Quarter" },
  { id: "fic", name: "Financial Integrity Commission (fictional)", short: "FIC Office", category: "civic", tier: "B", interior: "fic_office", realness: "fictional", description: "A fictional anti-fraud office: financial literacy sessions and scam awareness. Not the EFCC or any real agency.", icon: "scale", emoji: "⚖️", color: "#166534", door: { x: 495, z: 64 }, marker: { x: 495, y: 17, z: 42 }, rect: r(482, 28, 26, 28), district: "Civic Quarter" },
  { id: "mall", name: "Garden City Mall", short: "Mall", category: "shopping", tier: "A", interior: "mall", realness: "fictional", description: "Clothes, furniture and creator gear under one roof.", icon: "shopping-bag", emoji: "🛍️", color: "#0f766e", door: { x: 400, z: 114 }, marker: { x: 400, y: 17, z: 95 }, rect: r(362, 79, 76, 32), district: "Aba Road" },
  { id: "hotel", name: "Riverside Grand Hotel", short: "Hotel", category: "leisure", tier: "B", interior: "hotel", realness: "fictional", description: "Book a room for a full rest, or relax in the lobby.", icon: "bed-double", emoji: "🏨", color: "#9a3412", door: { x: 466, z: 106 }, marker: { x: 466, y: 45, z: 92 }, rect: r(454, 81, 24, 22), district: "Aba Road" },
  { id: "arena", name: "Creek Arena", short: "Arena", category: "nightlife", tier: "A", interior: "arena", realness: "fictional", description: "Live shows on the hour. Buy a ticket and join the crowd.", icon: "music", emoji: "🎤", color: "#7e22ce", door: { x: 470, z: 150 }, marker: { x: 497, y: 19, z: 150 }, rect: r(475, 122, 44, 56), district: "Aba Road" },
  { id: "radio", name: "Creek FM 101.9 (fictional)", short: "Creek FM", category: "media", tier: "A", interior: "radio", realness: "fictional", description: "Host a segment, voice a jingle, build your name.", icon: "radio", emoji: "📻", color: "#0e7490", door: { x: 484, z: 205 }, marker: { x: 497, y: 16, z: 205 }, rect: r(487, 192, 20, 26), district: "Aba Road" },
  { id: "park", name: "Freedom Park (fictional)", short: "Freedom Park", category: "leisure", tier: "C", realness: "fictional", description: "Walk, sit by the fountain, meet people. A fictional park, not a real Port Harcourt site.", icon: "trees", emoji: "🌳", color: "#16a34a", door: { x: 418, z: 224 }, marker: { x: 418, y: 5, z: 171 }, rect: r(370, 124, 96, 96), district: "Aba Road" },
  { id: "mosque", name: "New Creek Central Mosque", short: "Mosque", category: "faith", tier: "A", interior: "mosque", realness: "fictional", description: "A neighbourhood mosque. Visiting is optional and respectful.", icon: "moon-star", emoji: "🕌", color: "#047857", door: { x: 285, z: 280 }, marker: { x: 264, y: 24, z: 280 }, rect: r(246, 262, 36, 36), district: "Rumuola" },
  { id: "gym", name: "Iron Rivers Gym", short: "Gym", category: "leisure", tier: "A", interior: "gym", realness: "fictional", description: "Pay per session. Train fitness, lift your mood.", icon: "dumbbell", emoji: "🏋️", color: "#111827", door: { x: 262, z: 342 }, marker: { x: 262, y: 13, z: 330 }, rect: r(252.7, 325, 18.6, 9.6), district: "Rumuola" },
  { id: "salon", name: "Glow Up Salon & Barbers", short: "Salon", category: "leisure", tier: "A", interior: "salon", realness: "fictional", description: "Haircuts, braids and grooming that boost your style.", icon: "scissors", emoji: "💇", color: "#be185d", door: { x: 306, z: 343 }, marker: { x: 306, y: 12, z: 338 }, rect: r(302.8, 334.6, 6.4, 6.8), district: "Rumuola" },
  { id: "viewing", name: "Goal Zone Viewing Centre", short: "Viewing Centre", category: "leisure", tier: "A", interior: "viewing", realness: "fictional", description: "Watch the big match with the area.", icon: "tv", emoji: "📺", color: "#166534", door: { x: 320, z: 343 }, marker: { x: 320, y: 12, z: 338 }, rect: r(316.7, 334.8, 6.6, 7), district: "Rumuola" },
  { id: "club", name: "Pulse Lounge", short: "Pulse Lounge", category: "nightlife", tier: "A", interior: "club", realness: "fictional", description: "Music, dancing and drinks. Dance-offs every evening.", icon: "disc-3", emoji: "🪩", color: "#4c1d95", door: { x: 297, z: 290 }, marker: { x: 318, y: 12, z: 290 }, rect: r(300, 275, 36, 30), district: "Rumuola" },
  { id: "mechanic", name: "Creekside Auto Works", short: "Mechanic", category: "work", tier: "B", interior: "workshop", realness: "fictional", description: "Apprentice shifts and vehicle servicing.", icon: "wrench", emoji: "🔧", color: "#c2410c", door: { x: 268, z: 364 }, marker: { x: 268, y: 9, z: 380 }, rect: r(253, 369, 30, 22), district: "Garden Avenue East" },
  { id: "estate", name: "Garden Crest Estate (sales office)", short: "Garden Crest", category: "property", tier: "C", realness: "inspired", description: "View and buy villas in a gated estate. Original estate, inspired by secure high-end Port Harcourt estates.", icon: "key-round", emoji: "🔑", color: "#3f6212", door: { x: 371, z: 286 }, marker: { x: 371, y: 6, z: 280 }, rect: r(368, 277, 6, 6), district: "Garden Crest" },
];

export const districts: District[] = [
  { id: "airport", name: "AIRPORT", label: { x: 60, z: 160 }, rect: r(0, 0, 196, 228) },
  { id: "campus", name: "UNIPORT (CHOBA)", label: { x: 262, z: 132 }, rect: r(196, 0, 140, 228) },
  { id: "civic", name: "CIVIC QUARTER", label: { x: 440, z: 8 }, rect: r(356, 0, 164, 76) },
  { id: "aba", name: "ABA ROAD", label: { x: 330, z: 180 }, rect: r(356, 76, 164, 156) },
  { id: "rumuola", name: "RUMUOLA", label: { x: 270, z: 312 }, rect: r(240, 252, 100, 94) },
  { id: "estate", name: "GARDEN CREST ESTATE", label: { x: 440, z: 300 }, rect: r(356, 252, 164, 94) },
  { id: "trans", name: "TRANS-AMADI SIDE", label: { x: 440, z: 400 }, rect: r(240, 360, 280, 50) },
];
