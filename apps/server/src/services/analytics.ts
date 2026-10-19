// Product analytics and the admin dashboard's read models.
//
// Two kinds of evidence, never mixed:
//  * Authoritative figures come from the tables the game already writes (ledger, transfers, rides, flight
//    bookings, property holdings, companies, applications, CVs, Cityboy runs, mission claims, payment
//    orders). Every money figure is a ledger figure. Game naira and Flutterwave payment amounts (NGN, test
//    or live mode) are reported as separate measures and never added together.
//  * Usage events (`analytics_events`): server-observed facts (venue entered, chat message sent — never its
//    text — realtime connections, API errors) and sampled client UI events from a strict allow-list (phone
//    opened, app launched, map searched…). Client events are validated, deduplicated by event id and rate
//    limited; they're labelled as client-reported and only used for adoption counts.
import { lastRetention } from "./retention";
import { randomUUID } from "node:crypto";
import { PHONE_APPS, VENUES } from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";

export const ANALYTICS_SCHEMA_VERSION = 1;

/** Server-side events and their categories. */
const SERVER_EVENTS = {
  "session.login": "account",
  "session.register": "account",
  "ws.connect": "health",
  "ws.disconnect": "health",
  "venue.enter": "world",
  "venue.exit": "world",
  "chat.sent": "social",
  "activity.done": "world",
  "bank.transfer_rejected": "economy",
  "api.error": "health",
  "mail.sent": "health",
  "mail.failed": "health",
} as const;
export type ServerEvent = keyof typeof SERVER_EVENTS;

const appIds = PHONE_APPS.map((a) => a.id) as [string, ...string[]];
const short = z.string().max(40);
/** Coarse device details for graphics reports (no identifiers): tier, GPU family, canvas density and megapixels,
 *  the GPU's largest texture, whether the primary pointer is touch, and whether a fine pointer (pen, mouse,
 *  trackpad) is also present. */
const deviceProps = {
  quality: z.enum(["high", "medium", "low"]).optional(),
  gpu: z.enum(["apple", "adreno", "mali", "powervr", "intel", "nvidia", "amd", "software", "other"]).optional(),
  dpr: z.number().min(0.1).max(8).optional(),
  mp: z.number().min(0).max(80).optional(),
  maxTex: z.number().int().min(0).max(65536).optional(),
  touch: z.union([z.literal(0), z.literal(1)]).optional(),
  fine: z.union([z.literal(0), z.literal(1)]).optional(),
};
/** Client events: name → exact props schema. Nothing free-form, no text the player typed. */
const CLIENT_EVENTS = {
  "phone.open": { category: "phone", props: z.object({}).strict() },
  "app.launch": { category: "phone", props: z.object({ app: z.enum(appIds) }).strict() },
  "map.open": { category: "map", props: z.object({}).strict() },
  "map.search": { category: "map", props: z.object({ results: z.number().int().min(0).max(500) }).strict() },
  "map.select": { category: "map", props: z.object({ category: short }).strict() },
  "map.zoom": { category: "map", props: z.object({ dir: z.enum(["in", "out", "fit"]) }).strict() },
  "cityboy.open": { category: "cityboy", props: z.object({}).strict() },
  "share.created": { category: "share", props: z.object({ kind: z.enum(["place", "position"]) }).strict() },
  "client.error": {
    category: "health",
    props: z
      .object({
        kind: z.enum(["webgl_context_lost", "render_fault", "asset_error", "script_error", "load_failed", "load_timeout", "load_interrupted"]),
        /** Which startup stage a load failure or timeout happened in. */
        stage: z.enum(["models", "building", "graphics", "connecting"]).optional(),
        ...deviceProps,
      })
      .strict(),
  },
  /** A world load that finished, with the same device details: pairs with load_interrupted to show which
   *  tiers actually work on a device family. */
  "client.loaded": { category: "health", props: z.object({ ...deviceProps, secs: z.number().min(0).max(3600).optional() }).strict() },
  "client.reconnect": { category: "health", props: z.object({}).strict() },
} as const;
export const CLIENT_EVENT_NAMES = Object.keys(CLIENT_EVENTS) as (keyof typeof CLIENT_EVENTS)[];

