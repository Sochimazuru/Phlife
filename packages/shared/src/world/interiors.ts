// Interior spaces. Every enterable venue (and every home) uses one of these templates. An interior has
// its own local coordinates (metres; x east, z south; origin at the north-west wall corner), its own
// collision grid, a door in the south wall, furniture and activity spots. The server validates movement
// inside interiors with the same rules as outdoors.

export interface InteriorItem {
  model: string; // "fur.*" (Kenney Furniture Kit), "pf.*" (procedural) or any kit model
  x: number;
  z: number;
  rot?: number;
  /** Blocks movement (default true). Rugs, dance floors and floor markings set false. */
  block?: boolean;
  y?: number;
}

export interface InteriorSpot {
  id: string;
  label: string;
  x: number;
  z: number;
  /** Activity id (see activities.ts) or a special action handled by the client. */
  action: string;
}

export type FloorKind = "wood" | "tile" | "carpet" | "concrete" | "marble" | "terrazzo";

export interface InteriorDef {
  id: string;
  name: string;
  w: number;
  d: number;
  doorX: number;
  floor: FloorKind;
  floorColor: string;
  wallColor: string;
  accent: string;
  /** Warm or cool light, and how bright (nightclubs are dark). */
  light: { color: string; intensity: number };
  items: InteriorItem[];
  spots: InteriorSpot[];
  /** Homes: positions decoration slots render at (legacy decor system). */
  decorSlots?: { x: number; z: number }[];
}

const rows = (model: string, x0: number, z0: number, nx: number, nz: number, dx: number, dz: number, rot = 0): InteriorItem[] => {
  const out: InteriorItem[] = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) out.push({ model, x: x0 + i * dx, z: z0 + j * dz, rot });
  return out;
};

const home = (id: string, name: string, w: number, d: number, floorColor: string, wallColor: string, items: InteriorItem[], decorSlots: { x: number; z: number }[]): InteriorDef => ({
  id,
  name,
  w,
  d,
  doorX: Math.floor(w / 2),
  floor: "wood",
  floorColor,
  wallColor,
  accent: "#0f766e",
  light: { color: "#ffe4c4", intensity: 1 },
  items,
  spots: [
    { id: "rest", label: "Rest", x: 2, z: 2, action: "rest" },
    { id: "wardrobe", label: "Wardrobe", x: w - 2, z: 2, action: "panel:wardrobe" },
    { id: "furnish", label: "Furnish", x: w / 2, z: d / 2, action: "panel:furnish" },
    { id: "stream", label: "Stream", x: w - 2, z: d - 3, action: "panel:stream" },
  ],
  decorSlots,
});

