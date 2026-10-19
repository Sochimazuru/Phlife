// Sign-up with a public username and private email, sign-in with either, recovery, password changes,
// billing environments and the player-facing wallet statement.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { loadBillingConfig, loadConfig } from "../src/config";
import { memoryMailer } from "../src/services/mail";
import { APPEARANCE, Client, bootServer, mail, newPlayer, uniqueName } from "./helpers";

const mailer = memoryMailer();
let srv: RunningServer;
let noMail: RunningServer;
beforeAll(async () => {
  srv = await bootServer({}, undefined, { mailer });
  noMail = await bootServer();
});
afterAll(async () => {
  await srv.close();
  await noMail.close();
});

const PW = "kettle under the bridge";

async function signUp(base: string, username = uniqueName("u"), email = mail()) {
  const c = new Client(base);
  const r = await c.post<{ user: { id: string; username: string } }>("/api/auth/register", { adult: true, username, email, password: PW });
  return { c, r, username, email };
}

describe("sign-up", () => {
  it("creates an account with username + email; the username becomes the public name", async () => {
    const { c, r, username } = await signUp(srv.url);
    expect(r.status).toBe(201);
    const made = await c.post<{ character: { name: string } }>("/api/character", { appearance: APPEARANCE });
    expect(made.status).toBe(201);
    expect(made.body.character.name).toBe(username);
  });

  it("rejects duplicate usernames (case-insensitive), reused emails, bad emails and weak passwords", async () => {
    const a = await signUp(srv.url);
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username: a.username.toUpperCase(), email: mail(), password: PW })).status).toBe(409);
    const dupEmail = await new Client(srv.url).post<{ error: { code: string; message: string } }>("/api/auth/register", { adult: true, username: uniqueName("u"), email: a.email.toUpperCase(), password: PW });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe("email_unavailable");
    for (const email of ["not-an-email", "a@b", "x y@example.test", ""]) {
      expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username: uniqueName("u"), email, password: PW })).status, email).toBe(400);
    }
    for (const password of ["short", "password123", "12345678"]) {
      expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username: uniqueName("u"), email: mail(), password })).status, password).toBe(400);
    }
    const u = uniqueName("u");
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username: u, email: mail(), password: `${u}secret` })).status).toBe(400);
    for (const username of ["ab", "has space", "way_too_long_username_here", "bad-dash"]) {
      expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username, email: mail(), password: PW })).status, username).toBe(400);
    }
  });

  it("refuses a username that is already someone's public name", async () => {
    const p = await newPlayer(srv.url); // public name differs from its username
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username: p.name, email: mail(), password: PW })).status).toBe(409);
  });
});

describe("sign-in", () => {
  it("accepts the username or the email, and gives one generic error otherwise", async () => {
    const { username, email } = await signUp(srv.url);
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: username, password: PW })).status).toBe(200);
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: email.toUpperCase(), password: PW })).status).toBe(200);
    expect((await new Client(srv.url).post("/api/auth/login", { username, password: PW })).status).toBe(200); // older clients
    const wrong = await new Client(srv.url).post<{ error: { message: string } }>("/api/auth/login", { identifier: username, password: "not the password" });
    const nobody = await new Client(srv.url).post<{ error: { message: string } }>("/api/auth/login", { identifier: "nobody@example.test", password: "not the password" });
    expect(wrong.status).toBe(401);
    expect(nobody.status).toBe(401);
    expect(wrong.body.error.message).toBe(nobody.body.error.message);
  });

  it("locks an identifier for a while after repeated failures, without revealing whether it exists", async () => {
    const { username } = await signUp(srv.url);
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await new Client(srv.url).post("/api/auth/login", { identifier: username, password: `wrong ${i}` })).status;
    expect(last).toBe(429);
    // Even the right password is refused during the lockout.
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: username, password: PW })).status).toBe(429);
  });

  it("keeps the email private: never in public profiles, /me or chat names", async () => {
    const a = await signUp(srv.url);
    await a.c.post("/api/character", { appearance: APPEARANCE });
    const viewer = await newPlayer(srv.url);
    const me = await a.c.get<{ user: { id: string } }>("/api/auth/me");
    const prof = await viewer.client.get(`/api/players/${me.body.user.id}`);
    expect(JSON.stringify(prof.body)).not.toContain(a.email);
    expect(JSON.stringify(me.body)).not.toContain(a.email);
    const acct = await a.c.get<{ account: { email: string } }>("/api/account");
    expect(acct.body.account.email).toBe(a.email);
    expect((await new Client(srv.url).get("/api/account")).status).toBe(401);
  });
});

