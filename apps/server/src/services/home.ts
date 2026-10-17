// Housing (buy / rent / move in), furniture placement, home streaming and life-path onboarding.
import {
  FURNITURE,
  FURNITURE_USE,
  INTERIORS,
  removalProblem,
  LIFE_PATH_IDS,
  MAX_FURNITURE_PER_HOME,
  PLACE_SNAP,
  PROPERTIES,
  QUESTIONS,
  RENT_WEEKS_MAX,
  clampNeed,
  creatorLevel,
  formatNaira,
  furnitureById,
  homeInteriorFor,
  placementProblem,
  propertyById,
  suggestPath,
  type CharacterDTO,
  type LifePathId,
  AMBITION_IDS,
} from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import { loadFurniture, type World } from "../realtime/world";
import { addItem, addMood, qty, requireCooldown, setCooldown, type Character } from "./character";
import { mutate } from "./game";
import { post } from "./ledger";

const DAY_MS = 86_400_000;
type WorldLike = Pick<World, "presence" | "near" | "atVenue" | "refreshHome">;

// ---------------------------------------------------------------- property

/** Current holder of each listing (expired leases count as vacant). */
export async function listProperties(db: Db, userId: string, now = Date.now()) {
  const rows = await db.query<{ property_id: string; user_id: string; kind: string; paid_until: unknown }>("SELECT property_id, user_id, kind, paid_until FROM property_holdings");
  const held = new Map(rows.filter((r) => r.kind === "own" || new Date(String(r.paid_until)).getTime() >= now).map((r) => [r.property_id, r]));
  return PROPERTIES.map((p) => {
    const h = held.get(p.id);
    return {
      ...p,
      status: !h ? "available" : h.user_id === userId ? (h.kind === "own" ? "owned" : "renting") : "taken",
      paidUntil: h && h.user_id === userId && h.kind === "rent" ? new Date(String(h.paid_until)).toISOString() : null,
    };
  });
}

export const PropertyInput = z.object({ propertyId: z.string().min(1).max(40), mode: z.enum(["buy", "rent"]) }).strict();

/** Buy or rent (or renew a lease). Must be viewing the home or standing at its door (estate villas can
 *  also be signed for at the estate office). */
export async function acquireProperty(db: Db, world: WorldLike, userId: string, input: z.infer<typeof PropertyInput>, now = Date.now()) {
  const prop = propertyById(input.propertyId);
  if (!prop) throw new GameError("unknown", "Unknown property.", 404);
  const pr = world.presence(userId);
  const here = pr?.space === `view:${prop.id}` || pr?.space === `home:${userId}` || world.near(userId, prop.door, 8) || (prop.soldAt ? world.atVenue(userId, prop.soldAt) : false);
  if (!here) throw new GameError("not_here", "View the home first (walk to its door), or visit the estate office.", 409);
  if (input.mode === "rent" && !prop.weeklyRent) throw new GameError("not_for_rent", "This home is for sale only.");
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      await q.query("DELETE FROM property_holdings WHERE property_id = $1 AND kind = 'rent' AND paid_until < $2 AND user_id <> $3", [prop.id, new Date(now), userId]);
      const [h] = await q.query<{ user_id: string; kind: string; paid_until: unknown }>("SELECT user_id, kind, paid_until FROM property_holdings WHERE property_id = $1 FOR UPDATE", [prop.id]);
      if (h && h.user_id !== userId) throw new GameError("taken", "Someone else already lives here.", 409);
      if (input.mode === "buy") {
        if (h?.kind === "own") throw new GameError("owned", "You already own this home.", 409);
        await post(q, c, -prop.price, "property.buy", `buy:${prop.id}`, { property: prop.id });
        if (h) await q.query("UPDATE property_holdings SET kind = 'own', paid_until = NULL, price = $2 WHERE property_id = $1", [prop.id, prop.price]);
        else await insertHolding(q, prop.id, userId, "own", null, prop.price);
        c.stats.properties += 1;
        c.residence = prop.id;
        addMood(c, 15);
        return `You bought ${prop.name} for ${formatNaira(prop.price)}. Welcome home!`;
      }
      if (h?.kind === "own") throw new GameError("owned", "You own this home already.", 409);
      const from = h ? Math.max(new Date(String(h.paid_until)).getTime(), now) : now;
      const until = from + 7 * DAY_MS;
      if (until > now + RENT_WEEKS_MAX * 7 * DAY_MS) throw new GameError("prepaid", `You can pay at most ${RENT_WEEKS_MAX} weeks ahead.`);
      await post(q, c, -prop.weeklyRent!, "property.rent", null, { property: prop.id });
      if (h) await q.query("UPDATE property_holdings SET paid_until = $2 WHERE property_id = $1", [prop.id, new Date(until)]);
      else {
        await insertHolding(q, prop.id, userId, "rent", new Date(until), prop.weeklyRent!);
        c.stats.properties += 1;
      }
      c.residence = prop.id;
      return `${h ? "Lease renewed" : "You're renting"} ${prop.name}: ${formatNaira(prop.weeklyRent!)} a week, paid until ${new Date(until).toDateString()}.`;
    },
    now,
  );
  return { character, message: result };
}

