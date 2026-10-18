// Friends and direct messages. A friendship is one row per pair (user_a < user_b): a request from one side,
// accepted by the other. Direct messages are checked on every send: neither side has blocked the other, the
// recipient's "who can message me" setting allows it (Everyone, or Friends only), the text passes the chat
// filter, and the sender is under the rate limit. Only public names are ever returned.
import { notify } from "./notifications";
import { z } from "zod";
import { FILTER_MESSAGES, filterChat } from "@phlife/shared";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";
import { getSettings } from "./settings";

const Uuid = z.string().uuid();
export const FriendInput = z.object({ userId: Uuid }).strict();
export const FriendRespondInput = z.object({ userId: Uuid, accept: z.boolean() }).strict();
export const DmSendInput = z.object({ to: Uuid, text: z.string().min(1).max(500) }).strict();
export const DmThreadQuery = z.object({ with: Uuid });

const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]) as [string, string];
const DM_WINDOW_MS = 60_000;
const DM_MAX_PER_WINDOW = 12;
const MAX_PENDING_OUT = 30;

export type FriendState = "none" | "friends" | "requested" | "incoming";

export async function friendState(q: Queryable, me: string, other: string): Promise<FriendState> {
  const [a, b] = pair(me, other);
  const [r] = await q.query<{ status: string; requested_by: string }>("SELECT status, requested_by FROM friendships WHERE user_a = $1 AND user_b = $2", [a, b]);
  if (!r) return "none";
  if (r.status === "accepted") return "friends";
  return r.requested_by === me ? "requested" : "incoming";
}

export const areFriends = async (q: Queryable, a: string, b: string) => (await friendState(q, a, b)) === "friends";

async function blockedEitherWay(q: Queryable, a: string, b: string) {
  const rows = await q.query("SELECT 1 FROM blocks WHERE (user_id = $1 AND blocked_id = $2) OR (user_id = $2 AND blocked_id = $1) LIMIT 1", [a, b]);
  return rows.length > 0;
}

async function publicPlayer(q: Queryable, userId: string) {
  const [r] = await q.query<{ name: string }>("SELECT c.name FROM characters c JOIN users u ON u.id = c.user_id WHERE c.user_id = $1 AND u.deleted_at IS NULL", [userId]);
  return r ?? null;
}

export async function requestFriend(db: Db, me: string, other: string) {
  if (me === other) throw new GameError("self", "You can't add yourself.");
  if (!(await publicPlayer(db, other))) throw new GameError("not_found", "Player not found.", 404);
  if (await blockedEitherWay(db, me, other)) throw new GameError("blocked", "You can't add this player.", 403);
  return db.tx(async (q) => {
    const state = await friendState(q, me, other);
    if (state === "friends") return { state };
    if (state === "incoming") {
      // They already asked: adding them back accepts.
      const [a, b] = pair(me, other);
      await q.query("UPDATE friendships SET status = 'accepted', accepted_at = now() WHERE user_a = $1 AND user_b = $2", [a, b]);
      await friendAccepted(q, me, other);
      return { state: "friends" as FriendState };
    }
    if (state === "requested") return { state };
    const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM friendships WHERE requested_by = $1 AND status = 'pending'", [me])) as [{ n: number }];
    if (Number(n) >= MAX_PENDING_OUT) throw new GameError("limit", "You have too many requests waiting. Wait for some answers first.", 429);
    const [a, b] = pair(me, other);
    const made = await q.query<{ created_at: unknown }>("INSERT INTO friendships (user_a, user_b, requested_by) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING created_at", [a, b, me]);
    if (made[0]) {
      const from = await publicPlayer(q, me);
      await notify(q, other, { category: "social", kind: "friend.request", title: `${from?.name ?? "Someone"} sent you a friend request`, body: "Accept or decline it in People.", link: { app: "people", detail: me }, key: `friendreq:${me}:${new Date(String(made[0].created_at)).toISOString()}` });
    }
    return { state: "requested" as FriendState };
  });
}

