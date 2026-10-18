// PHLife Bank: fictional, in-game money only. Transfers between players are atomic (both balances change in
// one transaction with both rows locked), idempotent per request id (refreshes, retries and double taps
// return the same receipt), bounded, rate-limited per day, and leave matching ledger entries on both sides
// with a shared transfer id. No real banking, deposits or card data.
import { notify } from "./notifications";
import { TRANSFER, WAT_OFFSET_MS, formatNaira, watDay } from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";
import { loadCharacter, saveCharacter } from "./character";
import { post } from "./ledger";

const RequestId = z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/);
export const BankTransferInput = z
  .object({
    to: z.string().trim().min(2).max(20),
    amount: z.number().int(),
    note: z.string().trim().max(80).optional(),
    requestId: RequestId,
    /** Wallet PIN, when the sender has set one (checked by the route before the transfer). */
    pin: z.string().max(8).optional(),
  })
  .strict();

export interface Receipt {
  id: string;
  reference: string;
  direction: "sent" | "received";
  counterparty: string;
  amount: number;
  fee: number;
  note: string | null;
  createdAt: string;
}

/** Find a resident by public name only. (Older accounts have a private username, so a lookup by username
 *  would reveal which private username belongs to which public name.) Returns only the public name. */
async function findRecipient(q: Queryable, name: string) {
  const [r] = await q.query<{ user_id: string; name: string }>(
    `SELECT c.user_id, c.name FROM characters c JOIN users u ON u.id = c.user_id
     WHERE lower(c.name) = lower($1) AND u.deleted_at IS NULL LIMIT 1`,
    [name.replace(/^@/, "")],
  );
  return r ?? null;
}

export async function lookupRecipient(db: Db, fromUserId: string, name: string) {
  const r = await findRecipient(db, name.trim());
  if (!r) return { found: false as const };
  return { found: true as const, name: r.name, self: r.user_id === fromUserId };
}

const ref = (id: string) => `PHB-${id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;

export async function bankTransfer(db: Db, fromUserId: string, input: z.infer<typeof BankTransferInput>, now = Date.now()) {
  if (!Number.isSafeInteger(input.amount) || input.amount < TRANSFER.min || input.amount > TRANSFER.max) {
    throw new GameError("bad_amount", `You can send between ${formatNaira(TRANSFER.min)} and ${formatNaira(TRANSFER.max)}.`);
  }
  return db.tx(async (q) => {
    // Idempotency: the same request id from the same sender always returns the original receipt.
    const [dup] = await q.query<Record<string, unknown>>("SELECT t.*, c.name AS to_name FROM transfers t JOIN characters c ON c.user_id = t.to_user WHERE t.from_user = $1 AND t.request_id = $2", [fromUserId, input.requestId]);
    if (dup) return { duplicate: true, receipt: toReceipt(dup, "sent", String(dup.to_name)), character: null };
    const target = await findRecipient(q, input.to);
    if (!target) throw new GameError("no_recipient", "No resident with that name.", 404);
    if (target.user_id === fromUserId) throw new GameError("self_transfer", "You can't send money to yourself.");
    // Lock both rows in a fixed order to avoid deadlocks between opposite transfers.
    const [firstId, secondId] = [fromUserId, target.user_id].sort();
    const first = await loadCharacter(q, firstId!, { lock: true, now });
    const second = await loadCharacter(q, secondId!, { lock: true, now });
    const sender = first?.userId === fromUserId ? first : second;
    const recipient = first?.userId === fromUserId ? second : first;
    if (!sender || !recipient) throw new GameError("no_character", "Create a character first.", 409);
    // Re-check after acquiring the lock: a concurrent duplicate may have committed while we waited.
    const [dup2] = await q.query<Record<string, unknown>>("SELECT * FROM transfers WHERE from_user = $1 AND request_id = $2", [fromUserId, input.requestId]);
    if (dup2) return { duplicate: true, receipt: toReceipt(dup2, "sent", recipient.name), character: null };
    const dayStart = new Date(Date.parse(`${watDay(now)}T00:00:00Z`) - WAT_OFFSET_MS);
    const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM transfers WHERE from_user = $1 AND created_at >= $2", [fromUserId, dayStart])) as [{ n: number }];
    if (Number(n) >= TRANSFER.perDay) throw new GameError("limit", `You can send money at most ${TRANSFER.perDay} times a day.`, 429);
    const [row] = await q.query<Record<string, unknown>>(
      "INSERT INTO transfers (from_user, to_user, amount, fee, note, request_id, created_at) VALUES ($1, $2, $3, 0, $4, $5, $6) RETURNING *",
      [fromUserId, recipient.userId, input.amount, input.note ?? null, input.requestId, new Date(now)],
    );
    const id = String(row!.id);
    await post(q, sender, -input.amount, "transfer.out", `xfer:${id}`, { to: recipient.userId, transfer: id });
    await post(q, recipient, input.amount, "transfer.in", `xfer:${id}`, { from: sender.userId, transfer: id });
    await saveCharacter(q, sender);
    await saveCharacter(q, recipient);
    // In the same transaction as the credit: no money, no notification; a retried request returns above.
    await notify(q, recipient.userId, {
      category: "money",
      kind: "transfer.in",
      title: `${sender.name} sent you ${formatNaira(input.amount)}`,
      body: `${input.note ? `"${input.note}" · ` : ""}Ref ${ref(id)}`,
      link: { app: "bank", detail: id },
      amount: input.amount,
      key: `xfer:${id}`,
    });
    return { duplicate: false, receipt: toReceipt(row!, "sent", recipient.name), character: null };
  });
}

function toReceipt(r: Record<string, unknown>, direction: "sent" | "received", counterparty: string): Receipt {
  const id = String(r.id);
  return {
    id,
    reference: ref(id),
    direction,
    counterparty,
    amount: Number(r.amount),
    fee: Number(r.fee),
    note: r.note == null ? null : String(r.note),
    createdAt: new Date(String(r.created_at)).toISOString(),
  };
}

export async function transferHistory(db: Db, userId: string): Promise<Receipt[]> {
  const rows = await db.query<Record<string, unknown>>(
    `SELECT t.*, cf.name AS from_name, ct.name AS to_name FROM transfers t
       JOIN characters cf ON cf.user_id = t.from_user JOIN characters ct ON ct.user_id = t.to_user
     WHERE t.from_user = $1 OR t.to_user = $1 ORDER BY t.created_at DESC LIMIT 30`,
    [userId],
  );
  return rows.map((r) => (r.from_user === userId ? toReceipt(r, "sent", String(r.to_name)) : toReceipt(r, "received", String(r.from_name))));
}
