# Production plan for phlife.app (updated 19 Oct 2026)

**Status: not ready. Nothing in production exists yet.** No production database or services exist, DNS is
unchanged, and nothing has been deployed or merged. This plan replaces the hosting-neutral parts of
`DEPLOYMENT_READINESS.md`: Render and Supabase are what staging runs on, and production mirrors them with
separate resources.

## What staging looks like today (audited)

| | Staging |
|---|---|
| Web | Render `phlife-staging-web` (free, Frankfurt), branch `staging`, health `/`, custom domain `staging.phlife.app` (verified) |
| Game | Render `phlife-staging-game` (free, Frankfurt), branch `staging`, health `/api/health`, public `phlife-staging-game.onrender.com` |
| Secrets | Render secret files `phlife-game.env` (`DATABASE_URL`, `SESSION_SECRET`, `DATABASE_SSL_CA`) and `supabase-root.crt` |
| Database | Supabase `kvxfocjuuprfphmatfih`, PostgreSQL 17.11, **eu-west-1 (Ireland)**, session pooler 5432, TLS verified |
| Schema | 12/12 migrations, 42 tables, matches the repository, RLS on for every table, rolled-back probe passes, 54 accounts |
| Headers | CSP pinned to the staging game origin, `frame-ancestors 'none'`, nosniff, referrer and permissions policies; HSTS off |
| Release | `staging` is 12 commits ahead of `main`; `main` has nothing staging lacks |

Staging findings to fix (staging only):
- `PUBLIC_BASE_URL` on the staging game is `https://phlife-staging-web.onrender.com`, not `https://staging.phlife.app`.
  Links the server writes, such as location-share and recovery links, use the onrender address.
- The database (Ireland) and the services (Frankfurt) are in different regions, so every query crosses them.
  Production should keep them together.
- Free instances spin down after 15 idle minutes, which drops WebSockets and takes about a minute to wake.
  That's acceptable for staging but not for production.

## 1. Production database (Supabase, a separate project)

**Measured staging usage (19 Oct 2026):** 13.9 MB total, most of it PostgreSQL's own baseline. PHLife data is
under 2 MB for 54 accounts (14 tagged as test) and 1,348 analytics events. `analytics_events` is the largest
table, at about 0.6 KB per event. Nothing prunes analytics events yet, so at 1,000 daily players sending around
50 events each, analytics alone would grow by roughly 1 GB a month. The retention period is an owner decision
(see section 5), and pruning needs approval because it deletes data.

**Free or Pro:**
- **Free** is acceptable only for a controlled early test. It has a 500 MB database limit, pauses projects after
  7 quiet days, and has no backups you can restore.
- **Pro** costs about $25/month. It includes daily backups kept 7 days and never pauses. Point-in-time recovery
  is an optional add-on from about $100/month.
- Nothing is subscribed. This is your call.

The privacy notice says the database is in the EU, so production must stay in an EU region (Frankfurt
recommended, to match Render).

- New project **`phlife-production`** in **eu-central-1 (Frankfurt)**, the same region as the Render services.
  Use a new database password and never reuse staging's.
