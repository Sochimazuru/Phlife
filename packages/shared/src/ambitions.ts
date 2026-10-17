// Long-term ambitions chosen during onboarding. Each has a ladder of milestones measured from real game
// state (counted on the server), so "become a billionaire" or "lead the council" always shows concrete, honest
// progress rather than a label. Ambitions never lock anything: they only decide which ladder Goals shows.

export interface AmbitionFacts {
  cash: number;
  followers: number;
  streams: number;
  radioSegments: number;
  lectures: number;
  dances: number;
  activities: number;
  chats: number;
  venuesEntered: number;
  shifts: number;
  xpEmployee: number;
  gigs: number;
  standSessions: number;
  propertiesOwned: number;
  companies: number;
  hiredByPlayers: number;
  tasksDone: number;
  tasksPosted: number;
  councilBids: number;
  councilVotes: number;
  chairTerms: number;
  policiesSet: number;
}

export interface Milestone {
  id: string;
  title: string;
  /** What to do next, in a sentence. */
  how: string;
  metric: keyof AmbitionFacts;
  target: number;
}

export interface Ambition {
  id: string;
  name: string;
  pitch: string;
  milestones: readonly Milestone[];
}

export const AMBITIONS: readonly Ambition[] = [
  {
    id: "creator",
    name: "A creator people follow",
    pitch: "Grow an audience from your bedroom to the radio.",
    milestones: [
      { id: "first_stream", title: "Go live once", how: "Place a computer and a microphone at home and stream, or host a segment at Creek FM.", metric: "streams", target: 1 },
      { id: "fans_50", title: "50 followers", how: "Stream regularly; good streams bring followers and tips.", metric: "followers", target: 50 },
      { id: "radio", title: "Host a radio segment", how: "Book a segment at Creek FM.", metric: "radioSegments", target: 1 },
      { id: "fans_500", title: "500 followers", how: "Keep streaming. Upgrading your setup helps.", metric: "followers", target: 500 },
      { id: "fans_5000", title: "5,000 followers", how: "This is a long road. Consistency wins.", metric: "followers", target: 5_000 },
    ],
  },
  {
    id: "mogul",
    name: "A business mogul",
    pitch: "From a bole stand to a company, property and real wealth.",
    milestones: [
      { id: "stand", title: "Run your stand", how: "Buy stock at Creek Market, then run your stand.", metric: "standSessions", target: 1 },
      { id: "cash_100k", title: "₦100,000 saved", how: "Keep more than you spend. Your balance counts.", metric: "cash", target: 100_000 },
      { id: "company", title: "Register a company", how: "Open the Jobs app and register a business.", metric: "companies", target: 1 },
      { id: "property", title: "Own a property", how: "Buy a home in the Housing app.", metric: "propertiesOwned", target: 1 },
      { id: "cash_10m", title: "₦10 million", how: "Grow your businesses and properties.", metric: "cash", target: 10_000_000 },
      { id: "billion", title: "Billionaire", how: "₦1,000,000,000 in game money. Very few will get here.", metric: "cash", target: 1_000_000_000 },
    ],
  },
  {
    id: "professional",
    name: "A respected professional",
    pitch: "Steady work, promotions and a name people trust.",
    milestones: [
      { id: "shift", title: "Work your first shift", how: "Clock in at the Logistics Yard.", metric: "shifts", target: 1 },
      { id: "clerk", title: "Promoted to Dispatch Clerk", how: "Promotions come with experience from shifts.", metric: "xpEmployee", target: 100 },
      { id: "hired", title: "Hired by a player's company", how: "Apply to a vacancy in the Jobs app with your CV.", metric: "hiredByPlayers", target: 1 },
      { id: "coordinator", title: "Logistics Coordinator", how: "Keep working shifts.", metric: "xpEmployee", target: 300 },
      { id: "supervisor", title: "Operations Supervisor", how: "The top of the yard ladder.", metric: "xpEmployee", target: 700 },
    ],
  },
  {
    id: "graduate",
    name: "A university graduate",
    pitch: "Study at Uniport or RSU and finish what you start.",
    milestones: [
      { id: "lecture", title: "Attend a lecture", how: "Go to Uniport or RSU and attend a lecture.", metric: "lectures", target: 1 },
      { id: "lectures_10", title: "10 lectures", how: "Attend lectures across the term.", metric: "lectures", target: 10 },
      { id: "lectures_30", title: "30 lectures", how: "Most of a course: keep going.", metric: "lectures", target: 30 },
      { id: "lectures_60", title: "Graduate (60 lectures)", how: "Finish the full course.", metric: "lectures", target: 60 },
    ],
  },
  {
    id: "entertainer",
    name: "An entertainment personality",
    pitch: "Be seen at every show and own the dance floor.",
    milestones: [
      { id: "dance", title: "Dance at Pulse Lounge", how: "Head to Pulse Lounge in Rumuola and dance.", metric: "dances", target: 1 },
      { id: "out_10", title: "10 nights out", how: "Shows, clubs, the stadium: anything on the Events app.", metric: "activities", target: 10 },
      { id: "fans_200", title: "200 followers", how: "Stream your nights out from home.", metric: "followers", target: 200 },
      { id: "dances_25", title: "25 dances", how: "Become a regular.", metric: "dances", target: 25 },
    ],
  },
  {
    id: "leader",
    name: "A community leader",
    pitch: "Know everyone, help out and speak up for the neighbourhood.",
    milestones: [
      { id: "hello", title: "Say hello", how: "Say something in the neighbourhood chat.", metric: "chats", target: 1 },
      { id: "vote", title: "Vote in a council election", how: "Visit the Community Hall and vote.", metric: "councilVotes", target: 1 },
      { id: "help", title: "Finish a task for a neighbour", how: "Pick up a paid task in the Jobs app.", metric: "tasksDone", target: 1 },
      { id: "places", title: "Visit 15 places", how: "Step inside places across the city.", metric: "venuesEntered", target: 15 },
      { id: "stand", title: "Stand for council chair", how: "Register as a candidate at the Community Hall.", metric: "councilBids", target: 1 },
    ],
  },
  {
    id: "governor",
    name: "Lead the city (fictional governor)",
    pitch: "PHLife's top office is chair of the community council. Win it, then use it.",
    milestones: [
      { id: "vote", title: "Vote in a council election", how: "Visit the Community Hall and vote.", metric: "councilVotes", target: 1 },
      { id: "stand", title: "Stand for council chair", how: "Register as a candidate at the Community Hall (there's a fee).", metric: "councilBids", target: 1 },
      { id: "win", title: "Win an election", how: "Get more votes than the other candidates. Terms last a week.", metric: "chairTerms", target: 1 },
      { id: "policy", title: "Set a council policy", how: "As chair, choose a policy at the Community Hall.", metric: "policiesSet", target: 1 },
      { id: "reelected", title: "Serve three terms", how: "Keep the city on your side.", metric: "chairTerms", target: 3 },
    ],
  },
];

export type AmbitionId = (typeof AMBITIONS)[number]["id"];
export const AMBITION_IDS = AMBITIONS.map((a) => a.id) as unknown as readonly [string, ...string[]];
export const ambitionById = (id: string | null | undefined) => AMBITIONS.find((a) => a.id === id);

/** A sensible default ambition for each life path (shown pre-selected; the player can pick any). */
export const AMBITION_FOR_PATH: Record<string, string> = {
  creator: "creator",
  student: "graduate",
  entrepreneur: "mogul",
  professional: "professional",
  entertainer: "entertainer",
  hustler: "mogul",
};

export interface MilestoneProgress extends Milestone {
  value: number;
  done: boolean;
}

export function evaluateAmbition(id: string, facts: AmbitionFacts): { ambition: Ambition; milestones: MilestoneProgress[]; next: MilestoneProgress | null; done: number } | null {
  const a = ambitionById(id);
  if (!a) return null;
  const milestones = a.milestones.map((m) => ({ ...m, value: facts[m.metric], done: facts[m.metric] >= m.target }));
  return { ambition: a, milestones, next: milestones.find((m) => !m.done) ?? null, done: milestones.filter((m) => m.done).length };
}