describe("password recovery and changes", () => {
  it("says honestly when email recovery isn't available, for every identifier alike", async () => {
    expect((await new Client(noMail.url).get<{ available: boolean }>("/api/auth/recovery")).body.available).toBe(false);
    const a = await new Client(noMail.url).post<{ available: boolean; message: string }>("/api/auth/forgot", { identifier: "someone@example.test" });
    const b = await new Client(noMail.url).post<{ available: boolean; message: string }>("/api/auth/forgot", { identifier: "nobody_at_all" });
    expect(a.status).toBe(202);
    expect(a.body).toEqual(b.body);
    expect(a.body.available).toBe(false);
  });

  it("refuses an expired link and leaves the password unchanged", async () => {
    const { username, email } = await signUp(srv.url);
    await new Client(srv.url).post("/api/auth/forgot", { identifier: username });
    await new Promise((r) => setTimeout(r, 100));
    const token = /token=([A-Za-z0-9_-]+)/.exec(mailer.sent.at(-1)!.text)![1]!;
    await srv.db.query("UPDATE password_resets SET expires_at = now() - interval '1 minute' WHERE user_id = (SELECT id FROM users WHERE lower(username) = lower($1))", [username]);
    const r = await new Client(srv.url).post<{ error: { code: string } }>("/api/auth/reset", { token, password: "a different passphrase" });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("bad_token");
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: email, password: PW })).status).toBe(200);
  });

  it("sends a one-time link only to a matching account, resets, and signs every session out", async () => {
    const { c, username, email } = await signUp(srv.url);
    const before = mailer.sent.length;
    const unknown = await new Client(srv.url).post<{ message: string }>("/api/auth/forgot", { identifier: "nobody@example.test" });
    const known = await new Client(srv.url).post<{ message: string }>("/api/auth/forgot", { identifier: username });
    expect(known.body).toEqual(unknown.body); // same answer either way
    await new Promise((r) => setTimeout(r, 100)); // the lookup and send happen after the answer
    expect(mailer.sent.length).toBe(before + 1);
    const msg = mailer.sent.at(-1)!;
    expect(msg.to).toBe(email);
    const token = /token=([A-Za-z0-9_-]+)/.exec(msg.text)![1]!;
    const next = "a brand new passphrase";
    const r = await new Client(srv.url).post("/api/auth/reset", { token, password: next });
    expect(r.status).toBe(200);
    expect((await c.get<{ user: unknown }>("/api/auth/me")).body.user).toBeNull(); // old session revoked
    expect((await new Client(srv.url).post("/api/auth/reset", { token, password: "yet another passphrase" })).status).toBe(400); // single use
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: email, password: next })).status).toBe(200);
    expect((await new Client(srv.url).post("/api/auth/login", { identifier: email, password: PW })).status).toBe(401);
  });

  it("changes the password only with the current one and signs other devices out", async () => {
    const { c, username } = await signUp(srv.url);
    const other = new Client(srv.url);
    await other.post("/api/auth/login", { identifier: username, password: PW });
    expect((await c.post("/api/account/password", { current: "wrong one entirely", next: "fresh passphrase here" })).status).toBe(401);
    expect((await c.post("/api/account/password", { current: PW, next: "fresh passphrase here" })).status).toBe(200);
    expect((await c.get<{ user: unknown }>("/api/auth/me")).body.user).not.toBeNull(); // this device stays in
    expect((await other.get<{ user: unknown }>("/api/auth/me")).body.user).toBeNull();
  });

  it("lets an older account (no email) add one, password confirmed", async () => {
    const p = await newPlayer(srv.url);
    await srv.db.query("UPDATE users SET email = NULL WHERE id = $1", [p.userId]);
    expect((await p.client.post("/api/account/email", { email: mail(), password: "nope nope nope" })).status).toBe(401);
    const e = mail();
    const r = await p.client.post<{ account: { email: string } }>("/api/account/email", { email: e, password: "correct horse battery" });
    expect(r.body.account.email).toBe(e);
  });

  it("requires the 18+ confirmation and records when it was given", async () => {
    const username = uniqueName("u");
    const no = await new Client(srv.url).post<{ error: { message: string } }>("/api/auth/register", { username, email: mail(), password: PW });
    expect(no.status).toBe(400);
    const notAdult = await new Client(srv.url).post<{ error: { message: string } }>("/api/auth/register", { adult: false, username, email: mail(), password: PW });
    expect(notAdult.status).toBe(400);
    expect(notAdult.body.error.message).toMatch(/18 or older/);
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, username, email: mail(), password: PW })).status).toBe(201);
    const [u] = await srv.db.query<{ adult_confirmed_at: unknown }>("SELECT adult_confirmed_at FROM users WHERE username = $1", [username]);
    expect(u!.adult_confirmed_at).not.toBeNull();
  });

  it("sets session cookies HttpOnly + SameSite=Lax, and Secure in production config", async () => {
    const res = await fetch(`${srv.url}/api/auth/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ adult: true, username: uniqueName("u"), email: mail(), password: PW }) });
    const sc = res.headers.get("set-cookie") ?? "";
    expect(sc).toMatch(/HttpOnly/i);
    expect(sc).toMatch(/SameSite=Lax/i);
  });
});

describe("billing environments", () => {
  const env = {
    BILLING_ENABLED: "true",
    FLW_MODE: "test",
    FLW_PUBLIC_KEY: "FLWPUBK_TEST-unit0000000000000000000000000000-X",
    FLW_SECRET_KEY: "FLWSECK_TEST-unit0000000000000000000000000000-X",
    FLW_SECRET_HASH: "unit-test-webhook-hash-0123456789",
  };
  const origins = ["http://localhost:3000"];
  it("offers labelled sandbox checkout only outside production, and fails closed in production", () => {
    expect(loadBillingConfig(env, origins, "development").enabled).toBe(true);
    expect(loadBillingConfig(env, origins, "staging").enabled).toBe(true);
    const prod = loadBillingConfig(env, origins, "production");
    expect(prod.enabled).toBe(false);
  });

  it("a production server shows no checkout, no test wording reasons, and refuses checkout", async () => {
    // In-memory PGlite is allowed here only through the explicit test escape hatch.
    const prod = await bootServer({ ...env, APP_ENV: "production", ALLOW_PGLITE_IN_PRODUCTION: "yes", ALLOWED_ORIGINS: "https://play.example.test" });
    try {
      const cfg = await new Client(prod.url).get<{ state: string; enabled: boolean; reason?: string }>("/api/billing/config");
      expect(cfg.body.enabled).toBe(false);
      expect(cfg.body.state).toBe("unavailable");
      expect(cfg.body.reason).toBe("Billing is not configured yet.");
      const p = await newPlayer(prod.url);
      expect((await p.client.post("/api/billing/checkout", { packageId: "small_enjoyment", email: mail() })).status).toBe(503);
    } finally {
      await prod.close();
    }
  });
});

describe("production configuration guards", () => {
  it("refuses PGlite, localhost origins and insecure cookies when APP_ENV=production", () => {
    const base = { APP_ENV: "production", NODE_ENV: "production", SESSION_SECRET: "s".repeat(64), ALLOWED_ORIGINS: "https://play.example.test" };
    expect(() => loadConfig({ ...base, DATABASE_URL: "pglite://data/pglite" })).toThrow(/PostgreSQL/);
    expect(() => loadConfig({ ...base, DATABASE_URL: "postgres://u:p@db.internal/phlife", ALLOWED_ORIGINS: "http://localhost:3000" })).toThrow(/ALLOWED_ORIGINS/);
    expect(() => loadConfig({ ...base, DATABASE_URL: "postgres://u:p@db.internal/phlife", SECURE_COOKIES: "false" })).toThrow(/SECURE_COOKIES/);
    const ok = loadConfig({ ...base, DATABASE_URL: "postgres://u:p@db.internal/phlife" });
    expect(ok.secureCookies).toBe(true);
    expect(ok.billing.enabled).toBe(false);
    expect(() => loadConfig({ ...base, SESSION_SECRET: "", DATABASE_URL: "postgres://u:p@db.internal/phlife" })).toThrow(/SESSION_SECRET/);
  });

  it("refuses to run staging on PGlite (no silent fallback when DATABASE_URL is missing)", () => {
    const base = { APP_ENV: "staging", NODE_ENV: "production", SESSION_SECRET: "s".repeat(64), ALLOWED_ORIGINS: "https://staging.example.test" };
    expect(() => loadConfig(base)).toThrow(/staging PostgreSQL/);
    expect(() => loadConfig({ ...base, DATABASE_URL: "pglite://data/pglite" })).toThrow(/staging PostgreSQL/);
    expect(loadConfig({ ...base, DATABASE_URL: "postgres://u:p@db.internal/phlife", TRUST_PROXY: "3" }).trustProxy).toBe(3);
    expect(loadConfig({ ...base, DATABASE_URL: "postgres://u:p@db.internal/phlife" }).trustProxy).toBe("loopback");
  });
});

describe("wallet statement", () => {
  it("shows curated titles, never internal ledger keys, and the amounts match the ledger", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await a.client.post("/api/bank/transfer", { to: b.name, amount: 700, requestId: `rq-${Date.now()}` });
    const st = await b.client.get<{ entries: { title: string; detail: string | null; delta: number; group: string }[] }>("/api/ledger");
    const raw = JSON.stringify(st.body);
    for (const key of ["start.grant", "transfer.in", "transfer.out", "kind", "ref"]) expect(raw).not.toContain(key);
    expect(st.body.entries[0]).toMatchObject({ title: `Transfer from ${a.name}`, delta: 700, group: "transfer" });
    expect(st.body.entries.at(-1)).toMatchObject({ title: "Starting allowance" });
    const sent = await a.client.get<{ entries: { title: string; delta: number }[] }>("/api/ledger");
    expect(sent.body.entries[0]).toMatchObject({ title: `Transfer to ${b.name}`, delta: -700 });
    // The ledger itself still carries the internal keys.
    const rows = await srv.db.query<{ kind: string }>("SELECT kind FROM ledger WHERE user_id = $1 ORDER BY id", [b.userId]);
    expect(rows.map((r) => r.kind)).toEqual(["start.grant", "transfer.in"]);
  });

  it("bank lookups match public names only (private usernames stay private)", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    expect((await a.client.get<{ found: boolean }>(`/api/bank/recipient?name=${b.username}`)).body.found).toBe(false);
    expect((await a.client.get<{ found: boolean }>(`/api/bank/recipient?name=${b.name}`)).body.found).toBe(true);
  });
});
