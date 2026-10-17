// Set or rotate the local `demo` account's password without touching any other data.
//
//   npm run db:demo-password              prompt for a new password (hidden input)
//   npm run db:demo-password -- --generate generate a random password and save it to a private file
//
// Stop the PHLife server first when using PGlite: the database lock refuses to open a directory that a
// running server holds. The password is never logged; --generate writes it only to a file readable by you.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { hashPassword, verifyPassword } from "../auth/passwords";
import { loadConfig } from "../config";
import { openDb, type Db } from "./adapter";

const USERNAME = "demo";
export const CREDENTIALS_FILE = path.join(os.homedir(), ".config", "phlife", "demo-password");

/** Replace the demo user's password hash. Throws unless exactly one row matches. */
export async function setDemoPassword(db: Db, password: string): Promise<void> {
  if (password.length < 8 || password.length > 128) throw new Error("Password must be 8–128 characters.");
  const hash = await hashPassword(password);
  await db.tx(async (q) => {
    const rows = await q.query<{ id: string }>("SELECT id FROM users WHERE lower(username) = lower($1) FOR UPDATE", [USERNAME]);
    if (rows.length === 0) throw new Error(`No "${USERNAME}" user found. Run npm run db:seed to create it.`);
    if (rows.length > 1) throw new Error(`Expected one "${USERNAME}" user, found ${rows.length}; nothing changed.`);
    const updated = await q.query("UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING id", [hash, rows[0]!.id]);
    if (updated.length !== 1) throw new Error("Update did not affect exactly one row; rolled back.");
    // Old demo sessions stop working once the password changes.
    await q.query("DELETE FROM sessions WHERE user_id = $1", [rows[0]!.id]);
  });
  const [check] = await db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE lower(username) = lower($1)", [USERNAME]);
  if (!check || !(await verifyPassword(password, check.password_hash))) throw new Error("Verification after update failed.");
}

function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error("No terminal for a hidden prompt. Use --generate instead."));
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    let value = "";
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          stdout.write("\n");
          return resolve(value);
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          stdout.write("\n");
          return reject(new Error("Cancelled."));
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else if (ch >= " ") value += ch;
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const generate = process.argv.includes("--generate");
  let password: string;
  if (generate) {
    password = randomBytes(12).toString("base64url");
  } else {
    password = await promptHidden("New demo password (8+ characters, hidden): ");
    if ((await promptHidden("Repeat it: ")) !== password) throw new Error("The passwords did not match; nothing changed.");
  }

  const config = loadConfig();
  const db = await openDb(config.databaseUrl);
  try {
    await setDemoPassword(db, password);
  } finally {
    await db.close();
  }

  if (generate) {
    fs.mkdirSync(path.dirname(CREDENTIALS_FILE), { recursive: true, mode: 0o700 });
    fs.writeFileSync(CREDENTIALS_FILE, `username: ${USERNAME}\npassword: ${password}\n`, { mode: 0o600 });
    fs.chmodSync(CREDENTIALS_FILE, 0o600);
    console.log(`[demo] password for "${USERNAME}" rotated. It is saved only in ${CREDENTIALS_FILE} (readable by you only).`);
  } else {
    console.log(`[demo] password for "${USERNAME}" updated.`);
  }
  console.log("[demo] existing demo sessions were signed out. Game progress is unchanged.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err: Error) => {
    console.error(`[demo] ${err.message}`);
    process.exit(1);
  });
}
