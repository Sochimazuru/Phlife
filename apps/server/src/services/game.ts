import { TRANSFER, formatNaira, watDay, WAT_OFFSET_MS, type CharacterDTO } from "@phlife/shared";
import { notify } from "./notifications";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError, isCheckViolation } from "../errors";
import { ACTIONS, isActionName } from "./actions";
import { loadCharacter, saveCharacter, toDTO, type Character } from "./character";
import { activePolicy } from "./council";
import { post } from "./ledger";

async function claimedMissions(q: Queryable, userId: string): Promise<string[]> {
  const rows = await q.query<{ mission_id: string }>("SELECT mission_id FROM mission_claims WHERE user_id = $1 ORDER BY claimed_at", [userId]);
  return rows.map((r) => r.mission_id);
}

async function dto(q: Queryable, c: Character, now: number): Promise<CharacterDTO> {
  return toDTO(c, { missionsClaimed: await claimedMissions(q, c.userId), policy: await activePolicy(q, now), now });
}

export async function getCharacter(db: Db, userId: string, now = Date.now()): Promise<CharacterDTO | null> {
  return db.tx(async (q) => {
    const c = await loadCharacter(q, userId, { lock: false, now });
    return c ? dto(q, c, now) : null;
  });
}

export interface ActionOutcome {
  character: CharacterDTO;
  message: string;
  lookChanged: boolean;
}

export async function runAction(db: Db, userId: string, name: string, rawInput: unknown, now = Date.now()): Promise<ActionOutcome> {
  if (!isActionName(name)) throw new GameError("unknown_action", "Unknown action.", 404);
  const action = ACTIONS[name];
  const parsed = action.input.safeParse(rawInput ?? {});
  if (!parsed.success) throw new GameError("bad_input", "Invalid request for this action.");
  try {
    return await db.tx(async (q) => {
      const c = await loadCharacter(q, userId, { lock: true, now });
      if (!c) throw new GameError("no_character", "Create a character first.", 409);
      const policy = await activePolicy(q, now);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- input was validated by this action's own schema
      const result = await action.run({ q, c, now, policy }, parsed.data as any);
      await saveCharacter(q, c);
      return { character: await dto(q, c, now), message: result.message, lookChanged: Boolean(result.lookChanged) };
    });
  } catch (err) {
    if (isCheckViolation(err)) throw new GameError("invalid_state", "That would leave your account in an invalid state.", 409);
    throw err;
  }
}

// ---- Player-to-player transfers ----

export const TransferInput = z.object({ to: z.string().trim().min(2).max(20), amount: z.number().int(), pin: z.string().max(8).optional() }).strict();

export async function transfer(db: Db, fromUserId: string, input: z.infer<typeof TransferInput>, now = Date.now()) {
  if (input.amount < TRANSFER.min || input.amount > TRANSFER.max) {
    throw new GameError("bad_amount", `You can send between ${formatNaira(TRANSFER.min)} and ${formatNaira(TRANSFER.max)}.`);
  }
  return db.tx(async (q) => {
    const [target] = await q.query<{ user_id: string }>("SELECT user_id FROM characters WHERE lower(name) = lower($1)", [input.to]);
    if (!target) throw new GameError("no_recipient", "No resident with that name.", 404);
    if (target.user_id === fromUserId) throw new GameError("self_transfer", "You can't send money to yourself.");
    // Lock both rows in a fixed order to avoid deadlocks between opposite transfers.
    const [firstId, secondId] = [fromUserId, target.user_id].sort();
    const first = await loadCharacter(q, firstId!, { lock: true, now });
    const second = await loadCharacter(q, secondId!, { lock: true, now });
    const sender = first?.userId === fromUserId ? first : second;
    const recipient = first?.userId === fromUserId ? second : first;
    if (!sender || !recipient) throw new GameError("no_character", "Create a character first.", 409);
    const dayStart = new Date(Date.parse(`${watDay(now)}T00:00:00Z`) - WAT_OFFSET_MS);
    const [{ n }] = (await q.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM ledger WHERE user_id = $1 AND kind = 'transfer.out' AND created_at >= $2",
      [fromUserId, dayStart],
    )) as [{ n: number }];
    if (Number(n) >= TRANSFER.perDay) throw new GameError("limit", `You can send money at most ${TRANSFER.perDay} times a day.`, 429);
    await post(q, sender, -input.amount, "transfer.out", null, { to: recipient.userId });
    const ledgerId = await post(q, recipient, input.amount, "transfer.in", null, { from: sender.userId });
    await saveCharacter(q, sender);
    await saveCharacter(q, recipient);
    await notify(q, recipient.userId, { category: "money", kind: "transfer.in", title: `${sender.name} sent you ${formatNaira(input.amount)}`, link: { app: "bank" }, amount: input.amount, key: `ledger:${ledgerId}` });
    return { message: `Sent ${formatNaira(input.amount)} to ${recipient.name}.`, character: await dto(q, sender, now) };
  });
}

/** Run a change against the locked character inside one transaction, save it, and return the fresh DTO. */
export async function mutate<T>(
  db: Db,
  userId: string,
  fn: (q: Queryable, c: Character) => Promise<T>,
  now = Date.now(),
): Promise<{ result: T; character: CharacterDTO }> {
  try {
    return await db.tx(async (q) => {
      const c = await loadCharacter(q, userId, { lock: true, now });
      if (!c) throw new GameError("no_character", "Create a character first.", 409);
      const result = await fn(q, c);
      await saveCharacter(q, c);
      return { result, character: await dto(q, c, now) };
    });
  } catch (err) {
    if (isCheckViolation(err)) throw new GameError("invalid_state", "That would leave your account in an invalid state.", 409);
    throw err;
  }
}
