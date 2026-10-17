import {
  ACCESSORIES,
  ACCESSORY_IDS,
  ACCESSORY_ITEMS,
  BODY_BUILDS,
  BODY_TYPES,
  BOTTOMS,
  BOTTOM_COLORS,
  DENIM_COLORS,
  FACIAL_HAIR,
  TOPS,
  TOP_COLORS,
  normaliseAccessories,
  FACE_STYLES,
  HAIR_COLORS,
  HAIR_STYLES,
  HOMES,
  MAX_NEED,
  OUTFITS,
  RENT_PERIOD_DAYS,
  SKIN_TONES,
  STARTER_OUTFIT,
  STARTING_CASH,
  filterChat,
  normaliseStats,
  regenEnergy,
  type Appearance,
  type CharacterDTO,
  type HomeId,
  type PolicyId,
  type StandTierId,
  type Stats,
  type SkillId,
  type LifePathId,
  SKILLS,
  LIFE_PATH_IDS,
  propertyById,
} from "@phlife/shared";
import { z } from "zod";
import type { Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";

/** In-memory working copy of a character. Mutated by actions inside a transaction, then saved. */
export interface Character {
  userId: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  cash: number;
  energy: number;
  energyAt: number;
  fullness: number;
  home: HomeId;
  rentPaidUntil: number;
  standTier: StandTierId;
  dataCredits: number;
  xpEmployee: number;
  xpFreelance: number;
  xpBusiness: number;
  stats: Stats;
  dailyStreak: number;
  lastDaily: string | null;
  mood: number;
  skills: Partial<Record<SkillId, number>>;
  followers: number;
  lifePath: LifePathId | null;
  onboarding: Record<string, unknown> | null;
  residence: string | null;
  inventory: Map<string, number>;
  decor: Map<number, string>;
  cooldowns: Map<string, number>;
  dirtyInventory: Set<string>;
  dirtyDecor: Set<number>;
  dirtyCooldowns: Set<string>;
}

const GARMENT_COLOURS = [...TOP_COLORS, ...BOTTOM_COLORS, ...DENIM_COLORS] as [string, ...string[]];
export const AppearanceInput = z
  .object({
    body: z.enum(BODY_TYPES),
    skin: z.enum(SKIN_TONES),
    hair: z.enum(HAIR_STYLES),
    hairColor: z.enum(HAIR_COLORS),
    face: z.enum(FACE_STYLES).optional(),
    accessory: z.enum(ACCESSORIES).optional(),
    // Clothing system (all optional; older clients send none of these).
    build: z.enum(BODY_BUILDS).optional(),
    facialHair: z.enum(FACIAL_HAIR).optional(),
    top: z.enum(TOPS.map((t) => t.id) as [string, ...string[]]).optional(),
    topColor: z.enum(TOP_COLORS).optional(),
    bottom: z.enum(BOTTOMS.map((b) => b.id) as [string, ...string[]]).optional(),
    bottomColor: z.enum(GARMENT_COLOURS).optional(),
    accessories: z.array(z.enum(ACCESSORY_IDS as [string, ...string[]])).max(ACCESSORY_ITEMS.length).optional(),
  })
  .strict()
  // Stored normalised: one accessory per slot, no cap over full hair, beards only on the male body.
  .transform((a) => ({
    ...a,
    ...(a.accessories ? { accessories: normaliseAccessories(a.accessories, a.hair) } : {}),
    ...(a.facialHair && a.body !== "a" ? { facialHair: "none" as const } : {}),
  }));

export const CreateCharacterInput = z
  .object({
    // Optional: new accounts appear under their username. A different public name (letters only) is still
    // accepted for older clients and for the rare case where the username is already someone's public name.
    name: z.string().trim().min(2).max(20).optional(),
    appearance: AppearanceInput,
  })
  .strict();

const ts = (v: unknown): number => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());
const dateStr = (v: unknown): string | null =>
  v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);

