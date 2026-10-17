# Port Harcourt Location Research

How PHLife's compressed city relates to real Port Harcourt. The playable map is ~760 × 440 m; distances
for fares are shown in "city km" (100 m of street = 1 km). Every place is labelled in-game as **real**,
**inspired** (a real place's role/location, original design) or **fictional**.

| In-game place | Real reference | What we used | Source(s) | Label |
|---|---|---|---|---|
| Port Harcourt International Airport (in-game) | Port Harcourt International Airport (DNPO), Omagwa, operated by FAAN | Location north-west of the city along the East–West axis; single runway **03/21**, 3,001 m × 60 m (ours is compressed to 190 m with heading 030°) | acukwik.com/Airport-Info/DNPO; imibo.com/airports/dnpo | inspired |
| University of Port Harcourt (Uniport), Choba (in-game) — renamed 17 Oct 2026 from "Choba Campus" | University of Port Harcourt, East/West Road, Choba | Campus on the East–West Road; not affiliated | Wikipedia; uniRank; Times Higher Education | inspired |
| Aba Road | Aba Road (Rumuomasi–Rumuola corridor) | A major dual carriageway with recreation and civic places; the flyover over its junction is original | Wikipedia (Pleasure Park, Aba Road between Rumuomasi and Rumuola, near Bori Camp) | inspired |
| Garden City Mall | Port Harcourt Mall (1 Azikiwe Road) exists | Only the idea of a city mall; name, building and location are fictional | city guide listing | fictional |
| Garden Crest Estate | Secure high-end PH estates as a type | Original name, layout and villas | — | inspired (original) |
| Financial Integrity Commission (fictional) | EFCC has a Port Harcourt zonal command | Only the existence of an anti-corruption office; no public address was found, so the in-game office is fictional and gives literacy/scam-awareness sessions only | efcc.gov.ng news | fictional |
| Freedom Park (fictional) | No Freedom Park found in Port Harcourt (Freedom Park is in Lagos; another in Pretoria) | Appears exactly once and is labelled fictional | search of public sources | fictional |
| New Creek Layout, GRA, keke park, waterfront | Old/New GRA; keke as common transport; waterfront communities | Atmosphere only (compounds, keke, stilt houses), not a specific street | Wikipedia (GRA); The New Humanitarian / Africa Check (keke); Amnesty, e-architect, AAAS (waterfront) | inspired |
| Hospital, police division, hotel, radio, arena, club, gym, salon, viewing centre, church, mosque, mechanic | — | Generic city services with original names | — | fictional |

**Faith places** are presented respectfully: free, optional activities (service, prayers, community lunch,
volunteering) with no rewards tied to belief.

**Not claimed:** exact street addresses, real business names, real prices, live flight data. Flight fares and
times are in-game values; Abuja and Lagos are compact arrivals-hall scenes.

## Added in v3 (16 Oct 2026): the eastern district on "Peter Odili Road"

Checked with public web sources on 16 Oct 2026. Real names are used as the user asked; everything the game
shows beyond the name and general location (layouts, house designs, prices, menus, activities) is original
and fictional, and each place's in-game description says so. No opening hours, phone numbers, owners or
affiliations are shown. Geography is compressed: these places sit together on one in-game road, while in
reality they are spread across Eliozu, Trans-Amadi, Old GRA and GRA Phase 3.

| In-game place | What the sources say | What we used | Source(s) | Label |
|---|---|---|---|---|
| **NAF Harmony Estate** (sales office + 16 duplexes) | Nigerian Air Force Housing Cooperative development in Eliozu, Port Harcourt; described as secure, with tarred roads, perimeter fencing and access-control gates; agents place it near the Eliozu flyover; plots and 4–5-bed detached duplexes listed | Gated estate with a uniform cooperative look (cream walls, pitched roofs), palm-lined Harmony Drive and "Road 21" (a listing gives a Road 21 address). 8 homes listed for sale, most also for weekly rent. No military insignia. | nairametrics.com/?p=409257; nigeriapropertycentre.com (Eliozu listings); airforce.mil.ng news | inspired |
| **RivTaf Golf Estate** | Joint venture of the Rivers State government and Taf Nigeria Homes in Trans-Amadi, off Peter Odili Road; ~25–40 ha; apartments, terraces and duplexes; 9-hole golf course, clubhouse, pool, tennis | White villas and cheaper terraced duplexes on Golf Drive, a clubhouse with pool, and a compressed golf course with five greens and bunkers. 9 homes listed (terraces also for weekly rent). | thisdaylive.com (2016); businessday.ng; dailytrust.com; nigeriapropertycentre.com | inspired |
| **Reef Court Estate** | Sources spell it **Reef Court** (the brief said "Reef Courts"). Gated development off Peter Odili Road, Trans-Amadi; developer called it "a fortress"; 4-bed duplexes with BQ, clubhouse and children's park in listings | Compact, high-walled estate (3.2 m wall, paved compound), 5 modern/classic 4-bed duplexes with BQ, sale only; children's playground and pool. | businessday.ng (2022); nigeriapropertycentre.com (Trans-Amadi listings) | inspired |
| **Port Harcourt Pleasure Park** | Public park on Aba Road between Rumuomasi and Rumuola, between Bori Camp and the Air Force junction | Lawns, paths, a fountain, a Ferris wheel, playground and stalls. Placed beside Peter Odili Road on our compressed map (not on our Aba Road). Prices fictional. | en.wikipedia.org/wiki/Port_Harcourt_Pleasure_Park; connectciti.com | inspired |
| **Asia Town** | Asian-fusion restaurant and event centre at 38 Forces Avenue, Old GRA (Asia Town Nigeria Ltd) | Name and type only; a small original restaurant building with a terrace on our "Woji Road". Menu and prices are fictional; no affiliation; hours not shown. | asia-town.upmenusite.com; connectciti.com; finelib.com | real (name) |
| **Wenex Kitchen** | **Not independently verified** — a web search found no listing. The address used is the one supplied for this project: 17 Woji Road, GRA Phase 3 | Name and the supplied address in the description; restaurant counter with fictional menu/prices. | user-supplied; search on 16 Oct 2026 found nothing | real (as supplied) |
| **The Blackbox (fictional lounge)** | No Port Harcourt venue called Blackbox could be found (results were clubs in other countries) | Fictionalised: an original black-box lounge with a door terrace; labelled fictional | search on 16 Oct 2026 | fictional |

Estate homes are server-side listings (`packages/shared/src/property.ts`: estate id, lot/house id, door
position, price, rent, tier, house type) on lots in `packages/shared/src/world/east.ts`. Ownership is
exclusive and atomic (row lock + unique constraint); two simultaneous buyers → exactly one succeeds
(`apps/server/test/city.test.ts` › estates).


## Added 17 Oct 2026: the southern belt (old city landmarks), PH Live Air

Checked with public web sources on **17 October 2026**. Confidence: **High** = official or several consistent
sources; **Medium** = consistent secondary sources; **Low** = a single or conflicting source. Placement on the
compressed map keeps the real *relative* positions we could verify, but nothing is survey-accurate: the real
city spans ~30 km; ours ~760 × 760 m. Every place card says whether a place is real (named after a verified
place), inspired (an original take on it) or fictional, and that layouts, prices, hours and events are invented.

| In-game place | What the sources say | Where we put it (and why) | Source(s) | Confidence | Label |
|---|---|---|---|---|---|
| **Rivers State University (RSU)** | Official name *Rivers State University*; at Nkpolu-Oroworukwo, Port Harcourt; established 1980 from the Rivers State College of Science and Technology; formerly *Rivers State University of Science and Technology* | Diobu side, north of Mile One (Nkpolu/Mile 3 is north of Mile 1). Not labelled "Choba" (that's Uniport). Lecture theatre is enterable (RSU lectures, library, tutoring) | rsu.edu.ng (About us); UoPeople profile | High | real (name) |
| **Mile One Market** | Mile One (Rumuwoji) Market, along Ikwerre Road, Diobu | West column on our "Ikwerre Road", opposite Isaac Boro Park | Wikipedia (Mile One Market; Diobu); BusinessDay feature | High | inspired |
| **Abonnema Wharf** | A wharf on Diobu's western waterfront, reached via Azikiwe Road; access road reported in poor condition | South-west waterfront next to Mile One, on a creek inlet | BusinessDay opinion piece | Low–Medium (no coordinates found) | inspired |
| **Isaac Boro Park** | Public park in Old GRA, opposite the Mile One flyover (some listings say Diobu axis); established 1970s per Wikipedia | Across Ikwerre Road from Mile One | Wikipedia (Isaac Boro Park; Old GRA); connectciti.com | Medium (sources differ on details) | inspired |
| **Government House, Rivers State** | Seat of the state government in Port Harcourt (Old GRA area per general references; no address verified in this pass) | Old GRA, walled, **exterior only** with a civic notice board at the gate | general references; not independently verified | Medium | real (name), exterior only |
| **Port Harcourt Golf Club** | On Forces Avenue, Old GRA (sources give 31A or 47 Forces Avenue) | On our "Forces Avenue", Old GRA | Wikipedia (Port Harcourt Golf Club); golf directories | High (street), Low (number) | inspired |
| **Obi Wali International Conference Centre** | State-owned convention centre; construction 2012, opened 2014. The Moscow Road address could **not** be verified | Township area, labelled "placement approximate"; exterior with free civic talks | Wikipedia | High (existence), Low (location) | real (name), exterior |
| **Port Harcourt Mall** | At 1 Azikiwe Road; stores, kids' area, cinema (opening date not found) | On our "Azikiwe Road" in the Township; enterable (shop) | city guide (naija.yafri.ca) | Medium | real (name) |
| **Corpus Christi Cathedral** | Catholic cathedral, seat of the Bishop of Port Harcourt; No. 1 Kaduna Street, D-Line; ≈4.7975°N 7.0039°E | On our "Kaduna Street" in D-Line; enterable (optional Mass, volunteering) | Wikipedia (cathedral; Catholic churches in PH); GCatholic | High | real (name) |
| **Yakubu Gowon Stadium (formerly Liberation Stadium)** | In Elekahia; renamed after Yakubu Gowon in 2015; home of Rivers United; capacity reported 16,000–30,000 | Elekahia, east of Old GRA. **Shown as "Yakubu Gowon Stadium (formerly Liberation Stadium)"** so both names are findable | Wikipedia; Wikidata; finelib; ThisDay (2023) | High | real (name) |
| **Waterlines** | A junction on Aba Road with a motor park used by bus companies (Waterline motor park); no public park of that name found | "Waterlines Motor Park" on Aba Road, compressed placement | transport company listings (finelib) | Medium (junction), Low (exact spot) | inspired |
| **Port Harcourt Refinery** | Port Harcourt Refining Company complex at Alesa-Eleme, ≈25 km east; two refineries (1965, 1989; 210,000 bpd combined); NNPC subsidiary; reports of minimal operation after Nov 2024 re-commissioning | Far east of the map ("Eleme side"), **viewpoint and safety briefing at the gate only — no entry** (a restricted industrial site). No operating status is claimed | Wikipedia; EPROM profile; ICIR report | High | real (name), restricted |
| **"On airport, which looks like a port for ships" → Onne Port** | Onne (Onne-Eleme) port on Ngololo Creek by the Bonny River, ≈19 km from PH, Eleme LGA: Federal Ocean Terminal + Federal Lighter Terminal, Oil & Gas Free Zone | Interpreted as **Onne Port** (the brief's description of a ship port fits; recorded here as an interpretation). South-east "port gateway" with cranes; port jobs not built | Wikipedia (Onne; NPA); BusinessDay; Guardian | High (port), interpretation **assumed** | real (name) |
| **Okrika Jetty** | Okrika jetties serve the refinery and boats across the river (Okrika Jetty B commissioned 2012; ATC jetty rebuilding 2016) | South-eastern waterfront pier; passenger boats **not built yet** | Sweetcrude Reports; Shipping Position; NDLink | Medium | inspired |
| **UPTH** | University of Port Harcourt Teaching Hospital, East–West Road opposite Alakahia Junction; founded 1980 | Beside the Uniport campus (in reality across the East–West Road at Alakahia); clinic interior | upthng.com; Wikipedia | High | inspired |
| **Port Harcourt Pleasure Park** | (already present, see above) | unchanged | | | inspired |

**Not found / not claimed:** "Waterlines Park" as a public park; a verified address for Obi Wali Centre or
Government House; current opening hours for any real place. **Game-world hours** on place cards are invented
for play and say so; entry isn't restricted by them yet.

**Airline:** *PH Live Air* (code PL) is the single user-facing name: a fictional in-game airline with no real
airline, booking partner or real tickets. Flight numbers (e.g. PL 312) and booking references (PL-XXXXXX) are
generated for the game.

### Sources (consulted 17 Oct 2026)
- https://www.rsu.edu.ng/about-us/ · https://www.uopeople.edu/?p=49700
- https://en.wikipedia.org/wiki/Yakubu_Gowon_Stadium · https://www.wikidata.org/wiki/Q1479839 · https://www.thisdaylive.com/2023/02/09/wike-approves-gowon-stadium-for-tinubus-campaign-in-rivers/
- https://en.wikipedia.org/wiki/Onne · https://en.wikipedia.org/wiki/Nigerian_Ports_Authority · https://guardian.ng/news/fg-moves-to-reposition-onne-port-for-increased-trade-at-eastern-zone/
- https://en.wikipedia.org/wiki/Corpus_Christi_Cathedral_(Port_Harcourt) · https://en.wikipedia.org/wiki/List_of_Catholic_churches_in_Port_Harcourt · https://gcatholic.org/churches/africa/2977
- https://www.finelib.com/listing/G-Agofure-Motors/69311/ (Waterlines junction)
- https://en.wikipedia.org/wiki/Obi_Wali_International_Conference_Centre
- https://en.wikipedia.org/wiki/Isaac_Boro_Park · https://en.wikipedia.org/wiki/Old_GRA,_Port_Harcourt · https://connectciti.com/listing/isaac-boro-park
- https://en.wikipedia.org/wiki/Mile_One_Market,_Port_Harcourt · https://en.wikipedia.org/wiki/Diobu,_Port_Harcourt · https://businessday.ng/life/article/mile-1-diobu-a-day-in-the-heart-of-port-harcourt/
- https://en.wikipedia.org/wiki/Port_Harcourt_Refining_Company · https://eprom.com.eg/portfolio/port-harcourt-refining-company-phrc/ · https://www.icirnigeria.org/?p=240415
- https://naija.yafri.ca/the-best-shopping-places-in-port-harcourt/ · https://sweetcrudereports.com/alison-madueke-charges-okrika-community-to-protect-oil-facilities/ · https://ndlink.org/nddc-resumes-work-okrika-borokiri-road-port-harcourt/
- https://en.wikipedia.org/wiki/University_of_Port_Harcourt_Teaching_Hospital · https://upthng.com
- https://en.wikipedia.org/wiki/Port_Harcourt_Golf_Club
