// Admin analytics: server-side access control, audited reads, event validation, and dashboard figures that
// agree with the ledger (game money) and keep test payments separate from it.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { setRole } from "../src/db/admin";
import { Client, bootServer, newPlayer } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

async function makeAdmin() {
  const p = await newPlayer(srv.url);
  await setRole(srv.db, p.username, "admin");
  // Roles are read with the session on each request, so the existing session is now an admin one.
  return p;
}
let seq = 0;
const eid = () => `evt${Date.now().toString(36)}${(seq++).toString(36).padStart(4, "0")}`;

describe("admin access control", () => {
  it("rejects anonymous and ordinary players on every admin route, and serves admins", async () => {
    const routes = ["overview", "features", "economy", "billing", "activity", "business", "health", "audit"];
    const anon = new Client(srv.url);
    const player = await newPlayer(srv.url);
    const admin = await makeAdmin();
    for (const r of routes) {
      expect((await anon.get(`/api/admin/${r}`)).status, r).toBe(401);
      expect((await player.client.get(`/api/admin/${r}`)).status, r).toBe(403);
      expect((await admin.client.get(`/api/admin/${r}`)).status, r).toBe(200);
    }
    // Every admin read is audited.
    const rows = await srv.db.query<{ action: string }>("SELECT action FROM admin_audit WHERE admin_user_id = $1", [admin.userId]);
    expect(rows.map((x) => x.action)).toEqual(expect.arrayContaining(routes.map((r) => `view:${r}`)));
  });

  it("never makes the demo account an admin, and revoking takes effect immediately", async () => {
    await expect(setRole(srv.db, "demo", "admin")).rejects.toThrow(/demo/);
    const admin = await makeAdmin();
    expect((await admin.client.get("/api/admin/overview")).status).toBe(200);
    await setRole(srv.db, admin.username, "player");
    expect((await admin.client.get("/api/admin/overview")).status).toBe(401); // sessions were revoked
  });
});