export const INTERIORS: Record<string, InteriorDef> = {
  // ---------------------------------------------------------------- homes
  home_selfcon: home("home_selfcon", "Self-con room", 9, 7, "#9c6b43", "#efe6d6", [
    { model: "fur.bedSingle", x: 1.6, z: 1.6, rot: 0 },
    { model: "fur.sideTable", x: 3.0, z: 0.9 },
    { model: "fur.kitchenCabinet", x: 7.9, z: 0.9, rot: 0 },
    { model: "fur.kitchenStove", x: 6.9, z: 0.9, rot: 0 },
    { model: "fur.rugRectangle", x: 4.5, z: 4.2, block: false },
  ], [{ x: 3.2, z: 3.2 }, { x: 5.6, z: 1.2 }, { x: 7.6, z: 4.4 }, { x: 1.4, z: 5.2 }]),
  home_parlour: home("home_parlour", "Room & parlour", 12, 9, "#8a5a36", "#e9efe6", [
    { model: "fur.bedDouble", x: 2.0, z: 2.0 },
    { model: "fur.loungeSofa", x: 8.5, z: 1.4 },
    { model: "fur.tableCoffee", x: 8.5, z: 3.2 },
    { model: "fur.cabinetTelevision", x: 8.5, z: 6.6, rot: 180 },
    { model: "fur.kitchenFridge", x: 11.2, z: 1.0 },
    { model: "fur.rugRectangle", x: 8.5, z: 3.4, block: false },
  ], [{ x: 4.5, z: 1.2 }, { x: 5.4, z: 4.6 }, { x: 1.4, z: 6.8 }, { x: 10.8, z: 4.6 }, { x: 3.6, z: 7.6 }, { x: 6.6, z: 7.6 }]),
  home_flat: home("home_flat", "2-bedroom flat", 14, 10, "#7a4e2d", "#e6e9f0", [
    { model: "fur.bedDouble", x: 2.0, z: 2.0 },
    { model: "fur.bedSingle", x: 2.0, z: 6.6 },
    { model: "fur.loungeSofaLong", x: 9.6, z: 1.4 },
    { model: "fur.tableCoffee", x: 9.6, z: 3.3 },
    { model: "fur.cabinetTelevision", x: 9.6, z: 7.8, rot: 180 },
    { model: "fur.kitchenFridge", x: 13.2, z: 1.0 },
    { model: "fur.kitchenStove", x: 13.2, z: 2.6, rot: 270 },
    { model: "fur.tableRound", x: 12.2, z: 5.6 },
    { model: "fur.rugRound", x: 9.6, z: 4.0, block: false },
  ], [{ x: 4.5, z: 1.0 }, { x: 4.5, z: 5.0 }, { x: 6.2, z: 8.6 }, { x: 7.0, z: 1.0 }, { x: 11.4, z: 8.4 }, { x: 1.2, z: 8.8 }, { x: 13.0, z: 8.6 }, { x: 7.0, z: 5.4 }, { x: 4.2, z: 8.8 }]),
  home_villa: home("home_villa", "Estate villa", 18, 13, "#e8e0d2", "#f5f1ea", [
    { model: "fur.bedDouble", x: 2.2, z: 2.2 },
    { model: "fur.bedDouble", x: 2.2, z: 8.2 },
    { model: "fur.loungeSofaCorner", x: 12.5, z: 1.6 },
    { model: "fur.loungeSofaLong", x: 9.2, z: 1.4 },
    { model: "fur.tableCoffeeGlass", x: 11.0, z: 3.6 },
    { model: "fur.cabinetTelevision", x: 11.0, z: 7.4, rot: 180 },
    { model: "fur.kitchenBar", x: 16.2, z: 6.4, rot: 270 },
    { model: "fur.kitchenFridgeLarge", x: 17.2, z: 1.1 },
    { model: "fur.kitchenStove", x: 17.2, z: 2.9, rot: 270 },
    { model: "fur.lampRoundFloor", x: 7.6, z: 1.0 },
    { model: "fur.pottedPlant", x: 15.0, z: 11.6 },
    { model: "fur.rugRectangle", x: 11.0, z: 4.0, block: false },
  ], [{ x: 4.8, z: 1.2 }, { x: 4.8, z: 7.0 }, { x: 7.0, z: 11.8 }, { x: 14.6, z: 9.0 }, { x: 9.2, z: 9.8 }, { x: 1.2, z: 11.6 }, { x: 13.0, z: 11.8 }, { x: 16.8, z: 11.8 }, { x: 6.8, z: 5.0 }]),

  // ---------------------------------------------------------------- work and food
  cowork: {
    id: "cowork", name: "Creekside Co-Work Hub", w: 18, d: 12, doorX: 9, floor: "concrete", floorColor: "#b8b2a6", wallColor: "#eef1f3", accent: "#0f766e",
    light: { color: "#f3f7ff", intensity: 1.1 },
    items: [
      ...rows("fur.desk", 2.5, 2.2, 4, 2, 3.6, 3.4),
      ...rows("fur.computerScreen", 2.5, 1.9, 4, 2, 3.6, 3.4).map((i) => ({ ...i, y: 0.78, block: false })),
      ...rows("fur.chairDesk", 2.5, 3.1, 4, 2, 3.6, 3.4, 180).map((i) => ({ ...i, block: false })),
      { model: "fur.loungeSofa", x: 15.0, z: 9.6, rot: 180 },
      { model: "fur.kitchenCoffeeMachine", x: 16.8, z: 1.0, y: 0.9, block: false },
      { model: "fur.kitchenCabinet", x: 16.8, z: 1.0 },
      { model: "fur.pottedPlant", x: 1.0, z: 10.8 },
    ],
    spots: [
      { id: "gigs", label: "Gigs & data", x: 9, z: 8.5, action: "panel:venue" },
      { id: "network", label: "Network", x: 15, z: 8.2, action: "network_meetup" },
    ],
  },
  buka: {
    id: "buka", name: "Mama Ibiere's Bole Spot", w: 12, d: 9, doorX: 6, floor: "tile", floorColor: "#c9a77e", wallColor: "#f3e1c6", accent: "#c2410c",
    light: { color: "#ffd6a0", intensity: 1 },
    items: [
      { model: "pf.counter", x: 6, z: 1.3 },
      { model: "pf.grill", x: 9.8, z: 1.2 },
      ...rows("pf.table", 2.4, 4.4, 3, 1, 3.6, 0),
      { model: "fur.kitchenFridge", x: 1.0, z: 1.0 },
    ],
    spots: [
      { id: "order", label: "Order food", x: 6, z: 2.8, action: "panel:venue" },
    ],
  },
  yard_office: {
    id: "yard_office", name: "Riverline yard office", w: 12, d: 9, doorX: 6, floor: "concrete", floorColor: "#9aa0a6", wallColor: "#d9dde2", accent: "#334155",
    light: { color: "#f3f7ff", intensity: 1.05 },
    items: [
      { model: "fur.desk", x: 3, z: 2 },
      { model: "fur.chairDesk", x: 3, z: 3, rot: 180, block: false },
      { model: "pf.locker", x: 10.6, z: 1.0 },
      { model: "pf.locker", x: 9.8, z: 1.0 },
      { model: "pf.noticeboard", x: 6.5, z: 0.4, block: false },
      { model: "ind.shipping-container-a", x: 10.55, z: 5.0 }, // along the east wall, clear of the doorway
    ],
    spots: [{ id: "shift", label: "Clock in", x: 3, z: 4.5, action: "panel:venue" }],
  },
  hall: {
    id: "hall", name: "Community Hall", w: 18, d: 13, doorX: 9, floor: "terrazzo", floorColor: "#cfc7b8", wallColor: "#f1ece1", accent: "#6d28d9",
    light: { color: "#fff4e0", intensity: 1 },
    items: [
      { model: "pf.stage", x: 9, z: 1.6 },
      { model: "pf.lectern", x: 9, z: 2.2, y: 0.6 },
      ...rows("fur.chair", 4, 5.4, 6, 3, 2, 1.6, 180).map((i) => ({ ...i, block: false })),
      { model: "pf.noticeboard", x: 15.5, z: 0.4, block: false },
    ],
    spots: [{ id: "council", label: "Council", x: 9, z: 4.4, action: "panel:venue" }],
  },

  // ---------------------------------------------------------------- faith
  church: {
    id: "church", name: "Living Waters Assembly", w: 16, d: 22, doorX: 8, floor: "terrazzo", floorColor: "#d8cdb8", wallColor: "#f6f1e6", accent: "#1e3a8a",
    light: { color: "#fff1d6", intensity: 1.05 },
    items: [
      { model: "pf.altar", x: 8, z: 2.2 },
      { model: "pf.keyboard", x: 3.2, z: 3.2 },
      ...rows("pf.pew", 4.4, 7, 2, 6, 7.2, 2.1),
      { model: "fur.pottedPlant", x: 1.2, z: 1.2 },
      { model: "fur.pottedPlant", x: 14.8, z: 1.2 },
    ],
    spots: [
      { id: "service", label: "Join the service", x: 8, z: 18.5, action: "church_service" },
      { id: "volunteer", label: "Volunteer", x: 13.5, z: 19.5, action: "church_volunteer" },
    ],
  },
  mosque: {
    id: "mosque", name: "New Creek Central Mosque", w: 18, d: 18, doorX: 9, floor: "carpet", floorColor: "#1f6f5c", wallColor: "#f4f0e6", accent: "#047857",
    light: { color: "#fff6e6", intensity: 1 },
    items: [
      { model: "pf.mihrab", x: 9, z: 0.6, block: false },
      { model: "pf.minbar", x: 12.2, z: 1.4 },
      { model: "pf.prayerlines", x: 9, z: 8, block: false },
      { model: "pf.shoerack", x: 3, z: 16.6 },
      { model: "pf.shoerack", x: 15, z: 16.6 },
    ],
    spots: [
      { id: "prayer", label: "Join prayers", x: 9, z: 9, action: "mosque_prayer" },
      { id: "lunch", label: "Community lunch", x: 15, z: 14.5, action: "mosque_lunch" },
    ],
  },

  // ---------------------------------------------------------------- leisure
  gym: {
    id: "gym", name: "Iron Rivers Gym", w: 18, d: 12, doorX: 9, floor: "concrete", floorColor: "#3f3f46", wallColor: "#d4d4d8", accent: "#111827",
    light: { color: "#eef4ff", intensity: 1.1 },
    items: [
      ...rows("pf.treadmill", 2, 1.6, 4, 1, 2.4, 0),
      { model: "pf.benchpress", x: 13, z: 2.4 },
      { model: "pf.benchpress", x: 16, z: 2.4 },
      { model: "pf.dumbbells", x: 14.5, z: 6.4 },
      { model: "pf.mats", x: 5, z: 7, block: false },
      { model: "pf.mirrorwall", x: 9, z: 0.15, block: false },
    ],
    spots: [
      { id: "workout", label: "Weights session", x: 14.5, z: 4.2, action: "gym_workout" },
      { id: "cardio", label: "Cardio", x: 5.6, z: 3.2, action: "gym_cardio" },
    ],
  },
  salon: {
    id: "salon", name: "Glow Up Salon & Barbers", w: 12, d: 9, doorX: 6, floor: "tile", floorColor: "#e7dfe8", wallColor: "#fbeff4", accent: "#be185d",
    light: { color: "#fff0f6", intensity: 1.1 },
    items: [
      ...rows("pf.salonchair", 2.2, 1.6, 4, 1, 2.5, 0),
      { model: "pf.mirrorwall", x: 6, z: 0.15, block: false },
      { model: "fur.loungeSofa", x: 2.4, z: 7.6, rot: 0 },
      { model: "fur.pottedPlant", x: 11, z: 7.8 },
    ],
    spots: [
      { id: "haircut", label: "Haircut", x: 3.4, z: 3.2, action: "salon_cut" },
      { id: "braids", label: "Braids / styling", x: 8.4, z: 3.2, action: "salon_braids" },
    ],
  },
  viewing: {
    id: "viewing", name: "Goal Zone Viewing Centre", w: 14, d: 10, doorX: 7, floor: "concrete", floorColor: "#55524d", wallColor: "#e1e5ea", accent: "#166534",
    light: { color: "#e8f0ff", intensity: 0.75 },
    items: [
      { model: "pf.bigscreen", x: 7, z: 0.35, block: false },
      ...rows("pf.bench", 4, 3.6, 3, 3, 3.2, 1.8),
      { model: "fur.kitchenFridgeSmall", x: 12.8, z: 8.6 },
    ],
    spots: [{ id: "match", label: "Watch the match", x: 7, z: 8, action: "watch_match" }],
  },
  hotel: {
    id: "hotel", name: "Riverside Grand Hotel — lobby", w: 18, d: 13, doorX: 9, floor: "marble", floorColor: "#ece5d8", wallColor: "#f6efe3", accent: "#9a3412",
    light: { color: "#ffe9c7", intensity: 1.05 },
    items: [
      { model: "pf.reception", x: 9, z: 1.6 },
      { model: "fur.loungeDesignSofa", x: 3.2, z: 6.2, rot: 90 },
      { model: "fur.loungeDesignSofa", x: 14.8, z: 6.2, rot: 270 },
      { model: "fur.tableCoffeeGlassSquare", x: 3.2 + 1.6, z: 6.2 },
      { model: "pf.lift", x: 16.6, z: 1.2 },
      { model: "fur.pottedPlant", x: 1.2, z: 11.6 },
      { model: "fur.pottedPlant", x: 16.8, z: 11.6 },
      { model: "fur.rugRectangle", x: 9, z: 7, block: false },
    ],
    spots: [
      { id: "room", label: "Book a room", x: 9, z: 3.4, action: "hotel_room" },
      { id: "lounge", label: "Lobby drink", x: 6, z: 7.5, action: "hotel_drink" },
    ],
  },
  club: {
    id: "club", name: "Pulse Lounge", w: 20, d: 16, doorX: 10, floor: "concrete", floorColor: "#1c1a2e", wallColor: "#2a2140", accent: "#a855f7",
    light: { color: "#b18cff", intensity: 0.55 },
    items: [
      { model: "pf.dancefloor", x: 10, z: 7, block: false },
      { model: "pf.djbooth", x: 10, z: 1.4 },
      { model: "pf.speakerstack", x: 4.2, z: 1.3 },
      { model: "pf.speakerstack", x: 15.8, z: 1.3 },
      { model: "pf.bar", x: 18.4, z: 9, rot: 270 },
      ...rows("fur.stoolBar", 17.2, 6.4, 1, 5, 0, 1.3).map((i) => ({ ...i, block: false })),
      { model: "fur.loungeSofa", x: 2.2, z: 12.4, rot: 90 },
      { model: "fur.loungeSofa", x: 2.2, z: 9.0, rot: 90 },
      { model: "fur.tableCoffee", x: 3.8, z: 10.7 },
    ],
    spots: [
      { id: "dance", label: "Dance", x: 10, z: 7, action: "club_dance" },
      { id: "danceoff", label: "Dance-off", x: 10, z: 4.2, action: "club_danceoff" },
      { id: "bar", label: "Bar", x: 16.6, z: 9, action: "panel:bar" },
    ],
  },
  arena: {
    id: "arena", name: "Creek Arena", w: 28, d: 22, doorX: 14, floor: "concrete", floorColor: "#3a3546", wallColor: "#2d2a3a", accent: "#7e22ce",
    light: { color: "#c9b6ff", intensity: 0.65 },
    items: [
      { model: "pf.concertstage", x: 14, z: 3.2 },
      { model: "pf.speakerstack", x: 4, z: 2.2 },
      { model: "pf.speakerstack", x: 24, z: 2.2 },
      { model: "pf.barrier", x: 14, z: 7.2 },
      { model: "pf.crowdfloor", x: 14, z: 13, block: false },
    ],
    spots: [{ id: "show", label: "Watch the show", x: 14, z: 12, action: "arena_concert" }],
  },
  radio: {
    id: "radio", name: "Creek FM 101.9 — studio", w: 12, d: 9, doorX: 6, floor: "carpet", floorColor: "#3b4252", wallColor: "#dbe3ea", accent: "#0e7490",
    light: { color: "#eef6ff", intensity: 1 },
    items: [
      { model: "pf.studiodesk", x: 6, z: 2.4 },
      { model: "pf.onair", x: 6, z: 0.3, y: 2.1, block: false },
      { model: "pf.glasswall", x: 6, z: 5.0, block: false },
      { model: "fur.loungeSofa", x: 9.8, z: 7.4, rot: 270 },
      { model: "fur.speaker", x: 1.0, z: 1.0 },
    ],
    spots: [
      { id: "host", label: "Host a segment", x: 6, z: 3.9, action: "radio_segment" },
      { id: "jingle", label: "Voice a jingle", x: 3, z: 3.9, action: "radio_jingle" },
    ],
  },

  // ---------------------------------------------------------------- civic, health, education
  clinic: {
    id: "clinic", name: "Garden City Specialist Hospital — outpatients", w: 16, d: 12, doorX: 8, floor: "tile", floorColor: "#e3ebee", wallColor: "#f4f8fa", accent: "#dc2626",
    light: { color: "#f3f9ff", intensity: 1.15 },
    items: [
      { model: "pf.reception", x: 8, z: 1.6 },
      { model: "pf.hospitalbed", x: 2.2, z: 3 },
      { model: "pf.hospitalbed", x: 2.2, z: 6.2 },
      { model: "pf.curtain", x: 4.2, z: 4.6, block: false },
      ...rows("pf.bench", 11, 6.4, 2, 2, 2.6, 2.4),
    ],
    spots: [
      { id: "checkup", label: "Check-up", x: 8, z: 3.4, action: "clinic_checkup" },
      { id: "treatment", label: "Treatment", x: 3.6, z: 4.6, action: "clinic_treatment" },
    ],
  },
  police: {
    id: "police", name: "New Creek Police Division — front desk", w: 14, d: 10, doorX: 7, floor: "terrazzo", floorColor: "#c9c9c4", wallColor: "#e6ebf2", accent: "#1d4ed8",
    light: { color: "#f0f5ff", intensity: 1.05 },
    items: [
      { model: "pf.reception", x: 7, z: 1.6 },
      { model: "pf.noticeboard", x: 11.5, z: 0.4, block: false },
      ...rows("pf.bench", 2.4, 6.4, 2, 1, 3, 0),
    ],
    spots: [
      { id: "report", label: "Report an incident", x: 7, z: 3.4, action: "police_report" },
      { id: "safety", label: "Community safety talk", x: 3.8, z: 5, action: "police_safety" },
    ],
  },
  lecture_hall: {
    id: "lecture_hall", name: "Faculty Lecture Theatre", w: 20, d: 16, doorX: 10, floor: "wood", floorColor: "#a77d55", wallColor: "#eee8dc", accent: "#15803d",
    light: { color: "#fff6e8", intensity: 1.05 },
    items: [
      { model: "pf.whiteboard", x: 10, z: 0.3, block: false },
      { model: "pf.lectern", x: 13, z: 2 },
      ...rows("pf.deskrow", 6, 5, 2, 4, 8, 2.2),
      { model: "fur.bookcaseOpen", x: 18.6, z: 9, rot: 270 },
      { model: "fur.bookcaseOpen", x: 18.6, z: 11, rot: 270 },
      { model: "fur.table", x: 16.2, z: 10, rot: 90 },
    ],
    spots: [
      { id: "lecture", label: "Attend a lecture", x: 10, z: 4, action: "uni_lecture" },
      { id: "library", label: "Library corner", x: 16, z: 12.5, action: "uni_study" },
      { id: "tutor", label: "Tutoring job", x: 4, z: 13.5, action: "uni_tutor" },
    ],
  },
  // Pre-launch pass: rooms for venues that used to be door-service only. All layouts are invented for the
  // game; the named real restaurants are not depicted as they really are.
  dining_wenex: {
    id: "dining_wenex", name: "Wenex Kitchen — dining room (in-game)", w: 16, d: 12, doorX: 8, floor: "tile", floorColor: "#d8c3a5", wallColor: "#fbf3e6", accent: "#b45309",
    light: { color: "#ffe2b8", intensity: 1.05 },
    items: [
      { model: "pf.counter", x: 8, z: 1.3 },
      { model: "fur.kitchenFridgeLarge", x: 1.2, z: 1.0 },
      { model: "fur.kitchenCabinet", x: 2.4, z: 0.6 },
      { model: "pf.grill", x: 13.8, z: 1.2 },
      // Front row of three, back row on the sides only: the walk in from the door stays clear.
      ...[[3.2, 5.6], [8, 5.6], [12.8, 5.6], [3.2, 8.8], [12.8, 8.8]].flatMap(([x, z]) => [
        { model: "fur.tableRound", x: x!, z: z! },
        { model: "fur.chair", x: x! - 0.9, z: z!, rot: 90, block: false },
        { model: "fur.chair", x: x! + 0.9, z: z!, rot: 270, block: false },
      ]),
      { model: "pf.planter", x: 0.8, z: 10.8 },
      { model: "pf.planter", x: 15.2, z: 10.8 },
      { model: "fur.lampRoundFloor", x: 15.2, z: 4.6 },
    ],
    spots: [
      { id: "order", label: "Order a plate", x: 7, z: 3.2, action: "wenex_meal" },
      { id: "takeaway", label: "Takeaway counter", x: 11, z: 3.2, action: "wenex_takeaway" },
    ],
  },
  dining_asia: {
    id: "dining_asia", name: "Asia Town — dining room (in-game)", w: 18, d: 13, doorX: 9, floor: "wood", floorColor: "#7a3b2e", wallColor: "#f4e4d4", accent: "#b91c1c",
    light: { color: "#ffd2b0", intensity: 0.95 },
    items: [
      { model: "pf.counter", x: 9, z: 1.3 },
      { model: "pf.curtain", x: 3, z: 0.3, block: false },
      { model: "pf.curtain", x: 15, z: 0.3, block: false },
      ...[[4.2, 6.2], [9, 6.2], [13.8, 6.2], [4.2, 9.6], [13.8, 9.6]].map(([x, z]) => ({ model: "pf.table", x: x!, z: z! })),
      { model: "fur.loungeSofaLong", x: 1.0, z: 7.6, rot: 90 },
      { model: "fur.loungeSofaLong", x: 17.0, z: 7.6, rot: 270 },
      { model: "pf.planter", x: 0.8, z: 12 },
      { model: "pf.planter", x: 17.2, z: 12 },
      { model: "fur.lampRoundFloor", x: 1.0, z: 3.4 },
      { model: "fur.lampRoundFloor", x: 17.0, z: 3.4 },
    ],
    spots: [{ id: "meal", label: "Sit-down meal", x: 9, z: 3.4, action: "asiatown_meal" }],
  },
  lounge_blackbox: {
    id: "lounge_blackbox", name: "The Blackbox — lounge", w: 18, d: 14, doorX: 9, floor: "concrete", floorColor: "#141414", wallColor: "#1d1d1f", accent: "#f59e0b",
    light: { color: "#ffc27a", intensity: 0.6 },
    items: [
      { model: "pf.bar", x: 9, z: 1.4 },
      ...rows("fur.stoolBar", 6.6, 2.9, 5, 1, 1.2, 0).map((i) => ({ ...i, block: false })),
      { model: "pf.dancefloor", x: 10.5, z: 8.2, block: false },
      { model: "pf.djbooth", x: 16.2, z: 8.2, rot: 270 },
      { model: "pf.speakerstack", x: 16.6, z: 4.2 },
      { model: "pf.speakerstack", x: 16.6, z: 12.2 },
      { model: "fur.loungeSofa", x: 1.4, z: 6.0, rot: 90 },
      { model: "fur.loungeSofa", x: 1.4, z: 10.0, rot: 90 },
      { model: "fur.tableCoffee", x: 3.0, z: 8.0 },
    ],
    spots: [
      { id: "dance", label: "Dance", x: 10.5, z: 8.2, action: "blackbox_dance" },
      { id: "bar", label: "Mocktail at the bar", x: 9, z: 4.2, action: "blackbox_mocktail" },
    ],
  },
  fic_office: {
    id: "fic_office", name: "Financial Integrity Commission (fictional) — public office", w: 16, d: 11, doorX: 8, floor: "terrazzo", floorColor: "#d4d1c9", wallColor: "#eef2ef", accent: "#166534",
    light: { color: "#f3f8f4", intensity: 1.05 },
    items: [
      { model: "pf.reception", x: 11, z: 1.6 },
      { model: "pf.noticeboard", x: 14.6, z: 0.4, block: false },
      { model: "pf.whiteboard", x: 3.6, z: 0.3, block: false },
      ...rows("fur.chair", 2.0, 4.4, 3, 2, 1.4, 1.5).map((i) => ({ ...i, rot: 180, block: false })),
      { model: "pf.bench", x: 12.8, z: 8.8 },
      { model: "pf.planter", x: 0.8, z: 10.2 },
    ],
    spots: [
      { id: "session", label: "Join the literacy session", x: 3.4, z: 2.6, action: "fic_literacy" },
      { id: "quiz", label: "Take the scam quiz", x: 11, z: 3.4, action: "fic_quiz" },
    ],
  },
  workshop: {
    id: "workshop", name: "Creekside Auto Works — workshop", w: 16, d: 12, doorX: 8, floor: "concrete", floorColor: "#8d8f92", wallColor: "#d7d4ce", accent: "#c2410c",
    light: { color: "#fff3df", intensity: 1.0 },
    items: [
      { model: "pf.keke", x: 5.2, z: 5.6, rot: 90 },
      { model: "pf.keke", x: 10.8, z: 5.6, rot: 90 },
      { model: "fur.table", x: 13.8, z: 1.2 },
      { model: "fur.table", x: 11.6, z: 1.2 },
      { model: "pf.locker", x: 1.0, z: 1.0 },
      { model: "pf.locker", x: 1.8, z: 1.0 },
      { model: "pf.generator", x: 14.6, z: 10.4 },
      { model: "pf.noticeboard", x: 7.0, z: 0.4, block: false },
    ],
    spots: [{ id: "shift", label: "Start an apprentice shift", x: 8, z: 3.2, action: "mechanic_shift" }],
  },
  mall: {
    id: "mall", name: "Garden City Mall — concourse", w: 30, d: 16, doorX: 15, floor: "marble", floorColor: "#e9e4dc", wallColor: "#f3f0ea", accent: "#0f766e",
    light: { color: "#fff8ee", intensity: 1.15 },
    items: [
      { model: "pf.shopfront", x: 5, z: 1.5 },
      { model: "pf.shopfront", x: 15, z: 1.5, rot: 0 },
      { model: "pf.shopfront", x: 25, z: 1.5 },
      { model: "fur.pottedPlant", x: 10, z: 8 },
      { model: "fur.pottedPlant", x: 20, z: 8 },
      ...rows("fur.benchCushion", 8, 11, 2, 1, 14, 0),
      ...rows("fur.tableRound", 22, 11.6, 3, 1, 2.6, 0),
    ],
    spots: [
      { id: "fashion", label: "Fashion store", x: 5, z: 4, action: "panel:wardrobe-shop" },
      { id: "home", label: "Home & furniture", x: 15, z: 4, action: "panel:furniture-shop" },
      { id: "tech", label: "Tech & creator gear", x: 25, z: 4, action: "panel:creator-shop" },
      { id: "food", label: "Food court", x: 24.6, z: 13.4, action: "panel:food" },
    ],
  },
  terminal: {
    id: "terminal", name: "Port Harcourt Airport — departures", w: 30, d: 18, doorX: 15, floor: "terrazzo", floorColor: "#d9d6cf", wallColor: "#eef1f4", accent: "#0369a1",
    light: { color: "#f5f9ff", intensity: 1.15 },
    items: [
      ...rows("pf.checkin", 4, 3, 3, 1, 4, 0),
      { model: "pf.depboard", x: 15, z: 0.3, block: false },
      ...rows("pf.gateseats", 19, 6, 3, 2, 3.8, 3),
      { model: "pf.gate", x: 26.5, z: 1.0 },
      { model: "pf.security", x: 15, z: 8.4 },
      { model: "fur.pottedPlant", x: 1.2, z: 16.6 },
    ],
    spots: [
      { id: "flights", label: "Flights & tickets", x: 8, z: 5, action: "panel:flights" },
      { id: "gate", label: "Boarding gate", x: 26.5, z: 3.4, action: "panel:board" },
      { id: "private", label: "Private aviation lounge", x: 4, z: 12.5, action: "panel:jets" },
    ],
  },
  arrivals: {
    id: "arrivals", name: "Arrivals hall", w: 22, d: 14, doorX: 11, floor: "terrazzo", floorColor: "#d4d0c8", wallColor: "#eceff2", accent: "#0369a1",
    light: { color: "#f5f9ff", intensity: 1.1 },
    items: [
      { model: "pf.carousel", x: 6, z: 5 },
      ...rows("pf.gateseats", 13, 4, 2, 2, 3.8, 3),
      { model: "pf.checkin", x: 18, z: 10.6 },
      { model: "pf.depboard", x: 11, z: 0.3, block: false },
    ],
    spots: [
      { id: "flights", label: "Return flights", x: 18, z: 12.2, action: "panel:flights" },
      { id: "gate", label: "Boarding gate", x: 11, z: 3, action: "panel:board" },
    ],
  },
};

