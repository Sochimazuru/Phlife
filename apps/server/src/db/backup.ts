// Encrypted logical backups of the staging or production database, and a restore check.
//
//   npm run db:backup -- --production            copy production into a fresh PGlite database, verify it,
//                                                then pack and encrypt it to ~/phlife-backups/<name>.tar.gz.enc
//   npm run db:backup -- --verify <file.enc>     decrypt into a scratch directory and restore it into a fresh
//                                                database, checking counts, balances and the ledger again
//
// The copy is the same verified one as db:transfer (all tables, one transaction, then row counts, total
// balances, ledger sum and ledger/balance reconciliation must match). Sessions and reset links aren't copied:
// they're bearer credentials, and players simply sign in again after a restore. The encryption key is
// ~/.config/phlife/backup.key (32 random bytes, created on first use, mode 600) or BACKUP_KEY (base64): keep a
// copy somewhere safe, without it the backups can't be read. Nothing here prints a secret or a row.
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { REPO_ROOT } from "../config";
import { openDb } from "./adapter";
import { dbTarget, loadStagingEnv, targetFile, type DbTarget } from "./staging";
import { transfer } from "./transfer";

const MAGIC = Buffer.from("PHLBK1");

export function backupKey(): Buffer {
  if (process.env.BACKUP_KEY) {
    const k = Buffer.from(process.env.BACKUP_KEY, "base64");
    if (k.length !== 32) throw new Error("BACKUP_KEY must be 32 bytes, base64-encoded.");
    return k;
  }
  const file = path.join(os.homedir(), ".config/phlife/backup.key");
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file, randomBytes(32).toString("base64") + "\n", { mode: 0o600 });
    console.log(`[backup] created a new encryption key at ${file.replace(os.homedir(), "~")}: keep a copy somewhere safe.`);
  }
  return backupKeyFrom(fs.readFileSync(file, "utf8").trim());
}
const backupKeyFrom = (b64: string) => {
  const k = Buffer.from(b64, "base64");
  if (k.length !== 32) throw new Error("The backup key file must hold 32 bytes, base64-encoded.");
  return k;
};

/** AES-256-GCM: MAGIC | iv(12) | tag(16) | ciphertext. */
export function encrypt(data: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([MAGIC, iv, c.getAuthTag(), body]);
}
export function decrypt(blob: Buffer, key: Buffer): Buffer {
  if (!blob.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("Not a PHLife backup file.");
  const iv = blob.subarray(6, 18);
  const tag = blob.subarray(18, 34);
  const d = createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(blob.subarray(34)), d.final()]);
}

async function backup(which: DbTarget) {
  const env = loadStagingEnv(path.join(REPO_ROOT, targetFile(which)), which);
  dbTarget(env, which);
  const key = backupKey();
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const name = `phlife-${which}-${stamp}`;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "phlife-backup-"));
  const dir = path.join(work, name);
  const source = await openDb(env.DATABASE_URL!);
  const target = await openDb(`pglite://${dir}`);
  try {
    await transfer(source, target, { apply: true, allowPgliteTarget: true, log: (s) => console.log(s.replace("[transfer]", "[backup]")) });
  } finally {
    await source.close();
    await target.close();
  }
  const tarFile = path.join(work, `${name}.tar.gz`);
  execFileSync("tar", ["-czf", tarFile, "-C", work, name]);
  const outDir = path.join(os.homedir(), "phlife-backups");
  fs.mkdirSync(outDir, { recursive: true, mode: 0o700 });
  const out = path.join(outDir, `${name}.tar.gz.enc`);
  fs.writeFileSync(out, encrypt(fs.readFileSync(tarFile), key), { mode: 0o600 });
  fs.rmSync(work, { recursive: true, force: true });
  console.log(`[backup] wrote ${out.replace(os.homedir(), "~")} (${Math.round(fs.statSync(out).size / 1024)} KB, encrypted)`);
  return out;
}

/** Decrypt, unpack and restore into a fresh scratch database, verifying it the same way. */
async function verify(file: string) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "phlife-restore-"));
  try {
    const tarFile = path.join(work, "b.tar.gz");
    fs.writeFileSync(tarFile, decrypt(fs.readFileSync(file), backupKey()), { mode: 0o600 });
    execFileSync("tar", ["-xzf", tarFile, "-C", work]);
    const dir = fs.readdirSync(work).find((d) => d.startsWith("phlife-"))!;
    const source = await openDb(`pglite://${path.join(work, dir)}`);
    const target = await openDb(`pglite://${path.join(work, "restored")}`);
    try {
      await transfer(source, target, { apply: true, allowPgliteTarget: true, log: (s) => console.log(s.replace("[transfer]", "[restore-check]")) });
    } finally {
      await source.close();
      await target.close();
    }
    console.log("[restore-check] the backup decrypts, unpacks and restores into a fresh database with matching counts, balances and ledger.");
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--verify");
  const run = i > 0 ? verify(process.argv[i + 1]!) : backup(process.argv.includes("--production") ? "production" : "staging");
  run.catch((err) => {
    console.error(`[backup] ${err instanceof Error ? err.message.replace(/postgres(ql)?:\/\/\S+/g, "postgres://<redacted>") : String(err)}`);
    process.exitCode = 1;
  });
}
