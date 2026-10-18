// Accounts: sign-up with a public username and a private email, sign-in with either, password change and
// one-time reset links. Error messages never say whether an email or username has an account (except that a
// *username* is taken at sign-up: usernames are public handles, so that is not a secret).
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { getDummyHash, hashPassword, verifyPassword } from "../auth/passwords";
import { createSession } from "../auth/sessions";
import { GameError, isUniqueViolation } from "../errors";
import { track } from "./analytics";
import type { MailMessage, Mailer } from "./mail";

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

/** Lower-case and trim. We don't strip dots or +tags: some providers treat them as distinct mailboxes. */
export const normaliseEmail = (e: string) => e.trim().toLowerCase();

// A short deny-list of the most common passwords (the full check is length; this catches the obvious ones).
const COMMON = new Set([
  "password", "password1", "password123", "12345678", "123456789", "1234567890", "qwertyuiop", "qwerty123",
  "iloveyou", "11111111", "00000000", "abcd1234", "letmein1", "welcome1", "football", "princess", "sunshine",
  "admin123", "passw0rd", "nigeria1", "phlife123", "portharcourt",
]);

export function passwordProblem(password: string, username?: string, email?: string): string | null {
  if (password.length < 8) return "Use at least 8 characters.";
  if (password.length > 128) return "Use 128 characters or fewer.";
  const p = password.toLowerCase();
  if (COMMON.has(p)) return "That password is too common. Try a short phrase instead.";
  if (username && p.includes(username.toLowerCase())) return "Don't include your username in your password.";
  if (email && p.includes(normaliseEmail(email).split("@")[0]!) && normaliseEmail(email).split("@")[0]!.length >= 4) return "Don't include your email address in your password.";
  return null;
}

const Email = z
  .string()
  .trim()
  .max(254)
  .email("Enter a valid email address.")
  .refine((e) => !/[\s<>"]/.test(e), "Enter a valid email address.");

export const RegisterInput = z
  .object({
    username: z.string().trim().regex(USERNAME_RE, "3–20 letters, numbers or underscores."),
    email: Email,
    password: z.string().max(128),
    /** PHLife is for adults: the player confirms they are 18 or older (recorded with the time). */
    adult: z.literal(true, { error: "You must be 18 or older to play PHLife." }),
  })
  .strict();

export const LoginInput = z.union([
  z.object({ identifier: z.string().trim().min(3).max(254), password: z.string().min(1).max(128) }).strict(),
  // Older clients send { username, password }.
  z.object({ username: z.string().trim().min(3).max(254), password: z.string().min(1).max(128) }).strict(),
]);

export const ForgotInput = z.object({ identifier: z.string().trim().min(3).max(254) }).strict();
export const ResetInput = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{30,100}$/), password: z.string().max(128) }).strict();
export const ChangePasswordInput = z.object({ current: z.string().min(1).max(128), next: z.string().max(128) }).strict();
export const SetEmailInput = z.object({ email: Email, password: z.string().min(1).max(128) }).strict();

export async function register(db: Db, input: z.infer<typeof RegisterInput>) {
  const problem = passwordProblem(input.password, input.username, input.email);
  if (problem) throw new GameError("weak_password", problem);
  const hash = await hashPassword(input.password);
  const email = normaliseEmail(input.email);
  return db.tx(async (q) => {
    // A username is also the player's public name, so it must not collide with an existing public name.
    const [clash] = await q.query("SELECT 1 FROM characters WHERE lower(name) = lower($1)", [input.username]);
    if (clash) throw new GameError("username_taken", "That username is taken. Try another.", 409);
    try {
      const [row] = await q.query<{ id: string }>("INSERT INTO users (username, password_hash, email, adult_confirmed_at) VALUES ($1, $2, $3, now()) RETURNING id", [input.username, hash, email]);
      return { userId: row!.id, token: await createSession(q, row!.id) };
    } catch (err) {
      // A unique violation aborts the transaction, so tell the cases apart by constraint name, not a query.
      if (isUniqueViolation(err)) {
        const constraint = String((err as { constraint?: string }).constraint ?? "");
        if (constraint.includes("email")) throw new GameError("email_unavailable", "That email can't be used for a new account. If it's yours, sign in or reset your password.", 409);
        throw new GameError("username_taken", "That username is taken. Try another.", 409);
      }
      throw err;
    }
  });
}

