# PHLife security review (pre-launch, 16 Oct 2026)

**Scope.** This was a practical, defensive code review of this repository plus tests run against the local PHLife environment: in-memory PGlite, a disposable local PostgreSQL 17.9, and the local production build in a real browser. It is **not** a formal penetration test, and passing tests do not prove the absence of vulnerabilities. No third-party or public system was scanned or attacked.

**Severity scale.** High means an exploitable data or money risk; Medium means a meaningful weakness with a realistic path; Low means defence in depth or information leakage; Info means no action needed.

## Findings and fixes

| # | Severity | Finding | Evidence | Fix / status | Test |
|---|---|---|---|---|---|
| S1 | Medium | The bank recipient lookup matched **private usernames**. Older accounts were told their username is private, but anyone could map it to a public name. | `services/bank.ts` `findRecipient` matched `lower(u.username)` | Lookup now matches public names only, and excludes deleted accounts | `accounts.test.ts` › "bank lookups match public names only" |
| S2 | Medium | The chat welcome text showed the internal room id, which includes the player's **user UUID** (`creek-1\|home:<uuid>`). | Baseline screenshot `chat-390x844` | It now shows the room's display name ("You're in Your room…") | Browser walkthrough (`pre/after/chat-*`) |
| S3 | Medium | No Content-Security-Policy on the web app; no Permissions-Policy, COOP or HSTS option. | `next.config.mjs` headers | Added a CSP (self-only scripts and styles, blob/data images for Three.js, `connect-src` limited to self, blob/data and the realtime socket), `frame-ancestors 'none'`, `object-src 'none'`, Permissions-Policy and COOP. HSTS is available through `ENABLE_HSTS=true`. | Live walkthrough shows **0** CSP violations after allowing `blob:` in `connect-src` for GLTF textures |
| S4 | Medium | No per-account login throttling (there was only a per-IP limit of 20 per 10 minutes). | `http/app.ts` | Added a per-identifier lockout (8 failures in 15 minutes gives 429 with a generic message). The IP limit remains. | `accounts.test.ts` › "locks an identifier…" |
| S5 | Medium | Weak passwords were accepted (8+ characters, nothing else). | `Credentials` schema | Added a common-password deny-list and a check that the password doesn't contain the username or email. Validation is server-side, mirrored inline in the UI. | `accounts.test.ts` › sign-up rejections |
| S6 | Low | Password change and reset had no session revocation (password change didn't exist). | — | Changing the password signs out every other session; a reset signs out all sessions. Reset tokens are random 256-bit values, stored as SHA-256, single use, valid 30 minutes, at most 3 live per account, with a rate-limited endpoint. | `accounts.test.ts` › recovery and change |
| S7 | Low | Forgot-password could reveal whether an account exists. | — | The endpoint gives the same 202 response for any identifier. With no mail provider configured it says so, with no hint about the account. | `accounts.test.ts` › "same answer either way" |
| S8 | Low | Player-facing billing errors exposed configuration names (`BILLING_ENABLED`, `FLW_*`). | `billing.ts`, `app.ts` | Players only ever see "Billing is not configured yet." The detailed reason stays in the server log. | `billing.test.ts` › "is off without keys…" |
| S9 | Low | Sandbox checkout could be enabled on a public server by mistake (`BILLING_ENABLED` + test keys). | `config.ts` | **Fail closed:** `APP_ENV=production` refuses billing whatever the flags say. Live billing doesn't exist in code. | `accounts.test.ts` › billing environments |
| S10 | Low | A production deploy could silently use the embedded PGlite file, or localhost origins. | `config.ts` | `APP_ENV=production` refuses PGlite, localhost origins and `SECURE_COOKIES=false` on https. The existing check refusing a missing `SESSION_SECRET` remains. | `accounts.test.ts` › production configuration guards |
| S11 | Low | Blocking was one-way in chat: the blocked player still saw the blocker's messages. | `realtime/world.ts` broadcast filter | Blocking now works both ways. | `realtime.test.ts` › respects blocks |
| S12 | Low | Concurrent startups on PostgreSQL could apply the same migration twice. | `db/migrate.ts` | PostgreSQL migrations run in one transaction under an advisory lock. | Full server suite on PostgreSQL (121/121) |
| S13 | Low | Ledger keys and raw references (`start.grant`, `order:<id>`) reached the browser. | `/api/ledger` | The wallet API now returns curated titles, safe details and public counterparty names only. | `accounts.test.ts` › wallet statement |
| S14 | Info | React effects with expression bodies could return a Promise (Chrome's `scrollTo`), which crashed the game UI on closing chat. Not a security issue, but a denial of the UI. | Live crash `u is not a function` | All four such effects now use block bodies. | Live walkthrough: 0 page errors |

## Reviewed and found sound (no change needed)

- **Password hashing:** scrypt (N=16384, r=8, p=1, 64-byte key, random salt), with timing-safe comparison and a dummy hash for unknown users.
- **Sessions:** 256-bit random tokens, stored hashed, HttpOnly, SameSite=Lax, Secure in production, 30-day expiry. A new token is issued on every sign-in, and deleted or anonymised users can't use a session.
- **CSRF:** state-changing requests must be JSON (cross-site forms can't send that without a preflight we never grant), an `Origin` header that is present must be allow-listed, and cookies are SameSite=Lax.
- **SQL:** every query is parameterised. The new transfer tool interpolates only table and column names read from `information_schema`, never user input.
- **XSS:** React escapes text. Chat, share messages and profiles render as text, and the meet-link e2e checks that markup stays text.
- **Authorisation:**
  - Admin routes enforce the role on the server (401/403) and audit every read.
  - Money, rewards, purchases, flights, properties, tasks and transfers are all computed and validated on the server inside transactions, with idempotent ledger refs.
  - The new task escrow pays exactly once under concurrency (tested).
- **WebSockets:**
  - Origin allow-list, plus short-lived HMAC-signed tickets that are not stored.
  - 2 KB maximum payload and zod-validated messages.
  - Per-connection flood limit (closes at 3× the per-second cap), chat rate limit and filter, and ping/pong heartbeat that terminates dead sockets.
  - One connection per user, and server-side movement and collision validation.
- **Payments:** test mode only. Live keys are refused, credit happens only after provider verification, webhooks are verified with a constant-time hash, and redirects are only a hint.
- **Secrets:**
  - `.env` and `data/` are git-ignored.
  - `.env.example` has placeholders only.
  - A scan found no keys, private keys, or the demo or admin passwords anywhere in the tree.
  - The admin and demo passwords live in `~/.config/phlife/*` (mode 600), outside the repository.
- **Errors:** unhandled errors return a generic 500. Stack traces go only to the server log, and credentials are never logged.

## Dependency audit (`npm audit`, informational)

| Package | Severity | In production? | Assessment |
|---|---|---|---|
| `next` 15.5.28 → bundled `postcss` 8.4.31 | High (postcss) | Build time | The advisories concern stringifying attacker-controlled CSS and reading source maps it controls. PHLife only processes its own CSS at build time. 15.5.28 is the latest 15.x, and the only fix is Next 16 (breaking), so it was **not auto-applied**. Plan: upgrade to Next 16 in a separate, tested change before or soon after launch. |
| `vitest` 3.2.7 / `tinypool` / `@vitest/mocker` | Critical / moderate | **Dev only** (tests) | These are never deployed. The issues need attacker-controlled test configuration. Plan: upgrade to Vitest 5 in a separate change. |

## Accepted limitations and recommended mitigations

1. **Email isn't verified, and no mail provider is configured.** Reset links can't be delivered yet, and "forgot password" says so honestly. *Before public launch:* choose a transactional email provider, set `MAIL_PROVIDER` once it's implemented (only a dev `console` provider exists), and add email verification.
2. **Sign-up reveals that an email is already registered** (`email_unavailable`). This is mitigated by IP rate limiting. A verify-by-email flow would remove it. Usernames are public by design, so "username taken" isn't a leak.
3. **Rate limiters are in memory and per process.** That's fine for one game-server instance. Multiple instances need a shared store, such as Redis or Postgres.
4. **The CSP allows `'unsafe-inline'` scripts** (Next.js hydration without nonces), plus `ws:`/`wss:` unless `NEXT_PUBLIC_WS_URL` pins the socket origin. *Production:* set `NEXT_PUBLIC_WS_URL` so `connect-src` is pinned, and consider nonce-based CSP later.
5. **WebSocket upgrades without an `Origin` header are accepted** (non-browser clients). A valid signed ticket is still required.
6. **Moderation tools:** reports are stored, but there's no moderator UI yet.
7. **This was not a formal penetration test.** A third-party test is recommended before significant growth or before enabling real payments.
