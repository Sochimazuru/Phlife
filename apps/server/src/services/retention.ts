// Data retention: what PHLife keeps, for how long (the schedule the privacy notice and docs/RETENTION.md
// describe), and the daily clean-up that applies it. Deleting is irreversible, so a server only deletes when
// RETENTION_ENFORCE=true; otherwise each run counts what it would remove and logs that (a dry run).
import type { Queryable } from "../db/adapter";

export const RETENTION = {
  /** Raw usage and health events (the admin console's charts read these; older figures aren't needed). */
  analyticsDays: 180,
  /** Notifications the player has read. */
  readNotificationsDays: 90,
  /** Notifications never opened. */
  unreadNotificationsDays: 365,
  /** Password-reset links: kept a day after they're used or expire (for abuse checks), then removed. */
  resetTokensDays: 1,
  /** Problem and security reports, once resolved or dismissed (open ones are never removed). */
  closedReportsDays: 365,
  /** Administrators' audit log. */
  adminAuditDays: 730,
} as const;

type Rule = { name: string; count: string; remove: string };

const RULES: Rule[] = [
  {
    name: "analytics_events",
    count: `SELECT count(*)::int AS n FROM analytics_events WHERE created_at < now() - interval '${RETENTION.analyticsDays} days'`,
    remove: `DELETE FROM analytics_events WHERE created_at < now() - interval '${RETENTION.analyticsDays} days'`,
  },
  {
    name: "notifications_read",
    count: `SELECT count(*)::int AS n FROM notifications WHERE read_at IS NOT NULL AND created_at < now() - interval '${RETENTION.readNotificationsDays} days'`,
    remove: `DELETE FROM notifications WHERE read_at IS NOT NULL AND created_at < now() - interval '${RETENTION.readNotificationsDays} days'`,
  },
  {
    name: "notifications_unread",
    count: `SELECT count(*)::int AS n FROM notifications WHERE read_at IS NULL AND created_at < now() - interval '${RETENTION.unreadNotificationsDays} days'`,
    remove: `DELETE FROM notifications WHERE read_at IS NULL AND created_at < now() - interval '${RETENTION.unreadNotificationsDays} days'`,
  },
  {
    name: "sessions_expired",
    count: "SELECT count(*)::int AS n FROM sessions WHERE expires_at < now()",
    remove: "DELETE FROM sessions WHERE expires_at < now()",
  },
  {
    name: "password_resets_spent",
    count: `SELECT count(*)::int AS n FROM password_resets WHERE coalesce(used_at, expires_at) < now() - interval '${RETENTION.resetTokensDays} days'`,
    remove: `DELETE FROM password_resets WHERE coalesce(used_at, expires_at) < now() - interval '${RETENTION.resetTokensDays} days'`,
  },
  {
    name: "reports_closed",
    count: `SELECT count(*)::int AS n FROM public_reports WHERE status IN ('resolved', 'dismissed') AND coalesce(reviewed_at, created_at) < now() - interval '${RETENTION.closedReportsDays} days'`,
    remove: `DELETE FROM public_reports WHERE status IN ('resolved', 'dismissed') AND coalesce(reviewed_at, created_at) < now() - interval '${RETENTION.closedReportsDays} days'`,
  },
  {
    name: "admin_audit",
    count: `SELECT count(*)::int AS n FROM admin_audit WHERE created_at < now() - interval '${RETENTION.adminAuditDays} days'`,
    remove: `DELETE FROM admin_audit WHERE created_at < now() - interval '${RETENTION.adminAuditDays} days'`,
  },
];

export interface RetentionRun {
  at: string;
  enforced: boolean;
  /** Rows removed (enforced) or that would be removed (dry run), per rule. */
  counts: Record<string, number>;
}

export async function runRetention(db: Queryable, enforce: boolean): Promise<RetentionRun> {
  const counts: Record<string, number> = {};
  for (const r of RULES) {
    if (enforce) {
      const rows = await db.query<{ n: number }>(`WITH gone AS (${r.remove} RETURNING 1) SELECT count(*)::int AS n FROM gone`);
      counts[r.name] = Number(rows[0]?.n ?? 0);
    } else {
      const rows = await db.query<{ n: number }>(r.count);
      counts[r.name] = Number(rows[0]?.n ?? 0);
    }
  }
  return { at: new Date().toISOString(), enforced: enforce, counts };
}

/** Run once a few minutes after start and then daily; returns a stop function and the latest result. */
let latest: RetentionRun | null = null;
/** The most recent run in this process (for the admin console), or null before the first one. */
export const lastRetention = () => latest;

export function scheduleRetention(db: Queryable, enforce: boolean, log = console.log): { stop(): void; last(): RetentionRun | null } {
  let last: RetentionRun | null = null;
  const tick = async () => {
    try {
      last = await runRetention(db, enforce);
      latest = last;
      const summary = Object.entries(last.counts).map(([k, n]) => `${k} ${n}`).join(", ");
      log(`[retention] ${enforce ? "removed" : "dry run, would remove"}: ${summary}`);
    } catch (err) {
      log(`[retention] run failed (${(err as { code?: string })?.code ?? "error"})`);
    }
  };
  const first = setTimeout(() => void tick(), 5 * 60_000);
  const daily = setInterval(() => void tick(), 24 * 60 * 60_000);
  first.unref?.();
  daily.unref?.();
  return { stop: () => (clearTimeout(first), clearInterval(daily)), last: () => last };
}
