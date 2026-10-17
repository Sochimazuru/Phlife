// World definition types. Everything is in metres: x grows east, z grows south, (0, 0) is the
// north-west corner. One collision tile = 1 m = TILE protocol pixels (see map.ts).

export interface Rect {
  x: number;
  z: number;
  w: number; // extent along x
  d: number; // extent along z
}

/** Which way a building's front (entrance) faces. Models are authored facing south (+z). */
export type Facing = "S" | "E" | "N" | "W";

export type SurfaceKind = "grass" | "soil" | "sand" | "paved" | "compound" | "plank" | "water" | "promenade";

export interface Zone {
  kind: SurfaceKind;
  rect: Rect;
}

export interface Road {
  id: string;
  name: string;
  /** Carriageway (asphalt) rectangle. */
  rect: Rect;
  axis: "x" | "z";
  sidewalk: number;
  /** Width of a planted median along the centre line (dual carriageway), 0 for none. */
  median?: number;
  /** Lane markings: dashed centre line, or none for lanes. */
  markings: "centre" | "dual" | "none";
  /** Open drains with slab covers along the outer kerb (common on PH roads). */
  drains?: boolean;
}

/** Every enterable or interactive destination. Ids are stable: they key saved state and tests. */
export const VENUE_IDS = [
  "yard", "hub", "buka", "market", "home", "hall",
  "keke", "church", "mosque", "mall", "hotel", "gym", "salon", "viewing", "club", "radio", "arena",
  "park", "estate", "university", "hospital", "police", "fic", "mechanic", "airport", "heliport",
  "wenex", "asiatown", "blackbox", "pleasure", "naf", "rivtaf", "reef",
  "upth", "rsu", "mileone", "abonnema", "isaacboro", "govhouse", "golfclub", "obiwali", "phmall", "corpus", "stadium", "waterlines", "refinery", "onne", "okrika",
] as const;
export type VenueKind = (typeof VENUE_IDS)[number];

export type VenueCategory = "work" | "food" | "shopping" | "home" | "civic" | "faith" | "leisure" | "nightlife" | "media" | "education" | "health" | "safety" | "transport" | "property";

/** A = enterable 3D interior with several activities; B = enterable with fewer; C = exterior service only. */
export type VenueTier = "A" | "B" | "C";

export interface Lot {
  id: string;
  /** Asset id (e.g. "com.building-l") or procedural prefab id (e.g. "pf.hall"). */
  model: string;
  /** Footprint centre. */
  x: number;
  z: number;
  facing: Facing;
  /** Palette variant for facade/roof recolouring. */
  palette?: number;
  venue?: VenueKind;
  /** Facade sign (original, fictional business names only). */
  sign?: { text: string; bg: string; fg?: string };
  /** Extra props attached in front of the facade (awnings etc.). */
  awning?: "awning" | "awning-wide" | "overhang" | "overhang-wide";
}

/** Perimeter wall of a compound, with optional gate openings (in metres along the wall). */
export interface Wall {
  rect: Rect;
  height: number;
  color: string;
  gates: { side: Facing; at: number; width: number; color: string }[];
}

export interface Prop {
  model: string;
  x: number;
  z: number;
  /** Rotation in degrees about the vertical axis (0 = model's default orientation). */
  rot?: number;
  scale?: number;
  /** Collision radius in metres (0/undefined = walk-through). */
  block?: number;
  /** Block the model's whole rotated footprint instead of a radius (vehicles, containers, kiosks). */
  solid?: boolean;
  /** Height offset (stacked containers). */
  y?: number;
  variant?: number;
}

export interface Billboard {
  x: number;
  z: number;
  rot: number;
  ad: number;
  /** Board width in metres. */
  w?: number;
  height?: number;
}

export interface Scatter {
  models: readonly string[];
  rect: Rect;
  count: number;
  seed: number;
  /** Minimum distance between scattered items. */
  spacing: number;
  /** Trees block a 1 m trunk cell. */
  trunk?: boolean;
  scale?: [number, number];
}

