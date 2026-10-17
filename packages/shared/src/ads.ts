// In-world advertising. A small, code-reviewed registry of original, fictional campaigns (plus public
// service messages) drawn locally: no ad network, no external images, no tracking, no HTML. Billboards and
// the phone banner rotate through active campaigns on a wall-clock schedule, so every player sees the same
// board at the same time and nothing reloads. Only the developers (via this file and code review) can
// publish; there is no paid promotion and no player-submitted creative.

export type AdPlacement = "billboard" | "phone";
/** Where tapping an ad leads: a venue in the city or an app on the phone. Never an external URL. */
export type AdClick = { kind: "venue"; id: string } | { kind: "app"; id: string } | null;

export interface AdCreative {
  title: string;
  line: string;
  tag: string;
  bg: [string, string];
  accent: string;
}

export interface AdCampaign {
  id: string;
  advertiser: string;
  creative: AdCreative;
  placements: AdPlacement[];
  /** Relative frequency within a placement. */
  weight: number;
  /** ISO dates; omitted = always. */
  start?: string;
  end?: string;
  click: AdClick;
  status: "active" | "paused";
}

export const AD_CAMPAIGNS: readonly AdCampaign[] = [
  { id: "creek-radio", advertiser: "Creek Radio (fictional)", creative: { title: "CREEK RADIO 101.9", line: "Gist, music & traffic for the Garden City", tag: "FM", bg: ["#0f766e", "#134e4a"], accent: "#facc15" }, placements: ["billboard", "phone"], weight: 3, click: { kind: "venue", id: "radio" }, status: "active" },
  { id: "ibiere-bole", advertiser: "Mama Ibiere's Bole (fictional)", creative: { title: "MAMA IBIERE'S BOLE", line: "Roasted plantain • fresh fish • hot pepper", tag: "OPEN LATE", bg: ["#c2410c", "#7c2d12"], accent: "#fde68a" }, placements: ["billboard", "phone"], weight: 3, click: { kind: "venue", id: "buka" }, status: "active" },
  { id: "riverline-hiring", advertiser: "Riverline Logistics (fictional)", creative: { title: "RIVERLINE LOGISTICS", line: "Now hiring: loaders, drivers, HSE trainees", tag: "APPLY AT THE YARD", bg: ["#1e3a8a", "#0f172a"], accent: "#38bdf8" }, placements: ["billboard", "phone"], weight: 2, click: { kind: "app", id: "jobs" }, status: "active" },
  { id: "cowork-hub", advertiser: "Creekside Co-Work Hub (fictional)", creative: { title: "CREEKSIDE CO-WORK HUB", line: "Fast Wi-Fi • quiet desks • freelance gigs", tag: "DAY PASS", bg: ["#4c1d95", "#1e1b4b"], accent: "#a7f3d0" }, placements: ["billboard"], weight: 2, click: { kind: "venue", id: "hub" }, status: "active" },
  { id: "psa-drains", advertiser: "Community Council (public service)", creative: { title: "KEEP NEW CREEK CLEAN", line: "No dumping in the drains. Clean drains, no flood.", tag: "COMMUNITY COUNCIL", bg: ["#15803d", "#14532d"], accent: "#ffffff" }, placements: ["billboard"], weight: 2, click: null, status: "active" },
  { id: "welcome", advertiser: "PHLife", creative: { title: "WELCOME TO NEW CREEK", line: "Waterside living in the Garden City", tag: "NEW CREEK LAYOUT", bg: ["#0e7490", "#164e63"], accent: "#fbbf24" }, placements: ["billboard"], weight: 1, click: null, status: "active" },
  { id: "pulse-lounge", advertiser: "Pulse Lounge (fictional)", creative: { title: "PULSE LOUNGE", line: "Dance-offs every evening • Rumuola", tag: "TONIGHT", bg: ["#4c1d95", "#2e1065"], accent: "#f0abfc" }, placements: ["billboard", "phone"], weight: 2, click: { kind: "venue", id: "club" }, status: "active" },
  { id: "ph-live-air", advertiser: "PH Live Air (fictional airline)", creative: { title: "PH LIVE AIR", line: "PHC → Lagos & Abuja: Economy to First", tag: "BOOK IN THE APP", bg: ["#0369a1", "#0c4a6e"], accent: "#fde68a" }, placements: ["billboard", "phone"], weight: 2, click: { kind: "app", id: "flights" }, status: "active" },
  { id: "cityboy", advertiser: "PHLife", creative: { title: "CITYBOY", line: "Dodge danfos, grab coins, beat your best", tag: "PLAY ON YOUR PHONE", bg: ["#ea580c", "#9a3412"], accent: "#fef08a" }, placements: ["billboard", "phone"], weight: 2, click: { kind: "app", id: "cityboy" }, status: "active" },
  { id: "phlife-bank", advertiser: "PHLife Bank (fictional)", creative: { title: "PHLIFE BANK", line: "Send game money to friends in seconds", tag: "NO FEES", bg: ["#115e59", "#042f2e"], accent: "#5eead4" }, placements: ["phone"], weight: 1, click: { kind: "app", id: "bank" }, status: "active" },
  { id: "psa-road", advertiser: "Community Council (public service)", creative: { title: "ONE WAY IS ONE WAY", line: "Use the flyover. Keep the junction clear.", tag: "ROAD SAFETY", bg: ["#b91c1c", "#7f1d1d"], accent: "#fde047" }, placements: ["billboard"], weight: 1, click: null, status: "active" },
];

