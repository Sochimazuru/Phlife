// The southern belt across the creek: Port Harcourt's older core and its landmarks, on the same compressed
// map (world coordinates, metres, x east, z south). Relative positions follow the real city where we could
// verify them (docs/PORT_HARCOURT_LOCATION_RESEARCH.md): Rivers State University (Nkpolu-Oroworukwo, Mile 3)
// north of Mile One market in Diobu, Abonnema Wharf on Diobu's western waterfront, Isaac Boro Park in Old
// GRA opposite Mile One, Government House and the Golf Club (Forces Avenue) in Old GRA, Port Harcourt Mall
// on Azikiwe Road, Corpus Christi Cathedral on Kaduna Street (D-Line), Yakubu Gowon Stadium (formerly
// Liberation Stadium) in Elekahia to the east, and — far more compressed — the refinery (Alesa-Eleme, ~25 km
// east), Onne Port (~19 km south-east) and Okrika jetty on the south-eastern waterfront. Buildings, layouts and
// activities are original; nothing here claims to be a survey-accurate placement.
import type { Billboard, District, Lot, Prop, Rect, Road, Scatter, VenueDef, Wall, Zone } from "./types";

const r = (x: number, z: number, w: number, d: number): Rect => ({ x, z, w, d });

export const SOUTH_DEPTH = 760;

export const roads: Road[] = [
  // Bridges across the creek carry the north–south roads into the old city.
  { id: "creek-bridge", name: "Creek Road", rect: r(108, 400, 8, 46), axis: "z", sidewalk: 2.5, markings: "centre", drains: false },
  { id: "aba-south", name: "Aba Road", rect: r(340, 406, 16, 354), axis: "z", sidewalk: 3, median: 2, markings: "dual", drains: true },
  { id: "odili-south", name: "Peter Odili Road", rect: r(606, 406, 14, 354), axis: "z", sidewalk: 3, median: 2, markings: "dual", drains: true },
  { id: "waterfront", name: "Waterfront Road", rect: r(0, 446, 760, 10), axis: "x", sidewalk: 2.5, markings: "centre", drains: true },
  { id: "ikwerre", name: "Ikwerre Road", rect: r(150, 456, 12, 304), axis: "z", sidewalk: 3, markings: "centre", drains: true },
  { id: "forces", name: "Forces Avenue", rect: r(162, 556, 444, 8), axis: "x", sidewalk: 2.5, markings: "centre", drains: true },
  { id: "azikiwe", name: "Azikiwe Road", rect: r(162, 610, 598, 10), axis: "x", sidewalk: 3, markings: "centre", drains: true },
  { id: "kaduna", name: "Kaduna Street", rect: r(445, 620, 7, 116), axis: "z", sidewalk: 2, markings: "none" },
  { id: "jetty-road", name: "Okrika Jetty Road", rect: r(520, 620, 7, 104), axis: "z", sidewalk: 2, markings: "none" },
];

export const zones: Zone[] = [
  // Waterfronts: Abonnema creek (west) and the river edge (south-east) for the jetty and the port.
  { kind: "water", rect: r(0, 700, 38, 60) },
  { kind: "sand", rect: r(38, 700, 3, 60) },
  { kind: "water", rect: r(470, 742, 290, 18) },
  { kind: "sand", rect: r(470, 738, 290, 4) },
  { kind: "sand", rect: r(0, 440, 760, 3) },
  // RSU campus grounds and plazas.
  { kind: "compound", rect: r(6, 468, 138, 136) },
  { kind: "paved", rect: r(60, 520, 40, 22) },
  { kind: "grass", rect: r(16, 548, 50, 46) },
  // Mile One market yard.
  { kind: "paved", rect: r(6, 616, 140, 78) },
  // Abonnema wharf yard and its timber jetty over the creek.
  { kind: "paved", rect: r(41, 704, 105, 36) },
  { kind: "plank", rect: r(18, 714, 23, 10) },
  // Old GRA: Government House grounds, golf course, Obi Wali Centre forecourt.
  { kind: "compound", rect: r(176, 466, 150, 84) },
  { kind: "grass", rect: r(362, 466, 108, 84) },
  { kind: "paved", rect: r(264, 626, 76, 14) },
  // Isaac Boro Park: lawns with a cross of paths.
  { kind: "grass", rect: r(168, 626, 92, 80) },
  { kind: "promenade", rect: r(168, 662, 92, 6) },
  { kind: "promenade", rect: r(211, 626, 6, 80) },
  // Waterlines motor park.
  { kind: "paved", rect: r(362, 570, 80, 36) },
  // Port Harcourt Mall forecourt; cathedral close.
  { kind: "paved", rect: r(362, 662, 78, 10) },
  { kind: "paved", rect: r(455, 630, 46, 50) },
  // Stadium plaza.
  { kind: "paved", rect: r(480, 466, 122, 88) },
  // Refinery and port (fenced industrial ground).
  { kind: "soil", rect: r(626, 462, 134, 142) },
  { kind: "paved", rect: r(626, 626, 134, 112) },
  // Okrika jetty landing and pier.
  { kind: "paved", rect: r(510, 724, 80, 14) },
  { kind: "plank", rect: r(540, 738, 12, 20) },
];

