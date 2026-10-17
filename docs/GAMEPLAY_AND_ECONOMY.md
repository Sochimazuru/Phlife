# Gameplay and Economy Design

All values live in `packages/shared/src/catalog.ts` and `packages/shared/src/rules.ts`. This document
explains them. If the two disagree, the code is authoritative and this document is a bug.

## Currency

* **₦ game money**, stored as whole naira in a `BIGINT` column. It is fictional, cannot be bought, cannot be
  cashed out.
* Starting balance: ₦15,000.

## Needs

| Meter | Range | Goes down | Goes up |
|---|---|---|---|
| Energy | 0–100 | Earning actions (15–25 each) | +1 every 2 minutes passively (computed on the server from timestamps); resting at home; some food |
| Fullness | 0–100 | Earning actions (8–15 each) | Food |

* Fullness below 25: you are **hungry** and earnings are reduced by 25%.
* You cannot do an action that would take energy or fullness below 0.

## Food (Mama Ibiere's Bole Spot)

| Item | Price | Fullness | Energy |
|---|---|---|---|
| Roasted corn & ube | ₦600 | +15 | 0 |
| Bole & fish with pepper sauce | ₦1,500 | +35 | +5 |
| Native soup & eba | ₦2,500 | +60 | +10 |

## Home and rent

| Home | Weekly rent | Decor slots | Rest restores |
|---|---|---|---|
| Self-con room | ₦7,000 | 4 | +30 energy |
| Room & parlour | ₦15,000 | 6 | +45 energy |
| 2-bedroom flat | ₦35,000 | 9 | +60 energy |

* Rent is paid in weeks. `rent_paid_until` advances by 7 days per payment; you can prepay at most 2 weeks
  ahead.
* Moving to another home costs one week of its rent up front, which also starts a fresh paid period.
* Overdue rent: you cannot rest at home until you pay. Decorations are never confiscated.
* Rest cooldown: 30 minutes.

## Path 1 — Employee (Riverline Logistics Yard)

Work a shift: −25 energy, −15 fullness, 10-minute cooldown, +20 XP.

| Rank | XP needed | Pay per shift |
|---|---|---|
| Yard Assistant | 0 | ₦3,000 |
| Dispatch Clerk | 100 | ₦4,500 |
| Logistics Coordinator | 300 | ₦6,500 |
| Operations Supervisor | 700 | ₦9,000 |

## Path 2 — Digital freelancer (Creekside Co-Work Hub)

* Gigs need **data credits**. A data bundle costs ₦1,200 and gives 5 credits; one gig uses 1 credit.
* Level from XP: L1 0, L2 80, L3 250, L4 600.
* Pay = base × (1 + 0.1 × (level − 1)).

| Gig | Min level | Energy | Fullness | Base pay | XP |
|---|---|---|---|---|---|
| Design a flyer for a buka | 1 | 15 | 8 | ₦2,000 | 15 |
| Run a week of social posts | 2 | 18 | 10 | ₦3,500 | 20 |
| Fix a small business website | 3 | 22 | 12 | ₦6,000 | 30 |

Gig cooldown: 5 minutes.

## Path 3 — Small business (bole stand)

* Stock is bought at **Creek Market**: plantain ₦800, fish ₦1,200, pepper-sauce kit ₦300 (per unit).
* A **stand session** uses 2 plantain + 2 fish + 1 pepper kit (₦4,300 of stock at list price). It costs −20
  energy and −10 fullness, has an 8-minute cooldown and gives +25 XP.
* Revenue = ₦6,000 × tier multiplier × (1 + 0.08 × (level − 1)).
* Level from XP: L1 0, L2 100, L3 300, L4 700.

| Tier | Upgrade cost | Requires level | Multiplier |
|---|---|---|---|
| Roadside stand | — (start) | 1 | 1.0 |
| Kiosk | ₦25,000 | 2 | 1.4 |
| Canteen | ₦80,000 | 4 | 2.0 |

Margin at L1 stand: ₦6,000 − ₦4,300 = ₦1,700, the lowest margin of the three paths. Business pays off through
levels and upgrades (canteen at L4 ≈ ₦14,880 revenue per session).

## Cosmetics

Outfits are equipped from the wardrobe. Decorations are placed in home slots.

| Outfits | Price | Decor | Price |
|---|---|---|---|
| Plain tee (starter) | free | Rechargeable lamp | ₦2,500 |
| Hi-vis work overall | ₦4,000 | Plastic chairs (set) | ₦3,000 |
| Tech hoodie | ₦5,500 | Standing fan | ₦4,000 |
| Ankara shirt | ₦6,000 | Potted plant | ₦2,000 |
| Etibo shirt & wrapper | ₦12,000 | Wall clock | ₦3,500 |
| Owambe lace | ₦18,000 | Woven rug | ₦5,000 |
| | | Riverfront painting | ₦7,500 |
| | | Mini fridge | ₦18,000 |

## Missions (one-time)

| Mission | Condition | Reward |
|---|---|---|
| First taste | Buy any food | ₦1,000 |
| Clock in | Complete any earning action | ₦1,500 |
| Make it home | Place a decoration | ₦1,000 |
| Hello neighbours | Send a chat message | ₦500 |
| Good tenant | Pay rent | ₦1,000 |
| Fresh fit | Equip a non-starter outfit | ₦1,500 |
| Three hustles | Do one action on each path | ₦3,000 |

Conditions are checked by the server from stored counters. A reward can be claimed once (enforced by a unique
database key).

## Daily check-in

* Once per calendar day in West Africa Time (UTC+1).
* Reward = ₦1,000 + ₦250 × min(streak − 1, 6) (₦1,000 to ₦2,500). The streak resets if a day is missed.

## Transfers (send money)

* ₦100 to ₦50,000 per transfer; at most 5 transfers per WAT day; cannot send to yourself.
* Atomic: the debit, the credit and both ledger rows commit together or not at all.

## Community Council (governance)

* Weekly term. Any player may stand (fee ₦5,000). One vote per player per term.
* At term end the top vote-getter becomes chair and chooses one policy:

| Policy | Effect (applied in server price calculation) |
|---|---|
| Status quo | None |
| Market levy relief | Market stock prices −10% |
| Data subsidy | Data bundle −20% |
| Yard overtime | Employee shift pay +10% |

## Balancing notes

* An L1 employee earns ₦3,000 per shift. With energy regenerating at 30/hour, a steady player can work about
  one shift per hour plus rests, so weekly rent of ₦7,000 needs about 3 shifts. That keeps rent meaningful
  without being punishing.
* Daily check-ins (≤ ₦2,500) are under one shift's pay, so playing beats logging in only.
* Every earning action has a cooldown, which caps output from scripted clients. All limits are enforced
  server-side.
