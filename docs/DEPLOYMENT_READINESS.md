# Deployment readiness (16 Oct 2026)

**Status: not deployed, and not ready for a public launch yet.** The code and tooling are prepared. The blockers at the end must be decided and resolved first. Nothing has been pushed, committed or deployed.

## Target architecture

One monorepo (`apps/web`, `apps/server`, `packages/shared`) deployed as **two services from the same repository**, plus managed PostgreSQL:

```
browser ── https://play.<domain>  ──▶  web service (Next.js)   ── /api/* rewrite (private) ──▶ ┐
        └─ wss://game.<domain>/ws ──────────────────────────────────────────────────────────▶ game service (Express + WebSocket)
                                                                                              └─▶ PostgreSQL (Supabase)
```

- **Web service.** `npm ci && npm run build:web`, then `npm run start:web`. It serves pages and forwards `/api/*` to the game service (`API_ORIGIN`, ideally a private address). The session cookie therefore stays first-party on the web origin.
- **Game service.** `npm ci && npm run build:server`, then `npm run start:server`. It's a long-lived Node process holding the realtime world in memory, so it needs a host that supports **persistent processes and WebSockets**. Serverless or static hosting can't run it. Set `HOST=0.0.0.0` and let the platform choose `PORT`. Publish only the `/ws` endpoint (on a subdomain or through path routing) over **wss://**, and never expose the database port.
- **Why two services?** Next.js rewrites don't proxy WebSocket upgrades, and the game server needs to stay up. The realtime connection authenticates with a short-lived signed ticket from `/api/realtime/ticket`, not a cookie, so a separate `game.` origin works. Add that origin's page to `ALLOWED_ORIGINS` on the game service.
- **Alternative (single machine).** One VM runs both processes behind a reverse proxy (for example Caddy or Nginx) that sends `/ws` to the game port and everything else to the web port, with TLS terminated at the proxy.
- **Scale.** The realtime world, rate limiters and journeys live in one process's memory. **Run exactly one game-service instance** until those are moved to shared state. The web service can scale.
- **Platform choice (open).** Any host with long-lived Node services, WebSockets and a private network fits, such as Render, Railway, Fly.io or a VPS. Confirm WebSocket support, idle timeouts, private networking and pricing in **that provider's current official documentation** before choosing. This plan is deliberately provider-neutral.

## Environment variables