async function insertHolding(q: Queryable, propertyId: string, userId: string, kind: "own" | "rent", paidUntil: Date | null, price: number) {
  try {
    await q.query("INSERT INTO property_holdings (property_id, user_id, kind, paid_until, price) VALUES ($1, $2, $3, $4, $5)", [propertyId, userId, kind, paidUntil, price]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("taken", "Someone else just took this home.", 409);
    throw err;
  }
}

export const SetHomeInput = z.object({ propertyId: z.string().min(1).max(40).nullable() }).strict();

/** Choose which of your homes is "home" (null = your room at the housing block). */
export async function setResidence(db: Db, userId: string, input: z.infer<typeof SetHomeInput>, now = Date.now()) {
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      if (input.propertyId === null) {
        c.residence = null;
        return "Home set to your room at the housing block.";
      }
      const prop = propertyById(input.propertyId);
      if (!prop) throw new GameError("unknown", "Unknown property.", 404);
      if (!(await holds(q, userId, prop.id, now))) throw new GameError("not_yours", "You don't live there.", 403);
      c.residence = prop.id;
      return `Home set to ${prop.name}.`;
    },
    now,
  );
  return { character, message: result };
}

async function holds(q: Queryable, userId: string, propertyId: string, now: number) {
  const [h] = await q.query<{ kind: string; paid_until: unknown }>("SELECT kind, paid_until FROM property_holdings WHERE property_id = $1 AND user_id = $2", [propertyId, userId]);
  return Boolean(h && (h.kind === "own" || new Date(String(h.paid_until)).getTime() >= now));
}

// ---------------------------------------------------------------- furniture

/** Interior template and furniture key of the player's current home (a lapsed lease falls back to the room,
 *  exactly as the realtime world does). */
async function homeOf(q: Queryable, c: Character, now: number) {
  let prop = c.residence ? propertyById(c.residence) : undefined;
  if (prop && !(await holds(q, c.userId, prop.id, now))) prop = undefined;
  return { key: prop ? prop.id : "room", def: INTERIORS[prop ? prop.interior : homeInteriorFor(c.home)]! };
}

function requireAtHome(world: WorldLike, userId: string) {
  if (world.presence(userId)?.space !== `home:${userId}`) throw new GameError("not_home", "Go home first — furniture is placed from inside.", 409);
}

export const BuyFurnitureInput = z.object({ itemId: z.string().min(1).max(40) }).strict();

export async function buyFurniture(db: Db, userId: string, input: z.infer<typeof BuyFurnitureInput>, now = Date.now()) {
  const item = furnitureById(input.itemId);
  if (!item) throw new GameError("unknown_item", "Unknown item.", 404);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      if (qty(c, `fur:${item.id}`) >= 5) throw new GameError("too_many", "You have enough of those in storage.");
      await post(q, c, -item.price, "furniture.buy", null, { item: item.id });
      addItem(c, `fur:${item.id}`, 1);
      return `Bought ${item.name} for ${formatNaira(item.price)}. Place it from the Furnish spot at home.`;
    },
    now,
  );
  return { character, message: result };
}

