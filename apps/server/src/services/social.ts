import { z } from "zod";
import type { Queryable } from "../db/adapter";
import { GameError } from "../errors";

export const BlockInput = z.object({ userId: z.string().uuid(), block: z.boolean() }).strict();
export const ReportInput = z
  .object({
    userId: z.string().uuid(),
    reason: z.enum(["harassment", "hate", "spam", "scam", "inappropriate", "other"]),
    note: z.string().max(300).optional(),
    message: z.string().max(300).optional(),
  })
  .strict();

const exists = async (q: Queryable, userId: string) =>
  (await q.query("SELECT 1 FROM users WHERE id = $1", [userId])).length > 0;

export async function setBlock(q: Queryable, userId: string, input: z.infer<typeof BlockInput>) {
  if (input.userId === userId) throw new GameError("self", "You can't block yourself.");
  if (!(await exists(q, input.userId))) throw new GameError("not_found", "Player not found.", 404);
  if (input.block) {
    await q.query("INSERT INTO blocks (user_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, input.userId]);
  } else {
    await q.query("DELETE FROM blocks WHERE user_id = $1 AND blocked_id = $2", [userId, input.userId]);
  }
}

export async function listBlocks(q: Queryable, userId: string) {
  return q.query<{ userId: string; name: string }>(
    `SELECT b.blocked_id AS "userId", coalesce(c.name, 'Unknown') AS name
     FROM blocks b LEFT JOIN characters c ON c.user_id = b.blocked_id WHERE b.user_id = $1 ORDER BY b.created_at`,
    [userId],
  );
}

export async function blockedSet(q: Queryable, userId: string): Promise<Set<string>> {
  const rows = await q.query<{ blocked_id: string }>("SELECT blocked_id FROM blocks WHERE user_id = $1", [userId]);
  return new Set(rows.map((r) => r.blocked_id));
}

export async function report(q: Queryable, userId: string, input: z.infer<typeof ReportInput>) {
  if (input.userId === userId) throw new GameError("self", "You can't report yourself.");
  if (!(await exists(q, input.userId))) throw new GameError("not_found", "Player not found.", 404);
  const [{ n }] = (await q.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1 AND created_at > now() - interval '1 hour'",
    [userId],
  )) as [{ n: number }];
  if (Number(n) >= 10) throw new GameError("limit", "Too many reports in a short time. Our team will review the ones you sent.", 429);
  await q.query("INSERT INTO reports (reporter_id, target_id, reason, context) VALUES ($1, $2, $3, $4)", [
    userId,
    input.userId,
    input.reason,
    JSON.stringify({ note: input.note ?? null, message: input.message ?? null }),
  ]);
}