export interface VenueDef {
  id: VenueKind;
  name: string;
  short: string;
  category: VenueCategory;
  tier: VenueTier;
  /** Interior template entered from the door (tier A/B). */
  interior?: string;
  description: string;
  /** "real" = named after a verified real place; "inspired" = original, inspired by real places; "fictional". */
  realness: "real" | "inspired" | "fictional";
  /** Lucide icon name used by markers and menus. */
  icon: string;
  emoji: string;
  color: string;
  /** Interaction point (metres, centre of the door tile). */
  door: { x: number; z: number };
  /** Where the marker floats (top of the building). */
  marker: { x: number; y: number; z: number };
  /** Footprint used for "tap a building to walk to its door". */
  rect: Rect;
  district: string;
}

export interface District {
  id: string;
  name: string;
  /** Large ground label position. */
  label: { x: number; z: number };
  rect: Rect;
}

/** An elevated road section over a junction (visual; ramps outside the junction block movement). */
export interface Flyover {
  rect: Rect;
  axis: "x" | "z";
  /** Deck height in metres. */
  height: number;
  /** Ramp length at each end (part of rect). */
  ramp: number;
}

export interface Helipad {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Venue whose door is the boarding point. */
  venue: VenueKind;
}

export interface AirportDef {
  /** Runway centre, heading in degrees from north (clockwise), length and width in metres. */
  runway: { x: number; z: number; heading: number; length: number; width: number };
  taxiway: { x: number; z: number; heading: number; length: number; width: number };
  apron: Rect;
  /** Fenced airside area: not walkable. */
  airside: Rect;
  stands: { x: number; z: number; heading: number }[];
  privateStands: { x: number; z: number; heading: number }[];
}

export interface WorldDef {
  name: string;
  width: number;
  depth: number;
  spawn: { x: number; z: number };
  zones: Zone[];
  roads: Road[];
  lots: Lot[];
  walls: Wall[];
  props: Prop[];
  billboards: Billboard[];
  scatter: Scatter[];
  venues: VenueDef[];
  districts: District[];
  flyovers?: Flyover[];
  helipads?: Helipad[];
  airport?: AirportDef;
}

