// One-off data transfer from a PGlite data directory to a PostgreSQL database (the launch migration).
//
//   npm run db:transfer -- --from pglite:///abs/path/to/COPY-of-data-pglite --to postgres://user@host/db           (dry run)
//   npm run db:transfer -- --from pglite:///abs/path/to/COPY-of-data-pglite --to postgres://user@host/db --apply
//
// Safety rules (enforced here):
//   • The source is opened read-only in spirit: no migrations, no writes. Always point --from at a COPY of
//     data/pglite taken while the server was stopped, never at the live directory.
//   • The source must already be on the repository's latest migration (start the app once, or db:migrate).
//   • The target must be PostgreSQL and must not contain any accounts yet. Nothing is ever overwritten.
//   • --apply copies every table in one transaction (all or nothing), resets id sequences, then verifies row
//     counts, total balances, the ledger sum and ledger↔balance reconciliation against the source.
// It prints table names and counts only — never row contents, password hashes or emails.
import { fileURLToPath } from "node:url";
import { openDb, type Db, type Queryable } from "./adapter";
import { MIGRATIONS_DIR, migrate } from "./migrate";
import fs from "node:fs";

type Col = { column_name: string; data_type: string };
const SKIPPED = new Set(["sessions", "password_resets"]);

async function tablesInOrder(q: Queryable): Promise<string[]> {
  const tables = (await q.query<{ table_name: string }>("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name <> 'schema_migrations' ORDER BY table_name")).map((r) => r.table_name);
  const deps = await q.query<{ child: string; parent: string }>(
    `SELECT tc.table_name AS child, ccu.table_name AS parent FROM information_schema.table_constraints tc
       JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'`,
  );
  // Topological order: parents before children (self-references ignored).
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (t: string, stack: Set<string>) => {
    if (seen.has(t)) return;
    if (stack.has(t)) throw new Error(`Foreign-key cycle involving ${t}`);
    stack.add(t);
    for (const d of deps) if (d.child === t && d.parent !== t) visit(d.parent, stack);
    stack.delete(t);
    seen.add(t);
    out.push(t);
  };
  for (const t of tables) visit(t, new Set());
  return out;
}

const count = async (q: Queryable, table: string) => Number((await q.query<{ n: unknown }>(`SELECT count(*)::bigint AS n FROM "${table}"`))[0]!.n);

async function invariants(q: Queryable) {
  const [r] = await q.query<{ cash: unknown; ledger: unknown; mismatched: unknown }>(
    `SELECT (SELECT coalesce(sum(cash), 0) FROM characters)::bigint AS cash,
            (SELECT coalesce(sum(delta), 0) FROM ledger)::bigint AS ledger,
            (SELECT count(*) FROM characters c WHERE c.cash IS DISTINCT FROM (SELECT balance_after FROM ledger l WHERE l.user_id = c.user_id ORDER BY id DESC LIMIT 1))::bigint AS mismatched`,
  );
  return { cash: String(r!.cash), ledger: String(r!.ledger), mismatched: String(r!.mismatched) };
}

function value(v: unknown, type: string): unknown {
  if (v === null || v === undefined) return null;
  if (type === "json" || type === "jsonb") return JSON.stringify(v);
  if (typeof v === "bigint") return v.toString();
  return v;
}

