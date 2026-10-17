// Pure game rules shared by server (authoritative) and client (display only).
import {
  BUSINESS_LEVELS,
  DAILY,
  DATA_BUNDLE,
  EMPLOYEE_RANKS,
  FREELANCE_LEVELS,
  MAX_NEED,
  STAND_SESSION,
  STAND_TIERS,
  STOCK,
  type Gig,
  type PolicyId,
  type Rank,
  type StandTierId,
  type StockId,
} from "./catalog";

export const ENERGY_REGEN_MS = 2 * 60_000; // +1 energy every 2 minutes
export const HUNGRY_THRESHOLD = 25;
export const HUNGRY_PAY_MULTIPLIER = 0.75;
export const WAT_OFFSET_MS = 60 * 60_000; // West Africa Time = UTC+1, no DST

export const clampNeed = (n: number): number => Math.max(0, Math.min(MAX_NEED, Math.round(n)));

/** Apply passive energy regeneration. Returns the new energy and the timestamp the next tick counts from. */
export function regenEnergy(energy: number, energyAtMs: number, nowMs: number): { energy: number; energyAtMs: number } {
  if (energy >= MAX_NEED || nowMs <= energyAtMs) {
    return { energy: Math.min(energy, MAX_NEED), energyAtMs: energy >= MAX_NEED ? nowMs : energyAtMs };
  }
  const ticks = Math.floor((nowMs - energyAtMs) / ENERGY_REGEN_MS);
  if (ticks <= 0) return { energy, energyAtMs };
  const next = Math.min(MAX_NEED, energy + ticks);
  return { energy: next, energyAtMs: next >= MAX_NEED ? nowMs : energyAtMs + ticks * ENERGY_REGEN_MS };
}

/** 1-based level from ascending XP thresholds. */
export function levelFromXp(thresholds: readonly number[], xp: number): number {
  let level = 0;
  for (const t of thresholds) if (xp >= t) level += 1;
  return Math.max(1, level);
}

export function nextThreshold(thresholds: readonly number[], xp: number): number | null {
  return thresholds.find((t) => t > xp) ?? null;
}

export const isHungry = (fullness: number): boolean => fullness < HUNGRY_THRESHOLD;
const hungerMul = (fullness: number): number => (isHungry(fullness) ? HUNGRY_PAY_MULTIPLIER : 1);

export function employeeRank(xp: number): Rank {
  let rank = EMPLOYEE_RANKS[0]!;
  for (const r of EMPLOYEE_RANKS) if (xp >= r.xp) rank = r;
  return rank;
}

export function shiftPay(xp: number, fullness: number, policy: PolicyId): number {
  const base = employeeRank(xp).pay * (policy === "yard_overtime" ? 1.1 : 1);
  return Math.round(base * hungerMul(fullness));
}

export const freelanceLevel = (xp: number): number => levelFromXp(FREELANCE_LEVELS, xp);

export function gigPay(gig: Gig, xp: number, fullness: number): number {
  const level = freelanceLevel(xp);
  return Math.round(gig.basePay * (1 + 0.1 * (level - 1)) * hungerMul(fullness));
}

export const businessLevel = (xp: number): number => levelFromXp(BUSINESS_LEVELS, xp);

export function standTier(id: StandTierId) {
  const tier = STAND_TIERS.find((t) => t.id === id);
  if (!tier) throw new Error(`unknown stand tier ${id}`);
  return tier;
}

export function standRevenue(tier: StandTierId, xp: number, fullness: number): number {
  const level = businessLevel(xp);
  return Math.round(STAND_SESSION.baseRevenue * standTier(tier).multiplier * (1 + 0.08 * (level - 1)) * hungerMul(fullness));
}

export function nextStandTier(current: StandTierId) {
  const i = STAND_TIERS.findIndex((t) => t.id === current);
  return STAND_TIERS[i + 1] ?? null;
}

export function stockPrice(id: StockId, policy: PolicyId): number {
  const item = STOCK.find((s) => s.id === id);
  if (!item) throw new Error(`unknown stock ${id}`);
  return Math.round(item.price * (policy === "market_relief" ? 0.9 : 1));
}

export const dataBundlePrice = (policy: PolicyId): number =>
  Math.round(DATA_BUNDLE.price * (policy === "data_subsidy" ? 0.8 : 1));

/** Calendar day (YYYY-MM-DD) in West Africa Time. */
export function watDay(ms: number): string {
  return new Date(ms + WAT_OFFSET_MS).toISOString().slice(0, 10);
}

export function previousDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export function nextStreak(lastDay: string | null, today: string, currentStreak: number): number {
  if (lastDay === today) return currentStreak;
  return lastDay === previousDay(today) ? currentStreak + 1 : 1;
}

export const dailyReward = (streak: number): number =>
  DAILY.base + DAILY.perStreakDay * Math.min(Math.max(streak - 1, 0), DAILY.maxBonusDays);

/** WAT hour 0–23, used for the day/night tint. */
export const watHour = (ms: number): number => new Date(ms + WAT_OFFSET_MS).getUTCHours();

export function daylight(ms: number): number {
  // 1 at noon, ~0.35 at midnight; smooth cosine curve.
  const h = (ms + WAT_OFFSET_MS) / 3_600_000 % 24;
  return 0.675 + 0.325 * Math.cos(((h - 13) / 24) * 2 * Math.PI);
}

export const formatNaira = (n: number): string => `₦${Math.round(n).toLocaleString("en-NG")}`;
