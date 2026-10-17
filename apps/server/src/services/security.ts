// Account security: sign out other devices, and the optional wallet PIN.
//
// The PIN protects in-game money transfers (PHLife Bank → send money). It is stored only as a scrypt hash,
// is set, changed or removed only after re-entering the account password, and locks for 15 minutes after 5
// wrong tries (counted in the database, so restarts and parallel requests can't reset it). Removing a
// forgotten PIN needs the account password; the PIN is never the password and has no default.
import { createHash } from "node:crypto";
import { z } from "zod";
import { PIN_RULES, pinProblem } from "@phlife/shared";
import type { Db, Queryable } from "../db/adapter";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { GameError } from "../errors";

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export const PinSetInput = z.object({ password: z.string().min(1).max(128), pin: z.string().max(8) }).strict();
export const PinRemoveInput = z.object({ password: z.string().min(1).max(128) }).strict();

/** Sign out every session except the one making the request. */
export async function signOutOthers(q: Queryable, userId: string, currentToken: string | undefined) {
  const rows = currentToken
    ? await q.query<{ token_hash: string }>("DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2 RETURNING token_hash", [userId, sha256(currentToken)])
    : await q.query<{ token_hash: string }>("DELETE FROM sessions WHERE user_id = $1 RETURNING token_hash", [userId]);
  return { signedOut: rows.length };
}

export async function sessionCount(q: Queryable, userId: string) {
  const [r] = await q.query<{ n: number }>("SELECT count(*)::int AS n FROM sessions WHERE user_id = $1 AND expires_at > now()", [userId]);
  return Number(r?.n ?? 0);
}

async function checkPassword(q: Queryable, userId: string, password: string) {
  const [u] = await q.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1 AND deleted_at IS NULL", [userId]);
  if (!u || !(await verifyPassword(password, u.password_hash))) throw new GameError("bad_credentials", "Your account password isn't right.", 401);
}

export async function pinStatus(q: Queryable, userId: string) {
  const [u] = await q.query<{ pin_hash: string | null; pin_locked_until: unknown }>("SELECT pin_hash, pin_locked_until FROM users WHERE id = $1", [userId]);
  const lockedUntil = u?.pin_locked_until ? new Date(String(u.pin_locked_until)) : null;
  return { enabled: Boolean(u?.pin_hash), lockedUntil: lockedUntil && lockedUntil.getTime() > Date.now() ? lockedUntil.toISOString() : null };
}

export async function setPin(db: Db, userId: string, input: z.infer<typeof PinSetInput>) {
  await checkPassword(db, userId, input.password);
  const problem = pinProblem(input.pin);
  if (problem) throw new GameError("weak_pin", problem);
  await db.query("UPDATE users SET pin_hash = $2, pin_failures = 0, pin_locked_until = NULL WHERE id = $1", [userId, await hashPassword(`pin:${input.pin}`)]);
  return pinStatus(db, userId);
}

export async function removePin(db: Db, userId: string, input: z.infer<typeof PinRemoveInput>) {
  await checkPassword(db, userId, input.password);
  await db.query("UPDATE users SET pin_hash = NULL, pin_failures = 0, pin_locked_until = NULL WHERE id = $1", [userId]);
  return pinStatus(db, userId);
}

/**
 * Check the PIN before a protected transaction (no-op when the player hasn't set one). Wrong PINs count
 * towards a lock-out; a correct PIN resets the count.
 */
export async function requirePin(db: Db, userId: string, pin: string | undefined) {
  const [u] = await db.query<{ pin_hash: string | null; pin_failures: number; pin_locked_until: unknown }>("SELECT pin_hash, pin_failures, pin_locked_until FROM users WHERE id = $1", [userId]);
  if (!u?.pin_hash) return;
  const locked = u.pin_locked_until ? new Date(String(u.pin_locked_until)).getTime() : 0;
  if (locked > Date.now()) throw new GameError("pin_locked", `Too many wrong PINs. Try again after ${new Date(locked).toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Lagos" })}.`, 429);
  if (!pin) throw new GameError("pin_required", "Enter your wallet PIN to send money.", 401);
  if (/^\d{4}$/.test(pin) && (await verifyPassword(`pin:${pin}`, u.pin_hash))) {
    if (Number(u.pin_failures) > 0) await db.query("UPDATE users SET pin_failures = 0, pin_locked_until = NULL WHERE id = $1", [userId]);
    return;
  }
  // Atomic increment; lock when the limit is reached.
  const [r] = await db.query<{ pin_failures: number }>(
    `UPDATE users SET pin_failures = pin_failures + 1,
       pin_locked_until = CASE WHEN pin_failures + 1 >= $2 THEN now() + ($3 || ' minutes')::interval ELSE pin_locked_until END
     WHERE id = $1 RETURNING pin_failures`,
    [userId, PIN_RULES.maxFailures, String(PIN_RULES.lockMinutes)],
  );
  const left = PIN_RULES.maxFailures - Number(r?.pin_failures ?? PIN_RULES.maxFailures);
  if (left <= 0) {
    await db.query("UPDATE users SET pin_failures = 0 WHERE id = $1", [userId]);
    throw new GameError("pin_locked", `Too many wrong PINs. Transfers are locked for ${PIN_RULES.lockMinutes} minutes.`, 429);
  }
  throw new GameError("pin_wrong", `That PIN isn't right. ${left} ${left === 1 ? "try" : "tries"} left before a ${PIN_RULES.lockMinutes}-minute lock.`, 401);
}
