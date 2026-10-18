// One-time recovery codes: the way back into an account that deliberately has no email (an operator-created
// player such as the owner's admin account). Each code is 80 random bits, shown once when issued, stored only
// as a scrypt hash, and works once: using it sets a new password and signs out every device. Wrong codes and
// unknown usernames get the same answer, and the route is rate-limited like the other recovery routes.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { createSession } from "../auth/sessions";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";
import { passwordProblem } from "./account";

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L: easy to copy by hand

/** A code like K7QM-9XRT-2WPA-HB4N (16 characters from a 31-symbol alphabet ≈ 79 bits). */
export function newRecoveryCode(): string {
  const bytes = randomBytes(16);
  const chars = [...bytes].map((b) => ALPHABET[b % ALPHABET.length]!).join("");
  return chars.match(/.{4}/g)!.join("-");
}
const normalise = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Replace the account's unused codes with `n` new ones; the plaintext is returned once and never stored. */
export async function issueRecoveryCodes(q: Queryable, userId: string, n = 2): Promise<string[]> {
  await q.query("DELETE FROM account_recovery_codes WHERE user_id = $1 AND used_at IS NULL", [userId]);
  const codes = Array.from({ length: n }, newRecoveryCode);
  for (const c of codes) await q.query("INSERT INTO account_recovery_codes (user_id, code_hash) VALUES ($1, $2)", [userId, await hashPassword(normalise(c))]);
  return codes;
}

export const RecoverWithCodeInput = z.object({ username: z.string().trim().min(3).max(20), code: z.string().trim().min(16).max(40), password: z.string().min(1).max(128) }).strict();

export async function recoverWithCode(db: Db, input: z.infer<typeof RecoverWithCodeInput>) {
  const generic = new GameError("bad_recovery_code", "That username and recovery code don't match an unused code.", 400);
  const [u] = await db.query<{ id: string; username: string; email: string | null }>("SELECT id, username, email FROM users WHERE lower(username) = lower($1) AND deleted_at IS NULL", [input.username]);
  const codes = u ? await db.query<{ id: string; code_hash: string }>("SELECT id, code_hash FROM account_recovery_codes WHERE user_id = $1 AND used_at IS NULL", [u.id]) : [];
  let match: string | null = null;
  for (const c of codes) if (await verifyPassword(normalise(input.code), c.code_hash)) match = String(c.id);
  if (!u || !match) throw generic;
  const problem = passwordProblem(input.password, u.username, u.email ?? undefined);
  if (problem) throw new GameError("weak_password", problem);
  const hash = await hashPassword(input.password);
  return db.tx(async (q) => {
    const used = await q.query("UPDATE account_recovery_codes SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id", [match]);
    if (!used.length) throw generic; // used concurrently
    await q.query("UPDATE users SET password_hash = $2 WHERE id = $1", [u.id, hash]);
    await q.query("DELETE FROM sessions WHERE user_id = $1", [u.id]);
    const [{ left }] = (await q.query<{ left: number }>("SELECT count(*)::int AS left FROM account_recovery_codes WHERE user_id = $1 AND used_at IS NULL", [u.id])) as [{ left: number }];
    return { userId: u.id, username: u.username, token: await createSession(q, u.id), codesLeft: Number(left) };
  });
}