export const ClientBatch = z
  .object({
    sessionId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
    events: z
      .array(
        z
          .object({
            id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
            name: z.string().max(40),
            props: z.record(z.string(), z.unknown()).default({}),
          })
          .strict(),
      )
      .min(1)
      .max(25),
  })
  .strict();

/** Record a server-observed event. Never throws (analytics must not break gameplay). */
export async function track(db: Queryable, name: ServerEvent, userId: string | null, props: Record<string, string | number | boolean> = {}): Promise<void> {
  try {
    await db.query("INSERT INTO analytics_events (event_id, schema_version, name, category, source, user_id, props) VALUES ($1, $2, $3, $4, 'server', $5, $6)", [
      `s-${randomUUID()}`,
      ANALYTICS_SCHEMA_VERSION,
      name,
      SERVER_EVENTS[name],
      userId,
      JSON.stringify(props),
    ]);
  } catch {
    /* best effort */
  }
}

/** Ingest a batch of client events: allow-listed names, exact props, idempotent by event id. */
export async function ingestClient(db: Db, userId: string, input: z.infer<typeof ClientBatch>): Promise<{ accepted: number; duplicates: number }> {
  const rows: [string, string, string, string][] = [];
  for (const e of input.events) {
    const def = CLIENT_EVENTS[e.name as keyof typeof CLIENT_EVENTS];
    if (!def) throw new GameError("bad_event", `Unknown event "${e.name}".`);
    const props = def.props.safeParse(e.props);
    if (!props.success) throw new GameError("bad_event", `Bad properties for "${e.name}".`);
    rows.push([`c-${e.id}`, e.name, def.category, JSON.stringify(props.data)]);
  }
  let accepted = 0;
  for (const [eventId, name, category, props] of rows) {
    const r = await db.query(
      "INSERT INTO analytics_events (event_id, schema_version, name, category, source, user_id, session_id, props) VALUES ($1, $2, $3, $4, 'client', $5, $6, $7) ON CONFLICT (event_id) DO NOTHING RETURNING id",
      [eventId, ANALYTICS_SCHEMA_VERSION, name, category, userId, input.sessionId, props],
    );
    accepted += r.length;
  }
  return { accepted, duplicates: rows.length - accepted };
}

// ---------------------------------------------------------------- dashboard read models

export const RangeInput = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  /** "1": count accounts tagged as test accounts (users.is_test) too. By default they're left out. */
  includeTest: z.enum(["0", "1"]).optional(),
});
export interface Range {
  from: Date;
  to: Date;
  /** Count test accounts (users.is_test) in player metrics. Default false: real players only. */
  includeTest?: boolean;
}

/**
 * SQL condition (prefixed with AND) that leaves out rows belonging to test accounts, for the user-id column
 * given. Empty when the range asks to include test accounts. Column names are fixed strings in this file,
 * never user input.
 */
export const realOnly = (r: Pick<Range, "includeTest">, col: string) => (r.includeTest ? "" : ` AND ${col} NOT IN (SELECT id FROM users WHERE is_test)`);
/** Default: the last 30 days. Ranges are capped at 366 days. */
export function toRange(q: z.infer<typeof RangeInput>, now = Date.now()): Range {
  const to = q.to && !Number.isNaN(q.to.getTime()) ? q.to : new Date(now);
  let from = q.from && !Number.isNaN(q.from.getTime()) ? q.from : new Date(to.getTime() - 30 * 86_400_000);
  if (from > to) throw new GameError("bad_range", "The start date must be before the end date.");
  if (to.getTime() - from.getTime() > 366 * 86_400_000) from = new Date(to.getTime() - 366 * 86_400_000);
  return { from, to, includeTest: q.includeTest === "1" };
}

const n = (v: unknown) => Number(v ?? 0);
type Row = Record<string, unknown>;

async function one(db: Queryable, sql: string, params: unknown[]): Promise<Row> {
  return (await db.query<Row>(sql, params))[0] ?? {};
}

