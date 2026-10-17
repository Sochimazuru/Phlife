# PHLife — Product Specification

## Vision

**PHLife** is a free, multiplayer life-simulation game set in a fictional, Port Harcourt–inspired
waterfront neighbourhood. You arrive with a small bag, a rented single room and no reputation. You hustle,
learn, help neighbours and build a life, one shift, gig or plate of bole at a time.

Tagline: *"Your PH story starts at the waterside."*

## Target audience

* Primary: Nigerians aged 16–35, especially in Rivers State and the wider South-South, on mid- to low-end
  Android phones with metered data.
* Secondary: the Nigerian diaspora who want a warm, funny, recognisable slice of home.
* Rating target: suitable for teenagers. There is no gambling, crime-as-gameplay, dating or alcohol-centred
  mechanics in v1.

## Player fantasy

"I came with nothing, and now people in the neighbourhood know my name." Upward mobility through honest
hustle: a steady job at the logistics yard, freelancing from a co-working hub, or growing a roadside bole
stand into a canteen.

## Core loop

1. **Check needs**: energy and fullness.
2. **Earn** through one of three paths (shift, gig, stand session). Each action costs energy and fullness and
   has a short cooldown.
3. **Spend** on food, rent, data, stock, outfits and room decor.
4. **Progress**: path XP gives promotions or levels, which give better pay or new options.
5. **Socialise**: see neighbours walking around, chat, vote for the community chair.
6. **Return tomorrow**: daily check-in streak, rent due date, new missions.

## First session (about 10 minutes)

1. Entry screen → create account (username + password) → character creator (name, body, skin tone, hair,
   outfit colour).
2. Spawn at the jetty with ₦15,000 game money, full energy and one week's rent paid.
3. Missions panel guides you: *eat at Mama Ibiere's*, *do your first earning action*, *place a decoration*,
   *say hello in chat*, *pay rent*, *wear a new outfit*. Each pays a small reward.
4. You pick a path by doing it. You can do all three; they level independently.
5. Daily check-in is offered on the first visit of each day (West Africa Time).

## Progression systems

| Path | Venue (fictional) | Earning action | Progression |
|---|---|---|---|
| Employee | Riverline Logistics Yard | Work a shift | Rank ladder: Yard Assistant → Dispatch Clerk → Logistics Coordinator → Operations Supervisor |
| Digital freelancer | Creekside Co-Work Hub | Complete a gig (needs data credits) | Levels unlock better gigs |
| Small business | Bole stand (stock from Creek Market) | Run a stand session (consumes stock) | Levels + stand upgrades: Stand → Kiosk → Canteen |

Homes: Self-con room → Room & parlour → 2-bedroom flat (higher rent, more decor slots, better rest).

## Economy principles

Full detail in `GAMEPLAY_AND_ECONOMY.md`.

* All money is fictional **game money** (₦ shown with a "game money" label). It cannot be bought or cashed
  out in v1.
* Every balance change is a server-side ledger entry. The client never sends amounts it is owed.
* Sinks (food, rent, data, stock, upgrades, cosmetics) are balanced against faucets (wages, gigs, sales,
  missions, daily rewards).
* No pay-to-win. Any future purchases are cosmetic only.

## Multiplayer and social design

* Small rooms of up to 20 players in the neighbourhood, plus overflow rooms. The server owns positions.
* Room text chat: rate-limited, length-capped, word-filtered. You can block (hide) or report a player.
* Community Council: a weekly elected chair picks one policy from a fixed list, and each policy has a
  defined, testable effect on prices or pay.

## What makes PHLife different from LagosLife

| LagosLife | PHLife |
|---|---|
| Many cities, breadth-first | One deep PH neighbourhood; districts added gradually |
| 3D, multi-MB first load | Light 2D. Target: playable under 1.5 MB of JavaScript on a 3G connection |
| Polling-based presence (inferred) | Real-time WebSocket rooms |
| Purchasable currency usable in casino/betting | No gambling of any kind; no currency sales |
| Real brands in world | Only fictional businesses and characters |
| Crime, jail, paternity tests | Community, work and enterprise; teen-appropriate |
| Governance effects unclear | Every council policy has a documented effect, covered by tests |
| Soft-delete only | Minimal data (no email needed for MVP); hard delete planned |

## Monetisation principles (future, disabled by default)

* Cosmetic-only purchases (outfits, decor), priced transparently in real currency, verified server-side via
  the provider's official API, behind the `PAYMENTS_ENABLED=false` flag.
* Never sell game money, power, loot boxes or random rewards.
* Clearly labelled sponsored placements on a community board. No targeting from outside browsing.

## Safety, moderation and privacy

* Collect the minimum: username, password hash, game state. No email, phone or location in the MVP.
* Passwords hashed with scrypt; session tokens stored only as SHA-256 hashes; httpOnly cookies.
* Chat: filtered, rate-limited, length-capped; reports stored with context; block list enforced server-side.
* No DMs in v1 (lower grooming and harassment risk); added later with reporting and safety tooling.
* Game data is never sold. No ad trackers.

## Mobile-first performance goals

* First load under 1.5 MB of JavaScript after gzip (Phaser is the largest dependency).
* 30 fps on a mid-range Android phone; network snapshots at 10 Hz, about 1 KB each with 20 players.
* All menus usable at 360×640 with touch targets of at least 44 px; keyboard accessible on desktop.
