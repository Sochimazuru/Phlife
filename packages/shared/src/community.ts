// Public problem/security reports and player-bought billboard campaigns (in-game money only).
import { WORLD } from "./map";

export const SUPPORT_EMAIL = "support@phlife.app";

export const REPORT_CATEGORIES = [
  { id: "security", label: "Security vulnerability", hint: "A way into accounts, money or data you shouldn't be able to reach." },
  { id: "cheating", label: "Cheating, exploits or bots", hint: "Automation, exploits, duplicated money or unfair play." },
  { id: "money", label: "Money or payments", hint: "A wrong balance, or a transfer or purchase that didn't add up." },
  { id: "account", label: "Account problems", hint: "Can't sign in, lost access, profile issues." },
  { id: "other", label: "Other issue", hint: "Bugs, broken screens or anything else." },
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number]["id"];

/** Board names: the district each in-world billboard stands in (index = position in WORLD.billboards). */
export function billboardName(i: number): string {
  const b = WORLD.billboards[i];
  if (!b) return `Board ${i + 1}`;
  const d = WORLD.districts.find((x) => b.x >= x.rect.x && b.x < x.rect.x + x.rect.w && b.z >= x.rect.z && b.z < x.rect.z + x.rect.d);
  const area = d ? d.name.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace("Gra", "GRA") : "Port Harcourt";
  return `${area} board ${i + 1}`;
}

/** In-game ad market: game naira per day, by board; up to 7 days; reviewed before it goes up. */
export const AD_MARKET = {
  perDay: 12_000,
  maxDays: 7,
  colours: [
    { id: "creek", bg: ["#0f766e", "#134e4a"] as [string, string], accent: "#facc15" },
    { id: "sunset", bg: ["#c2410c", "#7c2d12"] as [string, string], accent: "#fde68a" },
    { id: "night", bg: ["#1e1b4b", "#0f172a"] as [string, string], accent: "#a5b4fc" },
    { id: "palm", bg: ["#15803d", "#14532d"] as [string, string], accent: "#fef08a" },
    { id: "berry", bg: ["#9d174d", "#500724"] as [string, string], accent: "#fbcfe8" },
  ],
} as const;
export type AdColour = (typeof AD_MARKET.colours)[number]["id"];

/** Links on player ads: https only, a real host name, no credentials, no IP literals or local names. */
export function adUrlProblem(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return "Enter a full link starting with https://";
  }
  if (u.protocol !== "https:") return "Links must start with https://";
  if (u.username || u.password) return "Links can't contain a username or password.";
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return "Use a public website address.";
  if (raw.length > 200) return "That link is too long.";
  return null;
}