export const lots: Lot[] = [
  // Rivers State University (RSU)
  { id: "rsu-senate", model: "pf.senate", x: 40, z: 500, facing: "E", sign: { text: "RIVERS STATE UNIVERSITY", bg: "#1e3a8a" } },
  { id: "rsu-lecture", model: "pf.lecture", x: 118, z: 536, facing: "E", venue: "rsu", sign: { text: "RSU LECTURE THEATRE", bg: "#1e3a8a" } },
  { id: "rsu-library", model: "com.building-n", x: 106, z: 582, facing: "N", palette: 6, sign: { text: "RSU LIBRARY", bg: "#1e3a8a" } },
  { id: "rsu-hostel", model: "com.building-j", x: 40, z: 576, facing: "E", palette: 3 },
  // Mile One market (Diobu)
  { id: "mile1-shed-1", model: "pf.shed", x: 30, z: 630, facing: "N", palette: 1 },
  { id: "mile1-shed-2", model: "pf.shed", x: 56, z: 630, facing: "N", palette: 2 },
  { id: "mile1-shed-3", model: "pf.shed", x: 82, z: 630, facing: "N", palette: 0 },
  { id: "mile1-shed-4", model: "pf.shed", x: 30, z: 652, facing: "N", palette: 2 },
  { id: "mile1-shed-5", model: "pf.shed", x: 56, z: 652, facing: "N", palette: 0 },
  { id: "mile1-shed-6", model: "pf.shed", x: 82, z: 652, facing: "N", palette: 1 },
  { id: "mile1-shop-1", model: "com.building-b", x: 122, z: 640, facing: "E", palette: 4, awning: "awning-wide", sign: { text: "MILE ONE PROVISIONS", bg: "#b45309" } },
  { id: "mile1-shop-2", model: "com.building-a", x: 122, z: 672, facing: "E", palette: 2, awning: "awning", sign: { text: "DIOBU FABRICS", bg: "#9d174d" } },
  // Abonnema Wharf
  { id: "wharf-shed", model: "ind.building-a", x: 96, z: 726, facing: "N", palette: 2, sign: { text: "ABONNEMA WHARF", bg: "#0f766e" } },
  // Old GRA
  { id: "govhouse", model: "pf.govhouse", x: 236, z: 500, facing: "S", venue: "govhouse" },
  { id: "golf-club", model: "pf.clubhouse", x: 384, z: 538, facing: "S", palette: 0, venue: "golfclub", sign: { text: "PH GOLF CLUB", bg: "#14532d" } },
  { id: "obiwali", model: "pf.conference", x: 302, z: 680, facing: "N", venue: "obiwali" },
  // Township & D-Line
  { id: "phmall", model: "pf.mall", x: 400, z: 642, facing: "N", venue: "phmall", sign: { text: "PORT HARCOURT MALL", bg: "#7c2d12" } },
  { id: "corpus", model: "pf.cathedral", x: 478, z: 655, facing: "W", venue: "corpus" },
  { id: "dline-1", model: "com.building-c", x: 400, z: 700, facing: "N", palette: 3 },
  { id: "dline-2", model: "com.building-h", x: 420, z: 720, facing: "N", palette: 5 },
  { id: "dline-3", model: "sub.building-type-d", x: 480, z: 712, facing: "W", palette: 1 },
  // Elekahia: Yakubu Gowon Stadium (formerly Liberation Stadium)
  { id: "stadium", model: "pf.stadium", x: 541, z: 506, facing: "S", venue: "stadium" },
  // Waterlines motor park (Aba Road)
  { id: "waterlines-office", model: "pf.kiosk", x: 368, z: 578, facing: "W", palette: 1, venue: "waterlines", sign: { text: "WATERLINES PARK", bg: "#ca8a04" } },
  // Refinery viewpoint (Eleme side) and Onne port gateway
  { id: "refinery-gate", model: "pf.gatehouse", x: 630, z: 530, facing: "W", venue: "refinery", sign: { text: "REFINERY · NO ENTRY", bg: "#7f1d1d" } },
  { id: "onne-gate", model: "pf.gatehouse", x: 630, z: 680, facing: "W", venue: "onne", sign: { text: "ONNE PORT ROAD", bg: "#1e3a8a" } },
  { id: "okrika-shelter", model: "pf.shelter", x: 560, z: 730, facing: "N", palette: 0, venue: "okrika" },
];

