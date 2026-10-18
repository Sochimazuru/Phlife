// Port Harcourt talk: the one dictionary for PHLife's local slang. Terms and meanings are exactly as supplied
// by the product owner (18 Oct 2026); dialogue and greetings draw on this file rather than scattering slang
// through the code. Slang is for people talking (NPCs, flavour lines, optional hints). Buttons, money,
// legal, safety and error wording stay in plain English.

export interface SlangTerm {
  /** The expression; alternatives that mean the same are separated with " / ". */
  term: string;
  meaning: string;
  /** A short line showing it in use. */
  example: string;
}

export const PH_SLANG: readonly SlangTerm[] = [
  { term: "Cut put for my body", meaning: "Give a share of something, such as money, or contribute a portion", example: "We don share the market money? Cut put for my body small." },
  { term: "Shenkes / Bani / Kpalas", meaning: "Refer to a girl", example: "That bani wey dey sell fabric for Ebi's, she sabi her work." },
  { term: "Bobo juice", meaning: "A lie or something that cannot happen", example: "Free plot for GRA? That one na bobo juice." },
  { term: "Unit", meaning: "A house address or the location of something", example: "Send me your unit, I go reach there." },
  { term: "Lap", meaning: "Meet someone or go somewhere", example: "Make we lap for Creek Market by four." },
  { term: "Jollof", meaning: "Enjoy oneself or have fun", example: "After shift, we go jollof for Pulse." },
  { term: "Caprison", meaning: "What are you saying or talking about?", example: "Caprison? I no understand you." },
  { term: "Cap", meaning: "Talk or chat, such as “make we cap”", example: "Deck down, make we cap small." },
  { term: "Capping careless", meaning: "Talking out of point", example: "You dey capping careless, face the matter." },
  { term: "Disembark", meaning: "Go back", example: "Road block dey front. Disembark, take the other road." },
  { term: "Manchi", meaning: "A close associate of a cultist or someone from a cartel", example: "No follow that manchi go anywhere, e no good." },
  { term: "Passport", meaning: "Pass or go past a place", example: "Passport the junction, the keke park dey your left." },
  { term: "Kabulas / Rubber", meaning: "Money", example: "Shift don pay, kabulas don enter." },
  { term: "Kapha", meaning: "Use intelligence or think cleverly", example: "Kapha am well before you buy stock." },
  { term: "411", meaning: "The plan or details of the plan", example: "Wetin be the 411 for tonight?" },
  { term: "Chaw", meaning: "Food or eating", example: "Bole dey here. Come chaw." },
  { term: "Wida", meaning: "What's up?", example: "Wida, my person!" },
  { term: "Who goes", meaning: "Who is that?", example: "Who goes wey dey knock that door?" },
  { term: "Who goes you", meaning: "Who are you?", example: "Who goes you? I never see you for this side before." },
  { term: "Die it", meaning: "Forget the matter or let the issue rest", example: "E don pass. Die it." },
  { term: "Jonz", meaning: "Fooling around or behaving stupidly, according to the supplied usage", example: "Stop jonz for work, Oga dey look." },
  { term: "Abobi", meaning: "A young male", example: "That abobi sabi fix brake pad well well." },
  { term: "Hear the odour", meaning: "Observe an area or find out what is happening there", example: "Go hear the odour for the junction before we move." },
  { term: "Jazz out", meaning: "Leave this place", example: "Rain wan start. Make we jazz out." },
  { term: "Chillax", meaning: "Calm down", example: "Chillax, the keke go come." },
  { term: "I dey H", meaning: "I am hungry", example: "I dey H, where bole dey?" },
  { term: "You too dey cap cap", meaning: "You are talking too much", example: "You too dey cap cap, make we work." },
  { term: "Deck down", meaning: "Sit down", example: "Deck down, the show never start." },
  { term: "Sea rough", meaning: "Things are hard", example: "Sea rough this week, but we go manage." },
  { term: "Selina", meaning: "Jazz or juju", example: "Na hard work, no be selina." },
  { term: "Compass", meaning: "Location", example: "Drop your compass for map, I go find you." },
  { term: "Akada", meaning: "City, town, or district", example: "Which akada you dey stay? Rumuola?" },
];

/** Everyday lines for NPCs and flavour text, by situation (each uses the glossary naturally). */
export const PH_DIALOGUE = {
  meeting: ["Wida, my person! Who goes you? First time for this side?", "Wida! Deck down small, make we cap."],
  location: ["Your unit dey New Creek? Passport the market, you go see am.", "Drop your compass for map, make I see where you dey.", "Which akada be this? Na Rumuola."],
  food: ["I dey H? Bole dey here. Come chaw.", "Chaw first before work, empty belle no dey carry load."],
  plan: ["Wetin be the 411? Make we lap for the keke park by four.", "Kapha am well: buy stock early, sell when market full."],
  money: ["Shift don pay? Kabulas don enter.", "When you collect, cut put for my body small, abeg."],
  leave: ["Gate don close. Jazz out, come back tomorrow.", "Road block dey front. Disembark, take the other road."],
  calm: ["Chillax, e go better.", "E don pass. Die it."],
  hard: ["Sea rough this week, but we go manage.", "Na hard work, no be selina."],
  fun: ["After shift we go jollof for Pulse.", "Free villa for Garden Crest? That one na bobo juice."],
  street: [
    "Who goes? Abobi, na you dey knock?",
    "Caprison? Talk am again, the keke too loud.",
    "Hear the odour for the junction before we move.",
    "That bani for the fabric stall sabi her work.",
    "No follow that manchi go anywhere, e no good.",
    "You dey capping careless, face the matter.",
    "You too dey cap cap, make we work.",
    "Stop jonz for work, Oga dey look.",
  ],
} as const;

export type DialogueSituation = keyof typeof PH_DIALOGUE;

/** A stable pick from a situation's lines (the same line for the same seed, so it doesn't flicker). */
export function phLine(situation: DialogueSituation, seed = 0): string {
  const lines = PH_DIALOGUE[situation];
  return lines[Math.abs(Math.floor(seed)) % lines.length]!;
}
