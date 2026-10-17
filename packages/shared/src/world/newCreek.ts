// New Creek Layout: an original, fictional Port Harcourt-inspired district. Layout ideas (not a map):
// a GRA-style walled residential quarter, a busy dual-carriageway commercial corridor, a Mile One-style
// open market by the waterfront, a Trans-Amadi-style logistics yard across a creek, and a stilt-house
// waterfront community. All business names are invented. Units: metres, x east, z south.
import type { Billboard, District, Facing, Lot, Prop, Rect, Road, Scatter, VenueDef, Wall, WorldDef, Zone } from "./types";

const r = (x: number, z: number, w: number, d: number): Rect => ({ x, z, w, d });

// ---------------------------------------------------------------- roads
const roads: Road[] = [
  { id: "ave", name: "Garden Avenue", rect: r(0, 86, 240, 14), axis: "x", sidewalk: 3.5, median: 2, markings: "dual", drains: true },
  { id: "creek-n", name: "Creek Road", rect: r(108, 8, 8, 78), axis: "z", sidewalk: 2.5, markings: "centre", drains: true },
  { id: "creek-s", name: "Creek Road", rect: r(108, 100, 8, 40), axis: "z", sidewalk: 2.5, markings: "centre", drains: true },
  { id: "gra", name: "Ibiapu Close", rect: r(6, 36, 102, 7), axis: "x", sidewalk: 2, markings: "centre" },
  { id: "lane", name: "Opobo Lane", rect: r(56, 43, 6, 43), axis: "z", sidewalk: 1.5, markings: "none" },
  { id: "market", name: "Market Road", rect: r(20, 116, 88, 6), axis: "x", sidewalk: 2, markings: "none" },
  { id: "church", name: "Chapel Street", rect: r(150, 100, 7, 40), axis: "z", sidewalk: 2, markings: "centre" },
  { id: "amadi", name: "Amadi Lane", rect: r(206, 8, 8, 78), axis: "z", sidewalk: 2, markings: "centre", drains: true },
];

// ---------------------------------------------------------------- surfaces (later entries win)
const zones: Zone[] = [
  { kind: "soil", rect: r(196, 103, 44, 27) },
  { kind: "soil", rect: r(0, 0, 240, 6) },
  { kind: "water", rect: r(0, 150, 240, 26) },
  { kind: "water", rect: r(184, 26, 12, 124) },
  { kind: "water", rect: r(196, 130, 44, 20) },
  { kind: "sand", rect: r(0, 136, 22, 14) },
  { kind: "sand", rect: r(196, 126, 44, 4) },
  { kind: "promenade", rect: r(20, 140, 164, 10) },
  { kind: "paved", rect: r(118.5, 103.5, 29.5, 13) }, // bole spot forecourt
  { kind: "paved", rect: r(118.5, 118, 29.5, 20) }, // keke park
  { kind: "paved", rect: r(159, 112, 25, 26) }, // hall plaza
  { kind: "paved", rect: r(20, 124, 70, 16) }, // market floor
  { kind: "paved", rect: r(62, 103.5, 43.5, 10.5) }, // kiosk row
  { kind: "paved", rect: r(118.5, 45, 65, 37.5) }, // commercial backlots
  { kind: "paved", rect: r(122, 20, 26, 17) }, // church forecourt
  { kind: "plank", rect: r(108, 150, 8, 18) }, // jetty
  { kind: "plank", rect: r(100, 166, 24, 6) }, // jetty head
  { kind: "plank", rect: r(184, 141, 12, 3) }, // footbridge over the creek
  { kind: "plank", rect: r(205, 130, 3, 24) }, // stilt walkways
  { kind: "plank", rect: r(205, 141, 31, 3) },
  { kind: "plank", rect: r(227, 130, 3, 11) },
];

// ---------------------------------------------------------------- compounds (walled plots)
const walls: Wall[] = [];
const lots: Lot[] = [];
const props: Prop[] = [];

