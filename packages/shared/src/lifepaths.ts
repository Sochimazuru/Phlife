// Onboarding life paths. The suggestion is a transparent points table over the player's answers only —
// never appearance. The player can accept it, pick another path, or change it later.

export const LIFE_PATHS = [
  { id: "creator", name: "Creator", blurb: "Build an audience: stream from home, host radio segments, grow your following.", firstGoal: "Visit Creek FM or set up a stream at home." },
  { id: "student", name: "Student", blurb: "Study at Uniport or RSU, attend lectures and work toward graduating.", firstGoal: "Attend a lecture at Uniport or RSU." },
  { id: "entrepreneur", name: "Entrepreneur", blurb: "Run a stand, grow it into a kiosk, register a company, buy property.", firstGoal: "Buy stock at Creek Market and run your stand." },
  { id: "professional", name: "Professional", blurb: "Steady shifts at the yard, promotions, and a name people trust.", firstGoal: "Work a shift at the Logistics Yard." },
  { id: "entertainer", name: "Entertainer", blurb: "Own the dance floor, catch every show, be seen around town.", firstGoal: "Dance at Pulse Lounge." },
  { id: "hustler", name: "Hustler", blurb: "A bit of everything: gigs, shifts and paid tasks across the city.", firstGoal: "Complete a freelance gig or an apprentice shift." },
] as const;

export type LifePathId = (typeof LIFE_PATHS)[number]["id"];
export const LIFE_PATH_IDS = LIFE_PATHS.map((p) => p.id) as unknown as readonly [LifePathId, ...LifePathId[]];

type Points = Partial<Record<LifePathId, number>>;

export interface Question {
  id: string;
  text: string;
  options: { id: string; label: string; points: Points }[];
}

export const QUESTIONS: readonly Question[] = [
  {
    id: "weekend",
    text: "It's a free Saturday in PH. Where are you?",
    options: [
      { id: "creating", label: "Shooting content or making a beat", points: { creator: 3, entertainer: 1 } },
      { id: "reading", label: "In the library, or somewhere quiet", points: { student: 3, professional: 1 } },
      { id: "selling", label: "Running my side business", points: { entrepreneur: 3, hustler: 1 } },
      { id: "out", label: "Out with friends. There's a show tonight", points: { entertainer: 3, creator: 1 } },
    ],
  },
  {
    id: "money",
    text: "How would you rather make money?",
    options: [
      { id: "salary", label: "A steady job with promotions", points: { professional: 3 } },
      { id: "own", label: "My own business", points: { entrepreneur: 3 } },
      { id: "audience", label: "An audience that loves my work", points: { creator: 3 } },
      { id: "mix", label: "A bit from everywhere", points: { hustler: 3 } },
    ],
  },
  {
    id: "learning",
    text: "School first, or work now?",
    options: [
      { id: "study", label: "School first. I want the certificate", points: { student: 3 } },
      { id: "both", label: "Learn while I earn", points: { hustler: 2, professional: 1 } },
      { id: "work", label: "Start working now", points: { professional: 2, entrepreneur: 1 } },
    ],
  },
  {
    id: "spotlight",
    text: "The spotlight: yes or no?",
    options: [
      { id: "love", label: "Yes. Put me on stage", points: { entertainer: 3, creator: 1 } },
      { id: "behind", label: "Behind the scenes, building things", points: { entrepreneur: 2, professional: 1 } },
      { id: "online", label: "Online is my stage", points: { creator: 3 } },
      { id: "quiet", label: "Quiet progress suits me", points: { student: 2, professional: 1 } },
    ],
  },
  {
    id: "pace",
    text: "What pace suits you?",
    options: [
      { id: "chill", label: "Easy. Explore and enjoy", points: { entertainer: 1, student: 1 } },
      { id: "steady", label: "Steady and planned", points: { professional: 2, student: 1 } },
      { id: "fast", label: "Fast. Always moving", points: { hustler: 2, entrepreneur: 1 } },
    ],
  },
];

/** Score answers and return the suggested path plus the full breakdown (shown to the player). */
export function suggestPath(answers: Record<string, string>): { path: LifePathId; scores: Record<LifePathId, number> } {
  const scores = Object.fromEntries(LIFE_PATHS.map((p) => [p.id, 0])) as Record<LifePathId, number>;
  for (const q of QUESTIONS) {
    const opt = q.options.find((o) => o.id === answers[q.id]);
    if (!opt) continue;
    for (const [k, v] of Object.entries(opt.points)) scores[k as LifePathId] += v ?? 0;
  }
  // Highest score wins; ties resolve in the listed order (stable and explainable).
  let best: LifePathId = LIFE_PATHS[0].id;
  for (const p of LIFE_PATHS) if (scores[p.id] > scores[best]) best = p.id;
  return { path: best, scores };
}
