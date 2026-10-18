// Cityboy runs. The server issues a run (random seed, start time); the phone game plays that seed; the
// result is accepted once and checked against what was physically possible: distance can't exceed full
// speed for the elapsed time, coins can't exceed those on the course, and the score is recomputed here.
// Rewards are small and capped per run and per day (the client's score is never trusted).
import { notify } from "./notifications";
import { randomInt } from "node:crypto";
import { CITYBOY_REWARD, WAT_OFFSET_MS, coinsAvailable, formatNaira, maxDistance, runReward, runScore, watDay } from "@phlife/shared";
import { z } from "zod";
import type { Db } from "../db/adapter";
import { GameError } from "../errors";
import { mutate } from "./game";
import { post } from "./ledger";

export const FinishRunInput = z.object({ runId: z.string().uuid(), distance: z.number().finite().min(0).max(1_000_000), coins: z.number().int().min(0).max(100_000) }).strict();

export async function startRun(db: Db, userId: string, now = Date.now()) {
  // Abandon any unfinished run older than an hour; keep at most one open run per player.
  await db.query("UPDATE cityboy_runs SET finished_at = started_at, score = 0, distance = 0, coins = 0 WHERE user_id = $1 AND finished_at IS NULL", [userId]);
  const seed = randomInt(1, 2_000_000_000);
  const [row] = await db.query<{ id: string }>("INSERT INTO cityboy_runs (user_id, seed, started_at) VALUES ($1, $2, $3) RETURNING id", [userId, seed, new Date(now)]);
  return { runId: row!.id, seed };
}

export async function finishRun(db: Db, userId: string, input: z.infer<typeof FinishRunInput>, now = Date.now()) {
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [run] = await q.query<Record<string, unknown>>("SELECT * FROM cityboy_runs WHERE id = $1 AND user_id = $2 FOR UPDATE", [input.runId, userId]);
      if (!run) throw new GameError("not_found", "Run not found.", 404);
      if (run.finished_at) throw new GameError("already_done", "This run has already been submitted.", 409);
      const elapsed = (now - new Date(String(run.started_at)).getTime()) / 1000;
      const possible = maxDistance(elapsed + 2); // 2 s of slack for latency
      const seed = Number(run.seed);
      // Out-of-bounds claims are clamped to what was possible, never rewarded beyond it.
      const distance = Math.min(Math.floor(input.distance), Math.floor(possible));
      const coins = Math.min(input.coins, coinsAvailable(seed, distance));
      const score = runScore(distance, coins);
      const dayStart = new Date(Date.parse(`${watDay(now)}T00:00:00Z`) - WAT_OFFSET_MS);
      const [{ s }] = (await q.query<{ s: number }>("SELECT coalesce(sum(reward), 0)::int AS s FROM cityboy_runs WHERE user_id = $1 AND finished_at >= $2", [userId, dayStart])) as [{ s: number }];
      const reward = Math.max(0, Math.min(runReward(distance, coins), CITYBOY_REWARD.maxPerDay - Number(s)));
      await q.query("UPDATE cityboy_runs SET finished_at = $2, score = $3, distance = $4, coins = $5, reward = $6 WHERE id = $1", [run.id, new Date(now), score, distance, coins, reward]);
      if (reward > 0) {
        await post(q, c, reward, "cityboy.reward", `cityboy:${String(run.id)}`, { score });
        await notify(q, c.userId, { category: "games", kind: "cityboy.reward", title: `Cityboy: +${formatNaira(reward)}`, body: `${distance} m, ${coins} coins, score ${score}.`, link: { app: "cityboy" }, amount: reward, key: `cityboy:${String(run.id)}` });
      }
      const [{ best }] = (await q.query<{ best: number }>("SELECT coalesce(max(score), 0)::int AS best FROM cityboy_runs WHERE user_id = $1", [userId])) as [{ best: number }];
      return { score, distance, coins, reward, best: Number(best), clamped: distance < Math.floor(input.distance) || coins < input.coins };
    },
    now,
  );
  return { character, result, message: result.reward > 0 ? `Run over: ${result.score} points, +${formatNaira(result.reward)}.` : `Run over: ${result.score} points.` };
}

export async function cityboyBoard(db: Db, userId: string) {
  const top = await db.query<{ name: string; best: number }>(
    // Test accounts (users.is_test) never appear on the public leaderboard.
    "SELECT c.name, max(r.score)::int AS best FROM cityboy_runs r JOIN characters c ON c.user_id = r.user_id JOIN users u ON u.id = r.user_id WHERE r.score > 0 AND NOT u.is_test GROUP BY c.name ORDER BY best DESC LIMIT 10",
  );
  const [{ best }] = (await db.query<{ best: number }>("SELECT coalesce(max(score), 0)::int AS best FROM cityboy_runs WHERE user_id = $1", [userId])) as [{ best: number }];
  return { top: top.map((t) => ({ name: t.name, best: Number(t.best) })), best: Number(best), rules: CITYBOY_REWARD };
}
