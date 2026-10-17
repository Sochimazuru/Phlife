// Mark accounts created by our own test harnesses (usernames starting with stg_ or e2e_) as test accounts
// (users.is_test). Nothing else about an account changes: passwords, balances, ledger, inventory and saved
// progress are left as they are, and that is checked with fingerprints taken before and after. Protected
// accounts (the demo account, admins) are never touched.
import type { Db, Queryable } from "./adapter";

/** Username prefixes used by the staging browser checks (stg_) and the end-to-end suite (e2e_). */
export const TEST_PREFIXES = ["stg_", "e2e_"] as const;

const MATCH = `(${TEST_PREFIXES.map((p) => `lower(u.username) LIKE '${p.replace("_", "\\_")}%' ESCAPE '\\'`).join(" OR ")})`;
const ELIGIBLE = `${MATCH} AND NOT u.protected AND u.role <> 'admin'`;

/** A digest of everything we promise not to change, for a set of users (never printed in full). */
async function fingerprint(q: Queryable, where: string): Promise<{ accounts: number; digest: string }> {
  const [r] = await q.query<{ n: number; digest: string | null }>(
    `SELECT count(*)::int AS n, md5(coalesce(string_agg(
        u.id::text || '|' || u.username || '|' || coalesce(u.email, '') || '|' || md5(u.password_hash) || '|' || u.role || '|' ||
        coalesce(c.cash::text, '-') || '|' || coalesce(md5(c.stats::text), '-') || '|' || coalesce(c.home, '-') || '|' ||
        (SELECT count(*) FROM ledger l WHERE l.user_id = u.id)::text || '|' ||
        (SELECT coalesce(sum(delta), 0) FROM ledger l WHERE l.user_id = u.id)::text || '|' ||
        (SELECT count(*) FROM inventory i WHERE i.user_id = u.id)::text,
        ',' ORDER BY u.id), '')) AS digest
     FROM users u LEFT JOIN characters c ON c.user_id = u.id WHERE ${where}`,
    [],
  );
  return { accounts: Number(r?.n ?? 0), digest: String(r?.digest ?? "") };
}

async function flagCounts(q: Queryable) {
  const [r] = await q.query<{ matching: number; tagged: number; others_tagged: number; others: number; protected_matching: number }>(
    `SELECT count(*) FILTER (WHERE ${ELIGIBLE})::int AS matching,
            count(*) FILTER (WHERE ${ELIGIBLE} AND u.is_test)::int AS tagged,
            count(*) FILTER (WHERE NOT (${ELIGIBLE}) AND u.is_test)::int AS others_tagged,
            count(*) FILTER (WHERE NOT (${ELIGIBLE}))::int AS others,
            count(*) FILTER (WHERE ${MATCH} AND (u.protected OR u.role = 'admin'))::int AS protected_matching
       FROM users u`,
    [],
  );
  return { matching: Number(r!.matching), tagged: Number(r!.tagged), othersTagged: Number(r!.others_tagged), others: Number(r!.others), protectedMatching: Number(r!.protected_matching) };
}

export interface TagReport {
  before: Awaited<ReturnType<typeof flagCounts>>;
  after: Awaited<ReturnType<typeof flagCounts>>;
  /** Accounts whose flag was (or would be) set. */
  changed: number;
  applied: boolean;
  /** Everything except the flag is identical for the matching accounts, and the other accounts are untouched. */
  matchingDataUnchanged: boolean;
  othersUnchanged: boolean;
  othersTaggedUnchanged: boolean;
}

export async function tagTestAccounts(db: Db, apply: boolean): Promise<TagReport> {
  return db.tx(async (q) => {
    const before = await flagCounts(q);
    const fpMatchBefore = await fingerprint(q, ELIGIBLE);
    const fpOthersBefore = await fingerprint(q, `NOT (${ELIGIBLE})`);
    const flagsOthersBefore = await q.query<{ id: string; is_test: boolean }>(`SELECT id, is_test FROM users u WHERE NOT (${ELIGIBLE}) ORDER BY id`, []);
    let changed = before.matching - before.tagged;
    if (apply) {
      const rows = await q.query<{ id: string }>(`UPDATE users u SET is_test = true WHERE ${ELIGIBLE} AND NOT u.is_test RETURNING u.id`, []);
      changed = rows.length;
    }
    const after = await flagCounts(q);
    const fpMatchAfter = await fingerprint(q, ELIGIBLE);
    const fpOthersAfter = await fingerprint(q, `NOT (${ELIGIBLE})`);
    const flagsOthersAfter = await q.query<{ id: string; is_test: boolean }>(`SELECT id, is_test FROM users u WHERE NOT (${ELIGIBLE}) ORDER BY id`, []);
    const report: TagReport = {
      before,
      after,
      changed,
      applied: apply,
      matchingDataUnchanged: fpMatchBefore.digest === fpMatchAfter.digest,
      othersUnchanged: fpOthersBefore.digest === fpOthersAfter.digest,
      othersTaggedUnchanged: JSON.stringify(flagsOthersBefore) === JSON.stringify(flagsOthersAfter),
    };
    // Anything unexpected undoes the whole update (the transaction rolls back).
    if (!report.matchingDataUnchanged || !report.othersUnchanged || !report.othersTaggedUnchanged) throw new Error("Safety check failed: account data other than the test flag would change. Nothing was applied.");
    if (apply && after.tagged !== after.matching) throw new Error("Not every matching account ended up tagged. Nothing was applied.");
    return report;
  });
}