| Variable | Service | Production value |
|---|---|---|
| `APP_ENV` | game | `production` (staging: `staging`) |
| `NODE_ENV` | both | `production` |
| `DATABASE_URL` | game | PostgreSQL connection string (from the provider's secret store) |
| `DATABASE_SSL_CA` | game | Path to the provider's CA certificate (Supabase: download it from the dashboard) |
| `SESSION_SECRET` | game | 64+ random hex characters; required |
| `ALLOWED_ORIGINS` | game | `https://play.<domain>` (comma-separated if more than one) |
| `PUBLIC_BASE_URL` | game | `https://play.<domain>` |
| `SECURE_COOKIES` | game | `true` (the default in production) |
| `HOST`, `PORT` | game | `0.0.0.0`, set by the platform |
| `BILLING_ENABLED` | game | `false`. Production refuses sandbox checkout anyway. Live billing doesn't exist yet. |
| `MAIL_PROVIDER` | game | Unset until a provider is integrated (see the blockers) |
| `FEATURE_TRANSFERS`, `FEATURE_COUNCIL` | game | `true` |
| `API_ORIGIN` | web | The game service's private URL |
| `NEXT_PUBLIC_WS_URL` | web (build time) | `wss://game.<domain>/ws`; also pins the CSP `connect-src` |
| `ENABLE_HSTS` | web | `true` once HTTPS works on the final domain |

Secrets live only in the platform's secret store, never in the repository or CI variables. `.env.example` and `.env.staging.example` contain placeholders only.

## Database

- **Engine.** PostgreSQL in production. PGlite (`pglite://data/pglite`) stays the local default, and `APP_ENV=production` refuses it.
- **Migrations.**
  - Numbered SQL files in `apps/server/migrations/`, tracked in `schema_migrations`.
  - On PostgreSQL they run in one transaction under an advisory lock, so concurrent starts are safe and a failed migration leaves the database unchanged.
  - The game server also applies pending migrations at start-up.
  - For production, run `npm run db:migrate` as an explicit release step, after a backup and before switching traffic.
- **Migration rules.** Additive and backward-compatible: add columns with defaults, new tables, new indexes. A destructive change (drop or rename) needs a two-release plan: release code that no longer uses the column, then drop it later.
- **Verified on real PostgreSQL 17.9 (local, disposable).**
  - The **full server suite (126 tests)** passes against it (`npm run test:pg`).
  - The launch data transfer was rehearsed on a copy of the current data: 151 accounts, 288 ledger rows, ₦2,057,755 in balances, with row counts, totals and reconciliation identical afterwards.
  - The built server booted on the migrated copy, an existing player signed in, and the balance and statement matched.
- **Supabase-specific hardening.**
  - Migration `007_row_level_security.sql` enables RLS on every table. The app's owner role is unaffected; Supabase's Data API roles see nothing.
  - `db:staging:migrate` also revokes table privileges from `anon` and `authenticated`.
  - Also switch off the Data API, or remove `public` from its exposed schemas, in the Supabase dashboard; PHLife doesn't use it.
- **Pooler.** The game service holds a small pool of long-lived connections (`max: 10`), so prefer Supabase's **session** pooler (port 5432) or a direct connection for it. The **transaction** pooler (6543) also works: transactions run on one connection, migrations use a transaction-scoped advisory lock, and queries use unnamed statements.
- **Indexes** cover login (`lower(username)`, `lower(email)`), sessions (user and expiry), ledger (`(user_id, created_at)`, `created_at`, unique `(user_id, kind, ref)`), analytics, tasks and the other game tables. `db:staging:verify` checks that the target has every index and constraint the repository defines.

## Staging (Supabase project `phlife-staging`)

**Status (16 Oct 2026):**
- The schema is migrated (001–007) on project `kvxfocjuuprfphmatfih`, which is PostgreSQL 17.11 behind the Shared Pooler in session mode on port 5432, over TLS 1.3 verified against the Supabase Root 2021 CA.
- `db:staging:verify` matches the repository: 35 tables, 265 columns, 78 indexes and 124 constraints. RLS is on for all 35 tables, the rolled-back constraint probe passes, and there are 0 accounts.
- `anon` and `authenticated` hold no table, sequence or default-function privileges in `public`.
- No player data has been copied.

The connection string is in `.env.staging.local` as `DATABASE_URL`. That file is git-ignored and read only by the `db:staging:*` commands. `DATABASE_SSL_CA` points at `~/.config/phlife/certs/supabase-root.crt`, and if it's unset the tool uses that path. Certificate verification is never disabled.

1. Copy `.env.staging.example` to `.env.staging.local` (already created for you, git-ignored, mode 600). Open it **in an editor** and fill in:
   - `STAGING_SUPABASE_PROJECT_REF`
   - `STAGING_DATABASE_URL`: the Shared Pooler string with the password; URL-encode special characters
   - `DATABASE_SSL_CA`: the path to Supabase's downloaded CA certificate

   Don't paste the string into a terminal command, chat or Git.
2. Run `npm run db:staging:check`. This is read-only. It refuses unless:
   - the host is Supabase
   - the project ref in the URL matches `STAGING_SUPABASE_PROJECT_REF`
   - it isn't `PRODUCTION_SUPABASE_PROJECT_REF`
   - the server shows Supabase's schemas and roles

   It then lists the tables and tracked migrations without printing the connection string.
3. Run `npm run db:staging:migrate`, a dry run that lists the pending migrations in order. Then run `npm run db:staging:migrate -- --apply`. This is **schema only**: no accounts or progress are copied.
4. Run `npm run db:staging:verify`. It compares columns, indexes, constraints and RLS with the repository, and runs a constraint probe in a transaction that is always rolled back.
5. To run a staging game server against it, use a separate environment (not `.env`): `APP_ENV=staging`, `DATABASE_URL=<the same string>`, `DATABASE_SSL_CA=…`, plus staging origins and secret. Ordinary `npm run dev` and `npm start` keep using PGlite from `.env`.

## Launch data migration (separate approval)

Do this only once the owner approves the data move:

1. Announce downtime, then stop the local game server (`Ctrl+C`; the PGlite lock is released).
2. Back up by copying `data/pglite` to a dated folder. That folder is the source; never point the tool at the live directory.
3. Take a backup or snapshot of the empty target as well.
4. Dry run: `npm run db:transfer -- --from pglite:///abs/path/COPY --to <target URL from a secret file>`. It prints counts only and needs the source to be on the latest migration.
5. Review the account cleanup list first (`npm run admin -- test-accounts`), anonymising test accounts if approved. Then run `--apply`. That's one transaction, after which the tool verifies row counts, total balances, the ledger sum and reconciliation. Sessions and reset tokens are deliberately not copied, so players sign in again.
6. Smoke test: sign in, check a balance, open the 3D world and the WebSocket, open admin.
7. **Rollback:** point the app back at the untouched PGlite copy (or drop and recreate the target and retry). Never "roll back" by deleting rows from a live database.

## Backups, health and monitoring

- **Backups.** Rely on the provider's automated backups (point-in-time recovery if the plan offers it). Take a `pg_dump -Fc` before every migration. Rehearse a restore into a scratch database at least once before launch.
- **Health.** `GET /api/health` runs `SELECT 1` and returns `{ ok, db }`, for the platform's health check on the game service. `GET /` serves the web service.
- **Shutdown.** SIGTERM closes WebSockets with code 1001, finishes HTTP requests and closes the pool.
- **Logs.** Structured `[phlife]`, `[http]` and `[billing]` lines. Credentials, tokens and payment secrets are never logged.
- **Monitoring.** Add error tracking and uptime checks (choice open). The admin dashboard's *World health* section shows errors, reconnects and rooms.

## Blockers before a public launch

1. **Email delivery:** choose a provider and implement it; recovery currently says it isn't set up. Add email verification.
2. **Hosting:** choose a platform (see above), domains and TLS, and the `game.` subdomain or path routing for wss.
3. **A production database** separate from staging, with backups and point-in-time recovery confirmed, and a restore rehearsed.
4. **Dependency upgrades:** Next 16 for the postcss advisory, and Vitest 5 (dev only). See `SECURITY_REVIEW.md`.
5. **Single game instance:** accept it for beta, or move realtime state and rate limits to shared stores.
6. **Data move approval:** decide whether to move local accounts, and approve the test-account cleanup list first.
7. **Terms, privacy notice and age policy:** the app collects email for accounts.
8. **Cost and sizing questions** for the owner: expected concurrent players, region (latency to Nigeria), database plan (storage and connections), and budget for backups and monitoring.

## Support inbox and outbound email (17 Oct 2026)

- **Support inbox:** `support@phlife.app` is shown everywhere players need help (Help & Guide, Settings →
  Support, /report, legal pages, the sign-in recovery fallback). It is a mailto link only; the game never
  sends from it.
- **Outbound email is still not configured.** `MAIL_PROVIDER` is unset, so password-reset emails are not
  sent; the sign-in screen says so and points players to the support inbox. No report-notification emails
  are sent either (reports are stored and reviewed in the admin console). To enable sending, choose a
  provider (SMTP or an email API), add a mailer in `apps/server/src/services/mail.ts` that reads its
  credentials from **server-side environment variables only**, set `MAIL_PROVIDER`, and test a reset link
  on staging. Never put credentials in the client, the repository or logs.

## Migration 008 (settings, friends, DMs, PIN, public reports, ad campaigns)

Additive only; applied automatically to the local PGlite database when the server started. **Not applied
to Supabase staging** in this pass (no unverified database changes): run `npm run db:staging:migrate` (dry
run) and then with `-- --apply` when ready, followed by `npm run db:staging:verify`. All new tables have
row-level security enabled, like the rest.
