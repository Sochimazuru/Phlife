import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../config";
import type { Db, Queryable } from "./adapter";

export const MIGRATIONS_DIR = path.join(REPO_ROOT, "apps/server/migrations");

/**
 * Apply pending numbered .sql migrations in order. Returns the names applied.
 *
 * PostgreSQL: everything runs in one transaction holding an advisory lock, so several app instances (or test
 * workers) starting at once can't apply the same migration twice; if any statement fails, nothing is applied.
 * PGlite (single process by design): each file runs in its own transaction.
 */
export async function migrate(db: Db, dir = MIGRATIONS_DIR): Promise<string[]> {
  const files = fs
    .readdirSync(dir)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();
  const ensure = "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())";
  const pending = async (q: Queryable) => {
    const done = new Set((await q.query<{ version: string }>("SELECT version FROM schema_migrations")).map((r) => r.version));
    return files.filter((f) => !done.has(f));
  };
  const apply = async (q: Queryable, file: string) => {
    for (const stmt of splitSql(fs.readFileSync(path.join(dir, file), "utf8"))) await q.query(stmt);
    await q.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
  };
  if (db.kind === "pg") {
    return db.tx(async (q) => {
      await q.query("SELECT pg_advisory_xact_lock(727001)"); // released at commit/rollback
      await q.query(ensure);
      const todo = await pending(q);
      for (const file of todo) await apply(q, file);
      return todo;
    });
  }
  await db.query(ensure);
  const applied: string[] = [];
  for (const file of await pending(db)) {
    await db.tx((q) => apply(q, file));
    applied.push(file);
  }
  return applied;
}

/** Split on semicolons at end of line. Migrations must not contain functions with embedded semicolons. */
export function splitSql(sql: string): string[] {
  return sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
}
