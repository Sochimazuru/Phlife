import fs from "node:fs";
import path from "node:path";
import { REPO_ROOT, loadConfig } from "../config";
import { openDb } from "./adapter";
import { migrate } from "./migrate";
import { seed } from "./seed";

const cmd = process.argv[2];
const config = loadConfig();

if (cmd === "reset") {
  if (!config.databaseUrl.startsWith("pglite://") || config.databaseUrl === "pglite://memory") {
    console.error("[db] reset only deletes a local PGlite data directory. For PostgreSQL, drop the database manually.");
    process.exit(1);
  }
  const dir = path.resolve(REPO_ROOT, config.databaseUrl.slice("pglite://".length));
  if (!dir.startsWith(path.join(REPO_ROOT, "data"))) {
    console.error(`[db] refusing to delete ${dir}: not under ${path.join(REPO_ROOT, "data")}`);
    process.exit(1);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`[db] deleted ${dir}`);
}

// Demo accounts belong in local databases only: never seed a staging or production PostgreSQL.
if (cmd === "seed" && (!config.databaseUrl.startsWith("pglite://") || config.appEnv === "production" || config.appEnv === "staging")) {
  console.error("[db] seed only runs against a local PGlite database. Refusing: staging and production get no demo accounts.");
  process.exit(1);
}

const db = await openDb(config.databaseUrl);
try {
  const applied = await migrate(db);
  console.log(applied.length ? `[db] applied migrations: ${applied.join(", ")}` : "[db] schema up to date");
  if (cmd === "seed" || cmd === "reset") await seed(db);
} finally {
  await db.close();
}