/** Procedural prefab footprints (metres, as authored facing south): [width x, height, depth z]. */
export const PREFAB_DIMS: Record<string, readonly [number, number, number]> = {
  "pf.keke": [1.5, 1.9, 2.9],
  "pf.kiosk": [3.0, 2.7, 2.4],
  "pf.stall": [2.4, 2.8, 1.6],
  "pf.grill": [1.8, 1.0, 0.9],
  "pf.tank": [1.8, 4.6, 1.8],
  "pf.shed": [20, 4.2, 8],
  "pf.church": [13, 11, 22],
  "pf.hall": [18, 8, 12],
  "pf.stilt": [6, 5, 6.5],
  "pf.bench": [1.8, 0.9, 0.6],
  "pf.shelter": [10, 3.4, 4],
  "pf.arch": [10, 6, 0.8],
  "pf.table": [1.8, 1.0, 1.8],
  "pf.busstop": [4.4, 2.8, 1.8],
  "pf.generator": [1.5, 1.2, 0.9],
  "pf.canopy": [16, 6, 10],
  "pf.pump": [1.2, 1.8, 0.6],
  "pf.terminal": [80, 14, 30],
  "pf.tower": [8, 30, 8],
  "pf.hangar": [40, 14, 30],
  "pf.senate": [44, 16, 26],
  "pf.lecture": [36, 10, 24],
  "pf.hospital": [44, 18, 36],
  "pf.police": [34, 10, 26],
  "pf.fic": [26, 14, 28],
  "pf.mall": [76, 14, 32],
  "pf.hotel": [24, 42, 22],
  "pf.arena": [40, 16, 44],
  "pf.radio": [26, 12, 20],
  "pf.mosque": [36, 22, 36],
  "pf.club": [30, 10, 36],
  "pf.workshop": [30, 8, 22],
  "pf.gatehouse": [6, 4, 6],
  "pf.helipad": [20, 0.3, 20],
  "pf.pool": [8, 0.3, 4],
  "pf.campusgate": [24, 7, 1.2],
  "pf.pitch": [60, 0.2, 36],
  "pf.fountain": [9, 3, 9],
  "pf.duplex": [14, 9.5, 17],
  "pf.clubhouse": [20, 5.1, 14],
  "pf.playground": [10, 2.7, 8],
  "pf.golfgreen": [12, 2.5, 10],
  "pf.ferris": [16, 17.5, 4],
  "pf.eatery": [14, 6.4, 12],
  "pf.flagpole": [1, 9, 1],
  "pf.gatebarrier": [7, 1.4, 0.6],
  "pf.counter": [5, 1.1, 1],
  "pf.locker": [0.8, 2, 0.6],
  "pf.noticeboard": [2.4, 1.4, 0.1],
  "pf.stage": [8, 0.6, 3],
  "pf.lectern": [0.8, 1.2, 0.6],
  "pf.altar": [5, 1, 2],
  "pf.keyboard": [1.4, 1, 0.5],
  "pf.pew": [6, 1, 0.7],
  "pf.mihrab": [3, 4, 0.6],
  "pf.minbar": [1.2, 2.4, 2],
  "pf.prayerlines": [16, 0.02, 12],
  "pf.shoerack": [3, 1, 0.5],
  "pf.treadmill": [0.9, 1.4, 2],
  "pf.benchpress": [1.4, 1.2, 2],
  "pf.dumbbells": [2.4, 1, 0.6],
  "pf.mats": [6, 0.05, 4],
  "pf.mirrorwall": [8, 2.2, 0.1],
  "pf.salonchair": [0.9, 1.2, 0.9],
  "pf.bigscreen": [7, 3, 0.2],
  "pf.reception": [5, 1.1, 1.4],
  "pf.lift": [2, 3, 1.2],
  "pf.dancefloor": [8, 0.05, 6],
  "pf.djbooth": [3, 1.2, 1.2],
  "pf.speakerstack": [1.2, 2.4, 1],
  "pf.bar": [6, 1.1, 1],
  "pf.concertstage": [16, 1.2, 5],
  "pf.barrier": [14, 1.1, 0.4],
  "pf.crowdfloor": [18, 0.02, 8],
  "pf.studiodesk": [4, 1, 1.6],
  "pf.onair": [1.4, 0.5, 0.1],
  "pf.glasswall": [10, 2.4, 0.1],
  "pf.hospitalbed": [1, 0.9, 2.1],
  "pf.curtain": [0.1, 2, 3],
  "pf.whiteboard": [6, 1.4, 0.1],
  "pf.deskrow": [6, 0.8, 0.9],
  "pf.shopfront": [8, 3.4, 2.4],
  "pf.checkin": [3, 1.1, 1.2],
  "pf.depboard": [5, 1.5, 0.2],
  "pf.gateseats": [3, 0.8, 0.7],
  "pf.gate": [3, 2.4, 1],
  "pf.security": [3, 2.2, 1],
  "pf.carousel": [8, 0.8, 3],
  "pf.ringlight": [0.6, 1.8, 0.6],
  "pf.micstand": [0.5, 1.6, 0.5],
  "pf.camera": [0.6, 1.6, 0.6],
  "pf.gamingchair": [0.8, 1.3, 0.8],
  "pf.kettle": [0.24, 0.28, 0.18],
  "pf.router": [0.28, 0.06, 0.18],
  "pf.aircon": [0.95, 0.32, 0.25],
  "pf.standfan": [0.45, 1.3, 0.45],
  "pf.ringlightdesk": [0.3, 0.5, 0.3],
  "pf.tree-broad": [6, 7, 6],
  "pf.tree-flame": [8, 6, 8],
  "pf.plantain": [3.5, 3.2, 3.5],
  "pf.croton": [1.1, 1.1, 1.1],
  "pf.railing": [2, 1.05, 0.1],
  "pf.planter": [1.5, 1.6, 1.5],
  "pf.danfo": [2.1, 2.4, 4.9],
  "pf.boat": [2, 1.2, 8],
  "pf.obelisk": [4, 11, 4],
  "pf.stadium": [110, 20, 80],
  "pf.cathedral": [22, 30, 40],
  "pf.govhouse": [44, 14, 26],
  "pf.conference": [46, 16, 34],
  "pf.refinerytank": [16, 12, 16],
  "pf.flare": [4, 34, 4],
  "pf.crane": [14, 32, 24],
};
