# Story and onboarding

All player-facing copy is written by hand for PHLife. Nothing is generated at runtime, and there is no AI chat or AI-written dialogue. The voice is Nigerian English: warm, plain and specific. Pidgin is used sparingly, for local colour (a placeholder like "Come through, I dey here" in the share box), never as a costume.

## What actually happens (the flow the copy describes)

1. **Landing (`/`).**
   - Headline: *Make a life in Port Harcourt.*
   - Supporting line: *Explore the city, find your people, build a career and make a place of your own.*
   - Four claims, each true in this build: *A place of your own*, *Work your way up*, *Real people*, *Get around*.
   - The footer is honest about money: "Naira in PHLife is game money: it has no cash value and can't be withdrawn."
2. **Create your account.**
   - Username: *Your name in the city. Other players see it.*
   - Email: *Private. Only used to recover your account.*
   - Password, with live checks: at least 8 characters, not a common password, no username in it. Then confirm the password.
   - Sign in accepts the username or the email.
3. **Your look** (`/create`, step 1).
   - Heading: *How do you want to look?*
   - Line: *You'll appear as @username. You can change your hair and clothes later.*
   - Starting state, stated plainly: *You start in a rented self-con room in New Creek Layout with ₦15,000 and a week's rent paid.* This matches the server's `STARTING_CASH`, `RENT_PERIOD_DAYS` and the `selfcon` home.
4. **Your path** (step 2).
   - Heading: *What do you want to build in PH?*
   - Line: *Your answers shape your first goals, not your future. The city stays open to you.*
   - Five questions, one at a time. The first is clearly authored scene-setting, not a real-time claim: *It's a free Saturday in PH. Where are you?*
5. **Suggestion.**
   - A dark card: *Suggested for you: Entrepreneur. Because you chose "Running my side business" and "My own business".*
   - The reasons are the two answers that gave that path the most points. Points come only from answers, never from appearance.
   - Below it, six path cards and seven ambitions. Any of them can be picked, and nothing is locked.
6. **Loading.** One calm label, *Getting your home ready* (or *Loading* for returning players), with a thin progress line. After 45 seconds it adds: *This is taking longer than usual…* with Try again and Back.
7. **Home first.** New players arrive inside their room. The first goal for their path is pinned in Goals under *Your path*, and the ambition's next milestone sits at the top.

There is no jetty arrival scene. Older copy that said "Your PH story starts at the waterside" and "You arrive at the New Creek jetty" was removed, because the build starts players at home.

## Life paths (choose one; change any time in Settings)

| Path | Blurb | First goal (real mission) |
|---|---|---|
| Creator | Build an audience: stream from home, host radio segments, grow your following. | Go live: stream from home or host a segment at Creek FM |
| Student | Study at Choba Campus, attend lectures and work toward graduating. | First lecture at Choba Campus |
| Entrepreneur | Run a stand, grow it into a kiosk, register a company, buy property. | Open for business: buy stock and run your stand |
| Professional | Steady shifts at the yard, promotions, and a name people trust. | First shift at the Logistics Yard |
| Entertainer | Own the dance floor, catch every show, be seen around town. | Own the floor: dance at Pulse Lounge |
| Hustler | A bit of everything: gigs, shifts and paid tasks across the city. | Side hustle: a freelance gig or an apprentice shift |

## Ambitions and milestones

Each milestone is counted on the server from real tables (`services/ambition.ts`), never from client numbers. Goals shows the next milestone, what to do next, and a progress bar where the target is more than 1.

| Ambition | Milestones (in order) |
|---|---|
| A creator people follow | Go live once → 50 followers → host a radio segment → 500 followers → 5,000 followers |
| A business mogul | Run your stand → ₦100,000 saved → register a company → own a property → ₦10 million → **Billionaire** (₦1,000,000,000 in game money) |
| A respected professional | First shift → Dispatch Clerk (100 XP) → hired by a player's company → Logistics Coordinator (300 XP) → Operations Supervisor (700 XP) |
| A university graduate | Attend a lecture → 10 lectures → 30 lectures → graduate (60 lectures) |
| An entertainment personality | Dance at Pulse Lounge → 10 nights out → 200 followers → 25 dances |
| A community leader | Say hello in chat → vote in a council election → finish a task for a neighbour → visit 15 places → stand for council chair |
| Lead the city (fictional governor) | Vote in a council election → stand for council chair → **win an election** → set a council policy → serve three terms |

The "governor" ambition is honest about what exists: PHLife's top office is **chair of the community council**, with weekly terms, real votes and policies that have game effects. The ambition is labelled *fictional governor* and doesn't imply a state government.

## Goals screen copy

- Ambition card: *Your ambition*, the ambition name, a *Change* link, a step bar, *Next milestone* with a one-line "how", and *All milestones*.
- *Daily check-in*: "Day 3 of your streak · ₦1,500", or "Done for today · 3-day streak. Come back tomorrow."
- Sections: *Ready to claim* (with the button *Claim ₦1,000*), *Your path*, *Up next*, and a collapsed *Show N completed goals*.

## Wallet copy

- *Earn it in the city; spend it in the city. It can't be withdrawn.*
- With billing off: *Wallet top-ups are coming soon*, *You can keep playing and earning game money in the city. Nothing here costs real money.*, then the package names as a preview only (Soft Life, Jolly, New Taker, Agba Baller), and *Billing is not configured yet.*
- Statement titles come from `ledgerText.ts`: *Starting allowance*, *Ride fare*, *Transfer from Ada*, *Goal reward*, *Cityboy reward*, *Home item purchase*, *Task payment* and so on. Unknown entries show as *Game transaction*.

## Chat and system notes

- Room note: *You're in Pulse Lounge. 3 other people are here.* (or *Nobody else is here right now.*)
- Empty room: *It's quiet here. Say hello. Everyone in this room will see it.*
- Rules line: *No links or phone numbers. Tap a name to report or block.*