function compound(rect: Rect, gate: { side: Facing; at: number; width?: number }, wallColor: string, gateColor: string) {
  walls.push({ rect, height: 2.3, color: wallColor, gates: [{ side: gate.side, at: gate.at, width: gate.width ?? 4.5, color: gateColor }] });
  zones.push({ kind: "compound", rect: r(rect.x + 0.5, rect.z + 0.5, rect.w - 1, rect.d - 1) });
}

// GRA-style residential quarter, north of Ibiapu Close (gates face south onto the close).
compound(r(8, 6, 22, 27.5), { side: "S", at: 6 }, "#e9dcc3", "#2f5d50");
lots.push({ id: "gra-1", model: "sub.building-type-b", x: 19, z: 16, facing: "S", palette: 2 });
props.push({ model: "veh.suv", x: 26, z: 27, rot: 180, solid: true, variant: 2 }, { model: "pf.tank", x: 11.5, z: 9.5, block: 1 }, { model: "pf.generator", x: 27.5, z: 9, block: 0.8 });

compound(r(32, 6, 22, 27.5), { side: "S", at: 14 }, "#d9c7a7", "#7a2e2e");
lots.push({ id: "gra-2", model: "sub.building-type-f", x: 42, z: 16, facing: "S", palette: 4 });
props.push({ model: "veh.sedan", x: 36, z: 27.5, rot: 180, solid: true, variant: 1 }, { model: "pf.tank", x: 50.5, z: 9.5, block: 1 });

compound(r(64, 6, 22, 27.5), { side: "S", at: 4 }, "#efe6d2", "#1f3b5c");
lots.push({ id: "gra-3", model: "sub.building-type-d", x: 76, z: 15, facing: "S", palette: 1 });
props.push({ model: "veh.suv-luxury", x: 80, z: 27, rot: 180, solid: true, variant: 0 }, { model: "pf.tank", x: 67.5, z: 9.5, block: 1 });

compound(r(88, 6, 17, 27.5), { side: "S", at: 6 }, "#e3d5bb", "#3b4a2b");
lots.push({ id: "gra-4", model: "sub.building-type-k", x: 97, z: 15, facing: "S", palette: 5 });
props.push({ model: "pf.tank", x: 91.5, z: 26, block: 1 });

// South of the close (gates face north).
compound(r(8, 46, 22, 34), { side: "N", at: 4 }, "#e7d8bd", "#2f5d50");
lots.push({ id: "gra-5", model: "sub.building-type-n", x: 19, z: 62, facing: "N", palette: 3 });
props.push({ model: "veh.van", x: 25.5, z: 51, rot: 0, solid: true, variant: 3 }, { model: "pf.tank", x: 11.5, z: 75, block: 1 });

compound(r(32, 46, 21, 34), { side: "N", at: 12 }, "#dccab0", "#6b2d5c");
lots.push({ id: "gra-6", model: "sub.building-type-t", x: 42.5, z: 61, facing: "N", palette: 0 });
props.push({ model: "veh.hatchback-sports", x: 36, z: 51, rot: 0, solid: true, variant: 4 }, { model: "pf.tank", x: 49.5, z: 75, block: 1 });

// Housing Block (the player's rented self-con lives here).
compound(r(66, 46, 38, 34), { side: "N", at: 16, width: 6 }, "#e4d4b4", "#14532d");
lots.push(
  { id: "housing", model: "com.building-n", x: 85, z: 59, facing: "N", palette: 1, venue: "home", sign: { text: "NEW CREEK HOUSING", bg: "#14532d" } },
  { id: "housing-b", model: "com.building-i", x: 73.5, z: 71.5, facing: "E", palette: 4 },
);
props.push(
  { model: "veh.sedan", x: 97, z: 73, rot: 90, solid: true, variant: 0 },
  { model: "veh.taxi", x: 97, z: 67.5, rot: 90, solid: true, variant: 0 },
  { model: "pf.tank", x: 100.5, z: 50, block: 1 },
  { model: "pf.generator", x: 69.5, z: 50, block: 0.8 },
);

