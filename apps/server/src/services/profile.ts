import { HOMES, businessLevel, employeeRank, freelanceLevel, standTier, type Appearance, type HomeId, type StandTierId } from "@phlife/shared";

export interface PublicProfile {
  userId: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  home: string;
  titles: { employee: string; freelance: string; business: string };
  memberSince: string;
}

/** Shape a characters row into the fields other players may see. */
export function publicProfile(r: Record<string, unknown>): PublicProfile {
  const home = HOMES.find((h) => h.id === (r.home as HomeId));
  return {
    userId: String(r.user_id),
    name: String(r.name),
    appearance: r.appearance as Appearance,
    outfit: String(r.outfit),
    home: home?.name ?? "Resident",
    titles: {
      employee: employeeRank(Number(r.xp_employee)).title,
      freelance: `Freelancer level ${freelanceLevel(Number(r.xp_freelance))}`,
      business: `${standTier(r.stand_tier as StandTierId).name} · level ${businessLevel(Number(r.xp_business))}`,
    },
    memberSince: new Date(r.created_at as string).toISOString().slice(0, 10),
  };
}
