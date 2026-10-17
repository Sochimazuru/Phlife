// Which source models PHLife uses, grouped into runtime "kits" (one GLB each), and the scale that
// converts each pack's units into metres. See docs/ASSET_CATALOG.md for the conventions.
//
// Scale conventions: 1 world unit = 1 metre. Kenney's city kits share one grid where a road tile is
// 1 unit; ×7.5 makes that a 7.5 m two-lane road and a commercial storey ≈ 3.2 m. Other packs are
// scaled to a target height so props read correctly next to a ~1.9 m (stylised) character.

const CITY = 7.5;

const list = (prefix, names) => names.map((n) => `${prefix}${n}`);

export const KITS = {
  commercial: {
    prefix: "com",
    pack: "city-kit-commercial",
    dir: "Models/GLB format",
    models: [
      ...list("building-", ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m", "n"]),
      "building-skyscraper-a",
      "building-skyscraper-e",
      "detail-awning",
      "detail-awning-wide",
      "detail-overhang",
      "detail-overhang-wide",
      "detail-parasol-a",
      "detail-parasol-b",
    ].map((id) => ({ id, scale: CITY })),
  },
  suburban: {
    prefix: "sub",
    pack: "city-kit-suburban",
    dir: "Models/GLB format",
    models: [
      ...list("building-type-", "abcdefghijklmnopqrstu".split("")),
      "planter",
      "path-stones-long",
      "path-stones-messy",
    ].map((id) => ({ id, scale: CITY })),
  },
  industrial: {
    prefix: "ind",
    pack: "city-kit-industrial",
    dir: "Models/GLB format",
    models: [
      ...list("building-", ["a", "b", "c", "d", "e", "f", "g", "k", "l", "m", "n", "o", "r", "s", "t"]).map((id) => ({ id, scale: CITY })),
      ...["chimney-small", "chimney-medium", "detail-tank", "detail-tank-large", "water-tower", "solar-panel-landscape-group"].map((id) => ({ id, scale: CITY })),
      // Containers are oversized in the kit; scale to a real 2.6 m-high shipping container.
      ...["shipping-container-a", "shipping-container-b", "shipping-container-c"].map((id) => ({ id, height: 2.6 })),
    ],
  },
  street: {
    prefix: "st",
    pack: "city-kit-roads",
    dir: "Models/GLB format",
    models: [
      { id: "light-square", height: 7 },
      { id: "light-square-double", height: 7 },
      { id: "light-curved", height: 7.5 },
      { id: "light-curved-double", height: 7.5 },
      { id: "electricity-pole", height: 9 },
      { id: "electricity-pole-single", height: 9 },
      { id: "traffic-light", height: 5.5 },
      { id: "road-sign-street", height: 3 },
      { id: "road-sign-warning", height: 2.6 },
      { id: "dumpster", height: 1.6 },
      { id: "construction-cone", height: 0.7 },
      { id: "construction-barrier", height: 1.1 },
      { id: "construction-fence", height: 1.8 },
    ],
  },
  vehicles: {
    prefix: "veh",
    pack: "car-kit",
    dir: "Models/GLB format",
    // Car-kit vehicles are chunky toys; 1.6 gives a ~4.1 m sedan that sits well with the stylised characters.
    models: ["sedan", "suv", "taxi", "van", "truck", "truck-flat", "delivery", "hatchback-sports", "suv-luxury", "garbage-truck", "police", "ambulance", "box", "cone"].map((id) => ({
      id,
      scale: 1.6,
    })),
  },
  nature: {
    prefix: "nat",
    pack: "nature-kit",
    dir: "Models/GLTF format",
    models: [
      { id: "tree_palmTall", height: 10 },
      { id: "tree_palmDetailedTall", height: 11 },
      { id: "tree_palmBend", height: 8 },
      { id: "tree_palmShort", height: 5 },
      { id: "tree_palmDetailedShort", height: 5.5 },
      { id: "tree_default", height: 8 },
      { id: "tree_oak", height: 9 },
      { id: "tree_fat", height: 7 },
      { id: "tree_detailed", height: 8.5 },
      { id: "tree_simple", height: 7 },
      { id: "tree_small", height: 4.5 },
      { id: "tree_plateau", height: 9 },
      { id: "plant_bush", height: 1.1 },
      { id: "plant_bushLarge", height: 1.6 },
      { id: "plant_bushDetailed", height: 1.2 },
      { id: "plant_bushSmall", height: 0.7 },
      { id: "plant_flatTall", height: 1.0 },
      { id: "grass", height: 0.45 },
      { id: "grass_large", height: 0.6 },
      { id: "grass_leafs", height: 0.5 },
      { id: "grass_leafsLarge", height: 0.7 },
      { id: "flower_redA", height: 0.5 },
      { id: "flower_yellowA", height: 0.5 },
      { id: "flower_purpleA", height: 0.5 },
      { id: "crops_bambooStageB", height: 4.5 },
      { id: "crops_cornStageD", height: 2.2 },
      { id: "lily_large", scale: 3 },
      { id: "canoe", length: 6.5 },
      { id: "rock_smallA", height: 0.5 },
      { id: "rock_largeA", height: 1.4 },
      { id: "pot_large", height: 0.9 },
      { id: "log_stack", height: 0.9 },
    ],
  },
  furniture: {
    prefix: "fur",
    pack: "furniture-kit",
    dir: "Models/GLTF format",
    // The kit's models are not on one common scale, so each is sized to a real-world target (metres).
    models: [
      ["bedDouble", { length: 2.1 }], ["bedSingle", { length: 2.0 }], ["loungeSofa", { length: 2.0 }], ["loungeSofaLong", { length: 2.6 }],
      ["loungeSofaCorner", { length: 2.4 }], ["loungeChair", { length: 0.9 }], ["loungeDesignSofa", { length: 2.2 }], ["tableCoffee", { length: 1.1 }],
      ["tableCoffeeGlass", { length: 1.2 }], ["tableCoffeeGlassSquare", { length: 0.9 }], ["table", { length: 1.6 }], ["tableRound", { length: 1.1 }],
      ["chair", { height: 0.95 }], ["chairDesk", { height: 1.1 }], ["desk", { length: 1.4 }], ["deskCorner", { length: 1.6 }],
      ["computerScreen", { height: 0.5 }], ["laptop", { length: 0.4 }], ["televisionModern", { length: 1.3 }], ["cabinetTelevision", { length: 1.6 }],
      ["kitchenFridge", { height: 1.85 }], ["kitchenFridgeLarge", { height: 1.95 }], ["kitchenFridgeSmall", { height: 0.9 }], ["kitchenStove", { height: 0.92 }],
      ["kitchenCabinet", { height: 0.92 }], ["kitchenBar", { length: 2.2 }], ["kitchenCoffeeMachine", { height: 0.35 }], ["bookcaseOpen", { height: 1.9 }],
      ["lampRoundFloor", { height: 1.6 }], ["lampSquareTable", { height: 0.5 }], ["rugRectangle", { length: 2.6 }], ["rugRound", { length: 2.2 }],
      ["pottedPlant", { height: 1.1 }], ["plantSmall1", { height: 0.45 }], ["speaker", { height: 1.1 }], ["speakerSmall", { height: 0.4 }],
      ["sideTable", { height: 0.55 }], ["stoolBar", { height: 0.8 }], ["coatRackStanding", { height: 1.8 }], ["washer", { height: 0.85 }],
      ["radio", { length: 0.4 }], ["trashcan", { height: 0.6 }], ["benchCushion", { length: 1.6 }], ["bench", { length: 1.6 }], ["ceilingFan", { length: 1.2 }],
      // Appliances, kitchen, bathroom and electronics (real-world sizes).
      ["kitchenMicrowave", { length: 0.5 }], ["toaster", { length: 0.3 }], ["kitchenBlender", { height: 0.4 }], ["kitchenSink", { length: 1.0 }],
      ["kitchenStoveElectric", { height: 0.92 }], ["dryer", { height: 0.85 }], ["washerDryerStacked", { height: 1.75 }],
      ["bathtub", { length: 1.7 }], ["shower", { height: 2.1 }], ["toilet", { height: 0.8 }], ["bathroomSink", { height: 0.9 }],
      ["bathroomMirror", { length: 0.7 }], ["bathroomCabinet", { height: 0.85 }], ["bedBunk", { height: 1.7 }],
      ["bookcaseClosedDoors", { height: 2.0 }], ["televisionVintage", { length: 0.7 }], ["lampSquareCeiling", { length: 0.5 }],
      ["chairModernCushion", { height: 0.85 }], ["loungeChairRelax", { height: 1.0 }], ["tableCoffeeSquare", { length: 0.9 }],
    ].map(([id, size]) => ({ id, ...size })),
  },
  characters: {
    prefix: "chr",
    pack: "mini-characters",
    dir: "Models/GLB format",
    // Kenney's mini characters are ~0.67 units tall; 2.8 → ~1.9 m. Animations are kept from the first
    // model only (all twelve share the same 7-joint skeleton and joint names).
    models: [
      ...["male-a", "male-b", "male-c", "male-d", "male-e", "male-f", "female-a", "female-b", "female-c", "female-d", "female-e", "female-f"].map((n) => ({
        id: `character-${n}`,
        scale: 2.8,
      })),
    ],
    animations: ["idle", "walk", "sprint", "sit", "interact-right", "emote-yes", "pick-up"],
  },
  // Human-proportioned avatar base: Quaternius's CC0 humanoid mannequin (1.83 m, 53-joint rig) with the
  // clips the game uses. PHLife paints clothing/skin per vertex and adds original hair at runtime.
  humans: {
    prefix: "hum",
    pack: "universal-animation-library",
    dir: "Animation Library[Standard]/Godot",
    models: [{ id: "AnimationLibrary_Godot_Standard", scale: 1 }],
    // Fingers hold their rest curl; animating 30 finger joints would triple the download for little gain.
    dropChannels: /^DEF-(f_|thumb)/,
    animations: ["Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Dance_Loop", "Sitting_Idle_Loop", "Idle_Talking_Loop", "Interact", "PickUp_Table", "Driving_Loop", "Walk_Formal_Loop"],
  },
};
