// Help & Guide ("Ask PH Life"): curated, rule-based answers. No AI-generated text and no live agent: each
// answer is written here, reviewed with the code, and points to the exact part of PHLife that does the thing.
// Answers say plainly when something isn't built yet.
import { PH_SLANG } from "./slang";

export type HelpAction =
  | { kind: "app"; id: string; label: string }
  | { kind: "panel"; id: "map" | "missions" | "bag" | "chat" | "me" | "wallet"; label: string }
  | { kind: "settings"; section: SettingsSection; label: string }
  | { kind: "tour"; label: string }
  | { kind: "link"; href: string; label: string };

export type SettingsSection = "display" | "gameplay" | "audio" | "privacy" | "security" | "help" | "support" | "legal";

export interface HelpTopic {
  id: string;
  group: "start" | "life" | "money" | "places" | "social" | "controls" | "safety";
  q: string;
  /** Extra words people might search for. */
  keywords: string;
  a: string;
  actions?: HelpAction[];
  /** "soon": the feature isn't built yet (the answer says so). */
  status?: "live" | "partial" | "soon";
}

export const HELP_GROUPS: Record<HelpTopic["group"], string> = {
  start: "Getting started",
  life: "Daily life",
  money: "Money & bank",
  places: "Places & travel",
  social: "People & fun",
  controls: "Controls & camera",
  safety: "Safety & reports",
};

