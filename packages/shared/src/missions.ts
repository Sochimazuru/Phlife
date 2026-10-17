// Starter missions. Conditions are evaluated server-side from stored counters.
import type { LifePathId } from "./lifepaths";

export interface Stats {
  foodBought: number;
  shifts: number;
  gigs: number;
  standSessions: number;
  decorPlaced: number;
  chats: number;
  rentPaid: number;
  outfitsEquipped: number;
  activities: number;
  rides: number;
  flights: number;
  streams: number;
  furniturePlaced: number;
  properties: number;
  venuesEntered: number;
  lectures: number;
  dances: number;
  radioSegments: number;
  apprenticeShifts: number;
}

export const EMPTY_STATS: Stats = {
  foodBought: 0,
  shifts: 0,
  gigs: 0,
  standSessions: 0,
  decorPlaced: 0,
  chats: 0,
  rentPaid: 0,
  outfitsEquipped: 0,
  activities: 0,
  rides: 0,
  flights: 0,
  streams: 0,
  furniturePlaced: 0,
  properties: 0,
  venuesEntered: 0,
  lectures: 0,
  dances: 0,
  radioSegments: 0,
  apprenticeShifts: 0,
};

export interface Mission {
  id: string;
  title: string;
  description: string;
  reward: number;
  /** Life-path missions can only be claimed by players on that path. */
  path?: LifePathId;
  done: (s: Stats) => boolean;
  progress: (s: Stats) => [number, number];
}

const one = (n: number): [number, number] => [Math.min(n, 1), 1];

export const MISSIONS: readonly Mission[] = [
  {
    id: "first_taste",
    title: "First taste",
    description: "Buy something to eat at Mama Ibiere's Bole Spot.",
    reward: 1_000,
    done: (s) => s.foodBought >= 1,
    progress: (s) => one(s.foodBought),
  },
  {
    id: "clock_in",
    title: "Clock in",
    description: "Complete any earning action: a yard shift, a gig or a stand session.",
    reward: 1_500,
    done: (s) => s.shifts + s.gigs + s.standSessions >= 1,
    progress: (s) => one(s.shifts + s.gigs + s.standSessions),
  },
  {
    id: "make_it_home",
    title: "Make it home",
    description: "Place a decoration in your room.",
    reward: 1_000,
    done: (s) => s.decorPlaced >= 1,
    progress: (s) => one(s.decorPlaced),
  },
  {
    id: "hello_neighbours",
    title: "Hello neighbours",
    description: "Say something in the neighbourhood chat.",
    reward: 500,
    done: (s) => s.chats >= 1,
    progress: (s) => one(s.chats),
  },
  {
    id: "good_tenant",
    title: "Good tenant",
    description: "Pay your rent at the housing block.",
    reward: 1_000,
    done: (s) => s.rentPaid >= 1,
    progress: (s) => one(s.rentPaid),
  },
  {
    id: "fresh_fit",
    title: "Fresh fit",
    description: "Buy and wear a new outfit.",
    reward: 1_500,
    done: (s) => s.outfitsEquipped >= 1,
    progress: (s) => one(s.outfitsEquipped),
  },
  {
    id: "three_hustles",
    title: "Three hustles",
    description: "Do at least one shift, one gig and one stand session.",
    reward: 3_000,
    done: (s) => s.shifts >= 1 && s.gigs >= 1 && s.standSessions >= 1,
    progress: (s) => [Number(s.shifts >= 1) + Number(s.gigs >= 1) + Number(s.standSessions >= 1), 3],
  },
  {
    id: "on_the_move",
    title: "On the move",
    description: "Take a keke, okada, bus or taxi anywhere in the city.",
    reward: 1_000,
    done: (s) => s.rides >= 1,
    progress: (s) => one(s.rides),
  },
  {
    id: "city_explorer",
    title: "City explorer",
    description: "Step inside five different places.",
    reward: 2_000,
    done: (s) => s.venuesEntered >= 5,
    progress: (s) => [Math.min(s.venuesEntered, 5), 5],
  },
  {
    id: "out_and_about",
    title: "Out and about",
    description: "Do three activities: gym, salon, a show, a lecture, anything.",
    reward: 1_500,
    done: (s) => s.activities >= 3,
    progress: (s) => [Math.min(s.activities, 3), 3],
  },
  {
    id: "make_it_yours",
    title: "Make it yours",
    description: "Buy a piece of furniture and place it at home.",
    reward: 1_500,
    done: (s) => s.furniturePlaced >= 1,
    progress: (s) => one(s.furniturePlaced),
  },
  {
    id: "jet_set",
    title: "Jet set",
    description: "Fly out of Port Harcourt International.",
    reward: 3_000,
    done: (s) => s.flights >= 1,
    progress: (s) => one(s.flights),
  },
  // Life-path first missions (one per path; only claimable on that path).
  { id: "path_creator", path: "creator", title: "Go live", description: "Stream from home or host a segment at Creek FM.", reward: 2_000, done: (s) => s.streams + s.radioSegments >= 1, progress: (s) => one(s.streams + s.radioSegments) },
  { id: "path_student", path: "student", title: "First lecture", description: "Attend a lecture at Uniport or RSU.", reward: 2_000, done: (s) => s.lectures >= 1, progress: (s) => one(s.lectures) },
  { id: "path_entrepreneur", path: "entrepreneur", title: "Open for business", description: "Buy stock and run your stand once.", reward: 2_000, done: (s) => s.standSessions >= 1, progress: (s) => one(s.standSessions) },
  { id: "path_professional", path: "professional", title: "First shift", description: "Work a shift at the Logistics Yard.", reward: 2_000, done: (s) => s.shifts >= 1, progress: (s) => one(s.shifts) },
  { id: "path_entertainer", path: "entertainer", title: "Own the floor", description: "Dance at Pulse Lounge.", reward: 2_000, done: (s) => s.dances >= 1, progress: (s) => one(s.dances) },
  { id: "path_hustler", path: "hustler", title: "Side hustle", description: "Finish a freelance gig or an apprentice shift.", reward: 2_000, done: (s) => s.gigs + s.apprenticeShifts >= 1, progress: (s) => one(s.gigs + s.apprenticeShifts) },
];

export const normaliseStats = (raw: unknown): Stats => {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...EMPTY_STATS };
  for (const k of Object.keys(out) as (keyof Stats)[]) {
    const v = src[k];
    out[k] = typeof v === "number" && Number.isFinite(v) ? v : 0;
  }
  return out;
};