// ---------------------------------------------------------------- Garden Avenue, north side
lots.push(
  { id: "hub", model: "com.building-l", x: 128, z: 76, facing: "S", palette: 6, venue: "hub", sign: { text: "CREEKSIDE CO-WORK HUB", bg: "#0f766e" } },
  { id: "shop-n1", model: "com.building-a", x: 139.5, z: 78, facing: "S", palette: 2, awning: "awning-wide", sign: { text: "TONYE PHONES", bg: "#1d4ed8" } },
  { id: "shop-n2", model: "com.building-b", x: 147, z: 78, facing: "S", palette: 5, awning: "awning", sign: { text: "GARDEN CITY PHARMACY", bg: "#15803d" } },
  { id: "shop-n3", model: "com.building-d", x: 154.5, z: 78.1, facing: "S", palette: 3, awning: "overhang", sign: { text: "EBI'S FABRICS", bg: "#9d174d" } },
  { id: "shop-n4", model: "com.building-h", x: 161.5, z: 77.8, facing: "S", palette: 0, awning: "awning", sign: { text: "SOKARI PRINTS", bg: "#7c2d12" } },
  { id: "mart", model: "com.building-e", x: 173.5, z: 77.8, facing: "S", palette: 1, awning: "overhang-wide", sign: { text: "RIVERSIDE MART", bg: "#b91c1c" } },
  { id: "back-1", model: "com.building-i", x: 140, z: 63, facing: "S", palette: 3 },
  { id: "tower", model: "com.building-skyscraper-a", x: 155, z: 61, facing: "S", palette: 6, sign: { text: "GARDEN TOWER", bg: "#0f172a" } },
  { id: "back-2", model: "com.building-g", x: 168, z: 63, facing: "S", palette: 2 },
  { id: "back-3", model: "com.building-c", x: 177.5, z: 62, facing: "W", palette: 5 },
  { id: "church", model: "pf.church", x: 135, z: 28, facing: "W", palette: 0, sign: { text: "LIVING WATERS ASSEMBLY", bg: "#1e3a8a" } },
  { id: "north-1", model: "com.building-k", x: 162, z: 41, facing: "S", palette: 4 },
  { id: "north-2", model: "sub.building-type-j", x: 160, z: 20, facing: "S", palette: 2 },
  { id: "north-3", model: "sub.building-type-p", x: 175, z: 21, facing: "W", palette: 5 },
);
props.push(
  { model: "veh.sedan", x: 121.5, z: 64, rot: 0, solid: true, variant: 5 },
  { model: "veh.suv", x: 124.5, z: 64, rot: 0, solid: true, variant: 1 },
  { model: "veh.delivery", x: 178, z: 50, rot: 0, solid: true, variant: 0 },
  { model: "st.dumpster", x: 147, z: 55, rot: 0, block: 1.2 },
  { model: "pf.generator", x: 133.5, z: 66, block: 0.8 },
);

