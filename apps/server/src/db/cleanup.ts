// Test-account cleanup: identify, report, and (only after a second explicit confirmation) anonymise.
//
// Identification is deliberately conservative: an account is a candidate only if it was explicitly tagged
// (`users.is_test`) or its username matches a pattern our own test harnesses use. Being new or inactive is
// never a reason. Protected accounts (demo, admins, anything with `protected = true`) are never candidates.
//
// "Removal" is soft: the row stays so ledger history (accounting), transfers and the admin audit trail remain
// intact. Credentials, email and sessions are wiped; username and public name become "deleted_<id>"; the
// character's balance is NOT moved or destroyed silently — it stays in the ledger-consistent state.
import { createHash } from "node:crypto";
import type { Db } from "./adapter";

/** Username patterns created by PHLife's own automated checks (see apps/web/e2e and scripts used in QA). */
export const TEST_PATTERNS: readonly { re: RegExp; source: string }[] = [
  { re: /^e2e_[a-z]+$/, source: "browser end-to-end suite (apps/web/e2e/smoke.e2e.mjs)" },
  { re: /^t_audit[a-z0-9]+$/, source: "UI audit screenshot script (pre-launch pass)" },
];

export interface Candidate {
  id: string;
  username: string;
  publicName: string | null;
  createdAt: string;
  reason: string;
  cash: number;
  ledgerEntries: number;
}

export async function findTestAccounts(db: Db): Promise<{ candidates: Candidate[]; protectedSkipped: string[]; fingerprint: string }> {
  const rows = await db.query<{ id: string; username: string; is_test: boolean; protected: boolean; role: string; created_at: unknown; name: string | null; cash: unknown; entries: number }>(
    `SELECT u.id, u.username, u.is_test, u.protected, u.role, u.created_at, c.name, c.cash,
            (SELECT count(*)::int FROM ledger l WHERE l.user_id = u.id) AS entries
       FROM users u LEFT JOIN characters c ON c.user_id = u.id
      WHERE u.deleted_at IS NULL ORDER BY u.created_at`,
  );
  const candidates: Candidate[] = [];
  const protectedSkipped: string[] = [];
  for (const r of rows) {
    const pattern = TEST_PATTERNS.find((p) => p.re.test(r.username));
    if (!r.is_test && !pattern) continue;
    if (r.protected || r.role === "admin" || r.username.toLowerCase() === "demo") {
      protectedSkipped.push(r.username);
      continue;
    }
    candidates.push({
      id: r.id,
      username: r.username,
      publicName: r.name,
      createdAt: new Date(String(r.created_at)).toISOString(),
      reason: r.is_test ? "tagged as a test account" : `matches ${pattern!.re} (${pattern!.source})`,
      cash: Number(r.cash ?? 0),
      ledgerEntries: r.entries,
    });
  }
  // The fingerprint binds a confirmation to this exact list: if the list changes, the old one is refused.
  const fingerprint = createHash("sha256").update(candidates.map((c) => c.id).sort().join(",")).digest("hex").slice(0, 16);
  return { candidates, protectedSkipped, fingerprint };
}

/** Anonymise exactly the accounts in a confirmed report. Refuses if the current list differs. */
export async function anonymiseTestAccounts(db: Db, confirmFingerprint: string, by = "local-cli") {
  const { candidates, fingerprint } = await findTestAccounts(db);
  if (confirmFingerprint !== fingerprint) throw new Error("The candidate list has changed since that report. Run the dry run again and confirm the new fingerprint.");
  let done = 0;
  for (const c of candidates) {
    await db.tx(async (q) => {
      const short = c.id.replace(/-/g, "").slice(0, 10);
      const [u] = await q.query<{ protected: boolean; role: string }>("SELECT protected, role FROM users WHERE id = $1 FOR UPDATE", [c.id]);
      if (!u || u.protected || u.role === "admin") return; // re-checked under the lock
      await q.query("DELETE FROM sessions WHERE user_id = $1", [c.id]);
      await q.query("DELETE FROM password_resets WHERE user_id = $1", [c.id]);
      await q.query("UPDATE users SET username = $2, email = NULL, password_hash = 'disabled', deleted_at = now() WHERE id = $1", [c.id, `deleted_${short}`]);
      await q.query("UPDATE characters SET name = $2 WHERE user_id = $1", [c.id, `deleted_${short}`]);
      await q.query("INSERT INTO admin_audit (admin_user_id, action, detail) VALUES (NULL, 'account:anonymise', $1)", [JSON.stringify({ by, user: c.id, reason: c.reason })]);
      done++;
    });
  }
  return { anonymised: done, fingerprint };
}