export async function respondFriend(db: Db, me: string, input: z.infer<typeof FriendRespondInput>) {
  const [a, b] = pair(me, input.userId);
  const [r] = await db.query<{ status: string; requested_by: string }>("SELECT status, requested_by FROM friendships WHERE user_a = $1 AND user_b = $2", [a, b]);
  if (!r || r.status !== "pending" || r.requested_by === me) throw new GameError("not_found", "There's no request from this player.", 404);
  return db.tx(async (q) => {
    if (input.accept) {
      await q.query("UPDATE friendships SET status = 'accepted', accepted_at = now() WHERE user_a = $1 AND user_b = $2", [a, b]);
      await friendAccepted(q, me, input.userId);
    } else await q.query("DELETE FROM friendships WHERE user_a = $1 AND user_b = $2", [a, b]);
    // The request has been answered: its notification is no longer unread.
    await q.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND kind = 'friend.request' AND link->>'detail' = $2 AND read_at IS NULL", [me, input.userId]);
    return { state: (input.accept ? "friends" : "none") as FriendState };
  });
}

/** Tell the player who sent the request that it was accepted. */
async function friendAccepted(q: Queryable, accepter: string, requester: string) {
  const who = await publicPlayer(q, accepter);
  const [a, b] = pair(accepter, requester);
  const [r] = await q.query<{ accepted_at: unknown }>("SELECT accepted_at FROM friendships WHERE user_a = $1 AND user_b = $2", [a, b]);
  await notify(q, requester, { category: "social", kind: "friend.accepted", title: `${who?.name ?? "Someone"} accepted your friend request`, link: { app: "people", detail: accepter }, key: `friendacc:${accepter}:${new Date(String(r?.accepted_at ?? Date.now())).toISOString()}` });
}

/** Unfriend, or cancel a request you sent. */
export async function removeFriend(db: Db, me: string, other: string) {
  const [a, b] = pair(me, other);
  await db.query("DELETE FROM friendships WHERE user_a = $1 AND user_b = $2", [a, b]);
  return { state: "none" as FriendState };
}

export async function listFriends(q: Queryable, me: string) {
  const rows = await q.query<{ other: string; name: string; status: string; requested_by: string }>(
    `SELECT CASE WHEN f.user_a = $1 THEN f.user_b ELSE f.user_a END AS other, coalesce(c.name, 'Unknown') AS name, f.status, f.requested_by
     FROM friendships f
     LEFT JOIN characters c ON c.user_id = CASE WHEN f.user_a = $1 THEN f.user_b ELSE f.user_a END
     WHERE f.user_a = $1 OR f.user_b = $1
     ORDER BY c.name`,
    [me],
  );
  return {
    friends: rows.filter((r) => r.status === "accepted").map((r) => ({ userId: r.other, name: r.name })),
    incoming: rows.filter((r) => r.status === "pending" && r.requested_by !== me).map((r) => ({ userId: r.other, name: r.name })),
    outgoing: rows.filter((r) => r.status === "pending" && r.requested_by === me).map((r) => ({ userId: r.other, name: r.name })),
  };
}

/** Can `from` message `to`? Returns null if yes, else a reason safe to show the sender. */
export async function dmBlockedReason(q: Queryable, from: string, to: string): Promise<string | null> {
  if (from === to) return "You can't message yourself.";
  if (!(await publicPlayer(q, to))) return "Player not found.";
  if (await blockedEitherWay(q, from, to)) return "You can't message this player.";
  const s = await getSettings(q, to);
  if (s.dmPolicy === "friends" && !(await areFriends(q, from, to))) return "This player only accepts messages from friends. Send a friend request first.";
  return null;
}

