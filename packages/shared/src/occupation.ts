// What a player actually does for work, kept apart from the life path they were recommended or chose.
// Before this, every character's title was the yard ladder's first rung ("Yard Assistant") — even at 0 XP,
// with no shift ever worked — so the whole city read as yard assistants whatever their answers were.
import { LIFE_PATHS, type LifePathId } from "./lifepaths";
import { businessLevel, employeeRank, freelanceLevel } from "./rules";
import type { VenueKind } from "./world/types";

export interface WorkXp {
  employee: number;
  freelance: number;
  business: number;
}

export type WorkTrack = "employee" | "freelance" | "business";

/** One line per kind of work the player has actually done (nothing for work they haven't). */
export function workTitles(xp: WorkXp): { track: WorkTrack; title: string; xp: number }[] {
  const out: { track: WorkTrack; title: string; xp: number }[] = [];
  if (xp.employee > 0) out.push({ track: "employee", title: `${employeeRank(xp.employee).title}, Logistics Yard`, xp: xp.employee });
  if (xp.freelance > 0) out.push({ track: "freelance", title: `Freelancer, level ${freelanceLevel(xp.freelance)}`, xp: xp.freelance });
  if (xp.business > 0) out.push({ track: "business", title: `Bole stand owner, level ${businessLevel(xp.business)}`, xp: xp.business });
  return out;
}

/** The player's main occupation: the work they've put the most into, or null if they haven't worked yet. */
export function occupation(xp: WorkXp): string | null {
  const titles = workTitles(xp);
  if (titles.length === 0) return null;
  return titles.reduce((a, b) => (b.xp > a.xp ? b : a)).title;
}

/** "Creator path": the life path as an aim, never as a job. */
export function pathLabel(id: LifePathId | null | undefined): string | null {
  const p = LIFE_PATHS.find((x) => x.id === id);
  return p ? `${p.name} path` : null;
}

/** A short status line: what you do now, else that you're starting out on your path. */
export function statusLine(xp: WorkXp, path: LifePathId | null | undefined): string {
  const job = occupation(xp);
  if (job) return job;
  const label = pathLabel(path);
  return label ? `New in PH · ${label}` : "New in PH";
}

/**
 * Starter work that fits each path (a suggestion shown in Jobs, not an assignment). Every path keeps every job
 * open; Yard Assistant shifts remain the Professional path's way in.
 */
export const STARTER_WORK: Record<LifePathId, { venue: VenueKind; why: string }[]> = {
  professional: [{ venue: "yard", why: "Yard Assistant shifts lead to promotions" }],
  hustler: [
    { venue: "hub", why: "gigs fit a bit-of-everything week" },
    { venue: "mechanic", why: "apprentice shifts pay per shift" },
  ],
  entrepreneur: [{ venue: "buka", why: "your stand is your first business" }],
  creator: [{ venue: "radio", why: "radio segments grow your following" }],
  student: [{ venue: "university", why: "study now, tutor first-years later" }],
  entertainer: [{ venue: "radio", why: "be heard around town" }],
};
