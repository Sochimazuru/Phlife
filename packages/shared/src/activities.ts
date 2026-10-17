// Venue activities: one data-driven catalogue, executed and validated only on the server
// (apps/server/src/services/activities.ts). The client sends the activity id and, for mini-games, a
// self-reported score that the server clamps and weighs lightly.
import type { VenueKind } from "./world/types";

export type SkillId = "fitness" | "style" | "study" | "social" | "civic" | "creator" | "music";

export const SKILLS: readonly { id: SkillId; name: string }[] = [
  { id: "fitness", name: "Fitness" },
  { id: "style", name: "Style" },
  { id: "study", name: "Study" },
  { id: "social", name: "Social" },
  { id: "civic", name: "Civic" },
  { id: "creator", name: "Creator" },
  { id: "music", name: "Music" },
];

export interface ActivityDef {
  id: string;
  venue: VenueKind;
  name: string;
  description: string;
  /** Money paid by the player (0 = free). */
  cost: number;
  /** Money earned (jobs). With `scoreBonus`, up to this much extra from a mini-game score. */
  pay?: number;
  scoreBonus?: number;
  energy: number; // + restores, − costs
  fullness?: number;
  mood?: number;
  skills?: Partial<Record<SkillId, number>>;
  followers?: number;
  cooldownMin: number;
  /** Minimum skill level to take part. */
  requires?: Partial<Record<SkillId, number>>;
  /** Only while a scheduled event is on (see isShowLive). */
  needsShow?: boolean;
  /** A short client mini-game feeds `score` (0–100). */
  minigame?: "rhythm" | "taps";
}

