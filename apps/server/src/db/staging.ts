// Supabase staging and production databases: identity check, schema migration and verification.
//
//   npm run db:staging:check                 read-only: is this really the staging project? what's there?
//   npm run db:staging:migrate               dry run: which repository migrations would be applied
//   npm run db:staging:migrate -- --apply    apply them (existing migrator: ordered, tracked, locked, one transaction)
//   npm run db:staging:verify                compare the schema with the repository's and run a rolled-back probe
//
//   npm run db:production:check | migrate | verify    the same against .env.production.local. It must name both
//   project refs and refuses the staging one. Applying needs --apply --backup-taken (take a backup first), and
//   there is no test-account tagging in production.
//
// Configuration comes only from .env.staging.local (git-ignored), which this tool parses itself: its
// DATABASE_URL is read from that file and nowhere else (not from the shell, not from .env), so the ordinary
// dev/start commands — which read .env — keep using PGlite. Nothing here prints the connection string.
//
// Schema only: no accounts, balances or progress are copied (that's db:transfer, a separate, approved step).
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { REPO_ROOT } from "../config";
import { openDb, type Db, type Queryable } from "./adapter";
import { MIGRATIONS_DIR, migrate } from "./migrate";
import { TEST_PREFIXES, tagTestAccounts } from "./testAccounts";

export interface StagingTarget {
  host: string;
  port: number;
  database: string;
  /** The Supabase project ref the URL points at (not a secret: it's in the dashboard URL). */
  ref: string;
  kind: "supabase-pooler" | "supabase-direct" | "local-rehearsal";
}

export type DbTarget = "staging" | "production";
export const targetFile = (which: DbTarget) => `.env.${which}.local`;

/** Validate the URL against what this project's staging is supposed to be, before connecting. */
export function stagingTarget(env: NodeJS.ProcessEnv): StagingTarget {
  return dbTarget(env, "staging");
}

