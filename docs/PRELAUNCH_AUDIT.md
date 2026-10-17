# Pre-launch audit (16 Oct 2026)

## Baseline (before this pass)

- **Repository.** The Git repository has no commits; the whole tree is untracked, so the baseline is the working tree. Nothing was committed, pushed or deployed in this pass.
- **Runtime.**
  - Next.js 15.5 web on :3000 and the Express/WebSocket game server on 127.0.0.1:2567.
  - PGlite at `data/pglite`: 151 accounts, 144 characters, 288 ledger rows; balances equal the ledger (0 mismatches).
  - `npm run check`, `npm run build` and `npm run e2e` passed (22/22) at the end of the previous pass.
- **Baseline screenshots.** Desktop 1440×900 and phone 390×844 in Windows Chrome on the real GPU: landing, sign-up, creator, life path, loading, home, Goals, Chat, Bag, Buy, Me, Wallet, street, map (`pre/before/`, local QA folder).

## Proven issues found (with evidence) and what was done

| Priority | Issue | Evidence | Fixed |
|---|---|---|---|
| P0 | The wallet showed raw ledger keys (`start.grant`) | Baseline `wallet-1440x900` | Yes: curated statement, keys never reach the browser |
| P0 | TEST MODE wording and clickable packages with billing off | Baseline wallet | Yes: "coming soon" state, a preview only, no checkout, "Billing is not configured yet." |
| P0 | Chat welcome exposed the internal room id with the user's UUID | Baseline `chat-390x844` | Yes |
| P0 | Life-path meters overflowed their cards (Entertainer and others) | Baseline `lifepath-answered` | Yes: root cause was a grid track's min-content; the browser test asserts all six stay inside |
| P0 | Hair styles left a bald crown (braids, bun, low cut, twists) | Close-ups `pre/hair/*-crown` | Yes: an ellipsoidal cap fitted to the measured head; checked in close-ups |
| P1 | Landing and creator copy was stale ("starts at the waterside", "can't be bought", jetty arrival) | Baseline landing and creator | Yes: rewritten to match the home-first build |
| P1 | Loading screen showed implementation text ("Loading 3D models") and no timeout | Baseline loading | Yes: one calm label, plus a retry/back after 45 s |
| P1 | The map's only close button closed the whole map, with no hideable drawer | Baseline map | Yes: separate "Back to the game", a hideable Places drawer, and a re-fit when it toggles |
| P1 | The HUD couldn't be collapsed | Requirement | Yes: animated expand/collapse, remembered per device |
| P1 | Goals was a flat list with no long-term progression | Baseline goals | Yes: ambition ladder from server counters, then ready / path / next / completed |
| P1 | No email, no recovery, no password change; login by username only | Code (`app.ts`) | Yes: see `SECURITY_REVIEW.md` |
| P1 | Five tier-C venues looked enterable but only opened a list | Venue audit | Yes: Wenex Kitchen, Asia Town, The Blackbox, the FIC office and Creekside Auto Works now have rooms; open-air places say so |
| P1 | No community paid tasks | Requirement | Yes: escrow-backed tasks (server, UI, 8 tests) |
| P1 | Production could run on PGlite or offer sandbox billing | `config.ts` | Yes: production guards |
| P2 | Bank lookup revealed private usernames; one-way blocking | Code | Yes (S1, S11 in the security review) |
| P2 | No CSP; once a CSP was added, it blocked GLTF textures | Live console | Yes: CSP with `connect-src blob:` |
| P2 | Chat close crashed the UI (`u is not a function`) | Live page error | Yes: effects with block bodies |
| P2 | Migrations weren't safe under concurrent PostgreSQL starts | Code | Yes: an advisory lock and a single transaction |

## Remaining risks (see the security review and deployment readiness for detail)

- Email delivery isn't implemented: recovery shows "not set up yet".
- Next.js and PostCSS advisories need a Next 16 upgrade (not applied automatically).
- One game-server instance only (in-memory realtime state).
- Touch was tested with browser emulation only, never on a physical phone.
- Hosting, domains and the production database are undecided.
- The REA study covered only public, logged-out pages; logged-in LagosLife screens weren't observed.

## Verification

All of these commands, browser runs and screenshots are recorded in the final report:
- `npm run check`
- `npm run test:pg`
- `npm run build`
- `npm run e2e`
- the live walkthroughs at 1440×900, 1366×768, 390×844 and tablet size