// Landmark rooms reuse a template with their own name, colours and activities.
const variant = (base: InteriorDef, id: string, name: string, accent: string, actions: Record<string, string>): InteriorDef => ({
  ...base,
  id,
  name,
  accent,
  spots: base.spots.map((sp) => ({ ...sp, action: actions[sp.action] ?? sp.action })),
});
INTERIORS.lecture_rsu = variant(INTERIORS.lecture_hall!, "lecture_rsu", "RSU lecture theatre (in-game)", "#1e3a8a", { uni_lecture: "rsu_lecture", uni_study: "rsu_library", uni_tutor: "rsu_tutor" });
INTERIORS.clinic_upth = variant(INTERIORS.clinic!, "clinic_upth", "UPTH out-patient clinic (in-game)", "#0e7490", { clinic_checkup: "upth_checkup", clinic_treatment: "upth_treatment" });
INTERIORS.cathedral = variant(INTERIORS.church!, "cathedral", "Corpus Christi Cathedral — nave (in-game)", "#7c2d12", { church_service: "corpus_mass", church_volunteer: "corpus_volunteer" });

/** Which interior a residence uses. */
export function homeInteriorFor(residence: string): string {
  if (residence === "room_parlour") return "home_parlour";
  if (residence === "flat2") return "home_flat";
  if (residence.startsWith("prop:villa")) return "home_villa";
  if (residence.startsWith("prop:")) return "home_flat";
  return "home_selfcon";
}

export const interiorDoor = (def: InteriorDef) => ({ x: def.doorX, z: def.d - 1 });
export const interiorSpawn = (def: InteriorDef) => ({ x: def.doorX + 0.5, z: def.d - 2.2 });