export const HELP_TOPICS: readonly HelpTopic[] = [
  {
    id: "ph-talk",
    group: "social",
    q: "What do people in PH mean when they say “wida”, “chaw” or “jazz out”?",
    keywords: "slang pidgin glossary meaning wida chaw jazz out kabulas unit lap jollof cap 411 sea rough",
    a: PH_SLANG.map((t) => `${t.term}: ${t.meaning.charAt(0).toLowerCase()}${t.meaning.slice(1)}.`).join(" "),
  },
  {
    id: "move",
    group: "start",
    q: "How do I walk around?",
    keywords: "move walk run controls keyboard wasd joystick tap",
    a: "Tap or click the ground and your character walks there. On a keyboard, use W A S D or the arrow keys. On a phone or tablet, use the joystick at the bottom-left: push further to walk faster. Tap a building with a marker and you'll walk to its door.",
    actions: [{ kind: "tour", label: "Show me (2-minute tour)" }],
  },
  {
    id: "camera",
    group: "controls",
    q: "How do I change the camera?",
    keywords: "camera view above follow eyes first person rotate zoom drag recenter",
    a: "Use the camera button on the right to pick a view: Above (see the area and your character from overhead), Follow (just behind you), or Eyes (first person). Drag to look around, and use the wheel, pinch or the + and − buttons to zoom. The target button brings the camera back to you. In Settings → Gameplay you can choose whether the camera eases back to you or stays where you leave it.",
    actions: [{ kind: "settings", section: "gameplay", label: "Camera settings" }],
  },
  {
    id: "enter",
    group: "start",
    q: "How do I go into a building or my home?",
    keywords: "enter go inside door home house leave exit outside",
    a: "Walk up to the door. A card appears at the bottom with Go inside (or press E). Inside, tap a spot like the bed or counter to use it. To leave, use Go outside or walk to the exit. Your home's door shows a small label with your home's name.",
  },
  {
    id: "phone",
    group: "start",
    q: "What's on the phone?",
    keywords: "phone apps bank jobs rides flights settings",
    a: "Tap Phone in the bottom bar. You'll find PHLife Bank, Jobs, Rides, Flights, Housing, Messages, Settings and more. Apps marked Coming later aren't built yet. Swipe the bar at the bottom (or press Esc) to go back.",
    actions: [{ kind: "tour", label: "Replay the tour" }],
  },
  {
    id: "map",
    group: "places",
    q: "How do I find a place on the map?",
    keywords: "map search find place directions filter category route",
    a: "Open Map. Search by name, or filter by category (food, education, health, transport, nightlife, billboards, neighbours…). Tap a place for its card: you can walk there, take a ride, or fly for airports. Closing the Places list keeps the map open; use Back to game to leave the map.",
    actions: [{ kind: "panel", id: "map", label: "Open the map" }],
  },
  {
    id: "needs",
    group: "life",
    q: "How do I eat, rest and stay happy?",
    keywords: "eat food hungry fullness energy tired sleep rest mood happy needs",
    a: "Your three needs are Energy, Fullness and Mood. Eat at Mama Ibiere's Bole Spot, Wenex Kitchen or Asia Town (or cook at home if you've placed a cooker). Rest in your bed at home (rent must be paid). Mood goes up with fun things like the park, the viewing centre or a dance at Pulse Lounge. Hungry or low-mood players earn a little less until they recover.",
    actions: [{ kind: "panel", id: "me", label: "See your needs" }],
  },
  {
    id: "job",
    group: "money",
    q: "How do I find a job or a gig?",
    keywords: "job work gig money earn shift freelance hustle task",
    a: "Open Jobs on your phone. You can work shifts at Riverline Logistics, take freelance gigs at the Co-Work Hub (you need data), run a bole stand, apply to vacancies posted by player companies, or take paid tasks from other players. Pay depends on your level and your needs.",
    actions: [{ kind: "app", id: "jobs", label: "Open Jobs" }],
  },
  {
    id: "tasks",
    group: "money",
    q: "How do paid tasks work, and how do I get paid safely?",
    keywords: "task post pay escrow apply worker review safe",
    a: "In Jobs → Tasks, a poster pays the reward up front and PHLife holds it. The poster accepts one applicant, the worker submits, and the poster approves; then the money goes to the worker exactly once. If the task is cancelled before anyone is accepted, the poster gets it back. Never pay anyone outside the game. This is game money only.",
    actions: [{ kind: "app", id: "jobs", label: "Open Jobs" }],
  },
  {
    id: "study",
    group: "places",
    q: "How do I study or visit a university?",
    keywords: "study university school campus lecture library rsu uniport skills",
    a: "Open Campus on your phone, or walk to the university. Attend a lecture or study in the library to raise your Study skill; tutoring pays a little. Some new campus landmarks on the map are exterior-only for now and say so on their card.",
    actions: [{ kind: "app", id: "education", label: "Open Campus" }],
  },
  {
    id: "house",
    group: "life",
    q: "How do I rent or buy a house?",
    keywords: "house home rent buy mansion duplex property estate move",
    a: "Open Housing. You start in a rented self-con at New Creek. Estate homes (NAF Harmony, RivTaf Golf, Reef Court, Garden Crest) can be bought, and some rented weekly. Tap View to walk through an empty home first. Prices are game money.",
    actions: [{ kind: "app", id: "housing", label: "Open Housing" }],
  },
  {
    id: "furnish",
    group: "life",
    q: "How do I buy and place furniture and appliances?",
    keywords: "furniture appliance fridge bed tv cooker fan place furnish buy",
    a: "Tap Buy (at home) to browse beds, fans, fridges, TVs, cookers and creator gear. Items go to your home storage. At home, open Bag → Furnish, pick an item and tap the floor to place it; rotate, then Place. The Above view is easiest for furnishing. Usable items like a cooker or TV become spots you can use.",
    actions: [{ kind: "panel", id: "bag", label: "Open Bag" }],
  },
  {
    id: "car",
    group: "places",
    q: "Can I buy a car? How do I get around?",
    keywords: "car vehicle drive buy keke taxi bus ride transport",
    a: "Owning a car isn't built yet. Use Rides on your phone for a keke, okada, bus, taxi or premium car to any place, or walk. Private jets can be bought in Flights (it's expensive).",
    actions: [{ kind: "app", id: "transport", label: "Open Rides" }],
    status: "partial",
  },
  {
    id: "company",
    group: "money",
    q: "How do I start a company and hire staff?",
    keywords: "company business register staff hire recruit vacancy",
    a: "In Jobs → Companies, register a company (there's a one-off fee in game money), then post vacancies. Applicants send their CV; you shortlist, accept or reject. Hired staff work shifts from the Jobs app.",
    actions: [{ kind: "app", id: "jobs", label: "Open Jobs" }],
  },
  {
    id: "invest",
    group: "money",
    q: "Can I invest or save?",
    keywords: "invest savings loan interest stocks",
    a: "Not yet. Savings, loans and investments are planned and shown as Coming later on the phone. Today you can earn, spend and send game money with PHLife Bank.",
    status: "soon",
  },
  {
    id: "travel",
    group: "places",
    q: "How do I travel to Lagos or Abuja?",
    keywords: "fly flight lagos abuja airport plane ticket travel",
    a: "Go to Port Harcourt airport, or open Flights. Pick a destination, a fare class and a departure, and book with game money. Boarding plays your flight; you arrive at the destination airport. Lagos and Abuja are arrival scenes for now, not full cities, and the app says so. Fly back the same way.",
    actions: [{ kind: "app", id: "flights", label: "Open Flights" }],
  },
  {
    id: "bank",
    group: "money",
    q: "How do I use the bank and send money safely?",
    keywords: "bank transfer send money pin wallet receipt safe",
    a: "PHLife Bank is an in-game wallet, not a real bank. Open it, enter a resident's public name and an amount, check the confirmation, and send. Every transfer has a receipt. Turn on a wallet PIN in Settings → Security so nobody using your device can send money. Never share your password or PIN with anyone.",
    actions: [
      { kind: "app", id: "bank", label: "Open Bank" },
      { kind: "settings", section: "security", label: "Set a wallet PIN" },
    ],
  },
  {
    id: "pin",
    group: "safety",
    q: "I forgot my wallet PIN",
    keywords: "pin forgot locked reset wallet",
    a: "Go to Settings → Security → Remove PIN and enter your account password. You can then set a new PIN. After 5 wrong PINs, transfers lock for 15 minutes.",
    actions: [{ kind: "settings", section: "security", label: "Open Security" }],
  },
  {
    id: "topup",
    group: "money",
    q: "Can I buy game money?",
    keywords: "top up buy coins payment card flutterwave",
    a: "Not with real money right now. Billing isn't configured, so the Top Up app shows packages but can't take payment. Game money comes from playing.",
    status: "soon",
  },
  {
    id: "events",
    group: "social",
    q: "Where can I have fun and meet people?",
    keywords: "club party event concert friends meet nightlife viewing",
    a: "Open Events for what's on: live shows at Creek Arena, Pulse Lounge and The Blackbox for dancing, the viewing centre for matches, the parks. Other players at the same place are shown with name tags; ambient walkers on the street have no name tag and aren't players.",
    actions: [{ kind: "app", id: "events", label: "Open Events" }],
  },
  {
    id: "friends",
    group: "social",
    q: "How do friends and messages work?",
    keywords: "friend request message dm direct private chat block",
    a: "Tap a player's name tag to see their profile, then Add friend or Message. Open Messages for your conversations. In Settings → Privacy you can allow messages from Everyone or Friends only. Block anyone who bothers you; they can't message you after that.",
    actions: [
      { kind: "app", id: "chat", label: "Open Messages" },
      { kind: "settings", section: "privacy", label: "Privacy settings" },
    ],
  },
  {
    id: "visit",
    group: "social",
    q: "Can I visit other players' homes?",
    keywords: "visit neighbour home house guest",
    a: "Yes, if they allow it. Players can list their home under Map → Neighbours and choose who may visit (Nobody, Friends or Everyone). Walk to their door while they're home and choose Visit. Owners can change the rule at any time, and visitors are shown out when the owner leaves.",
    actions: [{ kind: "settings", section: "privacy", label: "Your visit settings" }],
  },
  {
    id: "ads",
    group: "places",
    q: "What are the billboards? Can I advertise?",
    keywords: "billboard ad advert my ads advertise campaign",
    a: "The city's billboards show local in-game campaigns. Use the Billboards filter on the map to find them. With My Ads on your phone you can rent a board with game money for 1–7 days: a short title, one line and an optional https link. Every ad is reviewed before it goes up. It's in-game only, not real advertising.",
    actions: [{ kind: "app", id: "ads", label: "Open My Ads" }],
  },
  {
    id: "report",
    group: "safety",
    q: "How do I report a bug, cheating or a security problem?",
    keywords: "report bug cheat hack security problem broken support",
    a: "Use the report form (no sign-in needed). Pick a category, describe what happened and, if you can, the steps to repeat it. Don't include passwords, PINs or card details. Security reports are only seen by authorised staff. To report a player in the game, tap their name tag → Report.",
    actions: [{ kind: "link", href: "/report", label: "Open the report form" }],
  },
  {
    id: "support",
    group: "safety",
    q: "How do I contact support?",
    keywords: "support help email contact team",
    a: "Email support@phlife.app. Include your PHLife username, never your password. We can't promise a reply time.",
    actions: [{ kind: "settings", section: "support", label: "Support" }],
  },
  {
    id: "goals",
    group: "start",
    q: "What should I do first?",
    keywords: "goal mission start begin first daily reward ambition",
    a: "Open Goals. Claim your daily check-in, follow your path's first goal and your long-term ambition. Each milestone is measured from what you actually do.",
    actions: [{ kind: "panel", id: "missions", label: "Open Goals" }],
  },
];

