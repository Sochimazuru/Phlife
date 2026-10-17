# Feature Matrix — LagosLife reference vs PHLife plan

Confidence: **C** confirmed · **CE** code evidence only · **I** inference · **U** unknown.
Logged-out: could the feature be studied without an account? (Y / P partly / N).
Complexity: L / M / H. Priority: MVP · Next · Later · Exclude.
PHLife status mirrors `FEATURE_STATUS.md`: ✅ implemented & tested, 🟨 implemented but not covered by an automated test, 🟡 partial, ⏳ planned, ⛔ excluded.

## A. World and navigation

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| City map | C | Y | 3D district "New Creek Layout": GRA compounds, avenue, market, industrial yard, waterfront (Three.js) | H | MVP | ✅ |
| Venue list / quick travel | C | P | Venue markers + "Places" list that walks/teleports you to the door | L | MVP | ✅ |
| Movement | U | N | Keyboard, click/tap-to-move; server-validated positions | M | MVP | ✅ |
| Neighbourhood homes on map | C | Y | Shared housing blocks on the map; per-player room interior | M | MVP | ✅ (room interior) |
| Multiple cities | CE | N | Additional PH districts (Trans-Amadi-inspired industrial zone, island jetty) | H | Later | ⏳ |
| Intercity travel | CE | N | Excluded at launch; PH-only focus | H | Exclude (v1) | ⛔ |
| Day/night | I | — | Day/night lighting from server clock, lit windows, lamp light pools | L | Next | ✅ (visual check) |
| Weather/events (rain, flood) | CE | N | Rainy-season event affecting fares and stall sales | M | Later | ⏳ |
| PWA / installable | C | Y | Web manifest + responsive UI | L | Next | ✅ responsive · 🟨 install |

## B. Characters and homes

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| Account (email/password) | CE | N | Username + password (scrypt), httpOnly session cookie | M | MVP | ✅ |
| Password reset / email | CE | N | Needs email provider | M | Later | ⏳ |
| Captcha / bot defence | C | Y | Rate limiting now; Turnstile-style captcha behind config | M | Next | 🟡 rate limits only |
| Avatar appearance | C | Y | Body, skin tone, hair, outfit colour/pattern | M | MVP | ✅ |
| Outfits by context | C | Y | Wardrobe of owned outfits, equip one | L | MVP | ✅ |
| Home tiers | CE | N | Self-con room → Room & parlour → 2-bed flat | M | Next | ✅ |
| Furnishing/decor | CE | N | Room with decor slots, buy & place decorations | M | MVP | ✅ |
| Inventory | U | N | Item inventory (outfits, decor, business stock) | M | MVP | ✅ |
| Skills & career titles | CE | N | Per-path XP, levels and titles | M | MVP | ✅ |
| Public profile | I | N | Profile card on tap: name, look, path titles, block/report | L | Next | ✅ |

## C. Economy and progression

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| Central ledger | CE | N | `ledger` table; every balance change is one atomic row with idempotency key | M | MVP | ✅ |
| Jobs / salaries | CE | N | Employee path at a fictional logistics yard; shifts pay wage by rank | M | MVP | ✅ |
| Freelance gigs | CE | N | Digital freelancer path at a co-working hub; gigs need data bundle | M | MVP | ✅ |
| Small business | CE | N | Bole & fish stand: buy stock at market, run sales, profit by skill | M | MVP | ✅ |
| Food / hunger / energy | CE | N | Energy + hunger meters; buka meals | L | MVP | ✅ |
| Rent | CE | N | Weekly rent with due date; overdue blocks home rest | M | MVP | ✅ |
| Bills, tax | CE | N | Data bundle as recurring cost (MVP); tax via governance policy | M | Next | 🟡 (data) |
| Loans | CE | N | Cooperative-style "contribution" (esusu) savings circle | H | Later | ⏳ |
| Insurance | CE | N | — | H | Later | ⏳ |
| Property / business ownership | CE | N | Stand upgrades (stand → kiosk → canteen) | M | Next | ✅ (stand upgrade) |
| Hiring staff | CE | N | Hire an assistant for passive stand income | M | Later | ⏳ |
| Transfers | CE | N | Send money to another player, atomic, limits | M | Next | ✅ |
| Missions / streaks | CE | N | Starter missions + daily check-in with streak | M | MVP | ✅ |
| Achievements / goals | CE | N | — | M | Later | ⏳ |
| Gem hunt | CE | N | — | L | Exclude | ⛔ |