export const walls: Wall[] = [
  { rect: r(6, 468, 138, 136), height: 2.0, color: "#d9cfb8", gates: [{ side: "E", at: 62, width: 12, color: "#1e3a8a" }] },
  { rect: r(176, 466, 150, 84), height: 3.0, color: "#e8e4dc", gates: [{ side: "S", at: 55, width: 10, color: "#14532d" }] },
  { rect: r(626, 462, 134, 142), height: 2.6, color: "#9ca3af", gates: [{ side: "W", at: 62, width: 8, color: "#7f1d1d" }] },
  { rect: r(626, 626, 134, 112), height: 2.6, color: "#9ca3af", gates: [{ side: "W", at: 48, width: 10, color: "#1e3a8a" }] },
];

const row = (n: number, f: (i: number) => Prop): Prop[] => Array.from({ length: n }, (_, i) => f(i));

export const props: Prop[] = [
  // RSU
  { model: "pf.campusgate", x: 146, z: 536, rot: 90 },
  { model: "pf.pitch", x: 72, z: 476 + 0, rot: 0, scale: 0.5 },
  ...row(4, (i) => ({ model: "pf.bench", x: 24 + i * 10, z: 596, rot: 0 })),
  { model: "pf.flagpole", x: 140, z: 522, rot: 0, block: 0.4 },
  // Mile One: stalls along the road edge
  ...row(6, (i) => ({ model: "pf.stall", x: 22 + i * 18, z: 682, rot: 180, block: 0.9, variant: i % 4 })),
  ...row(3, (i) => ({ model: "pf.kiosk", x: 30 + i * 30, z: 606, rot: 0, solid: true, variant: i })),
  // Abonnema Wharf: boats and fish stalls
  { model: "pf.boat", x: 12, z: 712, rot: 90 },
  { model: "pf.boat", x: 14, z: 734, rot: 80 },
  ...row(3, (i) => ({ model: "pf.stall", x: 60 + i * 12, z: 708, rot: 0, block: 0.9, variant: (i + 2) % 4 })),
  ...row(2, (i) => ({ model: `ind.shipping-container-${"ab"[i]}`, x: 130, z: 708 + i * 3.2, rot: 0, solid: true })),
  // Isaac Boro Park: memorial obelisk, benches, trees
  { model: "pf.obelisk", x: 214, z: 665, rot: 0, block: 2 },
  ...row(6, (i) => ({ model: "pf.bench", x: 176 + i * 14, z: 658, rot: 180 })),
  { model: "pf.fountain", x: 190, z: 690, rot: 0, block: 4 },
  // Golf course greens
  { model: "pf.golfgreen", x: 400, z: 482, rot: 0, variant: 0 },
  { model: "pf.golfgreen", x: 440, z: 500, rot: 30, variant: 1 },
  { model: "pf.golfgreen", x: 452, z: 532, rot: 60, variant: 2 },
  // Government House: flags at the gate
  { model: "pf.flagpole", x: 225, z: 552, rot: 0, block: 0.4 },
  { model: "pf.flagpole", x: 247, z: 552, rot: 0, block: 0.4 },
  { model: "pf.gatebarrier", x: 236, z: 551.5, rot: 0 },
  // Waterlines: buses waiting in bays
  ...row(4, (i) => ({ model: "pf.danfo", x: 388 + i * 12, z: 586, rot: 90, solid: true, variant: i })),
  { model: "pf.shelter", x: 410, z: 600, rot: 0 },
  // Refinery: storage tanks and a flare stack (behind the fence)
  ...row(3, (i) => ({ model: "pf.refinerytank", x: 660 + i * 26, z: 490, rot: 0, solid: true })),
  ...row(3, (i) => ({ model: "pf.refinerytank", x: 660 + i * 26, z: 520, rot: 0, solid: true })),
  { model: "pf.flare", x: 742, z: 576, rot: 0, block: 2 },
  { model: "pf.hangar", x: 700, z: 570, rot: 0, solid: true, scale: 0.6 },
  // Onne port gateway: cranes over the quay and stacked containers
  { model: "pf.crane", x: 680, z: 726, rot: 0, solid: true },
  { model: "pf.crane", x: 730, z: 726, rot: 0, solid: true },
  ...row(5, (i) => ({ model: `ind.shipping-container-${"abc"[i % 3]}`, x: 660 + i * 3.2, z: 660, rot: 0, solid: true })),
  ...row(5, (i) => ({ model: `ind.shipping-container-${"bca"[i % 3]}`, x: 660 + i * 3.2, z: 660, rot: 0, solid: true, y: 2.6 })),
  ...row(5, (i) => ({ model: `ind.shipping-container-${"cab"[i % 3]}`, x: 700 + i * 3.2, z: 672, rot: 0, solid: true })),
  // Okrika jetty: boats at the pier
  { model: "pf.boat", x: 556, z: 752, rot: 0 },
  { model: "pf.boat", x: 534, z: 750, rot: 10 },
];

