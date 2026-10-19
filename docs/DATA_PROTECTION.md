# Data protection procedures (internal) — 19 Oct 2026

Controller: **CLASSY-TEK LTD** (CAC RC 1002758), operator of PHLife. Contact for every data request:
**support@phlife.app** (Zoho mailbox). Public texts: `/legal/terms`, `/legal/privacy`, `/legal/cookies`.
Sources and open legal points: `docs/LEGAL_NOTES.md`.

## 1. Retention schedule

These periods match the privacy notice. They are applied by `apps/server/src/services/retention.ts`.

| Data | Where | Kept | Applied by |
|---|---|---|---|
| Account, character, game data, ledger | `users`, `characters`, `ledger`, … | While the account exists; anonymised within 30 days of a deletion request | Deletion procedure (§2) |
| Direct messages | `direct_messages` | While both accounts exist | Deletion procedure |
| Usage and health events | `analytics_events` | 180 days | Daily job |
| Notifications | `notifications` | 90 days after read; 365 days if unread | Daily job |
| Sessions | `sessions` | Until expiry (≤ 30 days) or sign-out | Daily job, plus sign-out |
| Password-reset links (hashed) | `password_resets` | 30 min validity; removed 1 day after use or expiry | Daily job |
| Problem and security reports | `public_reports` | Until handled; removed 1 year after resolved or dismissed | Daily job |
| Admin audit log | `admin_audit` | 2 years | Daily job |
| Real-money orders (if billing is ever enabled) | `payment_orders` | 6 years (accounting records) | Not automated; billing is off |

**Enforcement switch.** Every server runs the job daily, five minutes after start.
- **Dry run (default):** it counts and logs `[retention] dry run, would remove: …` and deletes nothing.
- **Enforced:** set `RETENTION_ENFORCE=true` on the game service to delete. Turn it on in production once you've
  reviewed one dry-run log line.
- The admin console (Health → This deployment) shows the mode and the last counts.

## 2. Rights requests and account deletion

1. A request arrives at support@phlife.app: access, correction, deletion, restriction, objection, portability, or
   withdrawal of consent.
2. **Verify identity.** The request must come from the account's email address. Otherwise ask the requester to
   sign in and confirm through that address. Never act on a username alone.
3. **Acknowledge** within 3 working days. **Complete** within 30 days. Record the date received, the type of
   request and the date completed in the support mailbox (tag `data-request`).
4. **Access or portability:** export that user's rows (account, character, ledger, messages they sent and
   received, notifications, settings) as JSON. Send it to the account's email only.
5. **Deletion:** use the operator tool (`apps/server/src/db/cleanup.ts`). It replaces the username, removes the
   email address and password, sets `deleted_at` and deletes every session. Confirm to the requester. Accounts
   whose `protected` flag is set (the demo and admin accounts) can't be deleted this way.
6. **Refusals** (for example, the requester can't be verified) must give the reason and say they can complain to
   the NDPC (ndpc.gov.ng) or, where the GDPR applies, to their EU authority.

## 3. Security controls in place

These are verified in code and tests on 19 Oct 2026.
- **Passwords and PINs:** stored only as scrypt hashes.
- **Sign-in:** generic errors, a lockout after repeated failures, and rate limits.
- **Sessions:** HttpOnly, Secure, SameSite=Lax cookies, 30 days at most. Changing or resetting a password signs
  out every other session.
- **Password reset:** 32-byte random tokens stored as SHA-256 hashes, valid 30 minutes, single use. The reply is
  the same whether or not the account exists, and it's sent before the account lookup runs.
- **Admin:** the role is checked on the server for every admin route, and admin actions go to `admin_audit`.
- **Transport and headers:** TLS everywhere, including to the database with a verified CA. CSP and
  `frame-ancestors 'none'`. Origin checks on state-changing requests.
- **Database:** RLS is on for every table, and Supabase's `anon` and `authenticated` roles have no table access.
- **Secrets:** only in Render's secret store, never in Git or logs. The mailer logs only an SMTP code.

## 4. Incident response

1. **Detect.** Watch for alerts, admin-console anomalies, or a report to support@phlife.app or `/report`
   (security category).
2. **Contain, within hours.** Rotate the affected secret (`SESSION_SECRET` signs everyone out; also the database
   password and the Resend API key). Revoke sessions. Disable the affected feature with its flag, or suspend the
   service in Render.
3. **Assess.** Work out what data, whose, how many people and since when. Keep notes with timestamps in the
   support mailbox (tag `incident`).
4. **Notify.** If personal data is likely at risk, notify the **Nigeria Data Protection Commission within 72
   hours** of becoming aware (NDPA s.40). Notify affected users without undue delay if the risk to them is high,
   telling them what happened and what they should do. Where the GDPR applies, notify the competent EU authority
   within 72 hours as well.
5. **Recover and review.** Restore from a backup if needed (see `docs/PRODUCTION_PLAN.md`), fix the cause, and
   write a short post-incident note.

## 5. Processors

| Processor | Role | Location |
|---|---|---|
| Render | Hosting | Frankfurt, DE |
| Supabase | Database | EU: staging eu-west-1; production must be an EU region |
| Resend | Reset emails | EU sending region, domain `mail.phlife.app` |
| Zoho Mail | Support mailbox | EU data centre |

Keep a copy of each provider's data processing terms with the company records. Their standard online DPAs apply
by accepting their terms. This document does not claim that any has been signed separately.