/** Simple, predictable search: every word must match the question, keywords or answer. */
export function searchHelp(query: string, topics: readonly HelpTopic[] = HELP_TOPICS): HelpTopic[] {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1);
  if (!words.length) return [...topics];
  const scored = topics
    .map((t) => {
      const q = t.q.toLowerCase();
      const k = t.keywords.toLowerCase();
      const a = t.a.toLowerCase();
      let score = 0;
      for (const w of words) {
        const stem = w.replace(/(ing|ed|s)$/, "");
        if (q.includes(stem)) score += 3;
        else if (k.includes(stem)) score += 2;
        else if (a.includes(stem)) score += 1;
        else return null;
      }
      return { t, score };
    })
    .filter((x): x is { t: HelpTopic; score: number } => x !== null);
  return scored.sort((x, y) => y.score - x.score).map((x) => x.t);
}

/** The three-step guided tour (skippable and repeatable). Targets are data-tour attributes in the HUD. */
export const TOUR_STEPS = [
  { id: "move", target: "world", title: "Walk and look around", body: "Tap the ground (or use W A S D / the joystick) to walk. Drag to look around; pinch or scroll to zoom." },
  { id: "camera", target: "camera", title: "Pick your view", body: "Choose Above, Follow or Eyes here. The target button brings the camera back to you." },
  { id: "map", target: "map", title: "Find places", body: "The map lists every place by category. Tap one to walk, ride or fly there. Walk to a door to go inside." },
  { id: "phone", target: "phone", title: "Your phone", body: "Jobs, Bank, Rides, Flights, Messages, Help and Settings live here." },
] as const;