const coord = z.number().finite().min(0).max(40);
export const PlaceFurnitureInput = z.object({ itemId: z.string().min(1).max(40), x: coord, z: coord, rot: z.number().int() }).strict();
export const MoveFurnitureInput = z.object({ id: z.number().int().positive(), x: coord, z: coord, rot: z.number().int() }).strict();
export const RemoveFurnitureInput = z.object({ id: z.number().int().positive() }).strict();

const snap = (v: number) => Math.round(v / PLACE_SNAP) * PLACE_SNAP;

export async function placeFurniture(db: Db, world: WorldLike, userId: string, input: z.infer<typeof PlaceFurnitureInput>, now = Date.now()) {
  requireAtHome(world, userId);
  const item = furnitureById(input.itemId);
  if (!item) throw new GameError("unknown_item", "Unknown item.", 404);
  const out = await mutate(
    db,
    userId,
    async (q, c) => {
      const { key, def } = await homeOf(q, c, now);
      const existing = await loadFurniture(q, userId, key);
      if (existing.length >= MAX_FURNITURE_PER_HOME) throw new GameError("full", "This home is full. Remove something first.");
      const next = { model: item.model, x: snap(input.x), z: snap(input.z), rot: input.rot };
      const problem = placementProblem(def, existing, next);
      if (problem) throw new GameError("bad_spot", problem);
      addItem(c, `fur:${item.id}`, -1); // throws if you don't own one in storage
      await q.query("INSERT INTO furniture (user_id, home_key, item_id, x, z, rot) VALUES ($1, $2, $3, $4, $5, $6)", [userId, key, item.id, next.x, next.z, next.rot]);
      c.stats.furniturePlaced += 1;
      addMood(c, 2);
      return `${item.name} placed.`;
    },
    now,
  );
  await world.refreshHome(userId);
  return { character: out.character, message: out.result, furniture: await currentFurniture(db, userId) };
}

export async function moveFurniture(db: Db, world: WorldLike, userId: string, input: z.infer<typeof MoveFurnitureInput>, now = Date.now()) {
  requireAtHome(world, userId);
  const out = await mutate(
    db,
    userId,
    async (q, c) => {
      const { key, def } = await homeOf(q, c, now);
      const all = await loadFurniture(q, userId, key);
      const me = all.find((f) => f.id === input.id);
      if (!me) throw new GameError("not_found", "That piece isn't in this home.", 404);
      const next = { model: me.model, x: snap(input.x), z: snap(input.z), rot: input.rot };
      const holding = removalProblem(all, me.id);
      if (holding) throw new GameError("in_use", holding);
      const problem = placementProblem(def, all.filter((f) => f.id !== me.id), next);
      if (problem) throw new GameError("bad_spot", problem);
      await q.query("UPDATE furniture SET x = $3, z = $4, rot = $5 WHERE id = $1 AND user_id = $2", [me.id, userId, next.x, next.z, next.rot]);
      return "Moved.";
    },
    now,
  );
  await world.refreshHome(userId);
  return { character: out.character, message: out.result, furniture: await currentFurniture(db, userId) };
}

export async function removeFurniture(db: Db, world: WorldLike, userId: string, input: z.infer<typeof RemoveFurnitureInput>, now = Date.now()) {
  requireAtHome(world, userId);
  const out = await mutate(
    db,
    userId,
    async (q, c) => {
      const { key } = await homeOf(q, c, now);
      const blocked = removalProblem(await loadFurniture(q, userId, key), input.id);
      if (blocked) throw new GameError("in_use", blocked);
      const [row] = await q.query<{ item_id: string }>("DELETE FROM furniture WHERE id = $1 AND user_id = $2 AND home_key = $3 RETURNING item_id", [input.id, userId, key]);
      if (!row) throw new GameError("not_found", "That piece isn't in this home.", 404);
      addItem(c, `fur:${row.item_id}`, 1);
      return "Moved to storage.";
    },
    now,
  );
  await world.refreshHome(userId);
  return { character: out.character, message: out.result, furniture: await currentFurniture(db, userId) };
}