export async function transfer(source: Db, target: Db, opts: { apply: boolean; log?: (s: string) => void; allowPgliteTarget?: boolean }) {
  const log = opts.log ?? console.log;
  // A PGlite target is only for backups (db:backup writes a fresh directory); the launch move needs PostgreSQL.
  if (target.kind !== "pg" && !opts.allowPgliteTarget) throw new Error("The target must be PostgreSQL (postgres://…).");
  // 1. The source must be on the latest schema; we never migrate it ourselves.
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
  const done = new Set((await source.query<{ version: string }>("SELECT version FROM schema_migrations")).map((r) => r.version));
  const missing = files.filter((f) => !done.has(f));
  if (missing.length) throw new Error(`The source is missing migrations (${missing.join(", ")}). Start the app on it once (or run db:migrate), then copy it again.`);
  // 2. The target must hold no accounts.
  const [{ exists }] = (await target.query<{ exists: boolean }>("SELECT to_regclass('public.users') IS NOT NULL AS exists")) as [{ exists: boolean }];
  if (exists && (await count(target, "users")) > 0) throw new Error("The target already has accounts. Use an empty database; nothing will be overwritten.");
  // Sign-in sessions and reset tokens are bearer credentials: they are not carried to the new host, so
  // everyone simply signs in again after the move.
  const tables = (await tablesInOrder(source)).filter((t) => !SKIPPED.has(t));
  const counts: Record<string, number> = {};
  for (const t of tables) counts[t] = await count(source, t);
  const before = await invariants(source);
  log(`[transfer] source: ${tables.length} tables, ${counts.users ?? 0} accounts, ${counts.ledger ?? 0} ledger rows; balances ₦${before.cash}, ledger sum ₦${before.ledger}, mismatched ${before.mismatched}`);
  if (!opts.apply) {
    for (const t of tables) log(`  ${t.padEnd(24)} ${counts[t]}`);
    log(`  (not copied: ${[...SKIPPED].join(", ")} — players sign in again on the new host)`);
    log("[transfer] DRY RUN — the target was not changed. Re-run with --apply to copy.");
    return { applied: false, counts, before };
  }
  // 3. Schema on the target, then every row in one transaction.
  await migrate(target);
  await target.tx(async (q) => {
    // A fresh schema can hold rows the migrations seed (e.g. analytics_meta). The target has no accounts
    // (checked above), so clear those first; the source's values win.
    for (const t of [...tables, ...SKIPPED].reverse()) await q.query(`DELETE FROM "${t}"`);
    for (const t of tables) {
      if (!counts[t]) continue;
      const cols = await source.query<Col>("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position", [t]);
      const names = cols.map((c) => `"${c.column_name}"`).join(", ");
      const BATCH = 200;
      for (let off = 0; off < counts[t]!; off += BATCH) {
        const rows = await source.query<Record<string, unknown>>(`SELECT * FROM "${t}" ORDER BY 1 LIMIT ${BATCH} OFFSET ${off}`);
        if (!rows.length) break;
        const params: unknown[] = [];
        const tuples = rows.map((row) => `(${cols.map((c) => (params.push(value(row[c.column_name], c.data_type)), `$${params.length}`)).join(", ")})`);
        await q.query(`INSERT INTO "${t}" (${names}) VALUES ${tuples.join(", ")}`, params);
      }
      log(`  copied ${t.padEnd(24)} ${counts[t]}`);
    }
    // Identity/serial sequences continue after the copied ids.
    const seqs = await q.query<{ tbl: string; col: string; seq: string }>(
      `SELECT c.table_name AS tbl, c.column_name AS col, pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) AS seq
         FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.column_default LIKE 'nextval(%'`,
    );
    for (const s of seqs) if (s.seq) await q.query(`SELECT setval($1, coalesce((SELECT max("${s.col}") FROM "${s.tbl}"), 0) + 1, false)`, [s.seq]);
  });
  // 4. Verify.
  const problems: string[] = [];
  for (const t of tables) {
    const n = await count(target, t);
    if (n !== counts[t]) problems.push(`${t}: source ${counts[t]} vs target ${n}`);
  }
  const after = await invariants(target);
  for (const k of ["cash", "ledger", "mismatched"] as const) if (after[k] !== before[k]) problems.push(`${k}: source ${before[k]} vs target ${after[k]}`);
  if (problems.length) throw new Error(`Verification failed:\n  ${problems.join("\n  ")}`);
  log(`[transfer] verified: row counts match for ${tables.length} tables; balances ₦${after.cash}, ledger sum ₦${after.ledger}, mismatched ${after.mismatched} (same as source)`);
  return { applied: true, counts, before, after };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k: string) => {
    const i = process.argv.indexOf(k);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const from = arg("--from");
  const to = arg("--to");
  if (!from?.startsWith("pglite://") || !to || !/^postgres(ql)?:\/\//.test(to)) {
    console.error("Usage: npm run db:transfer -- --from pglite:///abs/path/to/COPY --to postgres://… [--apply]");
    process.exit(1);
  }
  if (/data\/pglite\/?$/.test(from) && !process.argv.includes("--i-stopped-the-server")) {
    console.error("[transfer] refusing to read the live data/pglite directory. Stop the server and copy it first (see docs/DEPLOYMENT_READINESS.md).");
    process.exit(1);
  }
  const source = await openDb(from);
  const target = await openDb(to);
  try {
    await transfer(source, target, { apply: process.argv.includes("--apply") });
  } catch (err) {
    console.error(`[transfer] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  } finally {
    await source.close();
    await target.close();
  }
}