// ---------------------------------------------------------------- Garden Avenue, south side
lots.push(
  { id: "buka", model: "com.building-c", x: 123, z: 109, facing: "N", palette: 7, venue: "buka", sign: { text: "MAMA IBIERE'S BOLE SPOT", bg: "#c2410c" } },
  { id: "shop-s1", model: "com.building-f", x: 141.5, z: 108, facing: "N", palette: 2, awning: "awning", sign: { text: "DATA & AIRTIME", bg: "#6d28d9" } },
  { id: "shop-s2", model: "com.building-d", x: 162.5, z: 107.6, facing: "N", palette: 4, awning: "awning", sign: { text: "BOMA BARBING SALON", bg: "#0e7490" } },
  { id: "shop-s3", model: "com.building-a", x: 170, z: 107.8, facing: "N", palette: 0, awning: "awning-wide", sign: { text: "FINIMA FOODS", bg: "#a16207" } },
  { id: "shop-s4", model: "com.building-h", x: 178, z: 108, facing: "N", palette: 3 },
  { id: "hall", model: "pf.hall", x: 172, z: 125, facing: "W", palette: 0, venue: "hall", sign: { text: "COMMUNITY HALL", bg: "#4c1d95" } },
  { id: "shop-w1", model: "com.building-a", x: 90, z: 107.8, facing: "N", palette: 5, awning: "awning", sign: { text: "PRINCE KITCHEN", bg: "#b45309" } },
  { id: "shop-w2", model: "com.building-b", x: 98.5, z: 107.8, facing: "N", palette: 1, awning: "awning-wide", sign: { text: "OKRIKA BAZAAR", bg: "#be123c" } },
  { id: "house-w1", model: "sub.building-type-h", x: 30, z: 108.5, facing: "N", palette: 3 },
  { id: "house-w2", model: "sub.building-type-q", x: 44, z: 108.5, facing: "N", palette: 1 },
);
props.push(
  // Bole spot forecourt: grill, parasols, plastic tables.
  { model: "pf.grill", x: 128, z: 105.2, rot: 0, block: 0.8 },
  { model: "com.detail-parasol-a", x: 132, z: 107, block: 0.4 },
  { model: "com.detail-parasol-b", x: 137, z: 107.5, block: 0.4 },
  { model: "pf.table", x: 132, z: 110.5, block: 0.9 },
  { model: "pf.table", x: 136.5, z: 111, block: 0.9 },
  { model: "pf.bench", x: 128.5, z: 112, rot: 0 },
  // Keke park
  { model: "pf.shelter", x: 133, z: 120.5, rot: 0, block: 0 },
  { model: "pf.keke", x: 122.5, z: 127, rot: 0, solid: true, variant: 0 },
  { model: "pf.keke", x: 125.5, z: 127, rot: 0, solid: true, variant: 1 },
  { model: "pf.keke", x: 128.5, z: 127.2, rot: 0, solid: true, variant: 0 },
  { model: "pf.keke", x: 131.5, z: 127, rot: 0, solid: true, variant: 2 },
  { model: "pf.keke", x: 140, z: 132, rot: 90, solid: true, variant: 0 },
  { model: "pf.keke", x: 140, z: 128.5, rot: 90, solid: true, variant: 1 },
  { model: "pf.stall", x: 145, z: 121.5, rot: 0, block: 0.9, variant: 2 },
  { model: "pf.keke", x: 122.5, z: 133.5, rot: 180, solid: true, variant: 2 },
  { model: "pf.keke", x: 125.5, z: 133.5, rot: 180, solid: true, variant: 0 },
  { model: "pf.keke", x: 128.5, z: 133.7, rot: 180, solid: true, variant: 1 },
  { model: "pf.kiosk", x: 145.5, z: 135.5, rot: 270, solid: true, variant: 4 },
  { model: "pf.table", x: 141, z: 136, block: 0.9, variant: 0 },
  // Kiosk row between Opobo Lane and Creek Road
  ...[66, 69.5, 73, 76.5].map((x, i): Prop => ({ model: "pf.kiosk", x, z: 105, rot: 180, solid: true, variant: i })),
  { model: "pf.stall", x: 80.5, z: 105, rot: 180, block: 0.9, variant: 0 },
  { model: "pf.stall", x: 84, z: 105.3, rot: 180, block: 0.9, variant: 1 },
  { model: "pf.busstop", x: 140, z: 84.3, rot: 0, block: 0 },
  { model: "pf.busstop", x: 72, z: 101.7, rot: 180, block: 0 },
);

// ---------------------------------------------------------------- Creek Market and waterfront
lots.push(
  { id: "shed-1", model: "pf.shed", x: 34, z: 128.5, facing: "N", palette: 0 },
  { id: "shed-2", model: "pf.shed", x: 56, z: 128.5, facing: "N", palette: 1 },
  { id: "shed-3", model: "pf.shed", x: 78, z: 128.5, facing: "N", palette: 2 },
  { id: "shed-4", model: "pf.shed", x: 45, z: 137.5, facing: "N", palette: 1 },
  { id: "shed-5", model: "pf.shed", x: 67, z: 137.5, facing: "N", palette: 0 },
);
props.push(
  { model: "pf.arch", x: 56, z: 123.6, rot: 0, block: 0 },
  ...[27, 31, 37, 41, 49, 53, 59, 63, 71, 75, 81, 85].map((x, i): Prop => ({ model: "pf.stall", x, z: 129.5 + (i % 2) * 1.5, rot: (i % 2) * 180, block: 0, variant: i % 4 })),
  ...[38, 42, 52, 60, 64, 72].map((x, i): Prop => ({ model: "pf.stall", x, z: 138.5, rot: 180, block: 0, variant: (i + 1) % 4 })),
  ...[92, 95.5, 99].map((x, i): Prop => ({ model: "pf.kiosk", x, z: 127, rot: 270, solid: true, variant: i + 1 })),
  { model: "nat.canoe", x: 6, z: 143, rot: 20, scale: 1 },
  { model: "nat.canoe", x: 12, z: 146, rot: -10, scale: 0.9 },
  { model: "nat.canoe", x: 104.5, z: 157, rot: 0 },
  { model: "nat.canoe", x: 119.5, z: 160, rot: 8 },
  { model: "nat.canoe", x: 98, z: 175, rot: 90 },
  { model: "nat.canoe", x: 126, z: 174, rot: 80 },
  ...[30, 46, 62, 78, 94, 128, 144, 160, 176].map((x): Prop => ({ model: "pf.bench", x, z: 147.6, rot: 180 })),
);