export async function currentFurniture(db: Db, userId: string, now = Date.now()) {
  const [c] = await db.query<{ residence: string | null }>("SELECT residence FROM characters WHERE user_id = $1", [userId]);
  const key = c?.residence && propertyById(c.residence) && (await holds(db, userId, c.residence, now)) ? c.residence : "room";
  return loadFurniture(db, userId, key);
}

// ---------------------------------------------------------------- using placed items

export const UseFurnitureInput = z.object({ id: z.number().int().positive() }).strict();

/** Use a placed item at home (cook, snack, TV, shower …). Effects and cooldowns come from FURNITURE_USE. */
export async function useFurniture(db: Db, world: WorldLike, userId: string, input: z.infer<typeof UseFurnitureInput>, now = Date.now()) {
  requireAtHome(world, userId);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const { key } = await homeOf(q, c, now);
      const placed = (await loadFurniture(q, userId, key)).find((f) => f.id === input.id);
      if (!placed) throw new GameError("not_found", "That isn't in your home.", 404);
      const item = furnitureById(placed.itemId);
      if (!item?.use) throw new GameError("no_use", "You can't use that.");
      const u = FURNITURE_USE[item.use];
      requireCooldown(c, `use:${item.use}`, now, u.label);
      if (u.fullness && c.fullness >= 100) throw new GameError("full", "You're already full.");
      if (u.cost) await post(q, c, -u.cost, "home.use", null, { item: item.id, use: item.use });
      if (u.fullness) c.fullness = clampNeed(c.fullness + u.fullness);
      if (u.energy) c.energy = clampNeed(c.energy + u.energy);
      if (u.mood) addMood(c, u.mood);
      if (u.study) c.skills.study = (c.skills.study ?? 0) + u.study;
      setCooldown(c, `use:${item.use}`, now + u.cooldownMin * 60_000);
      const bits = [u.cost ? `−${formatNaira(u.cost)}` : "", u.fullness ? `+${u.fullness} fullness` : "", u.energy ? `+${u.energy} energy` : "", u.mood ? `+${u.mood} mood` : "", u.study ? `+${u.study} study` : ""].filter(Boolean);
      return `${u.label}: ${bits.join(", ")}.`;
    },
    now,
  );
  return { character, message: result };
}

/** Passive rest bonuses from the furniture in your current home (beds, air-con, fans, sofas…). Each item
 *  type counts once; totals are capped. */
export async function restBonus(q: Queryable, c: Character, now: number) {
  const { key } = await homeOf(q, c, now);
  const placed = await loadFurniture(q, c.userId, key);
  let energy = 0;
  let mood = 0;
  for (const id of new Set(placed.map((f) => f.itemId))) {
    const r = furnitureById(id)?.rest;
    energy += r?.energy ?? 0;
    mood += r?.mood ?? 0;
  }
  return { energy: Math.min(energy, 20), mood: Math.min(mood, 15) };
}

// ---------------------------------------------------------------- creator streaming

export const StreamInput = z.object({ score: z.number().int().min(0).max(100) }).strict();
export const STREAM_COOLDOWN_MS = 20 * 60_000;
const STREAM_ENERGY = 12;

/** Streaming setup from the furniture placed in your current home (best item per kind counts). */
export function streamSetup(furnitureItemIds: string[]) {
  const best = new Map<string, number>();
  for (const id of furnitureItemIds) {
    const cr = furnitureById(id)?.creator;
    if (cr && (best.get(cr.kind) ?? 0) < cr.score) best.set(cr.kind, cr.score);
  }
  const score = [...best.values()].reduce((a, b) => a + b, 0);
  return { score, hasComputer: best.has("computer"), hasMic: best.has("mic"), kinds: Object.fromEntries(best) };
}

