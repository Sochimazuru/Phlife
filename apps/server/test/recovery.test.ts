// The owner's admin player: no email, a real password login, a server-side admin role, and one-time recovery codes.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { createAdminPlayer } from "../src/db/admin-player";
import { Client, bootServer } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

describe("admin player account and recovery codes", () => {
  it("signs in with the generated password, is an admin on the server, and has no email or plaintext secrets stored", async () => {
    const out = await createAdminPlayer(srv.db, "yagi_adm_t1");
    expect(out.password).toHaveLength(24);
    expect(out.codes).toHaveLength(2);
    const [u] = await srv.db.query<{ email: string | null; role: string; password_hash: string }>("SELECT email, role, password_hash FROM users WHERE id = $1", [out.userId]);
    expect(u).toMatchObject({ email: null, role: "admin" });
    expect(u!.password_hash).not.toContain(out.password);
    const stored = await srv.db.query<{ code_hash: string }>("SELECT code_hash FROM account_recovery_codes WHERE user_id = $1", [out.userId]);
    expect(stored).toHaveLength(2);
    for (const r of stored) for (const c of out.codes) expect(r.code_hash).not.toContain(c.replace(/-/g, ""));
    const c = new Client(srv.url);
    expect((await c.post("/api/auth/login", { identifier: out.username, password: out.password })).status).toBe(200);
    expect((await c.get("/api/admin/overview")).status).toBe(200);
    // Taken names are refused.
    await expect(createAdminPlayer(srv.db, "yagi_adm_t1")).rejects.toThrow(/taken/);
  });

  it("a recovery code resets the password once, signs out other devices, and wrong codes get one generic answer", async () => {
    const out = await createAdminPlayer(srv.db, "yagi_adm_t2");
    const old = new Client(srv.url);
    await old.post("/api/auth/login", { identifier: out.username, password: out.password });
    const anon = new Client(srv.url);
    const wrong = await anon.post<{ error: { code: string } }>("/api/auth/recover-with-code", { username: out.username, code: "AAAA-BBBB-CCCC-DDDD", password: "a fresh long password 1" });
    const unknown = await anon.post<{ error: { code: string } }>("/api/auth/recover-with-code", { username: "nobody_here", code: out.codes[0], password: "a fresh long password 1" });
    expect(wrong.body.error.code).toBe("bad_recovery_code");
    expect(unknown.body.error.code).toBe("bad_recovery_code");
    const ok = await anon.post<{ codesLeft: number }>("/api/auth/recover-with-code", { username: out.username, code: out.codes[0]!.toLowerCase(), password: "a fresh long password 1" });
    expect(ok.status).toBe(200);
    expect(ok.body.codesLeft).toBe(1);
    expect((await old.get("/api/admin/overview")).status).toBe(401); // other sessions signed out
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: out.username, password: "a fresh long password 1" })).status).toBe(200);
    // The same code doesn't work twice.
    expect((await anon.post("/api/auth/recover-with-code", { username: out.username, code: out.codes[0], password: "another long password 2" })).status).toBe(400);
  });
});