/** Shown when nothing is active for a placement. */
export const FALLBACK_AD: AdCampaign = {
  id: "fallback",
  advertiser: "PHLife",
  creative: { title: "PHLIFE", line: "Your Port Harcourt story", tag: "GARDEN CITY", bg: ["#0f172a", "#1e293b"], accent: "#f59e0b" },
  placements: ["billboard", "phone"],
  weight: 1,
  click: null,
  status: "active",
};

export const AD_ROTATION = { minS: 20, maxS: 45 };

export function isActive(c: AdCampaign, now: number): boolean {
  if (c.status !== "active") return false;
  if (c.start && now < Date.parse(c.start)) return false;
  if (c.end && now >= Date.parse(c.end)) return false;
  return true;
}

export function activeCampaigns(placement: AdPlacement, now: number, list: readonly AdCampaign[] = AD_CAMPAIGNS): AdCampaign[] {
  return list.filter((c) => c.placements.includes(placement) && isActive(c, now));
}

const hash = (a: number, b = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  return (h ^ (h >>> 16)) >>> 0;
};

/** Each slot (a billboard, or the phone banner) has its own period (20–45 s) and phase, so boards change at different moments. */
export function rotationPeriod(slot: number): number {
  return AD_ROTATION.minS + (hash(slot, 1) % (AD_ROTATION.maxS - AD_ROTATION.minS + 1));
}

/**
 * The rotation order for a pool: weighted round-robin (round k holds every campaign with weight > k), so a
 * campaign with weight 3 appears three times per cycle but never twice in a row.
 */
export function rotationOrder(pool: readonly AdCampaign[]): AdCampaign[] {
  const out: AdCampaign[] = [];
  const maxW = Math.max(0, ...pool.map((c) => c.weight));
  for (let k = 0; k < maxW; k++) for (const c of pool) if (c.weight > k) out.push(c);
  return out;
}

/** The campaign a slot shows at `now` (ms), and when it next changes. Deterministic from the wall clock. */
export function adForSlot(slot: number, placement: AdPlacement, now: number, list: readonly AdCampaign[] = AD_CAMPAIGNS): { ad: AdCampaign; nextChangeMs: number } {
  const order = rotationOrder(activeCampaigns(placement, now, list));
  const period = rotationPeriod(slot);
  const phase = hash(slot, 2) % period;
  const t = now / 1000 + phase;
  const epoch = Math.floor(t / period);
  const nextChangeMs = Math.round(((epoch + 1) * period - t) * 1000);
  if (!order.length) return { ad: FALLBACK_AD, nextChangeMs };
  // Each slot starts at a different point in the cycle so neighbouring boards differ.
  return { ad: order[(epoch + (hash(slot, 3) % order.length)) % order.length]!, nextChangeMs };
}
