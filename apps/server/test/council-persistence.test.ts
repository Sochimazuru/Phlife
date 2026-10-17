import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { STARTING_CASH, type CharacterDTO } from "@phlife/shared";
import { openDb } from "../src/db/adapter";
import { migrate } from "../src/db/migrate";
import { createCharacter } from "../src/services/character";
import { currentTerm, getCouncil, setPolicy, standForChair, voteForChair } from "../src/services/council";
import { runAction } from "../src/services/game";
import { APPEARANCE, Client, bootServer, newPlayer } from "./helpers";

const DAY = 86_400_000;

async function memoryDbWithUsers(n: number) {
  const db = await openDb("pglite://memory");
  await migrate(db);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [u] = await db.query<{ id: string }>("INSERT INTO users (username, password_hash) VALUES ($1, 'x') RETURNING id", [`user${i}`]);
    await db.tx((q) => createCharacter(q, u!.id, { name: `Resident ${String.fromCharCode(65 + i)}`, appearance: APPEARANCE }));
    ids.push(u!.id);
  }
  return { db, ids };
}

describe("community council", () => {
  it("elects a chair whose policy changes real prices", async () => {
    const { db, ids } = await memoryDbWithUsers(3);
    const [alice, bola, chi] = ids as [string, string, string];
    const t0 = Date.now();

    await db.tx((q) => standForChair(q, alice, "Cheaper market for all", t0));
    const cash = await db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [alice]);
    expect(Number(cash[0]!.cash)).toBe(STARTING_CASH - 5_000);
    await expect(db.tx((q) => standForChair(q, alice, "Again", t0))).rejects.toMatchObject({ code: "already_done" });

    await db.tx((q) => voteForChair(q, bola, alice, t0));
    await expect(db.tx((q) => voteForChair(q, bola, alice, t0))).rejects.toMatchObject({ code: "already_voted" });
    await expect(db.tx((q) => voteForChair(q, chi, bola, t0))).rejects.toMatchObject({ code: "no_candidate" });

    // Nobody chairs the first term; policy changes are refused.
    await expect(db.tx((q) => setPolicy(q, alice, "market_relief", t0))).rejects.toMatchObject({ code: "not_chair" });

    // Jump past the end of the term: the winner chairs the next term.
    const t1 = t0 + 8 * DAY;
    const council = await db.tx((q) => getCouncil(q, alice, t1));
    expect(council.chair?.userId).toBe(alice);
    expect(council.canSetPolicy).toBe(true);
    await expect(db.tx((q) => setPolicy(q, bola, "market_relief", t1))).rejects.toMatchObject({ code: "not_chair" });

    const before = await runAction(db, chi, "buy_stock", { stockId: "fish", qty: 1 }, t1);
    await db.tx((q) => setPolicy(q, alice, "market_relief", t1));
    const after = await runAction(db, chi, "buy_stock", { stockId: "fish", qty: 1 }, t1);
    const spentBefore = STARTING_CASH - before.character.cash;
    const spentAfter = before.character.cash - after.character.cash;
    expect(spentBefore).toBe(1_200);
    expect(spentAfter).toBe(1_080);
    expect(after.character.policy).toBe("market_relief");

    // Yard overtime raises shift pay by 10%.
    await db.tx((q) => setPolicy(q, alice, "yard_overtime", t1));
    const shift = await runAction(db, bola, "work_shift", {}, t1);
    expect(shift.message).toContain("₦3,300");
    await db.close();
  });

  it("creates consecutive terms when several weeks pass", async () => {
    const { db } = await memoryDbWithUsers(1);
    const t0 = Date.now();
    const first = await db.tx((q) => currentTerm(q, t0));
    const later = await db.tx((q) => currentTerm(q, t0 + 22 * DAY));
    expect(later.id).toBe(first.id + 3);
    await db.close();
  });
});

describe("time-based needs and rewards", () => {
  it("regenerates energy over time and enforces rent before resting", async () => {
    const { db, ids } = await memoryDbWithUsers(1);
    const me = ids[0]!;
    const t0 = Date.now();
    const s = await runAction(db, me, "work_shift", {}, t0);
    expect(s.character.energy).toBe(75);
    const rested = await runAction(db, me, "rest", {}, t0 + 1000);
    expect(rested.character.energy).toBe(100);
    await expect(runAction(db, me, "rest", {}, t0 + 2000)).rejects.toMatchObject({ code: "cooldown" });
    // Ten minutes later energy regenerates (+5) after another shift.
    await runAction(db, me, "work_shift", {}, t0 + 11 * 60_000);
    const later = await runAction(db, me, "eat", { foodId: "corn_ube" }, t0 + 21 * 60_000);
    expect(later.character.energy).toBe(80);
    // Rent lapses after a week: resting is refused until rent is paid.
    await expect(runAction(db, me, "rest", {}, t0 + 8 * DAY)).rejects.toMatchObject({ code: "rent_overdue" });
    await runAction(db, me, "pay_rent", {}, t0 + 8 * DAY);
    await runAction(db, me, "work_shift", {}, t0 + 8 * DAY);
    const ok = await runAction(db, me, "rest", {}, t0 + 8 * DAY + 1000);
    expect(ok.message).toContain("rested");
    await db.close();
  });

  it("builds a daily streak across consecutive WAT days", async () => {
    const { db, ids } = await memoryDbWithUsers(1);
    const me = ids[0]!;
    const day1 = Date.parse("2026-10-14T12:00:00Z");
    expect((await runAction(db, me, "claim_daily", {}, day1)).character.dailyStreak).toBe(1);
    await expect(runAction(db, me, "claim_daily", {}, day1 + 3_600_000)).rejects.toMatchObject({ code: "already_done" });
    const d2 = await runAction(db, me, "claim_daily", {}, day1 + DAY);
    expect(d2.character.dailyStreak).toBe(2);
    expect(d2.message).toContain("₦1,250");
    const d5 = await runAction(db, me, "claim_daily", {}, day1 + 4 * DAY);
    expect(d5.character.dailyStreak).toBe(1);
    await db.close();
  });
});

describe("persistence across restarts", () => {
  it("keeps accounts, characters and balances on a file-backed database", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phlife-pglite-"));
    try {
      const url = `pglite://${dir}`;
      let srv = await bootServer({ DATABASE_URL: url }, await openDb(url));
      const p = await newPlayer(srv.url);
      await p.client.post("/api/actions/work_shift");
      await srv.close();
      await srv.db.close();

      srv = await bootServer({ DATABASE_URL: url }, await openDb(url));
      const c = new Client(srv.url);
      expect((await c.post("/api/auth/login", { username: p.username, password: "correct horse battery" })).status).toBe(200);
      const r = await c.get<{ character: CharacterDTO }>("/api/character");
      expect(r.body.character).toMatchObject({ name: p.name, cash: STARTING_CASH + 3_000, xp: { employee: 20 } });
      await srv.close();
      await srv.db.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
