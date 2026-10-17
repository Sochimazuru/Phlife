// Neighbours: a directory of homes whose owners chose to list them (Settings → Privacy → "List my home").
// Only public information: public name, the home's type and district, and whether visits are possible for
// you right now. No emails, usernames, real-world locations or account fields.
import { VENUES, propertyById } from "@phlife/shared";
import type { Queryable } from "../db/adapter";
import { areFriends } from "./friends";

export interface NeighbourDTO {
  userId: string;
  name: string;
  home: string;
  kind: string;
  district: string;
  door: { x: number; z: number };
  visitors: "nobody" | "friends" | "everyone";
  friend: boolean;
  /** You may knock (the owner allows you); the owner must also be at home to let you in. */
  canVisit: boolean;
  atHome: boolean;
}

/** The home a player lives in (a held property, else their rented room at the housing block). */
export async function homeOf(q: Queryable, userId: string, now = Date.now()) {
  const [c] = await q.query<{ home: string; residence: string | null }>("SELECT home, residence FROM characters WHERE user_id = $1", [userId]);
  if (!c) return null;
  let prop = c.residence ? propertyById(c.residence) : undefined;
  if (prop) {
    const [h] = await q.query<{ kind: string; paid_until: unknown }>("SELECT kind, paid_until FROM property_holdings WHERE property_id = $1 AND user_id = $2", [prop.id, userId]);
    if (!h || (h.kind === "rent" && new Date(String(h.paid_until)).getTime() < now)) prop = undefined;
  }
  if (prop) return { name: prop.name, kind: prop.kind ?? (prop.tier === "luxury" ? "Luxury home" : "Home"), district: prop.district, door: prop.door };
  const block = VENUES.find((v) => v.id === "home")!;
  return { name: "New Creek Housing Block", kind: "Rented room", district: block.district, door: { x: block.door.x, z: block.door.y } };
}

export async function mayVisit(q: Queryable, visitor: string, owner: string): Promise<{ ok: boolean; reason?: string }> {
  if (visitor === owner) return { ok: true };
  const [s] = await q.query<{ visitors: string }>("SELECT visitors FROM user_settings WHERE user_id = $1", [owner]);
  const policy = (s?.visitors ?? "friends") as NeighbourDTO["visitors"];
  const blocked = await q.query("SELECT 1 FROM blocks WHERE (user_id = $1 AND blocked_id = $2) OR (user_id = $2 AND blocked_id = $1) LIMIT 1", [visitor, owner]);
  if (blocked.length) return { ok: false, reason: "You can't visit this home." };
  if (policy === "nobody") return { ok: false, reason: "This home isn't open to visitors." };
  if (policy === "friends" && !(await areFriends(q, visitor, owner))) return { ok: false, reason: "Only the owner's friends can visit. Send a friend request first." };
  return { ok: true };
}

export async function listNeighbours(q: Queryable, me: string, atHome: (userId: string) => boolean): Promise<NeighbourDTO[]> {
  const rows = await q.query<{ user_id: string; name: string; visitors: string }>(
    `SELECT s.user_id, c.name, s.visitors FROM user_settings s
     JOIN characters c ON c.user_id = s.user_id JOIN users u ON u.id = s.user_id
     WHERE s.home_listed = true AND u.deleted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.user_id = $1 AND b.blocked_id = s.user_id) OR (b.user_id = s.user_id AND b.blocked_id = $1))
     ORDER BY c.name LIMIT 100`,
    [me],
  );
  const out: NeighbourDTO[] = [];
  for (const r of rows) {
    const home = await homeOf(q, r.user_id);
    if (!home) continue;
    const friend = r.user_id !== me && (await areFriends(q, me, r.user_id));
    const policy = r.visitors as NeighbourDTO["visitors"];
    const canVisit = r.user_id !== me && (policy === "everyone" || (policy === "friends" && friend));
    out.push({ userId: r.user_id, name: r.name, home: home.name, kind: home.kind, district: home.district, door: home.door, visitors: policy, friend, canVisit, atHome: canVisit && atHome(r.user_id) });
  }
  return out;
}