// ---------------------------------------------------------------- Amadi industrial side (across the creek)
compound(r(216, 10, 22, 72), { side: "W", at: 34, width: 10 }, "#c9c4b8", "#334155");
lots.push(
  { id: "yard-office", model: "ind.building-k", x: 221, z: 49, facing: "W", palette: 1, venue: "yard", sign: { text: "RIVERLINE LOGISTICS", bg: "#334155" } },
  { id: "yard-shed-1", model: "ind.building-a", x: 232, z: 22, facing: "W", palette: 0 },
  { id: "yard-shed-2", model: "ind.building-r", x: 232, z: 66, facing: "W", palette: 2 },
  { id: "ind-west", model: "ind.building-o", x: 200.5, z: 52, facing: "E", palette: 1 },
  { id: "cold-store", model: "ind.building-s", x: 214, z: 110, facing: "N", palette: 2, sign: { text: "AMADI COLD STORE", bg: "#1e40af" } },
  { id: "stilt-1", model: "pf.stilt", x: 212, z: 135, facing: "W", palette: 0 },
  { id: "stilt-2", model: "pf.stilt", x: 220, z: 135, facing: "S", palette: 1 },
  { id: "stilt-3", model: "pf.stilt", x: 215, z: 148, facing: "N", palette: 2 },
  { id: "stilt-4", model: "pf.stilt", x: 233.5, z: 135, facing: "W", palette: 3 },
  { id: "stilt-5", model: "pf.stilt", x: 199.5, z: 147, facing: "E", palette: 1 },
);
props.push(
  { model: "ind.water-tower", x: 222, z: 17, block: 2.6 },
  { model: "ind.detail-tank", x: 200, z: 70, rot: 90, block: 2 },
  { model: "ind.chimney-medium", x: 200, z: 33, block: 1.5 },
  { model: "veh.truck", x: 223, z: 64, rot: 90, solid: true, variant: 0 },
  { model: "veh.truck-flat", x: 223, z: 72, rot: 90, solid: true, variant: 1 },
  { model: "veh.delivery", x: 233, z: 41, rot: 0, solid: true, variant: 0 },
  ...[30, 33.2, 36.4].flatMap((z, i): Prop[] => [
    { model: `ind.shipping-container-${"abc"[i]}`, x: 221, z, rot: 90, solid: true },
    { model: `ind.shipping-container-${"cab"[i]}`, x: 227.5, z, rot: 90, solid: true },
  ]),
  { model: "st.construction-fence", x: 219, z: 82.5, rot: 90 },
  { model: "pf.kiosk", x: 202, z: 105.5, rot: 180, solid: true, variant: 2 },
  { model: "pf.stall", x: 226, z: 105.5, rot: 180, block: 0.9, variant: 3 },
  { model: "nat.canoe", x: 210, z: 128, rot: 90, scale: 1 },
  { model: "nat.canoe", x: 224, z: 158, rot: 120 },
  { model: "nat.canoe", x: 190, z: 120, rot: 0 },
);
// Second tier of the container stacks.
props.push(
  { model: "ind.shipping-container-b", x: 221, z: 33.2, rot: 90, y: 2.6 },
  { model: "ind.shipping-container-a", x: 227.5, z: 30, rot: 90, y: 2.6 },
);

