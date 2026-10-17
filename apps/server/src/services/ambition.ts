// Ambition progress, counted from authoritative tables (never from client-reported numbers).
import { AMBITION_FOR_PATH, AMBITION_IDS, ambitionById, evaluateAmbition, normaliseStats, type AmbitionFacts } from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";

export const AmbitionInput = z.object({ ambition: z.enum(AMBITION_IDS) }).strict();

const one = async (q: Queryable, sql: string, params: unknown[]) => Number((await q.query<{ n: number }>(sql, params))[0]?.n ?? 0);

export async function ambitionFacts(q: Queryable, userId: string): Promise<AmbitionFacts> {
  const [c] = await q.query<{ cash: unknown; followers: unknown; stats: unknown; xp_employee: unknown }>("SELECT cash, followers, stats, xp_employee FROM characters WHERE user_id = $1", [userId]);
  if (!c) throw new GameError("no_character", "Create a character first.", 409);
  const s = normaliseStats(c.stats);
  const [propertiesOwned, companies, hiredByPlayers, tasksDone, tasksPosted, councilBids, councilVotes, chairTerms, policiesSet] = await Promise.all([
    one(q, "SELECT count(*)::int AS n FROM property_holdings WHERE user_id = $1 AND kind = 'own'", [userId]),
    one(q, "SELECT count(*)::int AS n FROM companies WHERE owner_id = $1", [userId]),
    one(q, "SELECT count(*)::int AS n FROM employments WHERE user_id = $1", [userId]),
    one(q, "SELECT count(*)::int AS n FROM tasks WHERE worker_id = $1 AND status = 'completed'", [userId]),
    one(q, "SELECT count(*)::int AS n FROM tasks WHERE poster_id = $1", [userId]),
    one(q, "SELECT count(*)::int AS n FROM council_candidates WHERE user_id = $1", [userId]),
    one(q, "SELECT count(*)::int AS n FROM council_votes WHERE voter_id = $1", [userId]),
    one(q, "SELECT count(*)::int AS n FROM council_terms WHERE chair_id = $1 AND starts_at <= now()", [userId]),
    one(q, "SELECT count(*)::int AS n FROM council_terms WHERE chair_id = $1 AND policy <> 'status_quo'", [userId]),
  ]);
  return {
    cash: Number(c.cash),
    followers: Number(c.followers ?? 0),
    streams: s.streams,
    radioSegments: s.radioSegments,
    lectures: s.lectures,
    dances: s.dances,
    activities: s.activities,
    chats: s.chats,
    venuesEntered: s.venuesEntered,
    shifts: s.shifts,
    xpEmployee: Number(c.xp_employee ?? 0),
    gigs: s.gigs,
    standSessions: s.standSessions,
    propertiesOwned,
    companies,
    hiredByPlayers,
    tasksDone,
    tasksPosted,
    councilBids,
    councilVotes,
    chairTerms,
    policiesSet,
  };
}

/** The player's chosen ambition (or the default for their life path) with milestone progress. */
export async function ambitionProgress(db: Db, userId: string) {
  const [c] = await db.query<{ onboarding: Record<string, unknown> | null; life_path: string | null }>("SELECT onboarding, life_path FROM characters WHERE user_id = $1", [userId]);
  if (!c) throw new GameError("no_character", "Create a character first.", 409);
  const chosen = typeof c.onboarding?.ambition === "string" ? (c.onboarding.ambition as string) : null;
  const id = chosen && ambitionById(chosen) ? chosen : (AMBITION_FOR_PATH[c.life_path ?? ""] ?? null);
  if (!id) return { ambition: null, chosen: false };
  const ev = evaluateAmbition(id, await ambitionFacts(db, userId))!;
  return {
    chosen: Boolean(chosen),
    ambition: { id: ev.ambition.id, name: ev.ambition.name, pitch: ev.ambition.pitch },
    milestones: ev.milestones.map((m) => ({ id: m.id, title: m.title, how: m.how, value: Math.min(m.value, m.target), target: m.target, done: m.done })),
    next: ev.next ? ev.next.id : null,
    done: ev.done,
  };
}

export async function setAmbition(db: Db, userId: string, input: z.infer<typeof AmbitionInput>) {
  const rows = await db.query(
    "UPDATE characters SET onboarding = jsonb_set(coalesce(onboarding, jsonb_build_object('answers', '{}'::jsonb, 'skipped', true)), '{ambition}', to_jsonb($2::text)), updated_at = now() WHERE user_id = $1 RETURNING user_id",
    [userId, input.ambition],
  );
  if (!rows.length) throw new GameError("no_character", "Create a character first.", 409);
  return ambitionProgress(db, userId);
}