describe("client analytics events", () => {
  it("accepts allow-listed events with exact properties, idempotently", async () => {
    const p = await newPlayer(srv.url);
    const id = eid();
    const batch = { sessionId: "sess_abcdefgh", events: [{ id, name: "phone.open", props: {} }, { id: eid(), name: "app.launch", props: { app: "bank" } }] };
    const r = await p.client.post<{ accepted: number; duplicates: number }>("/api/analytics/events", batch);
    expect(r.body).toEqual({ accepted: 2, duplicates: 0 });
    // Resending (a retry after a reconnect) does not double count.
    const again = await p.client.post<{ accepted: number; duplicates: number }>("/api/analytics/events", batch);
    expect(again.body).toEqual({ accepted: 0, duplicates: 2 });
  });

  it("rejects unknown events, free-form or extra properties, oversize batches and anonymous senders", async () => {
    const p = await newPlayer(srv.url);
    const send = (events: unknown[]) => p.client.post("/api/analytics/events", { sessionId: "sess_abcdefgh", events });
    expect((await send([{ id: eid(), name: "purchase.completed", props: { amount: 1_000_000 } }])).status).toBe(400);
    expect((await send([{ id: eid(), name: "app.launch", props: { app: "not-an-app" } }])).status).toBe(400);
    expect((await send([{ id: eid(), name: "phone.open", props: { message: "hello" } }])).status).toBe(400);
    expect((await send(Array.from({ length: 26 }, () => ({ id: eid(), name: "phone.open", props: {} })))).status).toBe(400);
    expect((await new Client(srv.url).post("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "phone.open", props: {} }] })).status).toBe(401);
  });

  it("accepts the world-startup failure reports (kind and stage only, nothing free-form)", async () => {
    const p = await newPlayer(srv.url);
    const send = (props: unknown) => p.client.post<{ accepted: number }>("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "client.error", props }] });
    expect((await send({ kind: "load_interrupted" })).body.accepted).toBe(1);
    expect((await send({ kind: "load_timeout", stage: "models" })).body.accepted).toBe(1);
    expect((await send({ kind: "load_failed", stage: "graphics" })).body.accepted).toBe(1);
    expect((await send({ kind: "load_failed", stage: "somewhere" })).status).toBe(400);
    expect((await send({ kind: "load_failed", message: "TypeError at line 3" })).status).toBe(400);
  });

  it("accepts coarse device details on graphics faults and groups them for the health page", async () => {
    const p = await newPlayer(srv.url);
    const send = (props: unknown) => p.client.post<{ accepted: number }>("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "client.error", props }] });
    const tablet = { quality: "high", gpu: "mali", dpr: 2, mp: 4.1, maxTex: 8192, touch: 1 };
    expect((await send({ kind: "load_interrupted", ...tablet })).body.accepted).toBe(1);
    expect((await send({ kind: "webgl_context_lost", ...tablet })).body.accepted).toBe(1);
    // Anything identifying or free-form is still refused.
    expect((await send({ kind: "load_failed", gpu: "Mali-G78 MC14 serial 1234" })).status).toBe(400);
    expect((await send({ kind: "load_failed", ua: "Mozilla/5.0" })).status).toBe(400);
    const admin = await makeAdmin();
    const h = await admin.client.get<{ faultDevices: { kind: string; gpu: string; touch: boolean; quality: string; mp: number; count: number }[] }>("/api/admin/health");
    expect(h.body.faultDevices).toEqual(expect.arrayContaining([expect.objectContaining({ kind: "load_interrupted", gpu: "mali", touch: true, quality: "high", mp: 4.1 })]));
    // A finished load carries the same details (plus a fine-pointer flag and seconds) and is counted beside the faults.
    const ok = await p.client.post<{ accepted: number }>("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "client.loaded", props: { ...tablet, quality: "medium", fine: 1, secs: 21.5 } }] });
    expect(ok.body.accepted).toBe(1);
    expect((await p.client.post("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "client.loaded", props: { secs: "slow" } }] })).status).toBe(400);
    const h2 = await admin.client.get<{ loadedDevices: { gpu: string; quality: string; touch: boolean; count: number; avgSecs: number }[] }>("/api/admin/health");
    expect(h2.body.loadedDevices).toEqual(expect.arrayContaining([expect.objectContaining({ gpu: "mali", quality: "medium", touch: true, count: 1, avgSecs: 21.5 })]));
  });

  it("rate-limits a flood of event batches", async () => {
    const p = await newPlayer(srv.url);
    let limited = false;
    for (let i = 0; i < 40 && !limited; i++) {
      const r = await p.client.post("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "map.open", props: {} }] });
      limited = r.status === 429;
    }
    expect(limited).toBe(true);
  });
});

describe("dashboard figures", () => {
  it("economy totals match the ledger and characters exactly, and reconciliation catches drift", async () => {
    const admin = await makeAdmin();
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await a.client.post("/api/bank/transfer", { to: b.name, amount: 1_500, requestId: `rq-${eid()}` });
    const from = new Date(Date.now() - 3600_000).toISOString();
    const to = new Date(Date.now() + 60_000).toISOString();
    const e = await admin.client.get<{ held: number; credited: number; spent: number; transfers: { count: number; volume: number }; reconciliation: { mismatched: number } }>(`/api/admin/economy?from=${from}&to=${to}`);
    const [sums] = await srv.db.query<{ credited: string; spent: string }>(
      "SELECT coalesce(sum(delta) FILTER (WHERE delta > 0), 0)::bigint AS credited, coalesce(-sum(delta) FILTER (WHERE delta < 0), 0)::bigint AS spent FROM ledger WHERE created_at >= $1 AND created_at < $2",
      [from, to],
    );
    const [held] = await srv.db.query<{ n: string }>("SELECT coalesce(sum(cash), 0)::bigint AS n FROM characters");
    expect(e.body.credited).toBe(Number(sums!.credited));
    expect(e.body.spent).toBe(Number(sums!.spent));
    expect(e.body.held).toBe(Number(held!.n));
    expect(e.body.transfers.count).toBeGreaterThanOrEqual(1);
    // Other suites' fixtures may set balances directly on a shared database; compare against that baseline.
    const base = e.body.reconciliation.mismatched;
    const [mine] = await srv.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM characters c WHERE c.user_id = ANY($1::uuid[]) AND c.cash <> (SELECT balance_after FROM ledger l WHERE l.user_id = c.user_id ORDER BY id DESC LIMIT 1)",
      [[a.userId, b.userId]],
    );
    expect(mine!.n).toBe(0);
    // Simulate drift (a character balance changed outside the ledger): the dashboard reports it. Then restore.
    const [row] = await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [a.userId]);
    await srv.db.query("UPDATE characters SET cash = cash + 1 WHERE user_id = $1", [a.userId]);
    const drift = await admin.client.get<{ reconciliation: { mismatched: number } }>(`/api/admin/economy?from=${from}&to=${to}`);
    expect(drift.body.reconciliation.mismatched).toBe(base + 1);
    await srv.db.query("UPDATE characters SET cash = $2 WHERE user_id = $1", [a.userId, row!.cash]);
  });

  it("health shows what this deployment is, measured now, and says unknown instead of fine", async () => {
    const admin = await makeAdmin();
    const h = await admin.client.get<{ system: { game: { env: string; uptimeSeconds: number }; database: { reachable: boolean; pingMs: number; migrations: { applied: number; latest: string }; quota: string }; mail: { configured: boolean; note?: string }; backups: string } }>("/api/admin/health");
    expect(h.status).toBe(200);
    const s = h.body.system;
    expect(s.database).toMatchObject({ reachable: true });
    expect(s.database.migrations.applied).toBeGreaterThanOrEqual(12);
    expect(s.database.migrations.latest).toMatch(/^\d+_.+\.sql$/);
    expect(s.database.quota).toMatch(/Not visible to the app/);
    expect(s.backups).toMatch(/Not visible to the app/);
    expect(s.mail.configured).toBe(false);
    // Nothing secret leaks into it.
    expect(JSON.stringify(s)).not.toMatch(/postgres:|pglite:|SESSION|secret/i);
  });

  it("lists the top automatic-reward earners with amounts that match the ledger", async () => {
    const admin = await makeAdmin();
    const p = await newPlayer(srv.url);
    await srv.db.query("UPDATE users SET is_test = false WHERE id = $1", [p.userId]);
    expect((await p.client.post("/api/actions/claim_daily")).status).toBe(200);
    const [row] = await srv.db.query<{ delta: number }>("SELECT delta FROM ledger WHERE user_id = $1 AND kind = 'daily.reward'", [p.userId]);
    const e = await admin.client.get<{ topRewardEarners: { username: string; total: number; entries: number; share: number }[] }>("/api/admin/economy");
    const mine = e.body.topRewardEarners.find((x) => x.username === p.username);
    expect(mine).toMatchObject({ total: Number(row!.delta), entries: 1 });
    expect(mine!.share).toBeGreaterThan(0);
  });

  it("reports test payments separately (NGN) from game money, and labels them as test data", async () => {
    const admin = await makeAdmin();
    const p = await newPlayer(srv.url);
    await srv.db.query("INSERT INTO payment_orders (user_id, tx_ref, package_id, amount, currency, award, status, mode) VALUES ($1, $2, 'small_enjoyment', 800, 'NGN', 50000, 'paid', 'test')", [p.userId, `ref-${eid()}`]);
    const b = await admin.client.get<{ test: { status: string; orders: number; paymentAmountNgn: number; gameMoneyAward: number }[]; live: unknown[]; note: string; configuredMode: string }>("/api/admin/billing");
    const paid = b.body.test.find((x) => x.status === "paid")!;
    expect(paid.orders).toBeGreaterThanOrEqual(1);
    expect(paid.paymentAmountNgn).toBeGreaterThanOrEqual(800);
    expect(b.body.live).toEqual([]);
    expect(b.body.configuredMode).toBe("test");
    expect(b.body.note).toMatch(/TEST MODE/);
    // An order row alone credits nothing: game money only moves through the ledger.
    const credited = await srv.db.query("SELECT 1 FROM ledger WHERE user_id = $1 AND kind = 'topup.credit'", [p.userId]);
    expect(credited.length).toBe(0);
  });

  it("counts server-observed and client events in feature adoption without exposing who did what", async () => {
    const admin = await makeAdmin();
    const p = await newPlayer(srv.url);
    await p.client.post("/api/analytics/events", { sessionId: "sess_abcdefgh", events: [{ id: eid(), name: "app.launch", props: { app: "cityboy" } }] });
    const f = await admin.client.get<{ features: { feature: string; kind: string; uses: number }[]; apps: { app: string; uses: number }[] }>("/api/admin/features");
    expect(f.body.apps.find((a) => a.app === "cityboy")!.uses).toBeGreaterThanOrEqual(1);
    expect(f.body.features.find((x) => x.feature === "Cityboy runs")!.kind).toBe("authoritative");
    expect(JSON.stringify(f.body)).not.toContain(p.userId);
    const o = await admin.client.get<{ users: number; trackingStartedAt: string | null }>("/api/admin/overview");
    expect(o.body.users).toBeGreaterThan(0);
    expect(o.body.trackingStartedAt).toBeTruthy();
  });
});

describe("test-account cleanup", () => {
  it("dry-runs conservatively, protects demo/admin accounts, and anonymises only a confirmed list", async () => {
    const { findTestAccounts, anonymiseTestAccounts } = await import("../src/db/cleanup");
    const tagged = await newPlayer(srv.url);
    await srv.db.query("UPDATE users SET is_test = true WHERE id = $1", [tagged.userId]);
    const ordinary = await newPlayer(srv.url); // new and idle, but not a test account
    const admin = await makeAdmin();
    await srv.db.query("UPDATE users SET is_test = true, protected = true WHERE id = $1", [admin.userId]);
    const r = await findTestAccounts(srv.db);
    const ids = r.candidates.map((c) => c.id);
    expect(ids).toContain(tagged.userId);
    expect(ids).not.toContain(ordinary.userId);
    expect(ids).not.toContain(admin.userId);
    expect(r.protectedSkipped).toContain(admin.username);
    // The dry run changed nothing.
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: tagged.username, password: "correct horse battery" })).status).toBe(200);
    // A stale or wrong confirmation is refused.
    await expect(anonymiseTestAccounts(srv.db, "0000000000000000")).rejects.toThrow(/changed/);
    const ledgerBefore = await srv.db.query("SELECT id FROM ledger WHERE user_id = $1", [tagged.userId]);
    const out = await anonymiseTestAccounts(srv.db, r.fingerprint);
    expect(out.anonymised).toBe(r.candidates.length);
    // Soft delete: can't sign in, sessions gone, ledger history intact.
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: tagged.username, password: "correct horse battery" })).status).toBe(401);
    expect((await tagged.client.get<{ user: unknown }>("/api/auth/me")).body.user).toBeNull();
    expect((await srv.db.query("SELECT id FROM ledger WHERE user_id = $1", [tagged.userId])).length).toBe(ledgerBefore.length);
    expect((await admin.client.get("/api/admin/overview")).status).toBe(200);
  });
});