/** Daily series of distinct active users (any server or client event, a login, or a ledger entry). */
async function activeSeries(db: Queryable, r: Range) {
  const rows = await db.query<{ day: string; users: number }>(
    `SELECT to_char(day, 'YYYY-MM-DD') AS day, count(DISTINCT user_id)::int AS users FROM (
       SELECT date_trunc('day', created_at) AS day, user_id FROM analytics_events WHERE created_at >= $1 AND created_at < $2 AND user_id IS NOT NULL${realOnly(r, "user_id")}
       UNION ALL
       SELECT date_trunc('day', created_at), user_id FROM ledger WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}
     ) a GROUP BY day ORDER BY day`,
    [r.from, r.to],
  );
  return rows.map((x) => ({ day: x.day, users: n(x.users) }));
}

async function distinctActive(db: Queryable, from: Date, to: Date, r: Pick<Range, "includeTest">): Promise<number> {
  const row = await one(
    db,
    `SELECT count(DISTINCT user_id)::int AS n FROM (
       SELECT user_id FROM analytics_events WHERE created_at >= $1 AND created_at < $2 AND user_id IS NOT NULL${realOnly(r, "user_id")}
       UNION ALL SELECT user_id FROM ledger WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}
     ) a`,
    [from, to],
  );
  return n(row.n);
}

export async function overview(db: Queryable, r: Range, online: number) {
  const totals = await one(db, `SELECT count(*)::int AS users, count(*) FILTER (WHERE created_at >= $1 AND created_at < $2)::int AS new_users FROM users WHERE true${realOnly(r, "id")}`, [r.from, r.to]);
  const tests = await one(db, "SELECT count(*)::int AS n FROM users WHERE is_test", []);
  const chars = await one(db, `SELECT count(*)::int AS n FROM characters WHERE true${realOnly(r, "user_id")}`, []);
  const sessions = await one(db, `SELECT count(*)::int AS logins FROM analytics_events WHERE name IN ('session.login', 'session.register') AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`, [r.from, r.to]);
  const conns = await one(db, `SELECT count(*)::int AS n FROM analytics_events WHERE name = 'ws.connect' AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`, [r.from, r.to]);
  const to = r.to;
  const day = 86_400_000;
  const [dau, wau, mau, active] = await Promise.all([
    distinctActive(db, new Date(to.getTime() - day), to, r),
    distinctActive(db, new Date(to.getTime() - 7 * day), to, r),
    distinctActive(db, new Date(to.getTime() - 30 * day), to, r),
    distinctActive(db, r.from, r.to, r),
  ]);
  // Day-7 retention for accounts created in the range that are at least 7 days old: share active again on
  // or after their 7th day. Only reported with a meaningful cohort.
  const ret = await one(
    db,
    `SELECT count(*)::int AS cohort,
            count(*) FILTER (WHERE EXISTS (
              SELECT 1 FROM ledger l WHERE l.user_id = u.id AND l.created_at >= u.created_at + interval '7 days'
              UNION ALL SELECT 1 FROM analytics_events e WHERE e.user_id = u.id AND e.created_at >= u.created_at + interval '7 days'
            ))::int AS retained
       FROM users u WHERE u.created_at >= $1 AND u.created_at < $2 AND u.created_at < now() - interval '7 days'${realOnly(r, "u.id")}`,
    [r.from, r.to],
  );
  const cohort = n(ret.cohort);
  const meta = await one(db, "SELECT value FROM analytics_meta WHERE key = 'tracking_started_at'", []);
  return {
    trackingStartedAt: meta.value ? new Date(String(meta.value)).toISOString() : null,
    /** Accounts tagged as test accounts, and whether these figures include them. */
    testAccounts: { tagged: n(tests.n), included: !!r.includeTest },
    users: n(totals.users),
    characters: n(chars.n),
    newUsers: n(totals.new_users),
    activeUsers: active,
    dau,
    wau,
    mau,
    onlineNow: online,
    logins: n(sessions.logins),
    realtimeConnections: n(conns.n),
    retentionD7: cohort >= 10 ? { cohort, retained: n(ret.retained), rate: n(ret.retained) / cohort } : { cohort, retained: n(ret.retained), rate: null },
    activeSeries: await activeSeries(db, r),
  };
}

