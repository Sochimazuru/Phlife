// Test accounts: stg_/e2e_ accounts are tagged with users.is_test (and only those, never protected ones),
// nothing else about any account changes, and tagged accounts are left out of player analytics and the
// public Cityboy leaderboard.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { setRole } from "../src/db/admin";
import { tagTestAccounts } from "../src/db/testAccounts";
import { APPEARANCE, Client, bootServer, mail, newPlayer, uniqueName } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

const PW = "correct horse battery";
async function playerNamed(username: string) {
  const c = new Client(srv.url);
  const reg = await c.post<{ user: { id: string } }>("/api/auth/register", { adult: true, username, email: mail(), password: PW });
  expect(reg.status).toBe(201);
  expect((await c.post("/api/character", { appearance: APPEARANCE })).status).toBe(201);
  return { client: c, username, userId: reg.body.user.id, name: username };
}
const snapshot = async (ids: string[]) =>
  srv.db.query<{ id: string; is_test: boolean; password_hash: string; cash: string; ledger: number }>(
    `SELECT u.id, u.is_test, u.password_hash, c.cash::text AS cash, (SELECT count(*)::int FROM ledger l WHERE l.user_id = u.id) AS ledger
     FROM users u JOIN characters c ON c.user_id = u.id WHERE u.id = ANY($1) ORDER BY u.id`,
    [ids],
  );

describe("test-account tagging", () => {
  it("tags only stg_/e2e_ accounts (never protected ones), dry run first, and changes nothing else", async () => {
    const stg = await playerNamed(`stg_${uniqueName("x")}`.slice(0, 20));
    const e2e = await playerNamed(`E2E_${uniqueName("y")}`.slice(0, 20)); // case-insensitive
    const lookalike = await playerNamed(`stgx${uniqueName("z")}`.slice(0, 20)); // no underscore: not a test prefix
    const ordinary = await newPlayer(srv.url);
    const guarded = await playerNamed(`stg_${uniqueName("p")}`.slice(0, 20));
    await srv.db.query("UPDATE users SET protected = true WHERE id = $1", [guarded.userId]);
    const ids = [stg.userId, e2e.userId, lookalike.userId, ordinary.userId, guarded.userId];
    const before = await snapshot(ids);

    const dry = await tagTestAccounts(srv.db, false);
    expect(dry.applied).toBe(false);
    expect(dry.changed).toBeGreaterThanOrEqual(2);
    expect(await snapshot(ids)).toEqual(before); // a dry run changes nothing

    const run = await tagTestAccounts(srv.db, true);
    expect(run.changed).toBe(dry.changed);
    expect(run.after.tagged).toBe(run.after.matching);
    expect(run.matchingDataUnchanged && run.othersUnchanged && run.othersTaggedUnchanged).toBe(true);

    const after = await snapshot(ids);
    const flag = (id: string) => after.find((r) => r.id === id)!.is_test;
    expect(flag(stg.userId)).toBe(true);
    expect(flag(e2e.userId)).toBe(true);
    expect(flag(lookalike.userId)).toBe(false);
    expect(flag(ordinary.userId)).toBe(false);
    expect(flag(guarded.userId)).toBe(false);
    // Passwords, balances and ledger rows are identical; only the flag moved.
    expect(after.map(({ is_test: _f, ...rest }) => rest)).toEqual(before.map(({ is_test: _f, ...rest }) => rest));
    // Still able to sign in with the same password.
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: stg.username, password: PW })).status).toBe(200);
    // Running again is a no-op.
    expect((await tagTestAccounts(srv.db, true)).changed).toBe(0);
  });
});

describe("analytics and leaderboards leave test accounts out", () => {
  it("excludes tagged accounts from player metrics by default, includes them on request", async () => {
    const admin = await newPlayer(srv.url);
    await setRole(srv.db, admin.username, "admin");
    const real = await newPlayer(srv.url);
    const tester = await playerNamed(`e2e_${uniqueName("a")}`.slice(0, 20));
    await tagTestAccounts(srv.db, true);
    const get = async (qs = "") => (await admin.client.get<{ users: number; characters: number; testAccounts: { tagged: number; included: boolean } }>(`/api/admin/overview${qs}`)).body;
    const without = await get();
    const withTests = await get("?includeTest=1");
    const tagged = Number((await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE is_test"))[0]!.n);
    const all = Number((await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM users"))[0]!.n);
    expect(without.testAccounts).toEqual({ tagged, included: false });
    expect(withTests.testAccounts.included).toBe(true);
    expect(without.users).toBe(all - tagged);
    expect(withTests.users).toBe(all);
    expect(withTests.characters - without.characters).toBe(tagged);
    // Engagement: the test account's sign-up is counted only when test accounts are included.
    const logins = async (qs = "") => (await admin.client.get<{ logins: number }>(`/api/admin/overview${qs}`)).body.logins;
    expect((await logins("?includeTest=1")) - (await logins())).toBeGreaterThanOrEqual(1);
    expect(tester.userId).toBeTruthy();
    expect(real.userId).toBeTruthy();
  });

  it("keeps test accounts off the public Cityboy leaderboard", async () => {
    const real = await newPlayer(srv.url);
    const tester = await playerNamed(`stg_${uniqueName("c")}`.slice(0, 20));
    await tagTestAccounts(srv.db, true);
    for (const [u, score] of [[real.userId, 4100], [tester.userId, 9900]] as const)
      await srv.db.query("INSERT INTO cityboy_runs (user_id, seed, started_at, finished_at, score, distance, coins, reward) VALUES ($1, 1, now() - interval '5 minutes', now(), $2, 100, 1, 0)", [u, score]);
    const board = await real.client.get<{ top: { name: string; best: number }[] }>("/api/cityboy");
    const names = board.body.top.map((t) => t.name);
    expect(names).toContain(real.name);
    expect(names).not.toContain(tester.username);
  });
});
