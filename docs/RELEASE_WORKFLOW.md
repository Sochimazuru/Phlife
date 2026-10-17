# Release workflow

The normal cycle once PHLife is deployed:

**edit locally → test → commit to a feature branch → push → pull request and review → merge to main → staging check → production deploy.**

The hosting provider builds and deploys from a linked Git branch (for example `main` to staging, and a release tag or `production` branch to production). Which provider and pipeline is still to be decided (see `DEPLOYMENT_READINESS.md`).

## 1. Work locally on a branch

```bash
git switch -c feature/short-name
npm run dev          # PGlite at data/pglite, http://localhost:3000
```

Never point local development at staging or production. Staging database commands are separate (`npm run db:staging:*`) and read `.env.staging.local` only.

## 2. Check before you push

```bash
npm run check        # typecheck + lint + all tests (PGlite in memory)
npm run build
npm run e2e          # two-player browser run against a local build (npm start in another terminal)
# Optional, with a disposable PostgreSQL: TEST_DATABASE_URL=postgres://…/phlife_tests npm run test:pg
```

Then review your own diff (`git diff --stat`, `git diff`) and scan for secrets:

```bash
git diff --cached | grep -nE "FLWSECK|BEGIN [A-Z ]*PRIVATE KEY|postgres(ql)?://[^@]*:[^@]*@" && echo "STOP: secret in diff"
```

`.env`, `.env.*.local` and `data/` are git-ignored. Keep it that way.

## 3. Pull request to a protected `main`

- Protect `main`: pull requests only, with the **CI** workflow (`.github/workflows/ci.yml`) required to pass, and at least one review.
- CI runs typecheck, lint, every test on in-memory PGlite, the build, and the server tests on a throwaway PostgreSQL 17 service. It needs no secrets and never touches real data.
- Describe in the pull request any migration, any new environment variable and any player-visible change.

## 4. Staging first

- Merging to `main` deploys to staging (the provider's Git integration).
- Migrations: back up first, then run `npm run db:staging:migrate` (dry run) and `-- --apply`, then `npm run db:staging:verify`. Or let the staging game service apply them at start-up after a backup.
- Run the end-to-end checks against staging: `E2E_BASE_URL=https://staging.<domain> npm run e2e` with test accounts only. Then smoke-test by hand: sign-in, the 3D world, the WebSocket connection, the map, the phone, a bank transfer between two test accounts, and the admin dashboard.

## 5. Database migration rules

- Every migration is **additive and backward-compatible**, so the previous release still runs against the new schema. Add columns with defaults, plus new tables and indexes.
- Renames and drops take **two releases**: stop using the column first, then drop it in a later release.
- Before production: take a backup (`pg_dump -Fc` or a provider snapshot), apply on staging, verify, then apply in production as the first step of the release.
- Never edit an applied migration file. Add a new one.

## 6. Promote to production

- Promote the **same commit** that passed staging (tag it, e.g. `v0.4.0`), through the provider's pipeline.
- Order: back up the database, run migrations (`DATABASE_URL=<prod, from secret store> npm run db:migrate`, or the deploy hook), deploy the game service, then deploy the web service.

## 7. Verify production

Check `/api/health`, sign in with a monitoring test account, load the 3D world, check WebSocket status "Online" (two browsers see each other), open the map and phone, do a small transfer between two test accounts, and open the admin dashboard with an admin account. Watch error logs and the admin *World health* view for 30 minutes.

## 8. Rollback

- **Application:** redeploy the last known-good tag. Because migrations are backward-compatible, the old code runs on the new schema.
- **Database:** never roll back by deleting data. If a migration itself is wrong, fix it forward with a new migration, or restore from the pre-release backup into a new database and switch over. That's a deliberate, announced step.
