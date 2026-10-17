# Admin analytics

A read-only dashboard at **`/admin`** for the people who run PHLife, never for players. Added on 16 Oct 2026
in migration `apps/server/migrations/005_admin_analytics.sql`. That migration is additive only: no existing
row changes apart from two new columns that get defaults.

## Access control

- `users.role` is `'player'` (the default for every account, existing ones included) or `'admin'`.
- Every `/api/admin/*` route goes through `requireAdmin` on the server. Anonymous requests get **401** and players get **403**. The role is read from the database with the session on every request, so a revoke takes effect immediately, and revoking also deletes that account's sessions.
- The `/admin` page only renders data it gets from those routes. To a player it shows "Admins only". The page is `noindex`.
- Every admin read is recorded in `admin_audit` (`view:overview`, `view:economy`, …) with the admin's user id and the date range. The audit log is shown in the dashboard.
- There are no destructive admin controls. The dashboard cannot change balances, accounts or orders.

## Bootstrap (local, explicit)

There is no hard-coded admin, password or secret. Roles are granted to an **existing** account, which then signs in with its own password. The CLI never sees or sets passwords.

```bash
# Stop the server first when using PGlite (its data directory is locked while the server runs).
npm run admin -- list
PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- grant <username>
PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- revoke <username>
```

- Changing a role needs `PHLIFE_ADMIN_BOOTSTRAP=yes` set in the environment for that one command.
- The public `demo` account can never become an admin (this is enforced in `setRole` and covered by a test).
- Each grant and revoke writes an `admin_audit` row (`role:grant` / `role:revoke`, by `local-cli`).

## Events (schema version 1)

`analytics_events` has a unique `event_id` (for idempotency), `schema_version`, `name`, `category`, `source`, `user_id`, `session_id`, `props` (jsonb) and `created_at`.

**Server-observed** (authoritative, written by the server itself): `session.login`, `session.register`, `ws.connect`, `ws.disconnect`, `venue.enter`, `venue.exit`, `chat.sent` (a count only; the message is never stored), `activity.done`, `bank.transfer_rejected`, `api.error` (5xx).

**Client-reported** (`POST /api/analytics/events`, signed-in only): `phone.open`, `app.launch {app}`, `map.open`, `map.search {results}`, `map.select {category}`, `map.zoom {dir}`, `cityboy.open`, `share.created {kind}`, `client.error {kind}`, `client.reconnect`.

Validation and abuse limits:

- Each event name is on an allow-list with a strict zod schema for its properties. Unknown names, unknown properties and free text are rejected with 400.
- At most 25 events per batch, and 30 batches per minute per user (then 429).
- Duplicate `event_id`s are counted and ignored (`ON CONFLICT DO NOTHING`), so a retry after a reconnect never double counts.
- The client (`apps/web/lib/analytics.ts`) batches events and flushes them with `sendBeacon` when the page is hidden. It never sends anything the player typed.

## Dashboard sections

The sections are Overview, Feature adoption, Economy, Top-ups (billing), Player activity, Businesses and jobs, World health, and Audit log. They support date presets (24 h, 7 d, 30 d, 90 d) or a custom range (default 30 days, capped at 366), loading skeletons, empty and error states, and paginated tables.

Every figure is labelled with where it comes from:

- **Ledger** (authoritative): all game-money figures come from `ledger` and `characters`. Reconciliation compares each character's latest `balance_after` with its `cash` and reports mismatches.
- **Server events** (authoritative): counts the server observed itself.
- **Client events** (estimate): UI usage reported by browsers. It can under-count because of blockers or closed tabs.
- **Top-ups:** Flutterwave **TEST MODE** orders are shown in NGN, separately from the game money they award, and are labelled as test data. `payment_orders.mode` separates `test` from (future) `live`. The live column is empty and nothing is presented as revenue. An order row alone credits nothing; only the ledger moves game money.
- "Tracking began on …" (from `analytics_meta.tracking_started_at`) is shown, because event-based figures before that date do not exist.

## Privacy

The dashboard does not collect or show message bodies, passwords, session tokens, payment secrets, card data or email addresses. Feature and activity tables are aggregates and show no per-player trails. The only usernames on the dashboard are the admins' own, in the audit log.

## Tests

`apps/server/test/admin.test.ts` covers:

- 401/403/200 on every admin route, and auditing of every read
- demo refusal, and revoke taking effect immediately
- allow-list validation, idempotency, batch size and the rate limit
- economy totals matching ledger SQL exactly, and reconciliation detecting drift
- test payments being reported separately in NGN, with no ledger credit
- feature counts not exposing user ids

## Test-account cleanup (dry run first, never automatic)

```bash
npm run admin -- test-accounts                                   # DRY RUN: ids, usernames, reasons, fingerprint
PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- tag-test <username>  # explicit tag for a known test account
PHLIFE_ADMIN_BOOTSTRAP=yes npm run admin -- anonymise-test-accounts <fingerprint>
```

- **Candidates** are only accounts tagged `users.is_test`, or whose username matches a pattern PHLife's own harnesses use (`e2e_…` from the browser suite, `t_audit…` from the audit screenshots). Being new or inactive is never a reason.
- **Protected accounts are never candidates:** `demo`, every admin, and anything with `users.protected = true` (migration 006 sets this for `demo` and admins).
- **Second confirmation.** The anonymise step needs `PHLIFE_ADMIN_BOOTSTRAP=yes` and the fingerprint printed by the dry run. If the candidate list has changed since then, it refuses.
- **Soft deletion.** Credentials, email and sessions are wiped, the username and public name become `deleted_<id>`, and `deleted_at` is set. **Ledger rows, transfers and the audit trail are kept** (the ledger cascades on user delete, so hard deletes are never used). Each anonymisation is written to `admin_audit`.
- **Never** run from tests, start-up or deploys.
- **Dry run on 16 Oct 2026:** 109 candidates (104 `e2e_…`, 5 `t_audit…`), fingerprint `bee77bcc02e4edfc`. Demo Resident, `phlife_admin` and the REA monitoring accounts are not listed. **Nothing was anonymised or deleted**; this awaits the owner's approval of that exact list. Accounts created after that dry run (later e2e and audit runs) change the fingerprint, so run the dry run again before approving.