/** Feature adoption: uses and unique users per feature, from authoritative tables where they exist. */
export async function features(db: Queryable, r: Range) {
  const p = [r.from, r.to];
  const q = async (label: string, kind: "authoritative" | "server event" | "client event", sql: string) => {
    const row = await one(db, sql, p);
    return { feature: label, kind, uses: n(row.uses), users: n(row.users) };
  };
  const ev = (name: string, kind: "server event" | "client event", extra = "") =>
    `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM analytics_events WHERE name = '${name}' ${extra} AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`;
  const list = await Promise.all([
    q("Phone opened", "client event", ev("phone.open", "client event")),
    q("Map opened", "client event", ev("map.open", "client event")),
    q("Map searches", "client event", ev("map.search", "client event")),
    q("Map destinations chosen", "client event", ev("map.select", "client event")),
    q("Cityboy runs", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM cityboy_runs WHERE started_at >= $1 AND started_at < $2${realOnly(r, "user_id")}`),
    q("Location shares", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM location_shares WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`),
    q("Venue entries", "server event", ev("venue.enter", "server event")),
    q("Homes bought or rented", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM property_holdings WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`),
    q("Furniture placed", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM furniture WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`),
    q("Rides", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM rides WHERE started_at >= $1 AND started_at < $2${realOnly(r, "user_id")}`),
    q("Flights booked", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM flight_bookings WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`),
    q("Companies created", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT owner_id)::int AS users FROM companies WHERE created_at >= $1 AND created_at < $2${realOnly(r, "owner_id")}`),
    q("Jobs posted", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT c.owner_id)::int AS users FROM vacancies v JOIN companies c ON c.id = v.company_id WHERE v.created_at >= $1 AND v.created_at < $2${realOnly(r, "c.owner_id")}`),
    q("Job applications", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT applicant_id)::int AS users FROM applications WHERE created_at >= $1 AND created_at < $2${realOnly(r, "applicant_id")}`),
    q("CVs saved", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM cvs WHERE updated_at >= $1 AND updated_at < $2${realOnly(r, "user_id")}`),
    q("Missions completed", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM mission_claims WHERE claimed_at >= $1 AND claimed_at < $2${realOnly(r, "user_id")}`),
    q("Chat messages", "server event", ev("chat.sent", "server event")),
    q("Nightlife (club and lounge activities)", "server event", ev("activity.done", "server event", "AND props->>'venue' IN ('club', 'blackbox', 'arena')")),
    q("Bank transfers", "authoritative", `SELECT count(*)::int AS uses, count(DISTINCT from_user)::int AS users FROM transfers WHERE created_at >= $1 AND created_at < $2${realOnly(r, "from_user")}`),
  ]);
  const apps = await db.query<{ app: string; uses: number; users: number }>(
    `SELECT props->>'app' AS app, count(*)::int AS uses, count(DISTINCT user_id)::int AS users FROM analytics_events WHERE name = 'app.launch' AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 2 DESC LIMIT 40`,
    p,
  );
  const trend = await db.query<{ day: string; name: string; uses: number }>(
    `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, name, count(*)::int AS uses FROM analytics_events WHERE name IN ('phone.open', 'map.open', 'venue.enter', 'chat.sent') AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1, 2 ORDER BY 1`,
    p,
  );
  return {
    features: list,
    apps: apps.map((a) => ({ app: a.app, name: PHONE_APPS.find((x) => x.id === a.app)?.name ?? a.app, uses: n(a.uses), users: n(a.users) })),
    trend: trend.map((t) => ({ day: t.day, name: t.name, uses: n(t.uses) })),
  };
}

/** Game economy, from the ledger only (game naira). */
export async function economy(db: Queryable, r: Range) {
  const p = [r.from, r.to];
  const held = await one(db, `SELECT coalesce(sum(cash), 0)::bigint AS held, count(*)::int AS characters FROM characters WHERE true${realOnly(r, "user_id")}`, []);
  const flows = await one(
    db,
    `SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::bigint AS credited, coalesce(-sum(delta) FILTER (WHERE delta < 0), 0)::bigint AS spent, count(*)::int AS entries FROM ledger WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`,
    p,
  );
  const byKind = await db.query<{ kind: string; credited: string; spent: string; entries: number }>(
    `SELECT kind, coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::bigint AS credited, coalesce(-sum(delta) FILTER (WHERE delta < 0), 0)::bigint AS spent, count(*)::int AS entries FROM ledger WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY kind ORDER BY count(*) DESC LIMIT 50`,
    p,
  );
  const xfer = await one(db, `SELECT count(*)::int AS count, coalesce(sum(amount), 0)::bigint AS volume, count(DISTINCT from_user)::int AS senders, count(DISTINCT to_user)::int AS recipients FROM transfers WHERE created_at >= $1 AND created_at < $2${realOnly(r, "from_user")}`, p);
  const rejected = await db.query<{ code: string; n: number }>(
    `SELECT props->>'code' AS code, count(*)::int AS n FROM analytics_events WHERE name = 'bank.transfer_rejected' AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 2 DESC`,
    p,
  );
  // Reconciliation: each character's cash must equal the balance after its latest ledger entry.
  const rec = await one(
    db,
    `SELECT count(*)::int AS checked,
            count(*) FILTER (WHERE l.balance_after IS DISTINCT FROM c.cash)::int AS mismatched
       FROM characters c
       LEFT JOIN LATERAL (SELECT balance_after FROM ledger WHERE user_id = c.user_id ORDER BY created_at DESC, id DESC LIMIT 1) l ON true
      WHERE l.balance_after IS NOT NULL`,
    [],
  );
  // Unusual reward activity: who collected the most from automatic rewards (daily check-in, goals, Cityboy)
  // in the range, with their share of all such rewards, so a farming loop stands out.
  const rewards = await db.query<{ username: string; total: string; entries: number; is_test: boolean }>(
    `SELECT u.username, sum(l.delta)::bigint AS total, count(*)::int AS entries, u.is_test FROM ledger l JOIN users u ON u.id = l.user_id
      WHERE l.kind IN ('daily.reward', 'mission.reward', 'cityboy.reward') AND l.created_at >= $1 AND l.created_at < $2${realOnly(r, "l.user_id")}
      GROUP BY u.username, u.is_test ORDER BY 2 DESC LIMIT 10`,
    p,
  );
  const rewardTotal = await one(db, `SELECT coalesce(sum(delta), 0)::bigint AS total FROM ledger WHERE kind IN ('daily.reward', 'mission.reward', 'cityboy.reward') AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`, p);
  const daily = await db.query<{ day: string; credited: string; spent: string }>(
    `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::bigint AS credited, coalesce(-sum(delta) FILTER (WHERE delta < 0), 0)::bigint AS spent FROM ledger WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 1`,
    p,
  );
  return {
    currency: "game naira (virtual, no cash value)",
    held: n(held.held),
    characters: n(held.characters),
    credited: n(flows.credited),
    spent: n(flows.spent),
    entries: n(flows.entries),
    byKind: byKind.map((k) => ({ kind: k.kind, credited: n(k.credited), spent: n(k.spent), entries: n(k.entries) })),
    transfers: { count: n(xfer.count), volume: n(xfer.volume), senders: n(xfer.senders), recipients: n(xfer.recipients), rejected: rejected.map((x) => ({ code: x.code, count: n(x.n) })) },
    reconciliation: { checked: n(rec.checked), mismatched: n(rec.mismatched) },
    topRewardEarners: rewards.map((x) => ({ username: x.username, total: n(x.total), entries: n(x.entries), share: n(rewardTotal.total) > 0 ? n(x.total) / n(rewardTotal.total) : null, test: !!x.is_test })),
    daily: daily.map((d) => ({ day: d.day, credited: n(d.credited), spent: n(d.spent) })),
  };
}

/** Top-up orders, split by mode. NGN payment amounts are a separate measure from game-naira awards. */
export async function billing(db: Queryable, r: Range, configuredMode: string, enabled: boolean) {
  const rows = await db.query<{ mode: string; status: string; orders: number; ngn: string; award: string }>(
    `SELECT mode, status, count(*)::int AS orders, coalesce(sum(amount), 0)::bigint AS ngn, coalesce(sum(award), 0)::bigint AS award FROM payment_orders WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1, 2 ORDER BY 1, 2`,
    [r.from, r.to],
  );
  const credited = await one(db, `SELECT coalesce(sum(delta), 0)::bigint AS award, count(*)::int AS n FROM ledger WHERE kind = 'topup.credit' AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")}`, [r.from, r.to]);
  const split = (mode: string) => rows.filter((x) => x.mode === mode).map((x) => ({ status: x.status, orders: n(x.orders), paymentAmountNgn: n(x.ngn), gameMoneyAward: n(x.award) }));
  return {
    configuredMode,
    enabled,
    note: "Flutterwave TEST MODE: these are test payments, not revenue. No live integration is enabled.",
    test: split("test"),
    live: split("live"),
    verifiedCredits: { gameMoney: n(credited.award), count: n(credited.n) },
  };
}

/** Where people go and how: venues, districts, travel modes, life paths, top phone apps. */
export async function activity(db: Queryable, r: Range) {
  const p = [r.from, r.to];
  const venues = await db.query<{ venue: string; visits: number; users: number }>(
    `SELECT props->>'venue' AS venue, count(*)::int AS visits, count(DISTINCT user_id)::int AS users FROM analytics_events WHERE name = 'venue.enter' AND created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 2 DESC LIMIT 30`,
    p,
  );
  const districts = new Map<string, number>();
  for (const v of venues) {
    const d = VENUES.find((x) => x.id === v.venue)?.district ?? "Other";
    districts.set(d, (districts.get(d) ?? 0) + n(v.visits));
  }
  const modes = await db.query<{ mode: string; rides: number; fare: string }>(
    `SELECT mode, count(*)::int AS rides, coalesce(sum(fare), 0)::bigint AS fare FROM rides WHERE started_at >= $1 AND started_at < $2${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 2 DESC`,
    p,
  );
  const flights = await db.query<{ kind: string; status: string; n: number }>(`SELECT kind, status, count(*)::int AS n FROM flight_bookings WHERE created_at >= $1 AND created_at < $2${realOnly(r, "user_id")} GROUP BY 1, 2 ORDER BY 1, 2`, p);
  const paths = await db.query<{ path: string | null; n: number }>(`SELECT life_path AS path, count(*)::int AS n FROM characters WHERE true${realOnly(r, "user_id")} GROUP BY 1 ORDER BY 2 DESC`, []);
  return {
    venues: venues.map((v) => ({ venue: v.venue, name: VENUES.find((x) => x.id === v.venue)?.short ?? v.venue, visits: n(v.visits), users: n(v.users) })),
    districts: [...districts].map(([district, visits]) => ({ district, visits })).sort((a, b) => b.visits - a.visits),
    travelModes: modes.map((m) => ({ mode: m.mode, rides: n(m.rides), fares: n(m.fare) })),
    flights: flights.map((f) => ({ kind: f.kind, status: f.status, count: n(f.n) })),
    lifePaths: paths.map((x) => ({ path: x.path ?? "not chosen", characters: n(x.n) })),
  };
}

/** Companies, vacancies and the hiring funnel. CV metadata only (counts), never contents. */
export async function business(db: Queryable, r: Range) {
  const p = [r.from, r.to];
  const companies = await one(db, `SELECT count(*)::int AS total, count(*) FILTER (WHERE created_at >= $1 AND created_at < $2)::int AS new FROM companies WHERE true${realOnly(r, "owner_id")}`, p);
  const vac = await one(db, `SELECT count(*)::int AS posted, count(*) FILTER (WHERE v.status = 'open' AND v.deadline > now())::int AS open FROM vacancies v JOIN companies c ON c.id = v.company_id WHERE v.created_at >= $1 AND v.created_at < $2${realOnly(r, "c.owner_id")}`, p);
  const funnel = await db.query<{ status: string; n: number }>(`SELECT status, count(*)::int AS n FROM applications WHERE created_at >= $1 AND created_at < $2${realOnly(r, "applicant_id")} GROUP BY 1`, p);
  const cvs = await one(db, `SELECT count(*)::int AS total, count(*) FILTER (WHERE updated_at >= $1 AND updated_at < $2)::int AS updated FROM cvs WHERE true${realOnly(r, "user_id")}`, p);
  const hires = await one(db, `SELECT count(*)::int AS n FROM employments WHERE started_at >= $1 AND started_at < $2${realOnly(r, "user_id")}`, p);
  const byCategory = await db.query<{ category: string; n: number }>(`SELECT category, count(*)::int AS n FROM companies WHERE true${realOnly(r, "owner_id")} GROUP BY 1 ORDER BY 2 DESC`, []);
  const f = (s: string) => n(funnel.find((x) => x.status === s)?.n);
  const submitted = funnel.reduce((a, x) => a + n(x.n), 0);
  return {
    companies: { total: n(companies.total), new: n(companies.new), byCategory: byCategory.map((c) => ({ category: c.category, count: n(c.n) })) },
    vacancies: { posted: n(vac.posted), open: n(vac.open) },
    funnel: { applied: submitted, shortlisted: f("shortlisted"), accepted: f("accepted"), rejected: f("rejected"), withdrawn: f("withdrawn"), pending: f("submitted") },
    hires: n(hires.n),
    cvs: { total: n(cvs.total), updatedInRange: n(cvs.updated) },
  };
}

/**
 * What this deployment is and whether its parts answer, measured now. Anything the app can't see (database
 * quota, backups, mail delivery failures) is reported as unknown with where to look, never as fine.
 */
export async function systemStatus(db: Queryable & { kind: "pglite" | "pg" }, opts: { appEnv: string; startedAt: number; mail: { enabled: boolean; reason?: string; check?: { state: string; code?: string; at?: string } } }) {
  const t0 = performance.now();
  let ok = true;
  await db.query("SELECT 1").catch(() => (ok = false));
  const pingMs = Math.round((performance.now() - t0) * 10) / 10;
  const mig = await one(db, "SELECT count(*)::int AS applied, max(version) AS latest FROM schema_migrations", []).catch(() => ({ applied: null, latest: null }));
  const size = db.kind === "pg" ? await one(db, "SELECT pg_database_size(current_database())::bigint AS bytes", []).catch(() => ({ bytes: null })) : { bytes: null };
  const commit = (process.env.RENDER_GIT_COMMIT ?? "").slice(0, 7) || null;
  return {
    game: { env: opts.appEnv, commit, startedAt: new Date(opts.startedAt).toISOString(), uptimeSeconds: Math.round((Date.now() - opts.startedAt) / 1000), node: process.version },
    database: { kind: db.kind, reachable: ok, pingMs: ok ? pingMs : null, sizeMb: size.bytes == null ? null : Math.round(Number(size.bytes) / 1048576), migrations: { applied: mig.applied == null ? null : n(mig.applied), latest: (mig.latest as string | null) ?? null }, quota: "Not visible to the app: see the Supabase project's usage page." },
    mail: opts.mail.enabled ? { configured: true, login: opts.mail.check ?? { state: "unchecked" } } : { configured: false, note: opts.mail.reason ?? "Outgoing email isn't set up." },
    backups: "Not visible to the app: see the Supabase project's backups page.",
    retention: { enforced: process.env.RETENTION_ENFORCE === "true", last: lastRetention() },
  };
}

/** World and system health. */
export async function health(db: Queryable, r: Range, live: { online: number; rooms: { id: string; players: number }[] }) {
  const p = [r.from, r.to];
  const counts = await db.query<{ name: string; n: number }>(
    "SELECT name, count(*)::int AS n FROM analytics_events WHERE name IN ('ws.connect', 'ws.disconnect', 'client.reconnect', 'api.error', 'mail.sent', 'mail.failed') AND created_at >= $1 AND created_at < $2 GROUP BY 1",
    p,
  );
  const errors = await db.query<{ code: string; n: number }>(
    "SELECT props->>'code' AS code, count(*)::int AS n FROM analytics_events WHERE name = 'api.error' AND created_at >= $1 AND created_at < $2 GROUP BY 1 ORDER BY 2 DESC LIMIT 20",
    p,
  );
  const client = await db.query<{ kind: string; n: number }>(
    "SELECT props->>'kind' AS kind, count(*)::int AS n FROM analytics_events WHERE name = 'client.error' AND created_at >= $1 AND created_at < $2 GROUP BY 1 ORDER BY 2 DESC",
    p,
  );
  // Graphics faults by the kind of device that had them (tier, GPU family, touch-first, buffer size band).
  const devices = await db.query<{ kind: string; quality: string | null; gpu: string | null; touch: string | null; mp: number | null; n: number }>(
    "SELECT props->>'kind' AS kind, props->>'quality' AS quality, props->>'gpu' AS gpu, props->>'touch' AS touch, round((props->>'mp')::numeric, 1)::float AS mp, count(*)::int AS n FROM analytics_events WHERE name = 'client.error' AND props->>'kind' IN ('load_failed', 'load_timeout', 'load_interrupted', 'webgl_context_lost') AND props ? 'gpu' AND created_at >= $1 AND created_at < $2 GROUP BY 1, 2, 3, 4, 5 ORDER BY 6 DESC LIMIT 20",
    p,
  );
  // Finished loads by the same device grouping, so a fault row can be read against how often that kind of
  // device loads fine at that tier.
  const loaded = await db.query<{ quality: string | null; gpu: string | null; touch: string | null; n: number; secs: number | null }>(
    "SELECT props->>'quality' AS quality, props->>'gpu' AS gpu, props->>'touch' AS touch, count(*)::int AS n, round(avg((props->>'secs')::numeric), 1)::float AS secs FROM analytics_events WHERE name = 'client.loaded' AND created_at >= $1 AND created_at < $2 GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 20",
    p,
  );
  const rides = await one(db, "SELECT count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled, count(*) FILTER (WHERE status = 'active' AND started_at < now() - interval '1 hour')::int AS stuck FROM rides WHERE started_at >= $1 AND started_at < $2", p);
  const flights = await one(db, "SELECT count(*) FILTER (WHERE status = 'missed')::int AS missed, count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled FROM flight_bookings WHERE created_at >= $1 AND created_at < $2", p);
  const c = (k: string) => n(counts.find((x) => x.name === k)?.n);
  return {
    onlineNow: live.online,
    rooms: live.rooms,
    connections: c("ws.connect"),
    disconnects: c("ws.disconnect"),
    clientReconnects: c("client.reconnect"),
    apiErrors: c("api.error"),
    mail: { sent: c("mail.sent"), failed: c("mail.failed") },
    errorCodes: errors.map((e) => ({ code: e.code, count: n(e.n) })),
    clientFaults: client.map((e) => ({ kind: e.kind, count: n(e.n) })),
    faultDevices: devices.map((e) => ({ kind: e.kind, quality: e.quality, gpu: e.gpu, touch: e.touch === "1", mp: e.mp === null ? null : Number(e.mp), count: n(e.n) })),
    loadedDevices: loaded.map((e) => ({ quality: e.quality, gpu: e.gpu, touch: e.touch === "1", count: n(e.n), avgSecs: e.secs === null ? null : Number(e.secs) })),
    rides: { cancelled: n(rides.cancelled), stuck: n(rides.stuck) },
    flights: { missed: n(flights.missed), cancelled: n(flights.cancelled) },
  };
}

export async function auditLog(db: Queryable, page: number, per = 25) {
  const rows = await db.query<{ id: string; action: string; detail: unknown; created_at: unknown; username: string | null }>(
    "SELECT a.id, a.action, a.detail, a.created_at, u.username FROM admin_audit a LEFT JOIN users u ON u.id = a.admin_user_id ORDER BY a.created_at DESC, a.id DESC LIMIT $1 OFFSET $2",
    [per + 1, page * per],
  );
  return { page, hasMore: rows.length > per, entries: rows.slice(0, per).map((x) => ({ id: String(x.id), action: x.action, detail: x.detail, at: new Date(String(x.created_at)).toISOString(), admin: x.username })) };
}

export async function audit(db: Queryable, adminId: string, action: string, detail: Record<string, unknown> = {}) {
  await db.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES ($1, $2, $3)", [adminId, action, JSON.stringify(detail)]);
}