export async function sendDm(db: Db, from: string, input: z.infer<typeof DmSendInput>) {
  const reason = await dmBlockedReason(db, from, input.to);
  if (reason) throw new GameError("dm_not_allowed", reason, 403);
  const f = filterChat(input.text);
  if (!f.ok) throw new GameError(`chat_${f.reason}`, FILTER_MESSAGES[f.reason]);
  const [{ n }] = (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM direct_messages WHERE sender_id = $1 AND created_at > $2", [from, new Date(Date.now() - DM_WINDOW_MS)])) as [{ n: number }];
  if (Number(n) >= DM_MAX_PER_WINDOW) throw new GameError("rate_limited", "You're sending messages too fast. Wait a moment.", 429);
  const [row] = await db.query<{ id: string; created_at: unknown }>("INSERT INTO direct_messages (sender_id, recipient_id, body) VALUES ($1, $2, $3) RETURNING id, created_at", [from, input.to, f.text]);
  const [me] = await db.query<{ name: string }>("SELECT name FROM characters WHERE user_id = $1", [from]);
  // One inbox entry per conversation, refreshed by each new message (unread again), so a chatty friend
  // doesn't fill the notification list. The Messages badge counts the messages themselves.
  await notify(db, input.to, { category: "messages", kind: "dm", title: me?.name ?? "New message", body: f.text.length > 80 ? `${f.text.slice(0, 80)}…` : f.text, link: { app: "chat", detail: from }, key: `dm:${from}`, replace: true });
  return { message: { id: String(row!.id), from, to: input.to, fromName: me?.name ?? "Someone", text: f.text, at: new Date(String(row!.created_at)).toISOString(), mine: true } };
}

/** Conversations, newest first: the other player's public name, last message and unread count. */
export async function dmInbox(q: Queryable, me: string) {
  const rows = await q.query<{ other: string; name: string; body: string; created_at: unknown; sender_id: string; unread: number }>(
    `WITH mine AS (
       SELECT *, CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS other
       FROM direct_messages WHERE sender_id = $1 OR recipient_id = $1
     ), last AS (
       SELECT DISTINCT ON (other) other, body, created_at, sender_id FROM mine ORDER BY other, created_at DESC, id DESC
     )
     SELECT l.other, coalesce(c.name, 'Unknown') AS name, l.body, l.created_at, l.sender_id,
       (SELECT count(*)::int FROM direct_messages d WHERE d.sender_id = l.other AND d.recipient_id = $1 AND d.read_at IS NULL) AS unread
     FROM last l LEFT JOIN characters c ON c.user_id = l.other
     WHERE NOT EXISTS (SELECT 1 FROM blocks b WHERE b.user_id = $1 AND b.blocked_id = l.other)
     ORDER BY l.created_at DESC LIMIT 50`,
    [me],
  );
  return rows.map((r) => ({ userId: r.other, name: r.name, last: r.body, lastMine: r.sender_id === me, at: new Date(String(r.created_at)).toISOString(), unread: Number(r.unread) }));
}

export async function dmThread(db: Db, me: string, other: string) {
  const rows = await db.query<{ id: string; sender_id: string; body: string; created_at: unknown }>(
    `SELECT id, sender_id, body, created_at FROM direct_messages
     WHERE (sender_id = $1 AND recipient_id = $2) OR (sender_id = $2 AND recipient_id = $1)
     ORDER BY created_at DESC, id DESC LIMIT 80`,
    [me, other],
  );
  await db.query("UPDATE direct_messages SET read_at = now() WHERE sender_id = $2 AND recipient_id = $1 AND read_at IS NULL", [me, other]);
  await db.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND dedupe_key = $2 AND read_at IS NULL", [me, `dm:${other}`]);
  const who = await publicPlayer(db, other);
  const reason = await dmBlockedReason(db, me, other);
  return {
    with: { userId: other, name: who?.name ?? "Unknown", friend: await friendState(db, me, other), canMessage: reason === null, reason },
    messages: rows.reverse().map((r) => ({ id: String(r.id), mine: r.sender_id === me, text: r.body, at: new Date(String(r.created_at)).toISOString() })),
  };
}
