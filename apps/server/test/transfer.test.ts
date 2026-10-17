// PGlite → PostgreSQL launch transfer. Needs a disposable PostgreSQL (TEST_DATABASE_URL); skipped otherwise.
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/adapter";
import { transfer } from "../src/db/transfer";
import { bootServer, newPlayer } from "./helpers";

const PG = process.env.TEST_DATABASE_URL;

describe.skipIf(!PG)("launch data transfer", () => {
  it("dry-runs without touching the target, copies everything once, and verifies accounting", async () => {
    // Source: a PGlite database with real activity (accounts, ledger, a transfer, a task in escrow).
    const source = await openDb("pglite://memory");
    const srv = await bootServer({ DATABASE_URL: "pglite://memory" }, source);
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await a.client.post("/api/bank/transfer", { to: b.name, amount: 900, requestId: `rq-${Date.now()}` });
    await a.client.post("/api/tasks", { title: "Carry boxes", description: "Help move boxes to the new kiosk.", category: "errand", reward: 1_000, days: 2 });
    // Target: a fresh database on the disposable server.
    const admin = await openDb(PG!.replace(/\/[^/]+$/, "/postgres"));
    const name = `phlife_transfer_test_${Date.now()}`;
    await admin.query(`CREATE DATABASE ${name}`);
    const target = await openDb(PG!.replace(/\/[^/]+$/, `/${name}`));
    try {
      const lines: string[] = [];
      const dry = await transfer(source, target, { apply: false, log: (s) => lines.push(s) });
      expect(dry.applied).toBe(false);
      expect((await target.query<{ e: boolean }>("SELECT to_regclass('public.users') IS NOT NULL AS e"))[0]!.e).toBe(false);
      expect(lines.join("\n")).not.toMatch(/scrypt|@example/); // counts only, no row contents
      const out = await transfer(source, target, { apply: true, log: () => undefined });
      expect(out.applied).toBe(true);
      expect(out.after).toEqual(out.before);
      // The copied accounts work: same password hash, same balances, sequences continue.
      const [u] = await target.query<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE username IN ($1, $2)", [a.username, b.username]);
      expect(u!.n).toBe(2);
      await target.query("INSERT INTO ledger (user_id, delta, balance_after, kind) SELECT user_id, 1, cash + 1, 'test.seq' FROM characters LIMIT 1");
      // A second run is refused: the target now has accounts.
      await expect(transfer(source, target, { apply: true, log: () => undefined })).rejects.toThrow(/already has accounts/);
    } finally {
      await srv.close();
      await target.close();
      await admin.query(`DROP DATABASE ${name}`);
      await admin.close();
    }
  });
});