// ---------------------------------------------------------------- street furniture
for (let x = 10; x < 240; x += 16) {
  if (x > 182 && x < 198) continue; // bridge
  props.push({ model: "st.light-curved-double", x, z: 93, rot: 0 });
}
for (let x = 18; x < 240; x += 16) {
  if ((x > 104 && x < 120) || (x > 52 && x < 66) || (x > 180 && x < 200) || (x > 146 && x < 160) || (x > 202 && x < 218)) continue;
  props.push({ model: "nat.tree_palmTall", x, z: 93, rot: (x * 37) % 360, block: 0.6, scale: 0.85 });
}
for (let z = 14; z < 82; z += 18) props.push({ model: "st.light-square", x: 117.6, z, rot: 270 });
for (let z = 106; z < 140; z += 16) props.push({ model: "st.light-square", x: 117.6, z, rot: 270 });
for (let x = 14; x < 106; x += 22) props.push({ model: "st.electricity-pole-single", x, z: 34.8, rot: 90 });
for (let x = 28; x < 104; x += 24) props.push({ model: "st.electricity-pole-single", x, z: 115, rot: 90 });
for (let z = 14; z < 82; z += 22) props.push({ model: "st.electricity-pole-single", x: 215.2, z, rot: 0 });
for (let x = 26; x < 184; x += 16) if (x < 104 || x > 120) props.push({ model: "st.light-curved", x, z: 148.6, rot: 180, block: 0.4 });
// Quayside railing along the promenade (open at the jetty), planters and a welcome sign.
for (let x = 21; x < 183; x += 2) if (x < 107 || x > 117) props.push({ model: "pf.railing", x, z: 149.75, rot: 0 });
for (const x of [34, 50, 66, 82, 98, 126, 142, 158, 174]) props.push({ model: "pf.planter", x, z: 143.5, rot: x * 13, block: 0.8, variant: x % 5 });
props.push(
  { model: "st.traffic-light", x: 106, z: 84, rot: 0 },
  { model: "st.traffic-light", x: 118, z: 102, rot: 180 },
  { model: "st.road-sign-street", x: 105.8, z: 45.5, rot: 0 },
  { model: "st.road-sign-warning", x: 61.9, z: 83.2, rot: 0 },
  { model: "st.construction-cone", x: 44, z: 99, rot: 0 },
  { model: "st.construction-cone", x: 46, z: 99.3, rot: 0 },
  { model: "st.construction-barrier", x: 48.5, z: 99, rot: 90 },
  { model: "st.dumpster", x: 103.5, z: 112, rot: 0, block: 1.2 },
);
// Parked cars along the avenue's outer lanes and on Creek Road.
props.push(
  { model: "veh.taxi", x: 76, z: 98.4, rot: 90, solid: true, variant: 0 },
  { model: "veh.sedan", x: 150, z: 87.6, rot: 270, solid: true, variant: 2 },
  { model: "veh.van", x: 166, z: 98.4, rot: 90, solid: true, variant: 1 },
  { model: "veh.suv", x: 113.6, z: 60, rot: 180, solid: true, variant: 3 },
  { model: "veh.sedan", x: 113.6, z: 122, rot: 180, solid: true, variant: 4 },
  { model: "pf.keke", x: 98, z: 88.8, rot: 270, solid: true, variant: 1 },
  { model: "pf.keke", x: 30, z: 97.6, rot: 90, solid: true, variant: 2 },
  { model: "pf.keke", x: 202, z: 97.6, rot: 90, solid: true, variant: 0 },
);

// ---------------------------------------------------------------- billboards (original, fictional ads)
const billboards: Billboard[] = [
  { x: 186, z: 80.5, rot: 0, ad: 0, w: 9 },
  { x: 60, z: 107, rot: 180, ad: 1, w: 8 },
  { x: 199, z: 41, rot: 90, ad: 2, w: 9 },
  { x: 150, z: 52, rot: 0, ad: 3, w: 7 },
  { x: 14, z: 114, rot: 180, ad: 4, w: 8 },
  { x: 126, z: 141.6, rot: 0, ad: 5, w: 8, height: 3.2 },
];

