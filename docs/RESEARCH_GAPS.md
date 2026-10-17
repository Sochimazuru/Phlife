# Research Gaps — what the public evidence cannot tell us

These questions about LagosLife remain open. Answering most of them would need **legitimate authenticated
access** (a normal player account used under the site's Terms), which this study deliberately did not use.

## Requires an account (not attempted)

| Question | Why it matters for PHLife | How it could be answered legitimately |
|---|---|---|
| What a new player sees after sign-up (onboarding, tutorial, starting cash) | First-session design benchmark | Create an account, play as a normal user, take notes |
| Real wage/price levels and progression speed | Economy balancing reference | Normal play over several days |
| How careers are joined and promoted (tests? time? XP?) | Career design | Normal play |
| Whether governor policies change prices, taxes or payouts | Governance design | Observe before/after a policy change while playing |
| How multiplayer movement looks to other players (latency, interpolation) | Realtime design | Two accounts in the same venue |
| Moderation flow for reports, blocks and chat filtering | Safety design | Read in-game help; never test by abusing |
| Top-up pack prices and real-money exchange rate | Monetisation benchmarking | The purchase screen (no purchase needed) |
| Casino odds, limits, spend controls | Responsible-design comparison (PHLife excludes casino) | Not pursued |

## Not answerable from the outside at all

* Server architecture, database, anti-cheat, and how much of the save state the server trusts.
  (`lagos-life-save` in localStorage plus `/api/save` suggest a client save is synced; we cannot see the
  validation.)
* Whether the "69k online" and visit counters are measured or presentational.
* Retention and deletion practice versus the privacy policy's claims; fingerprinting details.
* Actual revenue split between top-ups, billboards, sea plots and partnerships.

## Units and semantics left unresolved in public feeds

* `/api/ads` `price: 250000`, `days: 7`. The client code labels the price `.ngn`, but whether this is naira or
  kobo, and real or game currency, is not stated.
* `/api/sea` `price: 500`, `days: 7`. Per cell per week is likely but not confirmed.
* `/api/gov` `governor.policy` is a short code (4 characters); its meaning is not in public data.
* Ledger tags `game`, `luck`, `srv` on transaction kinds; their meaning is not documented.

## Evidence limits of the methods used

* Static analysis covered only the 48 scripts loaded by the logged-out homepage. Code for other screens
  (other cities' maps, in-venue screens) may be lazy-loaded and was not inspected.
* REA reported `cleanup_incomplete` on one scenario (return to homepage); the page and browser were unaffected.
* Screenshots were taken in headless Chromium using software WebGL; the first one rendered only part of the
  viewport.
* Cultural research sources vary in quality; low-quality sources are flagged in
  `PORT_HARCOURT_WORLD_GUIDE.md` and were not used for factual claims.

## Decision

PHLife does not need answers to these gaps to proceed. Its economy, careers and governance are designed from
first principles (see `GAMEPLAY_AND_ECONOMY.md`) and balanced through PHLife's own tests and telemetry.
