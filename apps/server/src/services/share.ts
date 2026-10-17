// "Meet me at …" location sharing. A share is an explicit, user-created link with an unguessable token,
// an expiry and a revoke switch. It contains only what the sender chose: a public place, or a one-off
// snapshot of their current street position (never a live tracker, never a home). Previews show the label
// and the sender's public character name only.
import { randomBytes } from "node:crypto";
import { PROPERTIES, VENUES, filterChat } from "@phlife/shared";
import { z } from "zod";
import type { Db } from "../db/adapter";
import { GameError } from "../errors";

export const CreateShareInput = z
  .object({
    kind: z.enum(["place", "position"]),
    placeId: z.string().min(1).max(40).optional(),
    message: z.string().trim().max(120).optional(),
    hours: z.number().int().min(1).max(72).default(24),
  })
  .strict();

const MAX_ACTIVE = 10;

export async function createShare(db: Db, userId: string, position: { x: number; z: number } | null, input: z.infer<typeof CreateShareInput>, now = Date.now()) {
  let label: string;
  let placeId: string | null = null;
  let x: number | null = null;
  let z: number | null = null;
  if (input.kind === "place") {
    const v = VENUES.find((p) => p.id === input.placeId);
    // Homes are private: only public places can be shared.
    if (!v || v.id === "home" || PROPERTIES.some((p) => p.id === input.placeId)) throw new GameError("bad_place", "Pick a public place to share.");
    label = v.name;
    placeId = v.id;
    x = v.door.x + 0.5;
    z = v.door.y + 0.5;
  } else {
    if (!position) throw new GameError("not_outside", "Step outside to share where you are.", 409);
    label = "A spot in Port Harcourt";
    x = Math.round(position.x * 2) / 2;
    z = Math.round(position.z * 2) / 2;
  }
  let message: string | null = null;
  if (input.message) {
    const f = filterChat(input.message);
    if (!f.ok) throw new GameError("bad_message", "Please change the message.");
    message = f.text;
  }
  const [{ n }] = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM location_shares WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > $2", [userId, new Date(now)])) as [{ n: number }];
  if (Number(n) >= MAX_ACTIVE) throw new GameError("too_many", `You have ${MAX_ACTIVE} active links. Revoke one first.`, 429);
  const token = randomBytes(16).toString("base64url");
  await db.query(
    "INSERT INTO location_shares (token, user_id, kind, place_id, x, z, label, message, expires_at, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
    [token, userId, input.kind, placeId, x, z, label, message, new Date(now + input.hours * 3_600_000), new Date(now)],
  );
  return { token, label, expiresAt: new Date(now + input.hours * 3_600_000).toISOString() };
}

export async function listShares(db: Db, userId: string) {
  const rows = await db.query<Record<string, unknown>>("SELECT token, kind, label, message, expires_at, revoked_at, created_at FROM location_shares WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [userId]);
  return rows.map((r) => ({
    token: String(r.token),
    kind: String(r.kind),
    label: String(r.label),
    message: r.message == null ? null : String(r.message),
    expiresAt: new Date(String(r.expires_at)).toISOString(),
    revoked: r.revoked_at != null,
  }));
}

export async function revokeShare(db: Db, userId: string, token: string) {
  const rows = await db.query("UPDATE location_shares SET revoked_at = now() WHERE token = $1 AND user_id = $2 AND revoked_at IS NULL RETURNING token", [token, userId]);
  if (!rows.length) throw new GameError("not_found", "Link not found.", 404);
}

/** Public resolution of a share token (no login needed): label, message, sender's public name, target. */
export async function resolveShare(db: Db, token: string, now = Date.now()) {
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(token)) return null;
  const [r] = await db.query<Record<string, unknown>>(
    "SELECT s.*, c.name AS sender FROM location_shares s JOIN characters c ON c.user_id = s.user_id WHERE s.token = $1",
    [token],
  );
  if (!r || r.revoked_at != null || new Date(String(r.expires_at)).getTime() < now) return null;
  return {
    label: String(r.label),
    message: r.message == null ? null : String(r.message),
    sender: String(r.sender),
    kind: String(r.kind),
    placeId: r.place_id == null ? null : String(r.place_id),
    x: Number(r.x),
    z: Number(r.z),
    expiresAt: new Date(String(r.expires_at)).toISOString(),
  };
}