- **Plan: Pro** (daily backups kept 7 days; it isn't paused for inactivity). Free projects are paused after 7
  quiet days and have no usable backups, so Free is unsuitable. Point-in-time recovery is an optional add-on
  from about $100/month.
- Turn off the Data API, or remove `public` from its exposed schemas. PHLife doesn't use it.
- **Empty schema only.** No staging data and no staging test accounts. Seeding is refused for any non-PGlite
  database (this branch).
- Steps, from the owner's terminal (the password is never shown or saved anywhere else):
  1. `npm run db:production:set-url` writes `.env.production.local` (git-ignored, mode 600). It refuses the
     staging project and copies the staging ref in so the staging project can always be refused.
  2. `npm run db:production:check` (read-only: identity, Supabase markers, tables, pending migrations).
  3. `npm run db:production:migrate` (dry run), then take a backup, then
     `npm run db:production:migrate -- --apply --backup-taken`. That applies 001–012 in one transaction and
     revokes `anon`/`authenticated` table access.
  4. `npm run db:production:verify` (schema equals the repository, RLS on everywhere, probe rolled back).
- The first `--apply` targets an empty database, so it can't affect live data. Each later production migration
  needs its own backup and approval.
- Admin: after launch, create the owner's admin player with the existing bootstrap tool. That still needs a
  `--production` target, which hasn't been added. The password and recovery codes print once, only to the
  owner's terminal.

## 2. Production services (Render, from `main`)

| Service | Intended name | Plan | Build | Start | Health |
|---|---|---|---|---|---|
| Game | `phlife-game` → `phlife-game.onrender.com`, custom `game.phlife.app` | Starter (always on, 512 MB) | `npm ci --include=dev && npm run build:server` | `node --env-file=/etc/secrets/phlife-game.env apps/server/dist/index.js` | `/api/health` |
| Web | `phlife-web` → `phlife-web.onrender.com`, custom `phlife.app` and `www.phlife.app` | Starter | `npm ci --include=dev && npm run build:web` | `cd apps/web && NEXT_TELEMETRY_DISABLED=1 npx next start -H 0.0.0.0 -p $PORT` | `/` |

- Region: Frankfurt. Branch: **`main`** with **auto-deploy off**. Releases are deployed by hand from an approved
  tag, so a push can't reach production.
- **Exactly one game instance.** Realtime state, rate limits and journeys are held in memory.
- Render appends a suffix if a name is taken. The exact `onrender.com` hostnames are known only once the services
  are created, and the DNS targets below must use them.

## 3. Production configuration

**Game (`phlife-game`).** These are plain environment variables, not secrets:

```
NODE_ENV=production
APP_ENV=production
NODE_VERSION=24
HOST=0.0.0.0
TRUST_PROXY=true
SECURE_COOKIES=true
BILLING_ENABLED=false
PAYMENTS_ENABLED=false
ALLOWED_ORIGINS=https://phlife.app,https://www.phlife.app
PUBLIC_BASE_URL=https://phlife.app
```

Its secret file `phlife-game.env` holds **new values only, none taken from staging**:
- `DATABASE_URL`: the production session pooler string (eu-central-1, port 5432)
- `SESSION_SECRET`: 64 random bytes as hex, generated only for production
- `DATABASE_SSL_CA=/etc/secrets/supabase-root.crt`

The secret file `supabase-root.crt` is Supabase's public root CA, the same certificate staging uses. It isn't a
secret.

Mail, added once the mailer exists (section 4): `MAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`MAIL_FROM`, and `SMTP_PASS` in the secret file.

**Web (`phlife-web`):**

```
NODE_ENV=production
NODE_VERSION=24
API_ORIGIN=https://game.phlife.app
NEXT_PUBLIC_WS_URL=wss://game.phlife.app/ws
ENABLE_HSTS=true
```

- `NEXT_PUBLIC_WS_URL` is read at build time and also pins the CSP `connect-src`, so the web service must be
  rebuilt if it changes.
- Turn on `ENABLE_HSTS` only after HTTPS works on both `phlife.app` and `www`. The `.app` domain is on the HSTS
  preload list, so browsers use HTTPS there anyway.

**How the pieces connect:**
- **HTTPS:** Render issues the certificates once DNS points at it. Cloudflare records stay **DNS only**, as
  staging's do.
- **Cookies:** the session cookie `phlife_session` is HttpOnly, Secure, SameSite=Lax and host-only on
  `phlife.app`, because `/api/*` goes through the web service.
- **CORS and WebSocket:** the game service checks `Origin` against `ALLOWED_ORIGINS`. The WebSocket at
  `wss://game.phlife.app/ws` authenticates with a short-lived signed ticket, not the cookie.
- **Database connections:** a pool of at most 10 over TLS, verified against the Supabase CA.

## 4. Account email and password recovery: **code ready (19 Oct), needs a credential and a staging test**

Done on staging:
- `MAIL_PROVIDER=smtp` sends over TLS only (465, or 587 with STARTTLS required) with verified certificates.
  Settings come from `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`.
- Incomplete settings switch mail off with a reason.
- The reset email is sent after the response, so timing can't reveal which accounts exist.
- Tokens are hashed, last 30 minutes and work once. Requests are rate-limited, and a reset signs out every
  session.
- Sent and failed counts appear in the admin console. Logs carry only an SMTP code, never the address, link or
  password.

Remaining:
1. Put the Zoho app password **only** in Render's secret store for the staging game service (secret file
   `phlife-game.env`, line `SMTP_PASS=…`), plus the other four settings.
2. Send a reset to a test account's real inbox on staging and use the link.
3. Repeat for production with its own credential.

Earlier notes, still relevant:

- Today `MAIL_PROVIDER` only supports "unset" (recovery shows "not set up, email support@phlife.app") and a
  development-only console mode. No real mailer exists.
- Recommendation: **Zoho SMTP**, because the domain's mail is already on Zoho EU. That needs **no DNS or mail
  record changes**: SPF already includes `zohomail.eu`, and the `zmail._domainkey` DKIM record exists.
  - Host `smtppro.zoho.eu` (or `smtp.zoho.eu`), port 465 SSL or 587 STARTTLS
  - Sender `noreply@phlife.app`, a Zoho mailbox or alias
  - A Zoho **app-specific password**
- Work needed:
  - Add an SMTP mailer to `services/mail.ts` (one dependency, such as nodemailer), reading credentials from
    server environment variables only.
  - Add rate-limited reset sending.
  - Test the full reset flow on staging, with its own sender credential.
  - Email verification is still not built.
- Check that the Zoho plan includes SMTP access. Zoho's free plan restricts protocol access.
- Note: there is **no DMARC record**. Adding one is a mail-record change, so it's only a recommendation and needs
  the owner's approval.

## 5. Legal pages: still missing

The 18+ age policy is done. Still needed:
- **Who runs PHLife:** the operator's legal name, or a registered business name, plus a contact address. It must
  come from the owner and is not invented here.
- **Cookies and local storage:**
  - one essential session cookie (`phlife_session`, 30 days, sign-in only)
  - three local-storage preferences (`phlife.audio`, `phlife.hud`, `phlife.view`)
  - no tracking or advertising cookies
- **Who processes data and where:** Render (hosting, Frankfurt), Supabase (database, Frankfurt once production
  exists) and Zoho (email, EU).
- **Retention:** how long accounts, chat, reports and analytics are kept, and what deletion removes.
- **Rights and law:** the rights to access, correct and delete under Nigeria's Data Protection Act 2023, plus the
  governing law.

## 6. Smoke test and rollback

**Before DNS** (on the `onrender.com` hostnames, with `ALLOWED_ORIGINS` temporarily including the web
onrender origin):
1. `GET https://phlife-game.onrender.com/api/health` returns `{"ok":true,"db":"pg"}`, and the logs show
   `APP_ENV=production`, billing refused and migrations up to date.
2. Sign up with the 18+ box ticked; sign-up without it is refused.
3. Character creator, then the 3D world with the WebSocket Online. Two browsers see each other. Open the map
   and phone.
4. Send a small transfer between two production smoke accounts and check both statements. Wallet top-up shows
   "unavailable".
5. Request a password reset and receive the email (after section 4).
6. Admin dashboard with the owner's admin account. Check the CSP header on the production game origin and
   that HSTS is off.
7. Delete or keep the smoke accounts per the owner's choice. They are the only data before launch.

**After DNS**, repeat steps 1–4 on `https://phlife.app`. Check `www` redirects to the apex, the certificates
are valid, and HSTS appears. Watch the logs and the admin World health view for 30 minutes.

**Rollback:**
- **App:** Render "Rollback" to the previous deploy, or redeploy the previous tag. Migrations are additive,
  so older code runs on the newer schema.
- **DNS:** delete the three new records (apex, www, game). The site stops resolving, as it does today, and
  Zoho mail is untouched because no mail record is part of the change.
- **Database:** never delete rows. Fix forward with a new migration, or restore the pre-release backup into a
  new project and switch `DATABASE_URL`.

## 7. Cloudflare DNS for phlife.app (proposed, not applied)

Today `phlife.app`, `www` and `game` have no A, AAAA or CNAME records (checked through 1.1.1.1). Add:

| Type | Name | Target | Proxy | TTL |
|---|---|---|---|---|
| CNAME | `@` (phlife.app) | `phlife-web.onrender.com` (exact name from Render) | DNS only | Auto |
| CNAME | `www` | `phlife-web.onrender.com` | DNS only | Auto |
| CNAME | `game` | `phlife-game.onrender.com` | DNS only | Auto |

- Cloudflare flattens the apex CNAME, so it coexists with the apex MX and TXT records. Use whatever target
  Render's custom-domain screen shows. If Render asks for an apex A record instead, it gives the IP.
- Add the domains in Render first. Add the DNS records only at launch, after the onrender smoke test passes.

**Keep unchanged:**
- MX `10 mx.zoho.eu`, `20 mx2.zoho.eu`, `50 mx3.zoho.eu`
- TXT `v=spf1 include:_spf.mx.cloudflare.net include:zohomail.eu ~all`
- TXT `zoho-verification=zb58259857.zmverify.zoho.eu`
- TXT `zmail._domainkey` (DKIM)
- CNAME `staging` → `phlife-staging-web.onrender.com`
- Anything else in the zone that the public lookup can't see. Compare against a Cloudflare zone export before
  the change.

Don't add a CAA record. None exists, and a wrong one would block Render's certificates.

## Approvals the owner needs to give

1. **Release:** merge `staging` → `main` (12 commits) through a pull request, and tag it (for example `v0.5.0`).
2. **Costs:**
   - Supabase Pro, about $25/month; PITR optional, from about $100/month.
   - Two Render Starter services, about $7 each, so about $14/month.
   - The Zoho plan, if SMTP needs an upgrade.
3. **Email:** approve Zoho SMTP and the mailer work, and provide an app password through Render's secret store.
4. **Legal facts:** the operator identity and contact address, and the retention periods.
5. **Dependencies:** resolved without Next 16. An npm override gives Next's nested PostCSS a patched 8.5.x, and
   `npm audit --omit=dev` is clean. Dev-only advisories (Vitest) remain and never ship.
6. **Tablet:** the decision on texture memory, from the earlier investigation.
