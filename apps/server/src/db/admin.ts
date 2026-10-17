// Local admin bootstrap. Grants or revokes the admin role on an EXISTING account (the person signs in with
// their own password; this script never sees or sets passwords) and records the change in admin_audit.
//
//   PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- grant <username>
//   PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- revoke <username>
//   npm run admin -- list
//   npm run admin -- test-accounts                       (dry run: lists cleanup candidates + a fingerprint)
//   PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- tag-test <username>
//   PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- anonymise-test-accounts <fingerprint>
//
// Safety: changing roles needs PHLIFE_ADMIN_BOOTSTRAP=yes in the environment (an explicit, local decision);
// the public demo account can never be made an admin. Stop the server first when using PGlite (the data
// directory is locked while it runs).
import { loadConfig } from "../config";
import { openDb, type Db } from "./adapter";
import { migrate } from "./migrate";
import { anonymiseTestAccounts, findTestAccounts } from "./cleanup";

export const DEMO_USERNAME = "demo";

/** Allow (or stop) an admin reading security-sensitive public reports. */
export async function setSecurityAccess(db: Db, username: string, on: boolean): Promise<{ username: string; on: boolean }> {
  const rows = await db.query<{ id: string; username: string }>("UPDATE users SET security_access = $2 WHERE lower(username) = lower($1) AND (role = 'admin' OR $2 = false) RETURNING id, username", [username, on]);
  if (rows.length !== 1) throw new Error(`No admin called "${username}".`);
  await db.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES ($1, $2, $3)", [rows[0]!.id, on ? "security:grant" : "security:revoke", JSON.stringify({ by: "local-cli" })]);
  return { username: rows[0]!.username, on };
}

export async function setRole(db: Db, username: string, role: "admin" | "player"): Promise<{ username: string; role: string }> {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) throw new Error("Give a valid username.");
  if (role === "admin" && username.toLowerCase() === DEMO_USERNAME) throw new Error("The public demo account can't be an admin.");
  return db.tx(async (q) => {
    const rows = await q.query<{ id: string; username: string; role: string }>("SELECT id, username, role FROM users WHERE lower(username) = lower($1) FOR UPDATE", [username]);
    if (rows.length !== 1) throw new Error(`No account called "${username}". Register it in the game first.`);
    const u = rows[0]!;
    await q.query("UPDATE users SET role = $2 WHERE id = $1", [u.id, role]);
    await q.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES ($1, $2, $3)", [u.id, role === "admin" ? "role:grant" : "role:revoke", JSON.stringify({ by: "local-cli", username: u.username })]);
    if (role === "player") {
      await q.query("UPDATE users SET security_access = false WHERE id = $1", [u.id]);
      await q.query("DELETE FROM sessions WHERE user_id = $1", [u.id]); // revoke takes effect now
    }
    return { username: u.username, role };
  });
}

const isMain = process.argv[1]?.endsWith("admin.ts") || process.argv[1]?.endsWith("admin.js");
if (isMain) {
  const [cmd, username] = process.argv.slice(2);
  const config = loadConfig();
  const db = await openDb(config.databaseUrl);
  try {
    await migrate(db);
    if (cmd === "list") {
      const rows = await db.query<{ username: string }>("SELECT username FROM users WHERE role = 'admin' ORDER BY username");
      console.log(rows.length ? `[admin] admins: ${rows.map((r) => r.username).join(", ")}` : "[admin] no admins yet");
    } else if (cmd === "grant" || cmd === "revoke") {
      if (process.env.PHLIFE_ADMIN_BOOTSTRAP !== "yes") {
        console.error("[admin] refusing: set PHLIFE_ADMIN_BOOTSTRAP=yes to change roles (a deliberate, local step).");
        process.exitCode = 1;
      } else {
        const out = await setRole(db, username ?? "", cmd === "grant" ? "admin" : "player");
        console.log(`[admin] ${out.username} is now ${out.role === "admin" ? "an admin" : "a player"}`);
      }
    } else if (cmd === "security-access" || cmd === "security-revoke") {
      if (process.env.PHLIFE_ADMIN_BOOTSTRAP !== "yes") {
        console.error("[admin] refusing: set PHLIFE_ADMIN_BOOTSTRAP=yes to change access (a deliberate, local step).");
        process.exitCode = 1;
      } else {
        const out = await setSecurityAccess(db, username ?? "", cmd === "security-access");
        console.log(`[admin] ${out.username} ${out.on ? "can now" : "can no longer"} read security reports`);
      }
    } else if (cmd === "test-accounts") {
      const r = await findTestAccounts(db);
      console.log(`[admin] DRY RUN — nothing has been changed. ${r.candidates.length} candidate test account(s):`);
      for (const c of r.candidates) console.log(`  ${c.id}  ${c.username.padEnd(22)} public name: ${c.publicName ?? "(none)"}  created ${c.createdAt.slice(0, 10)}  cash ${c.cash}  ledger rows ${c.ledgerEntries}  — ${c.reason}`);
      if (r.protectedSkipped.length) console.log(`[admin] protected and never touched: ${r.protectedSkipped.join(", ")}`);
      console.log(`[admin] fingerprint: ${r.fingerprint}`);
      console.log("[admin] To anonymise exactly this list (soft delete; ledger history is kept), after review run:");
      console.log(`        PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- anonymise-test-accounts ${r.fingerprint}`);
    } else if (cmd === "tag-test" || cmd === "anonymise-test-accounts") {
      if (process.env.PHLIFE_ADMIN_BOOTSTRAP !== "yes") {
        console.error("[admin] refusing: set PHLIFE_ADMIN_BOOTSTRAP=yes for account changes (a deliberate, local step).");
        process.exitCode = 1;
      } else if (cmd === "tag-test") {
        const rows = await db.query<{ username: string }>("UPDATE users SET is_test = true WHERE lower(username) = lower($1) AND NOT protected AND role <> 'admin' RETURNING username", [username ?? ""]);
        console.log(rows.length ? `[admin] ${rows[0]!.username} is tagged as a test account` : "[admin] no unprotected account with that username");
      } else {
        const out = await anonymiseTestAccounts(db, username ?? "");
        console.log(`[admin] anonymised ${out.anonymised} account(s) (fingerprint ${out.fingerprint}). Ledger history kept.`);
      }
    } else {
      console.error("Usage: npm run admin -- list | grant <username> | revoke <username> | security-access <username> | security-revoke <username> | test-accounts | tag-test <username> | anonymise-test-accounts <fingerprint>");
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`[admin] ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
