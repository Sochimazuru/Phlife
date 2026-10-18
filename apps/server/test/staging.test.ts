// Staging tooling: target identity checks (pure), and a full rehearsal on a local PostgreSQL set up like
// Supabase (non-superuser table owner, anon/authenticated API roles with broad grants). The rehearsal needs
// TEST_DATABASE_URL (a disposable superuser connection); it is skipped otherwise.
import { describe, expect, it } from "vitest";
import { openDb } from "../src/db/adapter";
import { migrate } from "../src/db/migrate";
import { buildUrl } from "../src/db/staging-url";
import { dbTarget, hardenForSupabase, inspect, plan, probe, repoMigrations, stagingTarget, verifySchema } from "../src/db/staging";

const REF = "abcdefghijklmnopqrst";
const POOLER = `postgresql://postgres.${REF}:s3cret@aws-0-eu-west-2.pooler.supabase.com:6543/postgres`;
const base = { PHLIFE_DB_TARGET: "staging", STAGING_SUPABASE_PROJECT_REF: REF, DATABASE_URL: POOLER };

describe("staging target identity", () => {
  it("accepts the expected Supabase project (pooler or direct) and never echoes the password", () => {
    expect(stagingTarget(base)).toMatchObject({ kind: "supabase-pooler", ref: REF, host: "aws-0-eu-west-2.pooler.supabase.com", port: 6543 });
    expect(stagingTarget({ ...base, DATABASE_URL: `postgresql://postgres:s3cret@db.${REF}.supabase.co:5432/postgres` }).kind).toBe("supabase-direct");
    expect(JSON.stringify(stagingTarget(base))).not.toContain("s3cret");
  });

  it("refuses anything that isn't clearly the staging project", () => {
    const bad: [Record<string, string>, RegExp][] = [
      [{ ...base, PHLIFE_DB_TARGET: "" }, /PHLIFE_DB_TARGET/],
      [{ ...base, DATABASE_URL: "" }, /empty or still a placeholder/],
      [{ ...base, DATABASE_URL: "postgresql://postgres.x:[YOUR-PASSWORD]@aws-0.pooler.supabase.com:6543/postgres" }, /placeholder/],
      [{ ...base, DATABASE_URL: `postgresql://postgres.${REF}:pa@ss@aws-0-eu-west-2.pooler.supabase.com:5432/postgres` }, /percent-encoding/],
      [{ ...base, DATABASE_URL: "pglite://data/pglite" }, /postgresql:\/\//],
      [{ ...base, DATABASE_URL: "postgres://u:p@127.0.0.1:5432/phlife" }, /isn't a Supabase database/],
      [{ ...base, DATABASE_URL: "postgres://u:p@db.example.com:5432/phlife" }, /isn't a Supabase database/],
      [{ ...base, STAGING_SUPABASE_PROJECT_REF: "zzzzzzzzzzzzzzzzzzzz" }, /points at project/],
      [{ ...base, STAGING_SUPABASE_PROJECT_REF: "" }, /STAGING_SUPABASE_PROJECT_REF/],
      [{ ...base, PRODUCTION_SUPABASE_PROJECT_REF: REF }, /PRODUCTION/],
    ];
    for (const [env, msg] of bad) {
      expect(() => stagingTarget(env), JSON.stringify(env).slice(0, 60)).toThrow(msg);
      try {
        stagingTarget(env);
      } catch (e) {
        expect(String(e)).not.toContain("s3cret");
      }
    }
  });

  it("refuses to migrate over untracked PHLife tables or unknown migrations", () => {
    const info = { database: "postgres", user: "postgres", version: "PostgreSQL 17", markers: [], roles: [], accounts: 0 };
    expect(plan({ ...info, tables: [], tracked: [] }).pending).toEqual(repoMigrations());
    expect(plan({ ...info, tables: ["users"], tracked: [] }).problems[0]).toMatch(/without migration tracking/);
    expect(plan({ ...info, tables: ["schema_migrations"], tracked: ["999_future.sql"] }).problems[0]).toMatch(/doesn't know/);
  });
});

describe("production target identity", () => {
  const PROD = "zyxwvutsrqponmlkjihg";
  const prodUrl = `postgresql://postgres.${PROD}:s3cret@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`;
  const prod = { PHLIFE_DB_TARGET: "production", PRODUCTION_SUPABASE_PROJECT_REF: PROD, STAGING_SUPABASE_PROJECT_REF: REF, DATABASE_URL: prodUrl };
  it("accepts the named production project", () => {
    expect(dbTarget(prod, "production")).toMatchObject({ kind: "supabase-pooler", ref: PROD });
    expect(JSON.stringify(dbTarget(prod, "production"))).not.toContain("s3cret");
  });
  it("refuses the staging project, a staging file, a missing staging ref and local hosts", () => {
    expect(() => dbTarget({ ...prod, DATABASE_URL: POOLER }, "production")).toThrow(/points at project/);
    expect(() => dbTarget({ ...prod, PRODUCTION_SUPABASE_PROJECT_REF: REF, DATABASE_URL: POOLER }, "production")).toThrow(/STAGING project/);
    expect(() => dbTarget({ ...prod, PHLIFE_DB_TARGET: "staging" }, "production")).toThrow(/PHLIFE_DB_TARGET=production/);
    expect(() => dbTarget({ ...prod, STAGING_SUPABASE_PROJECT_REF: "" }, "production")).toThrow(/STAGING_SUPABASE_PROJECT_REF/);
    expect(() => dbTarget({ ...prod, PHLIFE_STAGING_LOCAL_REHEARSAL: "yes", DATABASE_URL: "postgresql://u:p@localhost:5432/x" }, "production")).toThrow(/isn't a Supabase database/);
    expect(() => dbTarget({ ...base, DATABASE_URL: prodUrl, PRODUCTION_SUPABASE_PROJECT_REF: PROD, STAGING_SUPABASE_PROJECT_REF: PROD }, "staging")).toThrow(/PRODUCTION/);
  });
});

describe("staging connection string entry", () => {
  const tpl = `postgresql://postgres.${REF}:[YOUR-PASSWORD]@aws-0-eu-west-2.pooler.supabase.com:5432/postgres`;
  it("percent-encodes only the password, exactly once, for every awkward character", () => {
    for (const pw of ["p@ss:w/rd#1?x&y=z", "100%sure", "sp ace+plus", "already%40encoded", "ẹ̀kọ́-ọ̀rọ̀", "[]{}|\\^`'\""]) {
      const url = buildUrl(tpl, pw);
      const u = new URL(url);
      expect(decodeURIComponent(u.password)).toBe(pw); // round-trips to exactly what was typed
      expect(u.username).toBe(`postgres.${REF}`);
      expect(u.hostname).toBe("aws-0-eu-west-2.pooler.supabase.com");
      expect(url.startsWith(`postgresql://postgres.${REF}:`)).toBe(true);
      expect(stagingTarget({ ...base, DATABASE_URL: url }).ref).toBe(REF);
    }
  });
  it("needs the [YOUR-PASSWORD] template and a non-empty password", () => {
    expect(() => buildUrl(tpl.replace("[YOUR-PASSWORD]", "plain"), "x")).toThrow(/YOUR-PASSWORD/);
    expect(() => buildUrl(tpl, "")).toThrow(/empty/);
    expect(() => buildUrl("mysql://x", "p")).toThrow(/postgresql/);
  });
});

const PG = process.env.TEST_DATABASE_URL;
describe.skipIf(!PG)("staging rehearsal on a Supabase-like PostgreSQL", () => {
  it("migrates schema only as a non-superuser owner, locks out the API roles, verifies and rolls the probe back", async () => {
    const su = await openDb(PG!.replace(/\/[^/]+$/, "/postgres"));
    const name = `phlife_staging_test_${Date.now()}`;
    const owner = `phl_owner_${Date.now()}`;
    await su.query(`CREATE ROLE ${owner} LOGIN NOSUPERUSER PASSWORD 'owner-pass'`);
    for (const r of ["anon", "authenticated"]) await su.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${r}') THEN CREATE ROLE ${r} NOLOGIN; END IF; END $$`);
    await su.query(`CREATE DATABASE ${name} OWNER ${owner}`);
    const host = new URL(PG!).host;
    const db = await openDb(`postgres://${owner}:owner-pass@${host}/${name}`);
    const asSu = await openDb(PG!.replace(/\/[^/]+$/, `/${name}`));
    try {
      // Supabase-like default: the API roles can use public and read anything in it.
      await asSu.query("GRANT USAGE ON SCHEMA public TO anon, authenticated");
      await asSu.query(`ALTER DEFAULT PRIVILEGES FOR ROLE ${owner} IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated`);
      const before = await inspect(db);
      expect(plan(before).pending.length).toBe(repoMigrations().length);
      expect(await migrate(db)).toEqual(repoMigrations());
      expect(await migrate(db)).toEqual([]); // tracked: nothing re-applied
      await hardenForSupabase(db, ["anon", "authenticated"]);
      const after = await inspect(db);
      expect(after.accounts).toBe(0); // schema only
      const v = await verifySchema(db);
      for (const k of ["columns", "indexes", "constraints"] as const) expect(v[k], k).toEqual({ missing: [], extra: [] });
      expect(v.rlsOff).toEqual([]);
      const r = await probe(db);
      for (const [k, ok] of Object.entries(r)) expect(ok, k).toBe(true);
      // The owner (the app) still works through RLS; the API role sees nothing.
      await db.query("INSERT INTO users (username, password_hash) VALUES ('owner_check', 'disabled')");
      expect((await db.query("SELECT 1 FROM users WHERE username = 'owner_check'")).length).toBe(1);
      await expect(asSu.query("SET ROLE anon; SELECT * FROM users")).rejects.toThrow(/permission denied/);
    } finally {
      await db.close();
      await asSu.close();
      await su.query(`DROP DATABASE ${name}`);
      await su.query(`DROP OWNED BY ${owner}`).catch(() => undefined);
      await su.query(`DROP ROLE ${owner}`);
      await su.close();
    }
  });
});