/** Validate the URL against the named target's project ref, refusing the other environment's project. */
export function dbTarget(env: NodeJS.ProcessEnv, which: DbTarget): StagingTarget {
  const file = targetFile(which);
  if (env.PHLIFE_DB_TARGET !== which) throw new Error(`PHLIFE_DB_TARGET=${which} is missing from ${file}.`);
  const raw = (env.DATABASE_URL ?? (which === "staging" ? env.STAGING_DATABASE_URL : undefined) ?? "").trim();
  if (!raw || /\[YOUR-PASSWORD\]|\[YOUR_PASSWORD\]|replace-me/i.test(raw)) throw new Error(`DATABASE_URL in ${file} is empty or still a placeholder. Run \`npm run db:${which}:set-url\` in your terminal to enter it with a hidden password prompt.`);
  if (!/^postgres(ql)?:\/\//.test(raw)) throw new Error(`DATABASE_URL in ${file} must be a postgresql:// URL (never pglite).`);
  let u: URL;
  try {
    u = new URL(raw);
    decodeURIComponent(u.password);
  } catch {
    throw new Error(`DATABASE_URL in ${file} isn't a valid URL — usually an un-encoded special character in the password. Run \`npm run db:${which}:set-url\` to re-enter it (the password is encoded for you).`);
  }
  if (raw.slice(raw.indexOf("://") + 3).split("@").length > 2) throw new Error(`The connection string has more than one '@': the password needs percent-encoding. Run \`npm run db:${which}:set-url\`.`);
  const stagingRef = (env.STAGING_SUPABASE_PROJECT_REF ?? "").trim();
  const prodRef = (env.PRODUCTION_SUPABASE_PROJECT_REF ?? "").trim();
  const expected = which === "staging" ? stagingRef : prodRef;
  const host = u.hostname;
  const port = Number(u.port || 5432);
  const database = decodeURIComponent(u.pathname.replace(/^\//, "")) || "postgres";
  const user = decodeURIComponent(u.username);
  let ref = "";
  let kind: StagingTarget["kind"];
  if (/\.pooler\.supabase\.com$/.test(host)) {
    kind = "supabase-pooler";
    ref = /^postgres\.([a-z0-9]{10,40})$/.exec(user)?.[1] ?? "";
    if (!ref) throw new Error("A Supabase pooler user looks like postgres.<project-ref>; this one doesn't.");
  } else if (/^db\.([a-z0-9]{10,40})\.supabase\.co$/.test(host)) {
    kind = "supabase-direct";
    ref = /^db\.([a-z0-9]{10,40})\.supabase\.co$/.exec(host)![1]!;
  } else if (which === "staging" && env.PHLIFE_STAGING_LOCAL_REHEARSAL === "yes" && /^(localhost|127\.0\.0\.1)$/.test(host)) {
    kind = "local-rehearsal"; // automated tests of this tool only
    ref = expected;
  } else {
    throw new Error(`That host (${host}) isn't a Supabase database. Refusing.`);
  }
  const name = which === "staging" ? "STAGING_SUPABASE_PROJECT_REF" : "PRODUCTION_SUPABASE_PROJECT_REF";
  if (!expected) throw new Error(`Set ${name} in ${file} (Supabase → Project Settings → General → Project ID).`);
  if (ref !== expected) throw new Error(`The URL points at project ${ref}, but ${name} is ${expected}. Refusing.`);
  if (which === "staging" && prodRef && ref === prodRef) throw new Error("That is the PRODUCTION project ref. Refusing.");
  if (which === "production") {
    // Production must know the staging ref, so a staging string pasted into the wrong file is caught.
    if (!stagingRef) throw new Error(`Set STAGING_SUPABASE_PROJECT_REF in ${file} too, so the staging project can be refused.`);
    if (ref === stagingRef || prodRef === stagingRef) throw new Error("That is the STAGING project ref. Production must be a separate Supabase project. Refusing.");
  }
  return { host, port, database, ref, kind };
}

const PHLIFE_TABLES = ["users", "sessions", "characters", "ledger", "transfers", "tasks", "analytics_events", "admin_audit"];

/** Read-only facts about the connected database. */
export async function inspect(q: Queryable) {
  const [who] = await q.query<{ db: string; usr: string; version: string; ro: string }>("SELECT current_database() AS db, current_user AS usr, version() AS version, current_setting('transaction_read_only') AS ro");
  const markers = await q.query<{ nspname: string }>("SELECT nspname FROM pg_namespace WHERE nspname IN ('auth', 'storage', 'extensions', 'graphql', 'realtime') ORDER BY 1");
  const roles = await q.query<{ rolname: string }>("SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role', 'supabase_admin') ORDER BY 1");
  const tables = (await q.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")).map((r) => r.table_name);
  const tracked = tables.includes("schema_migrations") ? (await q.query<{ version: string }>("SELECT version FROM schema_migrations ORDER BY version")).map((r) => r.version) : [];
  const accounts = tables.includes("users") ? Number((await q.query<{ n: unknown }>("SELECT count(*)::bigint AS n FROM users"))[0]!.n) : 0;
  return { database: who!.db, user: who!.usr, version: who!.version.split(" on ")[0]!, markers: markers.map((m) => m.nspname), roles: roles.map((r) => r.rolname), tables, tracked, accounts };
}

export const repoMigrations = () => fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

/** What migrate would do, and whether it is safe to: untracked PHLife tables mean someone created them by hand. */
export function plan(info: Awaited<ReturnType<typeof inspect>>) {
  const files = repoMigrations();
  const unknown = info.tracked.filter((v) => !files.includes(v));
  const pending = files.filter((f) => !info.tracked.includes(f));
  const handMade = info.tracked.length === 0 ? info.tables.filter((t) => PHLIFE_TABLES.includes(t)) : [];
  const problems: string[] = [];
  if (unknown.length) problems.push(`The database has migrations this repository doesn't know (${unknown.join(", ")}). Is it on a newer branch?`);
  if (handMade.length) problems.push(`PHLife tables exist without migration tracking (${handMade.join(", ")}). They were made outside the migrator; reconcile before applying.`);
  return { pending, problems };
}

/** Supabase hardening: its API roles get no access to PHLife tables (belt and braces with migration 007's RLS). */
export async function hardenForSupabase(q: Queryable, roles: string[]) {
  const api = ["anon", "authenticated"].filter((r) => roles.includes(r));
  if (!api.length) return [];
  const list = api.join(", ");
  await q.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${list}`);
  await q.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM ${list}`);
  await q.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM ${list}`);
  await q.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM ${list}`);
  // Future functions too: a function in public would otherwise be callable through the Data API (RPC).
  await q.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM ${list}`);
  return api;
}

type Shape = { columns: string[]; indexes: string[]; constraints: string[]; rlsOff: string[] };
async function shape(q: Queryable): Promise<Shape> {
  const columns = (await q.query<{ s: string }>(
    "SELECT table_name || '.' || column_name || ' ' || data_type || CASE WHEN is_nullable = 'NO' THEN ' not null' ELSE '' END AS s FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1",
  )).map((r) => r.s);
  const indexes = (await q.query<{ s: string }>("SELECT tablename || ':' || indexname AS s FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1")).map((r) => r.s);
  const constraints = (await q.query<{ s: string }>(
    "SELECT conrelid::regclass::text || ':' || contype::text || ':' || conname AS s FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype <> 'n' ORDER BY 1", // PostgreSQL 18 (PGlite) also lists NOT NULL here; nullability is compared via columns
  )).map((r) => r.s);
  const rlsOff = (await q.query<{ s: string }>("SELECT relname AS s FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND NOT relrowsecurity ORDER BY 1")).map((r) => r.s);
  return { columns, indexes, constraints, rlsOff };
}

/** Compare the target's schema with a fresh, fully migrated reference database (in-memory PGlite). */
export async function verifySchema(target: Db) {
  const ref = await openDb("pglite://memory");
  try {
    await migrate(ref);
    const [a, b] = [await shape(ref), await shape(target)];
    const diff = (k: keyof Shape) => ({ missing: a[k].filter((x) => !b[k].includes(x)), extra: b[k].filter((x) => !a[k].includes(x)) });
    return { columns: diff("columns"), indexes: diff("indexes"), constraints: diff("constraints"), rlsOff: b.rlsOff, counts: { columns: b.columns.length, indexes: b.indexes.length, constraints: b.constraints.length } };
  } finally {
    await ref.close();
  }
}

/**
 * A transaction that exercises the money-critical constraints and is ALWAYS rolled back: nothing persists
 * (bigserial sequence values may advance, which is harmless).
 */
export async function probe(target: Db) {
  const results: Record<string, boolean> = {};
  const expectFail = async (q: Queryable, name: string, sql: string, params: unknown[]) => {
    await q.query(`SAVEPOINT ${name}`);
    try {
      await q.query(sql, params);
      results[name] = false;
    } catch {
      results[name] = true;
    }
    await q.query(`ROLLBACK TO SAVEPOINT ${name}`);
  };
  const before = Number((await target.query<{ n: unknown }>("SELECT count(*)::bigint AS n FROM users"))[0]!.n);
  await target
    .tx(async (q) => {
      const [u] = await q.query<{ id: string }>("INSERT INTO users (username, password_hash, email) VALUES ('probe_user_x', 'disabled', 'probe@example.invalid') RETURNING id");
      await q.query(
        "INSERT INTO characters (user_id, name, appearance, outfit, cash, energy, energy_at, fullness, home, rent_paid_until) VALUES ($1, 'probe_user_x', '{}'::jsonb, 'plain_tee', 100, 100, now(), 80, 'selfcon', now())",
        [u!.id],
      );
      await q.query("INSERT INTO ledger (user_id, delta, balance_after, kind, ref) VALUES ($1, 100, 100, 'probe.check', 'p1')", [u!.id]);
      results.insert_ok = true;
      await expectFail(q, "unique_username_ci", "INSERT INTO users (username, password_hash) VALUES ('PROBE_USER_X', 'disabled')", []);
      await expectFail(q, "unique_email_ci", "INSERT INTO users (username, password_hash, email) VALUES ('probe_user_y', 'disabled', 'PROBE@example.invalid')", []);
      await expectFail(q, "no_negative_cash", "UPDATE characters SET cash = -1 WHERE user_id = $1", [u!.id]);
      await expectFail(q, "ledger_idempotent_ref", "INSERT INTO ledger (user_id, delta, balance_after, kind, ref) VALUES ($1, 100, 200, 'probe.check', 'p1')", [u!.id]);
      await expectFail(q, "ledger_nonzero", "INSERT INTO ledger (user_id, delta, balance_after, kind) VALUES ($1, 0, 100, 'probe.zero')", [u!.id]);
      await expectFail(q, "task_reward_positive", "INSERT INTO tasks (poster_id, title, description, category, reward, status, deadline) VALUES ($1, 't', 'd', 'other', 0, 'open', now())", [u!.id]);
      throw new Error("__rollback__");
    })
    .catch((e) => {
      if (!(e instanceof Error) || e.message !== "__rollback__") throw e;
    });
  const after = Number((await target.query<{ n: unknown }>("SELECT count(*)::bigint AS n FROM users"))[0]!.n);
  results.rolled_back = after === before;
  return results;
}

const DEFAULT_CA = path.join(process.env.HOME ?? "", ".config/phlife/certs/supabase-root.crt");

/** Parse .env.<target>.local ourselves; only TLS settings are taken from it into this process. */
export function loadStagingEnv(file = path.join(REPO_ROOT, ".env.staging.local"), which: DbTarget = "staging"): NodeJS.ProcessEnv {
  if (!fs.existsSync(file)) throw new Error(`${targetFile(which)} doesn't exist. Run \`npm run db:${which}:set-url\` to create it.`);
  const env = parseEnv(fs.readFileSync(file, "utf8")) as NodeJS.ProcessEnv;
  // Supabase signs its database certificates with its own root CA (verified by the adapter, never skipped).
  // If the staging file doesn't name the CA, use the conventional location when the file is there.
  if (!env.DATABASE_SSL_CA && fs.existsSync(DEFAULT_CA)) {
    env.DATABASE_SSL_CA = DEFAULT_CA;
    console.log(`[${which}] DATABASE_SSL_CA not set in ${targetFile(which)}; using ${DEFAULT_CA.replace(process.env.HOME ?? "", "~")}`);
  }
  // The adapter reads TLS settings from process.env; take them from the staging file only.
  for (const k of ["DATABASE_SSL", "DATABASE_SSL_CA"]) {
    if (env[k]) process.env[k] = env[k];
    else delete process.env[k];
  }
  return env;
}

async function main() {
  const which: DbTarget = process.argv.includes("--production") ? "production" : "staging";
  const cmd = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "check";
  const apply = process.argv.includes("--apply");
  const env = loadStagingEnv(path.join(REPO_ROOT, targetFile(which)), which);
  const t = dbTarget(env, which);
  const log = (m: string) => console.log(m.replace(/^\[staging\]/, `[${which}]`));
  log(`[staging] target: ${t.kind} · host ${t.host}:${t.port} · database ${t.database} · project ${t.ref}`);
  const db = await openDb((env.DATABASE_URL ?? env.STAGING_DATABASE_URL)!);
  try {
    const info = await inspect(db);
    log(`[staging] connected · ${info.version} · role ${info.user.replace(/\..*/, ".<ref>")} · Supabase schemas: ${info.markers.join(", ") || "none"} · API roles: ${info.roles.join(", ") || "none"}`);
    if (t.kind !== "local-rehearsal" && (info.markers.length < 2 || !info.roles.includes("anon"))) throw new Error("Connected, but this doesn't look like a Supabase database (no auth/storage schemas or anon role). Refusing.");
    log(`[staging] public tables: ${info.tables.length} · tracked migrations: ${info.tracked.length} · accounts: ${info.accounts}`);
    const p = plan(info);
    if (p.problems.length) throw new Error(p.problems.join("\n"));
    if (cmd === "check") {
      log(`[staging] read-only check passed. Pending migrations: ${p.pending.length ? p.pending.join(", ") : "none"}`);
      return;
    }
    if (cmd === "migrate") {
      if (which === "production" && apply && !process.argv.includes("--backup-taken"))
        throw new Error("Production: take a backup first (Supabase backup or pg_dump -Fc), then re-run with --apply --backup-taken.");
      if (!p.pending.length) log("[staging] schema is up to date.");
      else if (!apply) {
        log(`[staging] DRY RUN — would apply, in order: ${p.pending.join(", ")}`);
        log("[staging] Re-run with --apply to apply them (schema only; no player data is copied).");
        return;
      } else {
        const applied = await migrate(db);
        log(`[staging] applied: ${applied.join(", ") || "none"}`);
      }
      if (apply || !p.pending.length) {
        const hardened = await hardenForSupabase(db, info.roles);
        log(`[staging] Supabase API roles without table access: ${hardened.join(", ") || "n/a"}`);
      }
      return;
    }
    if (cmd === "verify") {
      const v = await verifySchema(db);
      const bad = Object.entries(v).filter(([k, d]) => k !== "counts" && k !== "rlsOff" && ((d as { missing: string[]; extra: string[] }).missing.length || (d as { missing: string[]; extra: string[] }).extra.length));
      for (const [k, d] of bad) log(`[staging] ${k} differ: missing ${JSON.stringify((d as { missing: string[] }).missing)} extra ${JSON.stringify((d as { extra: string[] }).extra)}`);
      log(`[staging] schema: ${v.counts.columns} columns, ${v.counts.indexes} indexes, ${v.counts.constraints} constraints · ${bad.length ? "DIFFERS from the repository" : "matches the repository"} · RLS off on: ${v.rlsOff.join(", ") || "none"}`);
      const r = await probe(db);
      log(`[staging] probe (rolled back): ${Object.entries(r).map(([k, ok]) => `${k} ${ok ? "ok" : "FAILED"}`).join(" · ")}`);
      if (bad.length || v.rlsOff.length || Object.values(r).some((ok) => !ok)) process.exitCode = 1;
      return;
    }
    if (cmd === "tag-test") {
      if (which === "production") throw new Error("tag-test is staging-only: production should have no test accounts to tag.");
      const r = await tagTestAccounts(db, apply);
      log(`[staging] test-account prefixes: ${TEST_PREFIXES.join(", ")} (protected and admin accounts are never touched${r.before.protectedMatching ? `; ${r.before.protectedMatching} protected match skipped` : ""})`);
      log(`[staging] before: ${r.before.matching} matching account(s), ${r.before.tagged} already tagged · ${r.before.others} other account(s), ${r.before.othersTagged} of them tagged`);
      if (!apply) {
        log(`[staging] DRY RUN — would tag ${r.changed} account(s). Nothing changed. Re-run with --apply.`);
        return;
      }
      log(`[staging] tagged ${r.changed} account(s) · after: ${r.after.matching} matching, ${r.after.tagged} tagged · other accounts: ${r.after.others}, ${r.after.othersTagged} tagged`);
      log(`[staging] unchanged except the flag: matching accounts ${r.matchingDataUnchanged ? "yes" : "NO"} · other accounts ${r.othersUnchanged && r.othersTaggedUnchanged ? "yes" : "NO"}`);
      return;
    }
    throw new Error(`Unknown command "${cmd}". Use check, migrate [--apply], verify or tag-test [--apply].`);
  } finally {
    await db.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    // Error messages here never include the connection string.
    const msg = err instanceof Error ? err.message.replace(/postgres(ql)?:\/\/\S+/g, "postgres://<redacted>") : String(err);
    const which = process.argv.includes("--production") ? "production" : "staging";
    console.error(`[${which}] ${msg}`);
    if (/self[- ]signed certificate|unable to get local issuer|unable to verify the first certificate/i.test(msg)) {
      console.error("[staging] TLS verification failed: Node doesn't know Supabase's root CA. Download it (Supabase → Database → Settings → SSL) and set DATABASE_SSL_CA=/path/to/it in .env.staging.local. Verification stays on.");
    }
    process.exitCode = 1;
  });
}
