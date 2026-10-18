// Write the Supabase staging connection string into .env.staging.local without it ever appearing on screen,
// in shell history, in chat or in Git.
//
//   npm run db:staging:set-url        (run it in your own terminal; it asks three questions)
//   npm run db:production:set-url     the same for .env.production.local (refuses the staging project)
//
// 1. The Shared Pooler connection string exactly as Supabase shows it, still containing [YOUR-PASSWORD]
//    (that template is not secret).
// 2. Your database password — typed or pasted, never shown. It is percent-encoded exactly once with
//    encodeURIComponent and placed only in the password position; username, host and the rest are untouched.
// 3. The project ID of phlife-staging (Supabase → Project Settings → General), to confirm the target.
//
// The file is written atomically with mode 600 and must already be git-ignored. Nothing is printed except
// non-secret facts (host, project ID, password length).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { REPO_ROOT } from "../config";

// PHLIFE_STAGING_FILE exists only so the prompt can be tested against a scratch file.
const WHICH = process.argv.includes("--production") ? "production" : "staging";
const LOCAL = `.env.${WHICH}.local`;
const FILE = process.env.PHLIFE_STAGING_FILE ?? path.join(REPO_ROOT, LOCAL);

function ask(q: string): Promise<string> {
  process.stdout.write(q);
  return new Promise((resolve) => {
    let buf = "";
    const onData = (d: Buffer) => {
      const s = d.toString("utf8");
      for (const ch of s) {
        if (ch === "\n" || ch === "\r") {
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(buf);
        }
        buf += ch;
      }
      process.stdout.write(s.replace(/[\r\n]/g, ""));
    };
    process.stdin.on("data", onData);
  });
}

/** Read a line with no echo at all (raw mode). Backspace works; Ctrl+C aborts. */
function askHidden(q: string): Promise<string> {
  process.stdout.write(q);
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error("Run this in an interactive terminal so the password can be hidden."));
    process.stdin.setRawMode(true);
    let buf = "";
    const onData = (d: Buffer) => {
      for (const ch of d.toString("utf8")) {
        if (ch === "\u0003") {
          process.stdin.setRawMode(false);
          process.stdout.write("\n");
          return reject(new Error("Cancelled."));
        }
        if (ch === "\r" || ch === "\n") {
          process.stdin.setRawMode(false);
          process.stdin.off("data", onData);
          process.stdout.write("\n");
          return resolve(buf);
        }
        if (ch === "\u007f" || ch === "\b") buf = buf.slice(0, -1);
        else buf += ch;
      }
    };
    process.stdin.on("data", onData);
  });
}

