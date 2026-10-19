// Retention: the dry run only counts; enforcing removes exactly what's past its period and nothing else.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { RETENTION, runRetention } from "../src/services/retention";
import { bootServer, newPlayer } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

describe("retention clean-up", () => {
  it("counts in a dry run, then removes only rows past their period", async () => {
    const p = await newPlayer(srv.url);
    const q = (sql: string, args: unknown[] = []) => srv.db.query(sql, args);
    const old = `now() - interval '${RETENTION.analyticsDays + 1} days'`;
    await q(`INSERT INTO analytics_events (event_id, name, category, source, user_id, created_at) VALUES ('ret-old', 'ws.connect', 'health', 'server', $1, ${old}), ('ret-new', 'ws.connect', 'health', 'server', $1, now())`, [p.userId]);
    await q(`INSERT INTO notifications (user_id, category, kind, title, dedupe_key, created_at, read_at) VALUES
      ($1, 'system', 't', 'old read', 'ret:r1', now() - interval '${RETENTION.readNotificationsDays + 1} days', now()),
      ($1, 'system', 't', 'old unread', 'ret:u1', now() - interval '${RETENTION.readNotificationsDays + 1} days', NULL),
      ($1, 'system', 't', 'new read', 'ret:r2', now(), now())`, [p.userId]);
    await q("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('ret-expired-hash', $1, now() - interval '1 hour')", [p.userId]);
    const count = async () => (await q("SELECT (SELECT count(*)::int FROM analytics_events WHERE event_id LIKE 'ret-%') AS a, (SELECT count(*)::int FROM notifications WHERE dedupe_key LIKE 'ret:%') AS n, (SELECT count(*)::int FROM sessions WHERE user_id = $1) AS s", [p.userId]))[0] as { a: number; n: number; s: number };
    const before = await count();
    const dry = await runRetention(srv.db, false);
    expect(dry.enforced).toBe(false);
    expect(dry.counts.analytics_events).toBeGreaterThanOrEqual(1);
    expect(await count()).toEqual(before); // nothing deleted
    const done = await runRetention(srv.db, true);
    expect(done.counts.notifications_read).toBeGreaterThanOrEqual(1);
    const after = await count();
    expect(after.a).toBe(before.a - 1); // only the old event
    expect(after.n).toBe(before.n - 1); // the old read one; the unread one is kept for a year
    expect(after.s).toBe(before.s - 1); // the expired session; the live one stays
    expect((await q("SELECT 1 FROM users WHERE id = $1", [p.userId])).length).toBe(1); // accounts untouched
  });
});
