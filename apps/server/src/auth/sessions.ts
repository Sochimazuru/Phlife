import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Queryable } from "../db/adapter";

export const SESSION_COOKIE = "phlife_session";
export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(q: Queryable, userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await q.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
    sha256(token),
    userId,
    new Date(Date.now() + SESSION_TTL_MS),
  ]);
  return token;
}

export interface SessionUser {
  id: string;
  username: string;
  role: "player" | "admin";
}

export async function userForSession(q: Queryable, token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 100) return null;
  const rows = await q.query<SessionUser>(
    `SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.deleted_at IS NULL`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function deleteSession(q: Queryable, token: string): Promise<void> {
  await q.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
}

// ---- Realtime tickets: short-lived, HMAC-signed, not stored. ----

export const TICKET_TTL_MS = 60_000;

export function signTicket(userId: string, secret: string, now = Date.now()): string {
  const exp = now + TICKET_TTL_MS;
  const body = `${userId}.${exp}`;
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

export function verifyTicket(ticket: string | null | undefined, secret: string, now = Date.now()): string | null {
  if (!ticket || ticket.length > 300) return null;
  const parts = ticket.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, mac] = parts as [string, string, string];
  const expected = createHmac("sha256", secret).update(`${userId}.${expStr}`).digest();
  const given = Buffer.from(mac, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!(Number(expStr) > now)) return null;
  return userId;
}
