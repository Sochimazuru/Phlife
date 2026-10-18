// Create the owner's administrator PLAYER account: a normal player (username + password, no email by design)
// who also holds the admin role. Operator-only: it needs PHLIFE_ADMIN_BOOTSTRAP=yes, and --staging targets the
// staging database through .env.staging.local (never printed). Public sign-up is unchanged (it still requires
// an email); this path exists only on the server, for this purpose.
//
//   PHLIFE_ADMIN_BOOTSTRAP=yes npx tsx src/db/admin-player.ts <username> [--staging]
//
// A strong random password and two one-time recovery codes are generated with crypto randomness and printed
// ONCE to this terminal; only their scrypt hashes are stored. Nothing is written to files or logs. The character
// is then made through the real sign-in and creator flow, like any player. The admin role is granted with the
// existing audited setRole (server-side role column; nothing client-side).
import { randomBytes } from "node:crypto";
import { hashPassword } from "../auth/passwords";
import { loadConfig } from "../config";
import { passwordProblem } from "../services/account";
import { issueRecoveryCodes } from "../services/recovery";
import { openDb, type Db } from "./adapter";
import { setRole } from "./admin";
import { migrate } from "./migrate";
import { loadStagingEnv, stagingTarget } from "./staging";

export async function createAdminPlayer(db: Db, username: string): Promise<{ username: string; password: string; codes: string[]; userId: string }> {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new Error("Usernames are 3–20 letters, numbers or underscores.");
  const [taken] = await db.query("SELECT 1 FROM users WHERE lower(username) = lower($1) UNION ALL SELECT 1 FROM characters WHERE lower(name) = lower($1)", [username]);
  if (taken) throw new Error(`"${username}" is already taken.`);
  let password = "";
  do password = randomBytes(18).toString("base64url"); // 24 characters, ~144 bits
  while (passwordProblem(password, username));
  const hash = await hashPassword(password);
  const { userId, codes } = await db.tx(async (q) => {
    const [row] = await q.query<{ id: string }>("INSERT INTO users (username, password_hash, email) VALUES ($1, $2, NULL) RETURNING id", [username, hash]);
    return { userId: row!.id, codes: await issueRecoveryCodes(q, row!.id, 2) };
  });
  await setRole(db, username, "admin");
  return { username, password, codes, userId };
}

const isMain = process.argv[1]?.endsWith("admin-player.ts") || process.argv[1]?.endsWith("admin-player.js");
if (isMain) {
  const args = process.argv.slice(2);
  const username = args.find((a) => !a.startsWith("--")) ?? "";
  const staging = args.includes("--staging");
  if (process.env.PHLIFE_ADMIN_BOOTSTRAP !== "yes") {
    console.error("[admin-player] refusing: set PHLIFE_ADMIN_BOOTSTRAP=yes (a deliberate operator step).");
    process.exit(1);
  }
  let url: string;
  if (staging) {
    const env = loadStagingEnv();
    const t = stagingTarget(env);
    console.log(`[admin-player] target: staging · project ${t.ref} · host ${t.host}`);
    url = (env.DATABASE_URL ?? env.STAGING_DATABASE_URL)!;
  } else url = loadConfig().databaseUrl;
  const db = await openDb(url);
  try {
    await migrate(db);
    const out = await createAdminPlayer(db, username);
    console.log(`[admin-player] created ${out.username} (admin, no email). Shown once — save these somewhere safe now:`);
    console.log(`  username: ${out.username}`);
    console.log(`  password: ${out.password}`);
    console.log(`  recovery codes (each works once): ${out.codes.join("   ")}`);
  } finally {
    await db.close();
  }
}
