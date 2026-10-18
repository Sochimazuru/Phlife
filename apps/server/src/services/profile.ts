import { HOMES, occupation, workTitles, type Appearance, type HomeId } from "@phlife/shared";

export interface PublicProfile {
  userId: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  home: string;
  /** Work the player has actually done (empty for a newcomer), and the main one. */
  work: string[];
  occupation: string | null;
  memberSince: string;
}

/** Shape a characters row into the fields other players may see. */
export function publicProfile(r: Record<string, unknown>): PublicProfile {
  const home = HOMES.find((h) => h.id === (r.home as HomeId));
  const xp = { employee: Number(r.xp_employee) || 0, freelance: Number(r.xp_freelance) || 0, business: Number(r.xp_business) || 0 };
  return {
    userId: String(r.user_id),
    name: String(r.name),
    appearance: r.appearance as Appearance,
    outfit: String(r.outfit),
    home: home?.name ?? "Resident",
    work: workTitles(xp).map((t) => t.title),
    occupation: occupation(xp),
    memberSince: new Date(r.created_at as string).toISOString().slice(0, 10),
  };
}