/** Failed sign-ins per identifier (in memory, per process). Generic errors; no account enumeration. */
const failures = new Map<string, { n: number; until: number }>();
const FAIL_WINDOW_MS = 15 * 60_000;
const FAIL_MAX = 8;
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of failures) if (v.until <= now) failures.delete(k);
}, 60_000).unref();

export async function login(db: Db, raw: z.infer<typeof LoginInput>, loose = false) {
  const identifier = ("identifier" in raw ? raw.identifier : raw.username).trim();
  const key = identifier.toLowerCase();
  const f = failures.get(key);
  if (!loose && f && f.n >= FAIL_MAX && f.until > Date.now()) throw new GameError("rate_limited", "Too many attempts. Wait a few minutes and try again.", 429);
  const byEmail = identifier.includes("@");
  const [user] = await db.query<{ id: string; username: string; password_hash: string }>(
    byEmail
      ? "SELECT id, username, password_hash FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL"
      : "SELECT id, username, password_hash FROM users WHERE lower(username) = lower($1) AND deleted_at IS NULL",
    [identifier],
  );
  const ok = await verifyPassword(raw.password, user?.password_hash ?? (await getDummyHash()));
  if (!user || !ok) {
    const cur = failures.get(key);
    failures.set(key, { n: (cur && cur.until > Date.now() ? cur.n : 0) + 1, until: Date.now() + FAIL_WINDOW_MS });
    throw new GameError("bad_credentials", "That username/email and password don't match.", 401);
  }
  failures.delete(key);
  // Housekeeping: expired sessions for this user.
  await db.query("DELETE FROM sessions WHERE user_id = $1 AND expires_at <= now()", [user.id]);
  return { userId: user.id, username: user.username, token: await createSession(db, user.id) };
}

export async function accountInfo(q: Queryable, userId: string) {
  const [u] = await q.query<{ username: string; email: string | null; created_at: unknown }>("SELECT username, email, created_at FROM users WHERE id = $1", [userId]);
  if (!u) throw new GameError("not_found", "Account not found.", 404);
  return { username: u.username, email: u.email, createdAt: new Date(String(u.created_at)).toISOString() };
}

/** Change password: verifies the current one, then signs out every other session. */
export async function changePassword(db: Db, userId: string, input: z.infer<typeof ChangePasswordInput>) {
  const [u] = await db.query<{ username: string; email: string | null; password_hash: string }>("SELECT username, email, password_hash FROM users WHERE id = $1", [userId]);
  if (!u || !(await verifyPassword(input.current, u.password_hash))) throw new GameError("bad_credentials", "Your current password isn't right.", 401);
  const problem = passwordProblem(input.next, u.username, u.email ?? undefined);
  if (problem) throw new GameError("weak_password", problem);
  const hash = await hashPassword(input.next);
  return db.tx(async (q) => {
    await q.query("UPDATE users SET password_hash = $2 WHERE id = $1", [userId, hash]);
    await q.query("DELETE FROM sessions WHERE user_id = $1", [userId]);
    return { token: await createSession(q, userId) };
  });
}

export async function setEmail(db: Db, userId: string, input: z.infer<typeof SetEmailInput>) {
  const [u] = await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [userId]);
  if (!u || !(await verifyPassword(input.password, u.password_hash))) throw new GameError("bad_credentials", "Your password isn't right.", 401);
  try {
    await db.query("UPDATE users SET email = $2, email_verified_at = NULL WHERE id = $1", [userId, normaliseEmail(input.email)]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("email_unavailable", "That email can't be used. Try another.", 409);
    throw err;
  }
  return accountInfo(db, userId);
}