export const ACTIVITIES: readonly ActivityDef[] = [
  // Gym
  { id: "gym_workout", venue: "gym", name: "Weights session", description: "Bench, squats and dumbbells with a coach.", cost: 1_500, energy: -15, fullness: -8, mood: 8, skills: { fitness: 10 }, cooldownMin: 20 },
  { id: "gym_cardio", venue: "gym", name: "Cardio", description: "Treadmill intervals.", cost: 800, energy: -10, fullness: -5, mood: 5, skills: { fitness: 5 }, cooldownMin: 10 },
  // Salon
  { id: "salon_cut", venue: "salon", name: "Haircut", description: "Fresh cut, clean line-up.", cost: 3_000, energy: 0, mood: 10, skills: { style: 15 }, cooldownMin: 360 },
  { id: "salon_braids", venue: "salon", name: "Braids / styling", description: "Knotless braids, twists or a full style.", cost: 8_000, energy: -5, mood: 15, skills: { style: 30 }, cooldownMin: 720 },
  // Viewing centre
  { id: "watch_match", venue: "viewing", name: "Watch the match", description: "Big screen, loud room, one ticket.", cost: 500, energy: -2, mood: 12, skills: { social: 5 }, cooldownMin: 30 },
  // Faith (always free and optional)
  { id: "church_service", venue: "church", name: "Join the service", description: "Sit in for worship and the sermon.", cost: 0, energy: 0, mood: 10, skills: { social: 4, civic: 2 }, cooldownMin: 720 },
  { id: "church_volunteer", venue: "church", name: "Volunteer clean-up", description: "Help set up and tidy the hall.", cost: 0, energy: -10, mood: 5, skills: { civic: 8 }, cooldownMin: 360 },
  { id: "mosque_prayer", venue: "mosque", name: "Join prayers", description: "Join the congregation for prayers.", cost: 0, energy: 0, mood: 10, skills: { social: 3, civic: 2 }, cooldownMin: 240 },
  { id: "mosque_lunch", venue: "mosque", name: "Community lunch", description: "Share a meal served to the community.", cost: 0, energy: 0, fullness: 25, mood: 6, skills: { social: 5 }, cooldownMin: 720 },
  // Health and safety
  { id: "clinic_checkup", venue: "hospital", name: "Check-up", description: "Vitals, advice and a short rest.", cost: 2_000, energy: 25, mood: 5, cooldownMin: 120 },
  { id: "clinic_treatment", venue: "hospital", name: "Treatment", description: "Proper care when you're run down.", cost: 6_000, energy: 60, fullness: 10, mood: 8, cooldownMin: 360 },
  { id: "police_report", venue: "police", name: "Report an incident", description: "File an in-game incident report.", cost: 0, energy: -2, skills: { civic: 5 }, cooldownMin: 30 },
  { id: "police_safety", venue: "police", name: "Community safety talk", description: "Road safety and staying safe at night.", cost: 0, energy: -5, mood: 2, skills: { civic: 10 }, cooldownMin: 360 },
  { id: "fic_literacy", venue: "fic", name: "Financial literacy session", description: "Budgeting, savings and spotting scams.", cost: 0, energy: -6, skills: { civic: 6, study: 4 }, cooldownMin: 360 },
  { id: "fic_quiz", venue: "fic", name: "Scam-awareness quiz", description: "Answer quick questions; a small prize for a good score.", cost: 0, pay: 0, scoreBonus: 800, energy: -3, skills: { civic: 4 }, cooldownMin: 1440, minigame: "taps" },
  // Hotel
  { id: "hotel_room", venue: "hotel", name: "Book a room for the night", description: "A full, quiet rest in a proper bed.", cost: 25_000, energy: 100, mood: 20, cooldownMin: 720 },
  { id: "hotel_drink", venue: "hotel", name: "Lobby drink", description: "Chapman by the window.", cost: 1_200, energy: 3, fullness: 4, mood: 6, cooldownMin: 15 },
  // Nightlife and media
  { id: "club_dance", venue: "club", name: "Dance", description: "Hit the floor. Keep the beat.", cost: 1_000, energy: -8, mood: 12, skills: { social: 6, music: 3 }, cooldownMin: 10, minigame: "rhythm" },
  { id: "club_danceoff", venue: "club", name: "Dance-off", description: "Battle the floor for a prize.", cost: 1_500, pay: 0, scoreBonus: 4_000, energy: -12, mood: 8, skills: { social: 4, music: 6 }, cooldownMin: 45, minigame: "rhythm" },
  { id: "club_zobo", venue: "club", name: "Zobo", description: "Cold zobo from the bar.", cost: 500, energy: 2, fullness: 3, mood: 4, cooldownMin: 5 },
  { id: "club_chapman", venue: "club", name: "Chapman", description: "The classic.", cost: 1_200, energy: 3, fullness: 5, mood: 6, cooldownMin: 5 },
  { id: "arena_concert", venue: "arena", name: "Watch the show", description: "A live set on the hour. Ticket at the door.", cost: 3_000, energy: -6, mood: 25, skills: { social: 10, music: 5 }, cooldownMin: 40, needsShow: true },
  { id: "radio_segment", venue: "radio", name: "Host a segment", description: "Talk, take calls, play the hits.", cost: 0, pay: 3_500, scoreBonus: 1_500, energy: -12, fullness: -4, mood: 4, skills: { creator: 8, social: 4 }, followers: 40, cooldownMin: 30, minigame: "taps" },
  { id: "radio_jingle", venue: "radio", name: "Voice a jingle", description: "Record a 15-second ad read.", cost: 0, pay: 2_500, energy: -8, skills: { creator: 4, music: 3 }, followers: 10, cooldownMin: 20 },
  // Education
  { id: "uni_lecture", venue: "university", name: "Attend a lecture", description: "Take notes, ask one good question.", cost: 0, energy: -8, fullness: -4, mood: 1, skills: { study: 10 }, cooldownMin: 15 },
  { id: "uni_study", venue: "university", name: "Library study", description: "Quiet revision in the library corner.", cost: 0, energy: -6, skills: { study: 6 }, cooldownMin: 10 },
  { id: "uni_tutor", venue: "university", name: "Tutoring job", description: "Help first-years with maths. Pays per session.", cost: 0, pay: 3_000, energy: -10, fullness: -5, skills: { study: 3, social: 3 }, cooldownMin: 30, requires: { study: 30 } },
  // Work
  { id: "mechanic_shift", venue: "mechanic", name: "Apprentice shift", description: "Oil changes, brake pads and a lot of learning.", cost: 0, pay: 2_800, energy: -15, fullness: -8, mood: -2, cooldownMin: 30 },
  { id: "network_meetup", venue: "hub", name: "Freelancer meetup", description: "Swap tips and leads with other freelancers.", cost: 0, energy: -4, mood: 4, skills: { social: 6, creator: 2 }, cooldownMin: 60 },
  // Park
  { id: "park_relax", venue: "park", name: "Relax by the fountain", description: "Fresh air and a breeze.", cost: 0, energy: 6, mood: 8, cooldownMin: 20 },
  { id: "park_jog", venue: "park", name: "Jog the loop", description: "A lap around Freedom Park.", cost: 0, energy: -6, mood: 5, skills: { fitness: 4 }, cooldownMin: 15 },
  // Eastern district (Woji Road, Pleasure Park). Menus and prices are fictional game values.
  { id: "wenex_meal", venue: "wenex", name: "Order a plate", description: "A hot plate from the counter (in-game menu).", cost: 3_500, energy: 4, fullness: 45, mood: 6, cooldownMin: 45 },
  { id: "wenex_takeaway", venue: "wenex", name: "Takeaway pack", description: "Grab a pack for the road.", cost: 2_000, energy: 2, fullness: 25, mood: 3, cooldownMin: 30 },
  { id: "asiatown_meal", venue: "asiatown", name: "Sit-down meal", description: "Noodles, rice or stir-fry with friends (in-game menu).", cost: 6_000, energy: 4, fullness: 50, mood: 10, skills: { social: 3 }, cooldownMin: 60 },
  { id: "blackbox_dance", venue: "blackbox", name: "Dance on the floor", description: "DJ set on the lounge floor. Keep the beat.", cost: 1_500, energy: -8, mood: 12, skills: { social: 5, music: 3 }, cooldownMin: 10, minigame: "rhythm" },
  { id: "blackbox_mocktail", venue: "blackbox", name: "Mocktail", description: "Something cold and colourful.", cost: 1_000, energy: 2, fullness: 3, mood: 5, cooldownMin: 5 },
  { id: "pleasure_wheel", venue: "pleasure", name: "Ride the big wheel", description: "One turn on the Ferris wheel.", cost: 1_000, energy: -1, mood: 10, skills: { social: 2 }, cooldownMin: 20 },
  { id: "pleasure_stroll", venue: "pleasure", name: "Stroll the lawns", description: "Walk the paths, people-watch.", cost: 0, energy: -3, mood: 6, skills: { fitness: 2 }, cooldownMin: 15 },
  // Southern belt landmarks (in-game activities; prices fictional)
  { id: "rsu_lecture", venue: "rsu", name: "Attend a lecture", description: "An engineering or science lecture at RSU.", cost: 0, energy: -8, fullness: -4, mood: 1, skills: { study: 10 }, cooldownMin: 15 },
  { id: "rsu_library", venue: "rsu", name: "Library study", description: "Revise in the RSU library.", cost: 0, energy: -6, skills: { study: 6 }, cooldownMin: 10 },
  { id: "rsu_tutor", venue: "rsu", name: "Tutoring job", description: "Help students with lab reports. Pays per session.", cost: 0, pay: 3_200, energy: -10, fullness: -5, skills: { study: 3, social: 3 }, cooldownMin: 30, requires: { study: 30 } },
  { id: "upth_checkup", venue: "upth", name: "Check-up", description: "Vitals and advice at the out-patient clinic.", cost: 2_500, energy: 28, mood: 5, cooldownMin: 120 },
  { id: "upth_treatment", venue: "upth", name: "Treatment", description: "Proper care when you're run down.", cost: 7_000, energy: 65, fullness: 10, mood: 8, cooldownMin: 360 },
  { id: "mileone_food", venue: "mileone", name: "Buy food at the stalls", description: "Garri, fish and pepper from the market women.", cost: 1_200, energy: 4, fullness: 30, mood: 3, cooldownMin: 30 },
  { id: "mileone_haggle", venue: "mileone", name: "Haggle for a bargain", description: "Bargain hard; a small win for your mood.", cost: 300, energy: -3, mood: 6, skills: { social: 3 }, cooldownMin: 30 },
  { id: "abonnema_fish", venue: "abonnema", name: "Buy fresh fish", description: "Straight off the boats.", cost: 1_500, energy: 2, fullness: 28, mood: 3, cooldownMin: 30 },
  { id: "abonnema_watch", venue: "abonnema", name: "Watch the boats", description: "Sit by the creek and watch the wharf.", cost: 0, energy: 4, mood: 6, cooldownMin: 20 },
  { id: "isaacboro_relax", venue: "isaacboro", name: "Relax under the trees", description: "Shade, a breeze and a quiet bench.", cost: 0, energy: 6, mood: 8, cooldownMin: 20 },
  { id: "isaacboro_jog", venue: "isaacboro", name: "Jog the paths", description: "A few laps of the park.", cost: 0, energy: -6, mood: 5, skills: { fitness: 4 }, cooldownMin: 15 },
  { id: "govhouse_tour", venue: "govhouse", name: "Civic notice board", description: "Read the public notices at the gate.", cost: 0, energy: -2, skills: { civic: 4 }, cooldownMin: 240 },
  { id: "golf_round", venue: "golfclub", name: "Play a few holes", description: "Nine relaxed holes and a cold drink.", cost: 5_000, energy: -12, mood: 12, skills: { fitness: 4, social: 3 }, cooldownMin: 60 },
  { id: "obiwali_talk", venue: "obiwali", name: "Free civic talk", description: "A public talk on budgeting and community projects.", cost: 0, energy: -5, skills: { civic: 6, study: 3 }, cooldownMin: 360 },
  { id: "corpus_mass", venue: "corpus", name: "Attend Mass", description: "Optional and open to everyone.", cost: 0, energy: 0, mood: 10, skills: { social: 4, civic: 2 }, cooldownMin: 720 },
  { id: "corpus_volunteer", venue: "corpus", name: "Volunteer", description: "Help set up for the service.", cost: 0, energy: -10, mood: 5, skills: { civic: 8 }, cooldownMin: 360 },
  { id: "stadium_match", venue: "stadium", name: "Watch a match", description: "A ticket in the stands (fictional fixture).", cost: 1_000, energy: -4, mood: 15, skills: { social: 5 }, cooldownMin: 45 },
  { id: "refinery_safety", venue: "refinery", name: "Safety briefing at the gate", description: "What to do near pipelines and fuel depots.", cost: 0, energy: -3, skills: { civic: 5 }, cooldownMin: 720 },
  { id: "onne_watch", venue: "onne", name: "Watch the cranes", description: "Ships, containers and a lot of noise.", cost: 0, energy: 2, mood: 5, cooldownMin: 30 },
  { id: "okrika_walk", venue: "okrika", name: "Walk the pier", description: "Sea breeze at the jetty.", cost: 0, energy: 3, mood: 6, cooldownMin: 20 },
];

export const activityById = (id: string) => ACTIVITIES.find((a) => a.id === id);

/** Shows at the arena run for the first 25 minutes of every hour (West Africa Time). */
export function isShowLive(ms: number): boolean {
  const minute = Math.floor(ms / 60_000) % 60;
  return minute < 25;
}

/** Skill level from accumulated points (every 50 points = one level, max 10). */
export const skillLevel = (points: number) => Math.min(10, Math.floor(points / 50) + 1);

/** Creator level from followers. */
export const creatorLevel = (followers: number) => (followers < 100 ? 1 : followers < 500 ? 2 : followers < 2_000 ? 3 : followers < 8_000 ? 4 : 5);