export const billboards: Billboard[] = [
  { x: 166, z: 452, rot: 0, ad: 0 },
  { x: 470, z: 606, rot: 0, ad: 3, w: 10 },
];

export const scatter: Scatter[] = [
  { models: ["pf.tree-broad", "nat.tree_palmDetailedTall", "pf.tree-flame"], rect: r(10, 470, 130, 40), count: 10, seed: 801, spacing: 8, trunk: true },
  { models: ["nat.tree_palmDetailedTall", "pf.tree-flame"], rect: r(170, 628, 88, 76), count: 14, seed: 802, spacing: 8, trunk: true },
  { models: ["nat.tree_palmDetailedTall", "pf.tree-broad"], rect: r(364, 468, 104, 80), count: 9, seed: 803, spacing: 12, trunk: true },
  { models: ["nat.tree_palmDetailedTall"], rect: r(180, 470, 140, 20), count: 6, seed: 804, spacing: 10, trunk: true },
  { models: ["pf.tree-broad", "nat.tree_palmDetailedTall"], rect: r(530, 628, 70, 90), count: 8, seed: 805, spacing: 10, trunk: true },
];

export const venues: VenueDef[] = [
  { id: "rsu", name: "Rivers State University (RSU)", short: "RSU", category: "education", tier: "A", interior: "lecture_rsu", realness: "real", description: "Named after Rivers State University in Nkpolu-Oroworukwo, Port Harcourt (formerly Rivers State University of Science and Technology). In-game: lectures, library study and a tutoring job. Campus layout is original; not affiliated with the university.", icon: "graduation-cap", emoji: "🎓", color: "#1e3a8a", door: { x: 148, z: 536 }, marker: { x: 118, y: 13, z: 536 }, rect: r(106, 518, 24, 36), district: "RSU / Nkpolu" },
  { id: "mileone", name: "Mile One Market (in-game)", short: "Mile One", category: "shopping", tier: "C", realness: "inspired", description: "Inspired by Mile One (Rumuwoji) market on Ikwerre Road, Diobu. Buy food and provisions at the stalls. Stalls, goods and prices are fictional.", icon: "shopping-basket", emoji: "🧺", color: "#b45309", door: { x: 148, z: 654 }, marker: { x: 60, y: 7, z: 642 }, rect: r(18, 624, 120, 36), district: "Mile One / Diobu" },
  { id: "abonnema", name: "Abonnema Wharf (in-game)", short: "Abonnema Wharf", category: "transport", tier: "C", realness: "inspired", description: "Inspired by Abonnema Wharf on Diobu's waterfront. Watch the boats and buy fresh fish. Passenger boat rides aren't built yet.", icon: "anchor", emoji: "⚓", color: "#0f766e", door: { x: 148, z: 720 }, marker: { x: 96, y: 9, z: 726 }, rect: r(82, 716, 28, 20), district: "Abonnema Wharf" },
  { id: "isaacboro", name: "Isaac Boro Park (in-game)", short: "Isaac Boro Park", category: "leisure", tier: "C", realness: "inspired", description: "Named after Isaac Boro Park in Old GRA, opposite Mile One. Relax, jog the paths or sit by the memorial. Layout is original.", icon: "trees", emoji: "🌳", color: "#15803d", door: { x: 214, z: 624 }, marker: { x: 214, y: 10, z: 660 }, rect: r(168, 626, 92, 80), district: "Old GRA" },
  { id: "govhouse", name: "Government House, Rivers State (exterior)", short: "Government House", category: "civic", tier: "C", realness: "real", description: "Named after the Rivers State Government House in Port Harcourt. Seen from the gate only: the in-game building is an original design and there is no access inside.", icon: "landmark", emoji: "🏛️", color: "#14532d", door: { x: 236, z: 553 }, marker: { x: 236, y: 16, z: 500 }, rect: r(214, 487, 44, 26), district: "Old GRA" },
  { id: "golfclub", name: "Port Harcourt Golf Club (in-game)", short: "Golf Club", category: "leisure", tier: "C", realness: "inspired", description: "Inspired by the Port Harcourt Golf Club on Forces Avenue, Old GRA. Play a few holes on the in-game course. Fees and course are fictional; no affiliation.", icon: "flag", emoji: "⛳", color: "#166534", door: { x: 384, z: 553 }, marker: { x: 384, y: 8, z: 536 }, rect: r(374, 531, 20, 14), district: "Old GRA" },
  { id: "obiwali", name: "Obi Wali International Conference Centre (exterior)", short: "Obi Wali Centre", category: "civic", tier: "C", realness: "real", description: "Named after the state-owned conference centre in Port Harcourt (opened 2014). In-game: see the building and attend free civic talks at the entrance. Placement on this map is approximate; the building is an original design.", icon: "presentation", emoji: "🏢", color: "#4338ca", door: { x: 302, z: 622 }, marker: { x: 302, y: 18, z: 680 }, rect: r(279, 663, 46, 34), district: "Township" },
  { id: "phmall", name: "Port Harcourt Mall (in-game)", short: "PH Mall", category: "shopping", tier: "A", interior: "mall", realness: "real", description: "Named after Port Harcourt Mall on Azikiwe Road. In-game: shop for clothes, furniture and creator gear. Shops and prices are fictional; no affiliation.", icon: "shopping-bag", emoji: "🛍️", color: "#7c2d12", door: { x: 400, z: 622 }, marker: { x: 400, y: 16, z: 642 }, rect: r(362, 626, 76, 32), district: "Township" },
  { id: "corpus", name: "Corpus Christi Cathedral (in-game)", short: "Corpus Christi", category: "faith", tier: "A", interior: "cathedral", realness: "real", description: "Named after Corpus Christi Cathedral on Kaduna Street, D-Line, seat of the Catholic Bishop of Port Harcourt. In-game services are optional and open to everyone; the building is an original design.", icon: "church", emoji: "⛪", color: "#1e3a8a", door: { x: 454, z: 655 }, marker: { x: 478, y: 28, z: 655 }, rect: r(458, 644, 40, 22), district: "D-Line" },
  { id: "stadium", name: "Yakubu Gowon Stadium (formerly Liberation Stadium)", short: "Gowon Stadium", category: "leisure", tier: "C", realness: "real", description: "Named after Yakubu Gowon Stadium in Elekahia, called Liberation Stadium until 2015. Buy a ticket and watch a match from the stands (in-game fixtures are fictional).", icon: "trophy", emoji: "🏟️", color: "#b91c1c", door: { x: 541, z: 552 }, marker: { x: 541, y: 22, z: 506 }, rect: r(486, 466, 110, 80), district: "Elekahia" },
  { id: "waterlines", name: "Waterlines Motor Park (in-game)", short: "Waterlines", category: "transport", tier: "C", realness: "inspired", description: "Named after the Waterlines junction on Aba Road, known for its interstate bus park. In-game: rides leave from here. Placement is compressed.", icon: "bus", emoji: "🚌", color: "#ca8a04", door: { x: 359, z: 578 }, marker: { x: 368, y: 5, z: 578 }, rect: r(362, 570, 80, 36), district: "Aba Road South" },
  { id: "refinery", name: "Port Harcourt Refinery (viewpoint)", short: "Refinery", category: "work", tier: "C", realness: "real", description: "Represents the Port Harcourt Refining Company's complex at Alesa-Eleme, about 25 km east of the city in reality and brought much closer on this map. A restricted industrial site: viewpoint and safety briefing at the gate only, no entry.", icon: "factory", emoji: "🏭", color: "#7f1d1d", door: { x: 622, z: 530 }, marker: { x: 690, y: 18, z: 505 }, rect: r(626, 462, 134, 142), district: "Eleme Side" },
  { id: "onne", name: "Onne Port (gateway)", short: "Onne Port", category: "work", tier: "C", realness: "real", description: "Represents Onne Port (Federal Ocean Terminal and Federal Lighter Terminal) on the Bonny River in Eleme, about 19 km from the city in reality. A compressed port gateway: watch the cranes; port jobs aren't built yet.", icon: "ship", emoji: "🚢", color: "#1e3a8a", door: { x: 622, z: 680 }, marker: { x: 705, y: 26, z: 726 }, rect: r(626, 626, 134, 112), district: "Onne Road" },
  { id: "okrika", name: "Okrika Jetty (in-game)", short: "Okrika Jetty", category: "transport", tier: "C", realness: "inspired", description: "Inspired by the jetties serving Okrika across the river. Passenger boats to Okrika aren't built yet; the pier is open to walk.", icon: "anchor", emoji: "🛥️", color: "#0e7490", door: { x: 546, z: 728 }, marker: { x: 560, y: 6, z: 730 }, rect: r(550, 726, 20, 8), district: "Okrika Waterfront" },
];

