import type { HomeId, PolicyId, StandTierId } from "./catalog";
import type { Stats } from "./missions";
import type { SkillId } from "./activities";
import type { LifePathId } from "./lifepaths";

export interface Appearance {
  body: "a" | "b";
  skin: string;
  hair: string;
  hairColor: string;
  /** Optional (older characters don't have them): face style (brow shape) and an accessory. */
  face?: string;
  /** Legacy single accessory; superseded by `accessories` (one per slot). */
  accessory?: string;
  /** Added with the clothing system; all optional, filled in by resolveLook() (wardrobe.ts). */
  build?: string;
  facialHair?: string;
  top?: string;
  topColor?: string;
  bottom?: string;
  bottomColor?: string;
  accessories?: string[];
}

export interface CharacterDTO {
  userId: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  cash: number;
  energy: number;
  fullness: number;
  home: HomeId;
  rentPaidUntil: string;
  standTier: StandTierId;
  dataCredits: number;
  xp: { employee: number; freelance: number; business: number };
  stats: Stats;
  inventory: Record<string, number>;
  decor: (string | null)[];
  cooldowns: Record<string, string>;
  dailyStreak: number;
  lastDaily: string | null;
  missionsClaimed: string[];
  policy: PolicyId;
  serverNow: string;
  /** 0–100. Below 25 pay drops 10%; leisure, faith, food and rest raise it. */
  mood: number;
  skills: Partial<Record<SkillId, number>>;
  followers: number;
  lifePath: LifePathId | null;
  onboarded: boolean;
  /** Owned or rented property used as home (null = the rented room at the housing block). */
  residence: string | null;
}

/** A wallet statement line. Internal ledger keys and references never reach the player's browser. */
export interface LedgerEntryDTO {
  id: number;
  delta: number;
  balanceAfter: number;
  /** Curated, player-facing title ("Ride fare", "Transfer from Ada"). */
  title: string;
  /** Optional second line from public catalogue names ("Keke", "PHC → ABV"). */
  detail: string | null;
  group: "earned" | "spent" | "transfer" | "reward" | "topup" | "home" | "travel" | "other";
  createdAt: string;
}

export interface ApiError {
  error: { code: string; message: string };
}

export interface CouncilDTO {
  term: { id: number; startsAt: string; endsAt: string };
  chair: { userId: string; name: string } | null;
  policy: PolicyId;
  candidates: { userId: string; name: string; slogan: string; votes: number }[];
  myVote: string | null;
  isCandidate: boolean;
  isChair: boolean;
  canSetPolicy: boolean;
}

/** Notification categories (the same keys as Settings → Notifications). */
export type NotifyCategory = "money" | "social" | "messages" | "jobs" | "games" | "trips" | "system";

/** One entry in the player's notification inbox. */
export interface NotificationDTO {
  id: string;
  category: NotifyCategory;
  kind: string;
  title: string;
  body: string;
  /** Opens this app (and, where given, this conversation or receipt). */
  link: { app: string; detail?: string } | null;
  /** Money notifications: the exact ledger amount in naira. */
  amount: number | null;
  at: string;
  read: boolean;
}