## D. Social and multiplayer

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| Presence / online count | C | Y | Real-time player list per room | L | MVP | ✅ |
| Shared space | I (polling) | N | WebSocket rooms (≤ 20 players) with authoritative positions | H | MVP | ✅ |
| Public chat | CE | N | Room chat, rate-limited, length-capped, word filter | M | MVP | ✅ |
| Block / report | CE | N | Block hides a player's chat from you; report stored for moderation | M | MVP | ✅ |
| DMs, voice | CE | N | — | H | Later | ⏳ |
| Friends | CE | N | Friend requests | M | Next | ⏳ |
| Home visits | CE | N | Visit another player's room (read-only) | M | Next | ⏳ |
| Dating / marriage / family | CE | N | Not planned for v1 (moderation and age-safety cost) | H | Exclude (v1) | ⛔ |
| Group events | CE | N | Community events (e.g. a bole festival weekend with boosted stand sales) | M | Later | ⏳ |

## E. Transport and city systems

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| Local transport fares | CE | N | Keke fare to the logistics yard (commute cost); 3D keke park and ambient kekes exist | L | Next | 🟡 visual only |
| Transport business | CE | N | Own a keke route (business path tier) | H | Later | ⏳ |
| Markets / food venues | C | Y | Creek market (stock), Mama Ibiere's bole spot (food) | L | MVP | ✅ |
| Health, education, worship | C | Y | Clinic, training centre for skills | M | Later | ⏳ |
| Governance (display) | C | Y | Community council chair election | M | Next | ✅ |
| Governance (policy effects) | U | N | Chair chooses one policy from a fixed list with **testable** effects (e.g. market levy, data subsidy) | M | Next | ✅ |
| Crime / jail / bail | CE | N | Excluded (do not gamify crime/arrest in v1) | H | Exclude | ⛔ |

## F. Monetisation and community

| Feature | Conf. | Logged-out | PHLife equivalent | Cx | Priority | PHLife status |
|---|---|---|---|---|---|---|
| Real-money top-up | C (terms) | N | **Disabled.** Future cosmetic-only purchases via provider API, server-verified, behind flag | H | Later | ⛔ (flagged off) |
| Billboards / paid placements | C | Y | In-world community notice board (free, moderated); paid placement later & labelled | M | Later | ⏳ |
| Sea plots | C | Y | — | M | Exclude | ⛔ |
| Music promotion | CE | N | "Creek Radio" local-artist showcase (free, curated) | M | Later | ⏳ |
| Referrals | CE | N | Invite code giving cosmetic reward only | L | Later | ⏳ |
| Casino / betting / lotto | CE | N | **Excluded entirely** | — | Exclude | ⛔ |

## G. Platform and operations

| Aspect | LagosLife | PHLife |
|---|---|---|
| Rendering | Three.js 3D, ~4 MB JS | Three.js 3D (direct engine), CC0 Kenney kits + original PH props, ~1.2 MB gzip of models; 2D Phaser fallback without WebGL |
| Realtime | Polling (inferred) | WebSocket, server-authoritative, 10 Hz snapshots |
| Persistence | Server + localStorage save | PostgreSQL (PGlite locally); no game state in the browser |
| Auth | Email/password, PIN, captcha | Username/password (scrypt), hashed session tokens, signed short-lived realtime tickets |
| Privacy | Soft-delete, fingerprinting | Minimal data (no email in MVP), hard account deletion planned, no fingerprinting |

## Coverage summary

| Area | Reference features catalogued | Confirmed logged-out | Code evidence only | Unknown |
|---|---|---|---|---|
| A World & navigation | 9 | 5 | 3 | 1 |
| B Characters & homes | 10 | 3 | 5 | 2 |
| C Economy & progression | 15 | 0 | 15 | 0 |
| D Social & multiplayer | 9 | 1 | 7 | 1 |
| E Transport & city | 7 | 3 | 3 | 1 |
| F Monetisation | 6 | 3 | 3 | 0 |
| **Total** | **56** | **15** | **36** | **5** |

Most economic and social systems could be catalogued only from code evidence. They cannot be verified
without legitimate authenticated access (see `RESEARCH_GAPS.md`).