export const districts: District[] = [
  { id: "rsu", name: "RSU / NKPOLU", label: { x: 30, z: 612 }, rect: r(0, 456, 150, 156) },
  { id: "mileone", name: "MILE ONE / DIOBU", label: { x: 20, z: 698 }, rect: r(0, 612, 150, 88) },
  { id: "abonnema", name: "ABONNEMA WHARF", label: { x: 60, z: 745 }, rect: r(0, 700, 150, 60) },
  { id: "oldgra", name: "OLD GRA", label: { x: 260, z: 460 }, rect: r(162, 456, 308, 154) },
  { id: "elekahia", name: "ELEKAHIA", label: { x: 500, z: 460 }, rect: r(470, 456, 136, 154) },
  { id: "township", name: "TOWNSHIP", label: { x: 280, z: 720 }, rect: r(162, 620, 280, 140) },
  { id: "dline", name: "D-LINE", label: { x: 455, z: 625 }, rect: r(442, 620, 164, 118) },
  { id: "okrika", name: "OKRIKA WATERFRONT", label: { x: 480, z: 735 }, rect: r(470, 720, 136, 40) },
  { id: "eleme", name: "ELEME SIDE", label: { x: 640, z: 458 }, rect: r(620, 456, 140, 154) },
  { id: "onne", name: "ONNE ROAD", label: { x: 640, z: 622 }, rect: r(620, 620, 140, 140) },
  { id: "abasouth", name: "ABA ROAD SOUTH", label: { x: 362, z: 610 }, rect: r(340, 564, 102, 46) },
];
