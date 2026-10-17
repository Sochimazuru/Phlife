// One small interface over PGlite (embedded PostgreSQL, default for local dev/tests) and node-postgres.
import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../config";

export type Row = Record<string, unknown>;

export interface Queryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db extends Queryable {
  kind: "pglite" | "pg";
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/**
 * DATABASE_URL forms:
 *   pglite://memory              in-memory (tests)
 *   pglite://data/pglite         file-backed, path relative to the repository root
 *   postgres://user:pass@host/db a PostgreSQL server
 */
export async function openDb(url: string): Promise<Db> {
  if (url.startsWith("pglite://")) return openPglite(url.slice("pglite://".length));
  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) return openPg(url);
  throw new Error(`Unsupported DATABASE_URL scheme: ${url.split(":")[0]}`);
}

async function openPglite(location: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  let dataDir: string | undefined;
  let release = () => {};
  if (location && location !== "memory") {
    dataDir = path.isAbsolute(location) ? location : path.join(REPO_ROOT, location);
    fs.mkdirSync(dataDir, { recursive: true });
    release = lockDataDir(dataDir);
  }
  let pg;
  try {
    pg = await PGlite.create(dataDir);
  } catch (err) {
    release();
    throw err;
  }
  const wrap = (exec: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Queryable => ({
    async query<T>(sql: string, params?: unknown[]) {
      return (await exec.query(sql, params)).rows as T[];
    },
  });
  const base = wrap(pg);
  return {
    kind: "pglite",
    query: base.query,
    // PGlite serialises transactions on its single connection, so FOR UPDATE + constraints behave as in Postgres.
    tx: (fn) => pg.transaction((t) => fn(wrap(t))),
    close: async () => {
      try {
        await pg.close();
      } finally {
        release();
      }
    },
  };
}

/**
 * PGlite has no multi-process locking: each process keeps its own buffer cache and its shutdown checkpoint
 * overwrites what another process wrote. So only one process may open a data directory at a time.
 * The lock is `<dataDir>.lock` holding the owner's PID; a lock left by a dead process is taken over.
 */
export function lockDataDir(dataDir: string): () => void {
  const lockPath = `${dataDir}.lock`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.writeFileSync(lockPath, String(process.pid), { flag: "wx" });
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        process.off("exit", release);
        try {
          if (fs.readFileSync(lockPath, "utf8").trim() === String(process.pid)) fs.unlinkSync(lockPath);
        } catch {
          // already gone
        }
      };
      process.on("exit", release);
      return release;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const owner = Number(fs.readFileSync(lockPath, "utf8").trim());
      if (owner && owner !== process.pid && isAlive(owner)) {
        throw new Error(
          `[db] ${dataDir} is already open in another process (PID ${owner}), probably a running PHLife server. ` +
            "Stop it first (Ctrl+C in its terminal); two processes on one PGlite directory lose each other's writes.",
        );
      }
      fs.rmSync(lockPath, { force: true }); // stale lock from a process that no longer exists
    }
  }
  throw new Error(`[db] could not lock ${dataDir}`);
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * TLS for PostgreSQL. Local servers (localhost/127.0.0.1) connect without TLS; everything else uses TLS with
 * certificate verification. Hosted providers often sign with their own CA (Supabase does): download it and set
 * DATABASE_SSL_CA to the file's path. DATABASE_SSL=no-verify (encrypted, not verified) is an explicit,
 * staging-only escape hatch and is refused when APP_ENV=production.
 */
export function pgSsl(url: string, env: NodeJS.ProcessEnv = process.env): false | { rejectUnauthorized: boolean; ca?: string } {
  const host = new URL(url).hostname;
  const mode = (env.DATABASE_SSL ?? "").toLowerCase();
  if (mode === "disable" || (!mode && /^(localhost|127\.0\.0\.1|::1|\[::1\])$/.test(host))) return false;
  if (mode === "no-verify") {
    if (env.APP_ENV === "production") throw new Error("DATABASE_SSL=no-verify is not allowed in production. Set DATABASE_SSL_CA to the provider's CA certificate.");
    return { rejectUnauthorized: false };
  }
  const caPath = env.DATABASE_SSL_CA?.replace(/^~(?=\/)/, env.HOME ?? "~");
  if (!caPath) return { rejectUnauthorized: true };
  if (!fs.existsSync(caPath)) throw new Error(`DATABASE_SSL_CA points at a file that doesn't exist (${caPath}).`);
  return { rejectUnauthorized: true, ca: fs.readFileSync(caPath, "utf8") };
}

async function openPg(url: string): Promise<Db> {
  const { default: pg } = await import("pg");
  // BIGINT → JS number. Game balances stay far below 2^53.
  pg.types.setTypeParser(20, (v) => Number(v));
  // TLS is configured explicitly (above), so drop libpq-style ssl query parameters that would override it.
  const u = new URL(url);
  for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey"]) u.searchParams.delete(k);
  const pool = new pg.Pool({ connectionString: u.toString(), ssl: pgSsl(url), max: 10, connectionTimeoutMillis: 15_000 });
  const wrap = (c: { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> }): Queryable => ({
    async query<T>(sql: string, params?: unknown[]) {
      return (await c.query(sql, params)).rows as T[];
    },
  });
  return {
    kind: "pg",
    query: wrap(pool).query,
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const result = await fn(wrap(client));
        await client.query("COMMIT");
        return result;
      } catch (err) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}
