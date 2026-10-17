# Port Harcourt World Guide

PHLife is **inspired by** Port Harcourt and Rivers State. Its setting, *New Creek Layout*, is a fictional
neighbourhood. Real places inspire the mood but are not reproduced. Every business and character is
invented; no real brand, logo or person is used or implied to endorse the game.

## Facts we rely on (with sources)

| Fact | Use in PHLife | Source |
|---|---|---|
| Port Harcourt was founded in 1912 in an area inhabited by Ijo (Ijaw) and Ikwerre people, and became a port after the rail link to the Enugu coalfields opened in 1916. It is the capital of Rivers State and a leading industrial centre; petroleum exports since 1958. | Background lore, loading-screen facts | [Britannica — Port Harcourt](https://www.britannica.com/place/Port-Harcourt); [Britannica — Rivers](https://www.britannica.com/place/Rivers) |
| Bole (roasted plantain), usually with grilled fish and spicy pepper sauce, is a signature PH street food. An annual Bole Festival began in Port Harcourt in 2016 and grew to tens of thousands of attendees. | Business path (bole stand); future "Bole weekend" event | [Bole Festival — Wikipedia](https://en.wikipedia.org/wiki/Bole_Festival); [BusinessDay 2025](https://businessday.ng/news/article/2025-bole-festival-draws-massive-turnout-boosts-culture-and-tourism/); [Guardian 2022](https://guardian.ng/saturday-magazine/food-fun-thrills-at-2022-bole-festival-in-port-harcourt/) |
| Rivers native soup (also known as fisherman soup) uses seafood such as periwinkle, prawns and crab. Onunu (pounded yam and plantain) is associated with the coastal peoples of Rivers. | Menu items at the buka | [Guardian — Street food of PH](https://guardian.ng/life/the-street-food-and-local-cuisines-of-port-harcourt/); [Guardian — Rivers native soup](https://guardian.ng/life/rivers-native-soup-odu-fulo/) |
| Mile One Market is a large multipurpose market in Diobu; Creek Road Market is near the waterfront and known for seafood. | Inspiration for the fictional *Creek Market* | [Mile One Market — Wikipedia](https://en.wikipedia.org/wiki/Mile_One_Market,_Port_Harcourt); [Arise TV — Creek Road Market](https://www.arise.tv/fubara-assures-completion-of-creek-road-market-by-january-2027/) |
| Onne port and its oil & gas free zone are a major logistics base; Trans-Amadi is an industrial layout with many oil-service firms. | Employee path at the fictional *Riverline Logistics Yard* | [Nigerian Ports Authority — Onne](https://nigerianports.gov.ng/onne); [Port Technology](https://www.porttechnology.org/news/3_billion_projects_unveiled_at_onne_port/) |
| Carniriv is Rivers State's annual December carnival, with cultural parades from the state's local government areas. | Future seasonal community event | [Carniriv — Wikipedia](https://en.wikipedia.org/wiki/Carniriv) |
| Nigerian Pidgin works as a lingua franca in Rivers State, and Port Harcourt has its own recognised variety. | Primary flavour language for NPC dialogue | [Nigerian Pidgin — Wikipedia](https://en.wikipedia.org/wiki/Nigerian_Pidgin); [APiCS — Nigerian Pidgin](https://apics-online.info/contributions/17) |
| Ikwerre (Igboid), Kalabari (Ijoid) and Okrika (Kirike) are among the languages of Rivers State. | Respectful references; we do **not** invent phrases in these languages | [Ikwerre language](https://en.wikipedia.org/wiki/Ikwerre_language); [Kalabari language](https://en.wikipedia.org/wiki/Kalabari_language); [Okrika](https://en.wikipedia.org/wiki/Okrika) |
| Port Harcourt has "Government Reserved Area" neighbourhoods: Old GRA (the colonial-era European quarter, now home to Government House) and New GRA (an upper-middle-class mixed-use area in phases). | Inspiration for the fictional walled residential quarter "New Creek GRA" | [Old GRA — Wikipedia](https://en.wikipedia.org/wiki/Old_GRA,_Port_Harcourt); [New GRA — Wikipedia](https://en.wikipedia.org/wiki/New_GRA,_Port_Harcourt) |
| Motorised tricycle taxis ("keke", from Keke NAPEP — the Yoruba word for bicycle plus the 2001 National Poverty Eradication Programme) are common public transport in Nigerian cities. | Kekes in traffic and at the keke park | [The New Humanitarian](https://www.thenewhumanitarian.org/report/101137/wild-bunch-nigerias-tricycle-taxis); [Africa Check](https://africacheck.org/fact-checks/meta-programme-fact-checks/no-nigerian-keke-napep-transport-business-not-launched-uk) |
| Port Harcourt has many self-built waterfront settlements of concrete, wood and corrugated sheets on reclaimed creek banks; several have faced large forced evictions (e.g. Njemanze, 2009). | A small timber-and-zinc waterfront community, shown as a lived-in neighbourhood. **No demolition or eviction mechanics, and no portrayal of residents as a problem.** | [Amnesty International](https://www.amnesty.org/en/latest/campaigns/2011/09/nigerias-forced-evictions-all-this-was-houses/); [e-architect / Article 25](https://mail.e-architect.com/africa/port-harcourt-slums-nigeria); [AAAS](https://www.aaas.org/page/eyes-nigeria-forced-evictions) |
| The Etibo shirt is widely worn in riverine communities; Njiri/George cloth wrappers are worn for ceremonies. Origin accounts vary. | Cosmetic "Etibo shirt & wrapper", described neutrally | [Teen Trust — Njiri attire](https://teentrust.ng/the-njiri-attire-of-ijaw-people/); [Cooper Hewitt — pelete bite](https://www.cooperhewitt.org/2015/06/22/making-is-un-doing/) |

Sources we judged low quality (AI-generated travel pages, copied guides) were **not** used for facts.
"Garden City" is a widely used nickname for Port Harcourt. We use it as a colloquial label only, not as a
historical claim.

## Language policy

* NPC lines use **Nigerian Pidgin** and Nigerian English, which are widely understood and documented.
* We do **not** write sentences in Ikwerre, Kalabari, Okrika or other Rivers languages until native speakers
  have reviewed them. A placeholder hook (`localGreeting`) exists for reviewed content.
* No ethnic stereotypes: NPC personalities are individual, not ethnic.

## Sensitive topics deliberately excluded

* **Piracy, kidnapping, oil theft and militancy.** These are real harms to real communities; they are not game
  content.
* **Gas flaring and pollution** are not trivialised. A future environmental "clean-up" community event may
  address them respectfully.
* Real politicians and parties. The community council is fictional and local.

## New Creek Layout (fictional 3D district)

A 240 m × 176 m district (`packages/shared/src/world/newCreek.ts`). It is not a map of any real place.

```
 N   tree belt ───────────────────────────────────────────────────────────────
 │  NEW CREEK GRA (walled compounds)      │ church │ shops/tower │ creek │ AMADI INDUSTRIAL
 │  ─────── Ibiapu Close ────────────── Creek │       Co-Work Hub      │       Riverline Logistics
 │  compounds │ Opobo │ Housing Block   Road  │  shops · Riverside Mart│       Yard (walled)
 │ ═════════════════ GARDEN AVENUE (dual carriageway, planted median) ══════ bridge ═════
 │  houses · kiosks · Market Road     │ Bole Spot · keke park │ shops · Community Hall │ cold store
 │  CREEK MARKET (open sheds)         │                        │                        │ stilt houses
 │ ───────────────────── waterfront promenade ── jetty ──────────────── footbridge ──────
 │  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~ creek ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

| Venue | District | Purpose |
|---|---|---|
| Riverline Logistics Yard | Amadi Industrial | Employee shifts (inspired by PH's port and oil-service logistics, not any real company) |
| Creekside Co-Work Hub | Garden Avenue | Freelance gigs, data bundles |
| Mama Ibiere's Bole Spot | Garden Avenue | Food; also where your bole stand sells |
| Creek Market | Waterfront | Buy stand stock (plantain, fish, pepper) |
| Housing Block | New Creek GRA | Your room: rest, decorate, change outfit, pay rent |
| Community Hall | Chapel Street | Council election and policy notice board |
| Jetty | Waterfront | Arrival point |

### Streetscape design choices

These are **design choices** drawn from everyday features of many Nigerian cities. They are not presented as
facts about Port Harcourt specifically: perimeter walls with steel gates around houses, elevated plastic water
tanks, container kiosks and umbrella stalls, open roadside drains with slab covers, black-and-white painted
kerbs on main roads, overhead power lines, plantain plants and flame trees in compounds, red laterite soil.
All shop names, signs and adverts are invented (for example "Riverside Mart", "Creek Radio 101.9").

## NPC cast (original)

* **Mama Ibiere** runs the bole spot. Warm, direct, judges your pepper tolerance.
* **Mr Tamuno** is the yard foreman. Strict about safety boots, proud of his team.
* **Ada** is the co-work hub manager, a self-taught designer who mentors new freelancers.
* **Baba Sule** is a market trader with fair prices and endless gist.
* **Uncle Boma**, the landlord, collects rent with a blessing and a smile.

Names are common Nigerian names used for fictional characters. They do not represent any real person.