// ---------------------------------------------------------------- vegetation
const TREES = ["pf.tree-broad", "pf.tree-broad", "pf.tree-flame", "nat.tree_detailed"] as const;
const PALMS = ["nat.tree_palmTall", "nat.tree_palmDetailedTall", "nat.tree_palmBend", "nat.tree_palmShort"] as const;
const BUSH = ["nat.plant_bush", "nat.plant_bushLarge", "nat.plant_bushDetailed", "pf.croton", "pf.croton", "nat.plant_flatTall"] as const;
const TUFT = ["nat.grass", "nat.grass_large", "nat.grass_leafs", "nat.grass_leafsLarge", "nat.flower_redA", "nat.flower_yellowA", "nat.flower_purpleA"] as const;

const scatter: Scatter[] = [
  { models: [...TREES, ...PALMS], rect: r(0, 0, 240, 5.5), count: 10, seed: 1, spacing: 4.5, trunk: true, scale: [0.8, 1.15] },
  { models: [...TREES, ...PALMS], rect: r(0, 5, 6, 130), count: 14, seed: 2, spacing: 4.5, trunk: true, scale: [0.8, 1.15] },
  { models: [...PALMS, "nat.crops_bambooStageB"], rect: r(0, 120, 22, 18), count: 12, seed: 3, spacing: 4, trunk: true },
  { models: [...TREES, "nat.tree_palmTall", "pf.plantain", "pf.plantain"], rect: r(8, 6, 96, 27.5), count: 14, seed: 4, spacing: 5, trunk: true, scale: [0.75, 1] },
  { models: [...TREES, "nat.tree_palmBend", "pf.plantain"], rect: r(8, 46, 45, 34), count: 11, seed: 5, spacing: 5, trunk: true, scale: [0.75, 1] },
  { models: ["nat.tree_palmDetailedTall", "nat.tree_palmTall", "nat.crops_bambooStageB"], rect: r(178, 28, 6, 52), count: 8, seed: 6, spacing: 5, trunk: true },
  { models: ["nat.tree_palmDetailedTall", "nat.tree_fat", "nat.tree_palmBend"], rect: r(196, 10, 9, 72), count: 10, seed: 7, spacing: 5, trunk: true },
  { models: [...TREES, ...PALMS], rect: r(118.5, 0, 65, 45), count: 7, seed: 8, spacing: 6, trunk: true, scale: [0.8, 1.1] },
  { models: [...PALMS, "nat.tree_fat"], rect: r(196, 103, 44, 25), count: 10, seed: 9, spacing: 5, trunk: true },
  { models: [...PALMS, ...TREES, "pf.plantain", "pf.plantain"], rect: r(0, 100, 62, 16), count: 12, seed: 10, spacing: 5, trunk: true },
  { models: BUSH, rect: r(0, 0, 240, 150), count: 120, seed: 11, spacing: 2.5 },
  { models: TUFT, rect: r(0, 0, 240, 150), count: 480, seed: 12, spacing: 1.2 },
  { models: ["nat.rock_smallA", "nat.log_stack", "nat.pot_large"], rect: r(0, 100, 240, 50), count: 18, seed: 13, spacing: 4 },
  { models: ["nat.lily_large"], rect: r(184, 30, 12, 110), count: 22, seed: 14, spacing: 3 },
];

