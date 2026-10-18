// Notifications: a persistent inbox of genuine events. `notify` is always called inside the transaction that
// performs the event (a transfer, a friend request, a paid shift), so the notification exists only if the
// event committed, and the (user, dedupe key) uniqueness makes retries harmless. Live delivery is separate:
// after a request finishes, the HTTP layer nudges the realtime server, which sends anything new.
import { AsyncLocalStorage } from "node:async_hooks";
import { z } from "zod";
import type { NotificationDTO, NotifyCategory } from "@phlife/shared";
import type { Queryable } from "../db/adapter";

export interface NewNotification {
  category: NotifyCategory;
  kind: string;
  title: string;
  body?: string;
  link?: { app: string; detail?: string } | null;
  amount?: number | null;
  /** Identifies the underlying event (e.g. `xfer:123`); a second notify with the same key does nothing. */
  key: string;
  /** Collapse into the existing row for this key (latest text, unread again) instead of ignoring the repeat. */
  replace?: boolean;
  /** Store it as already read: a receipt kept in the inbox that doesn't raise the badge or pop up live. */
  read?: boolean;
}

type Row = { id: string; category: string; kind: string; title: string; body: string; link: unknown; amount: string | number | null; created_at: unknown; read_at: unknown };

const toDto = (r: Row): NotificationDTO => ({
  id: String(r.id),
  category: r.category as NotifyCategory,
  kind: r.kind,
  title: r.title,
  body: r.body,
  link: (r.link as NotificationDTO["link"]) ?? null,
  amount: r.amount === null || r.amount === undefined ? null : Number(r.amount),
  at: new Date(String(r.created_at)).toISOString(),
  read: r.read_at !== null && r.read_at !== undefined,
});

/** Users notified during the current HTTP request; the app nudges the realtime server for them once the
 *  response is sent (after the transaction has committed). */
export const noticeScope = new AsyncLocalStorage<Set<string>>();

export async function notify(q: Queryable, userId: string, n: NewNotification): Promise<void> {
  noticeScope.getStore()?.add(userId);
  const params = [userId, n.category, n.kind, n.title, n.body ?? "", n.link ? JSON.stringify(n.link) : null, n.amount ?? null, n.key];
  if (n.replace)
    await q.query(
      `INSERT INTO notifications (user_id, category, kind, title, body, link, amount, dedupe_key) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (user_id, dedupe_key) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, link = EXCLUDED.link, amount = EXCLUDED.amount, created_at = now(), read_at = NULL,
         id = nextval(pg_get_serial_sequence('notifications', 'id'))`,
      params,
    );
  else
    await q.query(
      "INSERT INTO notifications (user_id, category, kind, title, body, link, amount, dedupe_key, read_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9::boolean THEN now() END) ON CONFLICT (user_id, dedupe_key) DO NOTHING",
      [...params, !!n.read],
    );
}

export async function listNotifications(q: Queryable, userId: string, limit = 50) {
  const rows = await q.query<Row>("SELECT id, category, kind, title, body, link, amount, created_at, read_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT $2", [userId, limit]);
  const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId])) as [{ n: number }];
  return { notifications: rows.map(toDto), unread: Number(n) };
}

/** Unread notifications newer than `afterId` (for live delivery; receipts stored as read aren't pushed). */
export async function notificationsAfter(q: Queryable, userId: string, afterId: string) {
  const rows = await q.query<Row>("SELECT id, category, kind, title, body, link, amount, created_at, read_at FROM notifications WHERE user_id = $1 AND id > $2 AND read_at IS NULL ORDER BY id ASC LIMIT 20", [userId, afterId]);
  return rows.map(toDto);
}

export async function latestNotificationId(q: Queryable, userId: string): Promise<string> {
  const [r] = await q.query<{ id: string | null }>("SELECT max(id)::text AS id FROM notifications WHERE user_id = $1", [userId]);
  return r?.id ?? "0";
}

export const ReadInput = z.union([z.object({ ids: z.array(z.string().regex(/^\d{1,18}$/)).min(1).max(100) }).strict(), z.object({ all: z.literal(true) }).strict(), z.object({ key: z.string().min(1).max(120) }).strict()]);

export async function markRead(q: Queryable, userId: string, input: z.infer<typeof ReadInput>) {
  if ("all" in input) await q.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL", [userId]);
  else if ("key" in input) await q.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND dedupe_key = $2 AND read_at IS NULL", [userId, input.key]);
  else await q.query("UPDATE notifications SET read_at = now() WHERE user_id = $1 AND id = ANY($2::bigint[]) AND read_at IS NULL", [userId, input.ids]);
  const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND read_at IS NULL", [userId])) as [{ n: number }];
  return { unread: Number(n) };
}
