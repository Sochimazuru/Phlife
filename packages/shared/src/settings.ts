// Settings shared by the client and the server. Interface preferences live in the account (so they follow
// the player) and in a local copy (so the first frame already looks right).

/** Interface theme. "auto" follows the game world's day/night cycle (in-game time), not the device clock. */
export const THEME_MODES = ["auto", "light", "dark"] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const GRAPHICS = ["low", "medium", "high"] as const;
export type GraphicsQuality = (typeof GRAPHICS)[number];

/**
 * Camera behaviour outdoors and indoors:
 * - "follow": the camera stays with your character; after you drag to look around it eases back.
 * - "free": the camera stays wherever you leave it until you tap "Centre on me" or start walking with keys.
 */
export const CAMERA_MODES = ["follow", "free"] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

/** Camera views (switched from the HUD): Above (elevated overview), Follow (behind the character), Eyes
 *  (first person at eye height). */
export const VIEW_MODES = ["above", "follow", "eyes"] as const;
export type ViewMode = (typeof VIEW_MODES)[number];

/** Built-in phone wallpapers: drawn locally (CSS gradients + inline SVG), never fetched from elsewhere. */
export const WALLPAPERS = [
  { id: "creek-dusk", name: "Creek at dusk" },
  { id: "garden-city", name: "Garden City" },
  { id: "bonny-blue", name: "Bonny blue" },
  { id: "palm-wine", name: "Palm wine" },
  { id: "plain-ink", name: "Plain ink" },
] as const;
export type WallpaperId = (typeof WALLPAPERS)[number]["id"];

export const NOTIFY_KEYS = ["money", "messages", "social", "jobs", "games", "trips", "system"] as const;
export type NotifyKey = (typeof NOTIFY_KEYS)[number];
export const NOTIFY_LABELS: Record<NotifyKey, { label: string; hint: string }> = {
  money: { label: "Money received", hint: "When game money arrives in your PHLife Bank account." },
  messages: { label: "Direct messages", hint: "A toast when someone messages you." },
  social: { label: "Friends", hint: "Friend requests and accepted requests." },
  jobs: { label: "Jobs and tasks", hint: "Shifts paid, applications and task updates." },
  games: { label: "Games", hint: "Cityboy rewards." },
  trips: { label: "Trips", hint: "Arrivals and boarding reminders." },
  system: { label: "Important notices", hint: "Account and safety messages. Always shown." },
};

export interface PlayerSettings {
  /** Who may send you direct messages. Enforced by the server. */
  dmPolicy: "everyone" | "friends";
  /** List your home in the map's Neighbours directory. */
  homeListed: boolean;
  /** Who may visit your home. Enforced by the server. */
  visitors: "nobody" | "friends" | "everyone";
  notify: Partial<Record<NotifyKey, boolean>>;
  prefs: { theme?: ThemeMode; graphics?: GraphicsQuality; camera?: CameraMode; wallpaper?: WallpaperId; tourDone?: boolean };
}

/** Interface theme for a mode at a given in-game daylight (0.35 midnight … 1 noon, see `daylight`). */
export function resolveTheme(mode: ThemeMode, daylightValue: number): "light" | "dark" {
  if (mode === "light" || mode === "dark") return mode;
  return daylightValue < 0.62 ? "dark" : "light";
}

/** Transaction PIN rules (in-game wallet): digits only, no trivially guessable sequences. */
export const PIN_RULES = { length: 4, maxFailures: 5, lockMinutes: 15 } as const;
export function pinProblem(pin: string): string | null {
  if (!/^\d{4}$/.test(pin)) return "Use exactly 4 digits.";
  if (/^(\d)\1{3}$/.test(pin)) return "Don't use the same digit four times.";
  if ("0123456789".includes(pin) || "9876543210".includes(pin)) return "Don't use a straight sequence like 1234.";
  if (["1212", "6969", "1010", "2580", "0852"].includes(pin)) return "That PIN is too easy to guess.";
  return null;
}