// ---------------------------------------------------------------- venues
const venues: VenueDef[] = [
  { id: "yard", name: "Riverline Logistics Yard", short: "Logistics Yard", category: "work", tier: "B", interior: "yard_office", realness: "fictional", description: "Shifts loading and checking containers. Promotions with experience.", icon: "warehouse", emoji: "🏗️", color: "#475569", door: { x: 215, z: 49 }, marker: { x: 221, y: 9, z: 49 }, rect: r(217.5, 44, 7, 10), district: "Amadi Industrial" },
  { id: "hub", name: "Creekside Co-Work Hub", short: "Co-Work Hub", category: "work", tier: "A", interior: "cowork", realness: "fictional", description: "Desks, Wi-Fi and freelance gigs. Buy data, take gigs, level up.", icon: "laptop", emoji: "💻", color: "#0f766e", door: { x: 128, z: 83 }, marker: { x: 128, y: 19.5, z: 76 }, rect: r(122.8, 70.7, 10.4, 10.6), district: "Garden Avenue" },
  { id: "home", name: "Housing Block (your room)", short: "Housing Block", category: "home", tier: "A", interior: "home", realness: "fictional", description: "Your rented self-con. Rest, decorate, change outfit, pay rent.", icon: "home", emoji: "🏠", color: "#a16207", door: { x: 85, z: 44 }, marker: { x: 85, y: 21, z: 59 }, rect: r(76.3, 52.1, 17.4, 13.8), district: "New Creek GRA" },
  { id: "buka", name: "Mama Ibiere's Bole Spot", short: "Bole Spot", category: "food", tier: "B", interior: "buka", realness: "fictional", description: "Roasted plantain, fish and pepper sauce. Also where your bole stand sells.", icon: "flame", emoji: "🍠", color: "#c2410c", door: { x: 123, z: 102 }, marker: { x: 123, y: 9.5, z: 109 }, rect: r(119.7, 104.9, 6.6, 8.2), district: "Garden Avenue" },
  { id: "hall", name: "Community Hall", short: "Community Hall", category: "civic", tier: "B", interior: "hall", realness: "fictional", description: "The residents' council: stand, vote, and see the current policy.", icon: "landmark", emoji: "🏛️", color: "#6d28d9", door: { x: 163, z: 125 }, marker: { x: 172, y: 11, z: 125 }, rect: r(166, 116, 12, 18), district: "Chapel Street" },
  { id: "market", name: "Creek Market", short: "Creek Market", category: "shopping", tier: "C", realness: "fictional", description: "Open-air sheds by the water: plantain, fish and pepper for your stand.", icon: "shopping-basket", emoji: "🧺", color: "#15803d", door: { x: 56, z: 123 }, marker: { x: 56, y: 7, z: 129 }, rect: r(24, 124.5, 64, 17), district: "Waterfront" },
  { id: "keke", name: "New Creek Keke Park", short: "Keke Park", category: "transport", tier: "C", realness: "fictional", description: "Kekes, taxis and buses to anywhere in the city.", icon: "bike", emoji: "🛺", color: "#ca8a04", door: { x: 133, z: 124 }, marker: { x: 133, y: 5, z: 127 }, rect: r(118.5, 118, 29.5, 20), district: "Garden Avenue" },
  { id: "church", name: "Living Waters Assembly", short: "Church", category: "faith", tier: "A", interior: "church", realness: "fictional", description: "A neighbourhood church. Services are optional and open to everyone.", icon: "church", emoji: "⛪", color: "#1e3a8a", door: { x: 122, z: 28 }, marker: { x: 135, y: 18, z: 28 }, rect: r(124, 21.5, 22, 13), district: "Garden Avenue" },
];

const districts: District[] = [
  { id: "gra", name: "NEW CREEK GRA", label: { x: 56, z: 40 }, rect: r(0, 0, 106, 82) },
  { id: "ave", name: "GARDEN AVENUE", label: { x: 30, z: 93 }, rect: r(106, 0, 78, 103) },
  { id: "market", name: "CREEK MARKET", label: { x: 36, z: 119 }, rect: r(0, 103, 106, 47) },
  { id: "amadi", name: "AMADI INDUSTRIAL", label: { x: 210, z: 4 }, rect: r(196, 0, 44, 103) },
  { id: "water", name: "NEW CREEK WATERFRONT", label: { x: 150, z: 160 }, rect: r(0, 140, 240, 36) },
];

/** The original New Creek district, in its own local coordinates (see world/index.ts for placement). */
export const NEW_CREEK: WorldDef = {
  name: "New Creek Layout",
  width: 240,
  depth: 176,
  spawn: { x: 112, z: 145 },
  zones,
  roads,
  lots,
  walls,
  props,
  billboards,
  scatter,
  venues,
  districts,
};