/** Followers and tips from one stream. Deterministic from inputs so it's testable and explainable. */
export function streamOutcome(setupScore: number, followers: number, score: number, mood: number) {
  const level = creatorLevel(followers);
  const quality = 0.4 + 0.6 * (Math.min(100, Math.max(0, score)) / 100);
  const vibe = 0.6 + 0.4 * (mood / 100);
  const gained = Math.max(1, Math.round((setupScore / 4 + level * 4) * quality * vibe));
  const tips = Math.round((followers * 2 + gained * 20) * quality);
  return { gained, tips: Math.min(tips, 25_000), level };
}

export async function stream(db: Db, world: WorldLike, userId: string, input: z.infer<typeof StreamInput>, now = Date.now()) {
  requireAtHome(world, userId);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const { key } = await homeOf(q, c, now);
      const placed = await loadFurniture(q, userId, key);
      const setup = streamSetup(placed.map((f) => f.itemId));
      if (!setup.hasComputer || !setup.hasMic) throw new GameError("no_setup", "You need a computer and a microphone placed at home to stream.");
      requireCooldown(c, "stream", now, "Your next stream");
      if (c.energy < STREAM_ENERGY) throw new GameError("tired", `You need ${STREAM_ENERGY} energy to stream.`);
      const out = streamOutcome(setup.score, c.followers, input.score, c.mood);
      c.energy = clampNeed(c.energy - STREAM_ENERGY);
      c.followers += out.gained;
      c.skills.creator = (c.skills.creator ?? 0) + 6;
      addMood(c, 4);
      if (out.tips > 0) await post(q, c, out.tips, "creator.tips", null, { followers: out.gained, score: input.score });
      c.stats.streams += 1;
      setCooldown(c, "stream", now + STREAM_COOLDOWN_MS);
      return { ...out, setup: setup.score, message: `Stream ended: +${out.gained} followers, ${formatNaira(out.tips)} in tips.` };
    },
    now,
  );
  return { character, message: result.message, outcome: result };
}

// ---------------------------------------------------------------- onboarding

export const OnboardingInput = z
  .object({
    answers: z.record(z.string().max(30), z.string().max(30)),
    /** The player's pick; defaults to the suggestion. */
    path: z.enum(LIFE_PATH_IDS).optional(),
    /** Long-term ambition (decides which milestone ladder Goals shows). */
    ambition: z.enum(AMBITION_IDS).optional(),
  })
  .strict();

export async function submitOnboarding(db: Db, userId: string, input: z.infer<typeof OnboardingInput>, now = Date.now()): Promise<{ character: CharacterDTO; message: string; suggestion: ReturnType<typeof suggestPath> }> {
  for (const [qid, opt] of Object.entries(input.answers)) {
    const q = QUESTIONS.find((x) => x.id === qid);
    if (!q || !q.options.some((o) => o.id === opt)) throw new GameError("bad_input", "Unknown question or answer.");
  }
  const suggestion = suggestPath(input.answers);
  const path: LifePathId = input.path ?? suggestion.path;
  const { character } = await mutate(
    db,
    userId,
    async (_q, c) => {
      c.onboarding = { answers: input.answers, suggested: suggestion.path, scores: suggestion.scores, at: new Date(now).toISOString(), ...(input.ambition ? { ambition: input.ambition } : c.onboarding?.ambition ? { ambition: c.onboarding.ambition } : {}) };
      c.lifePath = path;
    },
    now,
  );
  return { character, message: `Life path set: ${path}. You can change it any time in Settings.`, suggestion };
}

export const LifePathInput = z.object({ path: z.enum(LIFE_PATH_IDS) }).strict();

export async function setLifePath(db: Db, userId: string, input: z.infer<typeof LifePathInput>, now = Date.now()) {
  const { character } = await mutate(
    db,
    userId,
    async (_q, c) => {
      c.lifePath = input.path;
      if (!c.onboarding) c.onboarding = { answers: {}, at: new Date(now).toISOString(), skipped: true };
    },
    now,
  );
  return { character, message: "Life path updated." };
}

export const FURNITURE_CATALOG = FURNITURE;