export function buildUrl(template: string, password: string): string {
  const t = template.trim().replace(/^DATABASE_URL=/, "").replace(/^["']|["']$/g, "");
  if (!/^postgres(ql)?:\/\//.test(t)) throw new Error("That doesn't look like a postgresql:// connection string.");
  const marker = t.match(/\[YOUR-PASSWORD\]|\[YOUR_PASSWORD\]|<password>/i);
  if (!marker) throw new Error("Paste the template that still contains [YOUR-PASSWORD] (the password itself is asked for next).");
  if (!password) throw new Error("The password is empty.");
  // Exactly one encoding of exactly the password.
  const url = t.replace(marker[0], encodeURIComponent(password));
  const u = new URL(url); // throws if anything is still malformed
  if (decodeURIComponent(u.password) !== password) throw new Error("Encoding check failed; nothing was written.");
  return url;
}

async function main() {
  try {
    if (!process.env.PHLIFE_STAGING_FILE) execFileSync("git", ["check-ignore", "-q", LOCAL], { cwd: REPO_ROOT });
  } catch {
    throw new Error(`${LOCAL} is not ignored by Git. Refusing to write a secret there.`);
  }
  // Production refuses the staging project, so it needs the staging ref (read from the staging file).
  const stagingFile = path.join(REPO_ROOT, ".env.staging.local");
  const stagingRef = WHICH === "production" && fs.existsSync(stagingFile) ? (/^STAGING_SUPABASE_PROJECT_REF=(\S+)/m.exec(fs.readFileSync(stagingFile, "utf8"))?.[1] ?? "") : "";
  if (WHICH === "production" && !stagingRef) throw new Error("Production needs the staging project ref to refuse it: set up .env.staging.local first.");
  process.stdin.resume();
  const template = await ask("1/3 Supabase connection string, with [YOUR-PASSWORD] still in it:\n> ");
  const password = await askHidden("2/3 Database password (hidden, press Enter when done): ");
  const ref = (await ask(`3/3 Project ID of phlife-${WHICH} (Supabase → Project Settings → General): `)).trim();
  process.stdin.pause();
  const url = buildUrl(template, password);
  const u = new URL(url);
  const urlRef = /^postgres\.([a-z0-9]+)$/.exec(decodeURIComponent(u.username))?.[1] ?? /^db\.([a-z0-9]+)\.supabase\.co$/.exec(u.hostname)?.[1] ?? "";
  if (!/\.pooler\.supabase\.com$|\.supabase\.co$/.test(u.hostname)) throw new Error(`Host ${u.hostname} isn't Supabase. Nothing was written.`);
  if (!ref || urlRef !== ref) throw new Error(`The connection string is for project ${urlRef || "(unknown)"}, but you entered ${ref || "(nothing)"}. Nothing was written.`);
  if (WHICH === "production" && ref === stagingRef) throw new Error("That is the staging project. Production must be a separate Supabase project. Nothing was written.");
  const lines =
    WHICH === "staging"
      ? [
          "# Supabase STAGING database (phlife-staging) — local only, ignored by Git. Written by db:staging:set-url.",
          "# Used only by npm run db:staging:check | db:staging:migrate | db:staging:verify. Never by dev/start.",
          "PHLIFE_DB_TARGET=staging",
          `STAGING_SUPABASE_PROJECT_REF=${ref}`,
          `DATABASE_URL=${url}`,
        ]
      : [
          "# Supabase PRODUCTION database (phlife-production) — local only, ignored by Git. Written by db:production:set-url.",
          "# Used only by npm run db:production:check | db:production:migrate | db:production:verify. Never by dev/start.",
          "PHLIFE_DB_TARGET=production",
          `PRODUCTION_SUPABASE_PROJECT_REF=${ref}`,
          `STAGING_SUPABASE_PROJECT_REF=${stagingRef}`,
          `DATABASE_URL=${url}`,
        ];
  // Keep optional settings that were already there (CA path, production ref); default the CA path.
  if (fs.existsSync(FILE)) {
    for (const ln of fs.readFileSync(FILE, "utf8").split(/\r?\n/)) if (/^(DATABASE_SSL_CA|DATABASE_SSL)=/.test(ln) || (WHICH === "staging" && /^PRODUCTION_SUPABASE_PROJECT_REF=/.test(ln))) lines.push(ln);
  }
  const defaultCa = path.join(process.env.HOME ?? "", ".config/phlife/certs/supabase-root.crt");
  if (!lines.some((l) => l.startsWith("DATABASE_SSL_CA=")) && fs.existsSync(defaultCa)) lines.push(`DATABASE_SSL_CA=${defaultCa}`);
  const tmp = `${FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, lines.join("\n") + "\n", { mode: 0o600 });
  fs.renameSync(tmp, FILE);
  fs.chmodSync(FILE, 0o600);
  console.log(`Saved. Host ${u.hostname}:${u.port || 5432}, project ${ref}, password ${password.length} characters (encoded once). Nothing else was printed.`);
  console.log(`Next: npm run db:${WHICH}:check`);
}

const isMain = process.argv[1]?.endsWith("staging-url.ts");
if (isMain)
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  });
