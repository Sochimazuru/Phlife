import type { Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import type { Character } from "./character";
import { ledgerContext, ledgerDetail, ledgerGroup, ledgerTitle, outfitNameFromRef, type LedgerEntryDTO, type NotifyCategory } from "@phlife/shared";
import { notify } from "./notifications";

/**
 * Ledger kinds announced straight from the entry itself (same transaction, keyed on the ledger row, amount =
 * the row's delta, so a notice can't disagree with the statement or outlive a rolled-back action). Money that
 * arrives without the player watching (a task paid when the poster approves, refunds, a top-up) is unread; a
 * receipt for the player's own home, travel, purchase or service payment is stored as already read: it's in
 * the inbox history but doesn't raise the badge or pop up, since the action showed its own confirmation.
 * Kinds announced at their own call site with richer text (transfers, shifts, Cityboy) aren't listed here.
 */
const LEDGER_NOTICES: Record<string, NotifyCategory> = {
  "task.payout": "money",
  "task.refund": "money",
  "ads.refund": "money",
  "topup.credit": "money",
  "rent.pay": "money",
  "home.move": "money",
  "property.rent": "money",
  "property.buy": "money",
  "furniture.buy": "money",
  "buy.decor": "money",
  "buy.outfit": "money",
  "bills.data": "money",
  "company.register": "money",
  "council.fee": "money",
  "ads.campaign": "money",
  "flight.fare": "trips",
  "flight.refund": "trips",
  "flight.insurance": "trips",
  "chopper.fare": "trips",
  "jet.buy": "trips",
  "jet.trip": "trips",
};

/**
 * Move money for a locked character and record it. Must run inside the same transaction that will save
 * the character. `ref` makes the entry idempotent: the same (user, kind, ref) can only be recorded once.
 */
export async function post(
  q: Queryable,
  c: Character,
  delta: number,
  kind: string,
  ref: string | null = null,
  meta: Record<string, unknown> | null = null,
): Promise<string> {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new Error(`invalid ledger delta ${delta}`);
  const next = c.cash + delta;
  if (next < 0) throw new GameError("insufficient_funds", "You don't have enough money for that.");
  let id: string;
  try {
    const [row] = await q.query<{ id: unknown }>(
      "INSERT INTO ledger (user_id, delta, balance_after, kind, ref, meta) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [c.userId, delta, next, kind, ref, meta ? JSON.stringify(meta) : null],
    );
    id = String(row!.id);
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("already_done", "That has already been claimed.", 409);
    throw err;
  }
  c.cash = next;
  const category = LEDGER_NOTICES[kind];
  if (category) {
    const ctx = ledgerContext(kind, meta);
    await notify(q, c.userId, { category, kind: `ledger.${kind}`, title: ledgerTitle(kind, delta, ctx), body: ledgerDetail(kind, ctx) ?? "", link: { app: "bank" }, amount: delta, key: `ledger:${id}`, read: delta < 0 });
  }
  /** The ledger row's id (notifications key on it, so one entry can only ever be announced once). */
  return id;
}

/** The player's wallet statement: friendly titles, public counterparty names only, newest first. */
export async function recentLedger(q: Queryable, userId: string, limit: number): Promise<LedgerEntryDTO[]> {
  const rows = await q.query<{ id: unknown; delta: unknown; balance_after: unknown; kind: string; ref: string | null; meta: unknown; created_at: unknown }>(
    "SELECT id, delta, balance_after, kind, ref, meta, created_at FROM ledger WHERE user_id = $1 ORDER BY id DESC LIMIT $2",
    [userId, limit],
  );
  const metaOf = (m: unknown): Record<string, unknown> => (m && typeof m === "object" ? (m as Record<string, unknown>) : typeof m === "string" ? safeJson(m) : {});
  // Counterparties of transfers and tasks are shown by their public (character) name.
  const ids = new Set<string>();
  for (const r of rows) {
    const m = metaOf(r.meta);
    for (const k of ["to", "from", "counterparty"]) if (typeof m[k] === "string") ids.add(m[k] as string);
  }
  const names = new Map<string, string>();
  if (ids.size) {
    const list = [...ids].filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (list.length) for (const n of await q.query<{ user_id: string; name: string }>("SELECT user_id, name FROM characters WHERE user_id = ANY($1::uuid[])", [list])) names.set(n.user_id, n.name);
  }
  return rows.map((r) => {
    const m = metaOf(r.meta);
    const other = (["to", "from", "counterparty"] as const).map((k) => (typeof m[k] === "string" ? names.get(m[k] as string) : undefined)).find(Boolean);
    const ctx = ledgerContext(r.kind, m, other ?? null);
    if (r.kind === "buy.outfit") ctx.item = outfitNameFromRef(r.ref);
    const delta = Number(r.delta);
    return {
      id: Number(r.id),
      delta,
      balanceAfter: Number(r.balance_after),
      title: ledgerTitle(r.kind, delta, ctx),
      detail: ledgerDetail(r.kind, ctx),
      group: ledgerGroup(r.kind),
      createdAt: new Date(r.created_at as string).toISOString(),
    };
  });
}

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}
