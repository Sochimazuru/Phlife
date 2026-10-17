// Venue activities (gym, salon, club, lectures, faith, clinic …). The client sends an activity id and, for
// mini-games, a 0–100 score; everything else — price, pay, needs, skills, cooldown, presence — is decided here.
import { activityById, clampNeed, formatNaira, isShowLive, skillLevel, type CharacterDTO, type SkillId } from "@phlife/shared";
import { z } from "zod";
import type { Db } from "../db/adapter";
import { GameError } from "../errors";
import type { World } from "../realtime/world";
import { addMood, moodPay, requireCooldown, setCooldown } from "./character";
import { mutate } from "./game";
import { post } from "./ledger";

export const ActivityInput = z.object({ score: z.number().int().min(0).max(100).optional() }).strict();

const STAT_FOR: Record<string, "lectures" | "dances" | "radioSegments" | "apprenticeShifts"> = {
  uni_lecture: "lectures",
  rsu_lecture: "lectures",
  club_dance: "dances",
  club_danceoff: "dances",
  radio_segment: "radioSegments",
  mechanic_shift: "apprenticeShifts",
};

export async function doActivity(
  db: Db,
  world: Pick<World, "atVenue">,
  userId: string,
  activityId: string,
  input: z.infer<typeof ActivityInput>,
  now = Date.now(),
): Promise<{ character: CharacterDTO; message: string }> {
  const a = activityById(activityId);
  if (!a) throw new GameError("unknown_activity", "Unknown activity.", 404);
  if (!world.atVenue(userId, a.venue)) throw new GameError("not_here", "Go to that place first.", 409);
  if (a.needsShow && !isShowLive(now)) throw new GameError("no_show", "No show right now. Shows start on the hour and run 25 minutes.", 409);
  const score = a.minigame ? (input.score ?? 0) : 0;
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      for (const [k, lvl] of Object.entries(a.requires ?? {})) {
        if (skillLevel(c.skills[k as SkillId] ?? 0) < (lvl ?? 0)) throw new GameError("locked", `You need ${k} level ${lvl} for this.`);
      }
      requireCooldown(c, `act:${a.id}`, now, a.name);
      if (a.energy < 0 && c.energy < -a.energy) throw new GameError("tired", `You need ${-a.energy} energy for that.`);
      if ((a.fullness ?? 0) < 0 && c.fullness < -(a.fullness ?? 0)) throw new GameError("hungry", "You're too hungry. Eat something first.");
      if (a.cost > 0) await post(q, c, -a.cost, "activity.pay", null, { activity: a.id });
      // Pay = base + up to scoreBonus from the mini-game. Scores are self-reported, so the bonus is small
      // relative to cost and cooldowns cap how often it can be earned.
      const earned = moodPay(c, (a.pay ?? 0) + Math.round(((a.scoreBonus ?? 0) * score) / 100));
      if (earned > 0) await post(q, c, earned, "activity.earn", null, { activity: a.id, score });
      c.energy = clampNeed(c.energy + a.energy);
      if (a.energy > 0) c.energyAt = now;
      c.fullness = clampNeed(c.fullness + (a.fullness ?? 0));
      addMood(c, a.mood ?? 0);
      for (const [k, pts] of Object.entries(a.skills ?? {})) c.skills[k as SkillId] = (c.skills[k as SkillId] ?? 0) + (pts ?? 0);
      if (a.followers) c.followers += a.followers;
      c.stats.activities += 1;
      const stat = STAT_FOR[a.id];
      if (stat) c.stats[stat] += 1;
      setCooldown(c, `act:${a.id}`, now + a.cooldownMin * 60_000);
      const bits = [a.cost ? `−${formatNaira(a.cost)}` : "", earned ? `+${formatNaira(earned)}` : "", a.mood ? `mood ${a.mood > 0 ? "+" : ""}${a.mood}` : ""].filter(Boolean);
      return `${a.name} done${bits.length ? ` (${bits.join(", ")})` : ""}.`;
    },
    now,
  );
  return { character, message: result };
}
