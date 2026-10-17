import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { verifyPassword } from "../src/auth/passwords";
import { lockDataDir, openDb } from "../src/db/adapter";
import { setDemoPassword } from "../src/db/demo-password";
import { migrate } from "../src/db/migrate";
import { seed } from "../src/db/seed";

describe("demo password command", () => {
  it("updates only the demo user's hash, signs out demo sessions, and keeps progress", async () => {
    const db = await openDb("pglite://memory");
    await migrate(db);
    await expect(setDemoPassword(db, "brand-new-pass-1")).rejects.toThrow(/No "demo" user/);
    await seed(db, () => {});
    await db.query("UPDATE characters SET cash = 4321 WHERE user_id = (SELECT id FROM users WHERE username = 'demo')");
    const [demo] = await db.query<{ id: string }>("SELECT id FROM users WHERE username = 'demo'");
    await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('x', $1, now() + interval '1 day')", [demo!.id]);
    const before = await db.query<{ username: string; password_hash: string }>("SELECT username, password_hash FROM users WHERE username <> 'demo' ORDER BY username");

    await setDemoPassword(db, "brand-new-pass-1");

    const [row] = await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE username = 'demo'");
    expect(await verifyPassword("brand-new-pass-1", row!.password_hash)).toBe(true);
    expect(await verifyPassword("wrong-pass-123", row!.password_hash)).toBe(false);
    expect(await db.query("SELECT username, password_hash FROM users WHERE username <> 'demo' ORDER BY username")).toEqual(before);
    expect(await db.query("SELECT 1 FROM sessions WHERE user_id = $1", [demo!.id])).toHaveLength(0);
    expect((await db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [demo!.id]))[0]!.cash).toBe(4321);
    await expect(setDemoPassword(db, "short")).rejects.toThrow(/8–128/);
    await db.close();
  });
});

describe("PGlite data directory lock", () => {
  it("refuses a second open while held, and frees the lock on close", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phlife-lock-"));
    try {
      const db = await openDb(`pglite://${dir}`);
      // Simulate another live process holding the directory (our parent process is alive).
      fs.writeFileSync(`${dir}.lock`, String(process.ppid));
      expect(() => lockDataDir(dir)).toThrow(/already open in another process/);
      fs.writeFileSync(`${dir}.lock`, String(process.pid));
      await db.close();
      expect(fs.existsSync(`${dir}.lock`)).toBe(false);
      // A stale lock from a dead process is taken over.
      fs.writeFileSync(`${dir}.lock`, "999999999");
      const again = await openDb(`pglite://${dir}`);
      expect(fs.readFileSync(`${dir}.lock`, "utf8")).toBe(String(process.pid));
      await again.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.rmSync(`${dir}.lock`, { force: true });
    }
  }, 120_000);
});