export const RESET_TTL_MS = 30 * 60_000;

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The reset email: plain text first, with a simple HTML version of the same words. */
export function resetEmail(to: string, username: string, link: string): MailMessage {
  const text = `Hi ${username},\n\nUse this link within 30 minutes to choose a new PHLife password:\n${link}\n\nThe link works once. If you didn't ask for this, you can ignore this email: your password stays the same.\n\nPHLife · support@phlife.app`;
  const html = `<p>Hi ${esc(username)},</p><p>Use this link within 30 minutes to choose a new PHLife password:</p><p><a href="${esc(link)}">Choose a new password</a></p><p>The link works once. If you didn't ask for this, you can ignore this email: your password stays the same.</p><p style="color:#64748b">PHLife · support@phlife.app</p>`;
  return { to, subject: "Reset your PHLife password", text, html };
}

/** Issue a reset token for an account (used by the mailer path and by the operator CLI). */
export async function issueResetToken(q: Queryable, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await q.query("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [sha256(token), userId, new Date(Date.now() + RESET_TTL_MS)]);
  return token;
}

/**
 * "Forgot password": always answers the same way. If mail delivery is configured and an account with an
 * email matches, a one-time link is sent; otherwise nothing happens (and nothing is logged). The email goes
 * out after the answer (never awaited here), so a matching account doesn't answer more slowly than a missing
 * one; each outcome is counted (mail.sent / mail.failed) without the address, the link or the error text.
 */
export async function forgot(db: Db, mailer: Mailer, publicBaseUrl: string, input: z.infer<typeof ForgotInput>) {
  if (!mailer.enabled) return { delivery: "unavailable" as const };
  const id = input.identifier.trim();
  const [u] = await db.query<{ id: string; email: string | null; username: string }>(
    id.includes("@") ? "SELECT id, email, username FROM users WHERE lower(email) = lower($1) AND deleted_at IS NULL" : "SELECT id, email, username FROM users WHERE lower(username) = lower($1) AND deleted_at IS NULL",
    [id],
  );
  if (u?.email) {
    // At most three live tokens per account.
    const [n] = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM password_resets WHERE user_id = $1 AND used_at IS NULL AND expires_at > now()", [u.id]);
    if ((n?.n ?? 0) < 3) {
      const token = await issueResetToken(db, u.id);
      const userId = u.id;
      void mailer
        .send(resetEmail(u.email, u.username, `${publicBaseUrl}/reset?token=${token}`))
        .then(
          () => track(db, "mail.sent", userId, { kind: "reset" }),
          (err: unknown) => {
            const code = (err as { code?: unknown; responseCode?: unknown })?.responseCode ?? (err as { code?: unknown })?.code ?? "error";
            console.warn(`[mail] password reset email failed (${String(code).slice(0, 24)})`);
            return track(db, "mail.failed", userId, { kind: "reset", code: String(code).slice(0, 24) });
          },
        );
    }
  }
  return { delivery: "sent_if_matched" as const };
}

export async function resetPassword(db: Db, input: z.infer<typeof ResetInput>) {
  return db.tx(async (q) => {
    const [r] = await q.query<{ user_id: string; username: string; email: string | null }>(
      `SELECT r.user_id, u.username, u.email FROM password_resets r JOIN users u ON u.id = r.user_id
       WHERE r.token_hash = $1 AND r.used_at IS NULL AND r.expires_at > now() AND u.deleted_at IS NULL FOR UPDATE OF r`,
      [sha256(input.token)],
    );
    if (!r) throw new GameError("bad_token", "This reset link has expired or was already used. Ask for a new one.", 400);
    const problem = passwordProblem(input.password, r.username, r.email ?? undefined);
    if (problem) throw new GameError("weak_password", problem);
    await q.query("UPDATE password_resets SET used_at = now() WHERE user_id = $1 AND used_at IS NULL", [r.user_id]);
    await q.query("UPDATE users SET password_hash = $2 WHERE id = $1", [r.user_id, await hashPassword(input.password)]);
    await q.query("DELETE FROM sessions WHERE user_id = $1", [r.user_id]);
    return { userId: r.user_id, username: r.username, token: await createSession(q, r.user_id) };
  });
}