const LETTER_NAME = /^[\p{L}][\p{L} .'-]*$/u;

export async function createCharacter(q: Queryable, userId: string, input: z.infer<typeof CreateCharacterInput>, now = Date.now()) {
  const [u] = await q.query<{ username: string }>("SELECT username FROM users WHERE id = $1", [userId]);
  if (!u) throw new GameError("not_found", "Account not found.", 404);
  const wanted = (input.name ?? u.username).replace(/\s+/g, " ").trim();
  if (wanted.toLowerCase() !== u.username.toLowerCase() && !LETTER_NAME.test(wanted)) {
    throw new GameError("bad_input", "name: Use letters, spaces, apostrophes or hyphens.");
  }
  const filtered = filterChat(wanted);
  if (!filtered.ok || filtered.text !== wanted) {
    throw new GameError("bad_name", "Please choose a different name.");
  }
  const name = filtered.text;
  try {
    await q.query(
      `INSERT INTO characters (user_id, name, appearance, outfit, cash, energy, energy_at, fullness, home, rent_paid_until, stats)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, '{}'::jsonb)`,
      [userId, name, JSON.stringify(input.appearance), STARTER_OUTFIT, STARTING_CASH, MAX_NEED, new Date(now), 80, "selfcon", new Date(now + RENT_PERIOD_DAYS * 86_400_000)],
    );
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("name_taken", "That name is already taken, or you already have a character.", 409);
    throw err;
  }
  await q.query(
    "INSERT INTO ledger (user_id, delta, balance_after, kind, ref) VALUES ($1, $2, $2, 'start.grant', 'start')",
    [userId, STARTING_CASH],
  );
}

export async function loadCharacter(q: Queryable, userId: string, opts: { lock: boolean; now?: number }): Promise<Character | null> {
  const rows = await q.query<Record<string, unknown>>(
    `SELECT * FROM characters WHERE user_id = $1${opts.lock ? " FOR UPDATE" : ""}`,
    [userId],
  );
  const r = rows[0];
  if (!r) return null;
  const [inv, decor, cds] = await Promise.all([
    q.query<{ item_id: string; qty: number }>("SELECT item_id, qty FROM inventory WHERE user_id = $1", [userId]),
    q.query<{ slot: number; item_id: string }>("SELECT slot, item_id FROM home_decor WHERE user_id = $1", [userId]),
    q.query<{ key: string; until: unknown }>("SELECT key, until FROM cooldowns WHERE user_id = $1", [userId]),
  ]);
  const c: Character = {
    userId,
    name: String(r.name),
    appearance: r.appearance as Appearance,
    outfit: String(r.outfit),
    cash: Number(r.cash),
    energy: Number(r.energy),
    energyAt: ts(r.energy_at),
    fullness: Number(r.fullness),
    home: r.home as HomeId,
    rentPaidUntil: ts(r.rent_paid_until),
    standTier: r.stand_tier as StandTierId,
    dataCredits: Number(r.data_credits),
    xpEmployee: Number(r.xp_employee),
    xpFreelance: Number(r.xp_freelance),
    xpBusiness: Number(r.xp_business),
    stats: normaliseStats(r.stats),
    dailyStreak: Number(r.daily_streak),
    lastDaily: dateStr(r.last_daily),
    mood: r.mood == null ? 70 : Number(r.mood),
    skills: normaliseSkills(r.skills),
    followers: Number(r.followers ?? 0),
    lifePath: (LIFE_PATH_IDS as readonly string[]).includes(String(r.life_path)) ? (r.life_path as LifePathId) : null,
    onboarding: (r.onboarding as Record<string, unknown> | null) ?? null,
    residence: r.residence == null ? null : String(r.residence),
    inventory: new Map(inv.map((i) => [i.item_id, Number(i.qty)])),
    decor: new Map(decor.map((d) => [Number(d.slot), d.item_id])),
    cooldowns: new Map(cds.map((d) => [d.key, ts(d.until)])),
    dirtyInventory: new Set(),
    dirtyDecor: new Set(),
    dirtyCooldowns: new Set(),
  };
  const regen = regenEnergy(c.energy, c.energyAt, opts.now ?? Date.now());
  c.energy = regen.energy;
  c.energyAt = regen.energyAtMs;
  return c;
}

export async function saveCharacter(q: Queryable, c: Character): Promise<void> {
  await q.query(
    `UPDATE characters SET name = $2, appearance = $3, outfit = $4, cash = $5, energy = $6, energy_at = $7, fullness = $8,
       home = $9, rent_paid_until = $10, stand_tier = $11, data_credits = $12, xp_employee = $13, xp_freelance = $14,
       xp_business = $15, stats = $16, daily_streak = $17, last_daily = $18, mood = $19, skills = $20,
       followers = $21, life_path = $22, onboarding = $23, residence = $24, updated_at = now()
     WHERE user_id = $1`,
    [
      c.userId, c.name, JSON.stringify(c.appearance), c.outfit, c.cash, c.energy, new Date(c.energyAt), c.fullness,
      c.home, new Date(c.rentPaidUntil), c.standTier, c.dataCredits, c.xpEmployee, c.xpFreelance,
      c.xpBusiness, JSON.stringify(c.stats), c.dailyStreak, c.lastDaily, Math.max(0, Math.min(100, Math.round(c.mood))),
      JSON.stringify(c.skills), c.followers, c.lifePath, c.onboarding ? JSON.stringify(c.onboarding) : null, c.residence,
    ],
  );
  for (const item of c.dirtyInventory) {
    const qty = c.inventory.get(item) ?? 0;
    if (qty > 0) {
      await q.query(
        `INSERT INTO inventory (user_id, item_id, qty) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, item_id) DO UPDATE SET qty = EXCLUDED.qty`,
        [c.userId, item, qty],
      );
    } else {
      await q.query("DELETE FROM inventory WHERE user_id = $1 AND item_id = $2", [c.userId, item]);
    }
  }
  for (const slot of c.dirtyDecor) {
    const item = c.decor.get(slot);
    if (item) {
      await q.query(
        `INSERT INTO home_decor (user_id, slot, item_id) VALUES ($1, $2, $3)
         ON CONFLICT (user_id, slot) DO UPDATE SET item_id = EXCLUDED.item_id`,
        [c.userId, slot, item],
      );
    } else {
      await q.query("DELETE FROM home_decor WHERE user_id = $1 AND slot = $2", [c.userId, slot]);
    }
  }
  for (const key of c.dirtyCooldowns) {
    await q.query(
      `INSERT INTO cooldowns (user_id, key, until) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, key) DO UPDATE SET until = EXCLUDED.until`,
      [c.userId, key, new Date(c.cooldowns.get(key) ?? 0)],
    );
  }
}

// ---- Small helpers used by actions ----

export const qty = (c: Character, item: string) => c.inventory.get(item) ?? 0;

export function addItem(c: Character, item: string, delta: number): void {
  const next = qty(c, item) + delta;
  if (next < 0) throw new GameError("missing_item", "You don't have enough of that item.");
  c.inventory.set(item, next);
  c.dirtyInventory.add(item);
}

export function setCooldown(c: Character, key: string, until: number): void {
  c.cooldowns.set(key, until);
  c.dirtyCooldowns.add(key);
}

export function requireCooldown(c: Character, key: string, now: number, label: string): void {
  const until = c.cooldowns.get(key) ?? 0;
  if (until > now) {
    const mins = Math.ceil((until - now) / 60_000);
    throw new GameError("cooldown", `${label} is available again in ${mins} min.`, 429);
  }
}

export const homeOf = (c: Character) => HOMES.find((h) => h.id === c.home) ?? HOMES[0]!;

const SKILL_IDS = new Set<string>(SKILLS.map((s) => s.id));
export function normaliseSkills(raw: unknown): Partial<Record<SkillId, number>> {
  const out: Partial<Record<SkillId, number>> = {};
  if (raw && typeof raw === "object")
    for (const [k, v] of Object.entries(raw)) if (SKILL_IDS.has(k) && typeof v === "number" && Number.isFinite(v) && v > 0) out[k as SkillId] = Math.floor(v);
  return out;
}

export const addMood = (c: Character, delta: number) => (c.mood = Math.max(0, Math.min(100, Math.round(c.mood + delta))));
/** Low mood (below 25) costs 10% of earnings. */
export const LOW_MOOD = 25;
export const moodPay = (c: Character, pay: number) => (c.mood < LOW_MOOD ? Math.round(pay * 0.9) : pay);

/** Rest energy and decor slots of the player's current home (owned/rented property or the housing-block room). */
export function residenceOf(c: Character) {
  const prop = c.residence ? propertyById(c.residence) : undefined;
  if (prop) return { key: prop.id, interior: prop.interior, restEnergy: prop.restEnergy, decorSlots: prop.decorSlots, name: prop.name, property: prop };
  const h = homeOf(c);
  return { key: "room", interior: null as string | null, restEnergy: h.restEnergy, decorSlots: h.decorSlots, name: h.name, property: null };
}

export const ownsOutfit = (c: Character, outfitId: string) => outfitId === STARTER_OUTFIT || qty(c, `outfit:${outfitId}`) > 0;

export function toDTO(c: Character, extra: { missionsClaimed: string[]; policy: PolicyId; now: number }): CharacterDTO {
  const inventory: Record<string, number> = {};
  for (const [k, v] of c.inventory) if (v > 0) inventory[k] = v;
  const decor: (string | null)[] = Array.from({ length: residenceOf(c).decorSlots }, (_, i) => c.decor.get(i) ?? null);
  const cooldowns: Record<string, string> = {};
  for (const [k, v] of c.cooldowns) if (v > extra.now) cooldowns[k] = new Date(v).toISOString();
  return {
    userId: c.userId,
    name: c.name,
    appearance: c.appearance,
    outfit: OUTFITS.some((o) => o.id === c.outfit) ? c.outfit : STARTER_OUTFIT,
    cash: c.cash,
    energy: c.energy,
    fullness: c.fullness,
    home: c.home,
    rentPaidUntil: new Date(c.rentPaidUntil).toISOString(),
    standTier: c.standTier,
    dataCredits: c.dataCredits,
    xp: { employee: c.xpEmployee, freelance: c.xpFreelance, business: c.xpBusiness },
    stats: c.stats,
    inventory,
    decor,
    cooldowns,
    dailyStreak: c.dailyStreak,
    lastDaily: c.lastDaily,
    missionsClaimed: extra.missionsClaimed,
    policy: extra.policy,
    serverNow: new Date(extra.now).toISOString(),
    mood: c.mood,
    skills: c.skills,
    followers: c.followers,
    lifePath: c.lifePath,
    onboarded: Boolean(c.onboarding),
    residence: c.residence,
  };
}
