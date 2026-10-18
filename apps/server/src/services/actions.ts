// Every economic action a player can take. Clients send only the action name and ids; amounts,
// eligibility and effects are computed here, inside one transaction holding the character row lock.
import { notify } from "./notifications";
import {
  DATA_BUNDLE,
  DECOR,
  FOODS,
  GIGS,
  GIG_COOLDOWN_MS,
  HOMES,
  MAX_NEED,
  MAX_RENT_PREPAY_WEEKS,
  MAX_STOCK_PER_ITEM,
  MISSIONS,
  OUTFITS,
  RENT_PERIOD_DAYS,
  REST_COOLDOWN_MS,
  SHIFT,
  STAND_RECIPE,
  STAND_SESSION,
  STARTER_OUTFIT,
  STOCK,
  businessLevel,
  clampNeed,
  dailyReward,
  dataBundlePrice,
  employeeRank,
  formatNaira,
  freelanceLevel,
  gigPay,
  nextStandTier,
  nextStreak,
  shiftPay,
  standRevenue,
  stockPrice,
  watDay,
  type PolicyId,
  type StockId,
} from "@phlife/shared";
import { z } from "zod";
import type { Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import {
  AppearanceInput,
  addItem,
  addMood,
  homeOf,
  moodPay,
  residenceOf,
  ownsOutfit,
  qty,
  requireCooldown,
  setCooldown,
  type Character,
} from "./character";
import { restBonus } from "./home";
import { post } from "./ledger";

const DAY_MS = 86_400_000;
const MAX_DECOR_PER_ITEM = 10;
const MAX_DATA_CREDITS = 50;

export interface ActionCtx {
  q: Queryable;
  c: Character;
  now: number;
  policy: PolicyId;
}

export interface ActionResult {
  message: string;
  /** Appearance changed — push to realtime rooms. */
  lookChanged?: boolean;
}

interface ActionDef<S extends z.ZodTypeAny> {
  input: S;
  run: (ctx: ActionCtx, input: z.infer<S>) => Promise<ActionResult>;
}

const def = <S extends z.ZodTypeAny>(input: S, run: (ctx: ActionCtx, input: z.infer<S>) => Promise<ActionResult>): ActionDef<S> => ({ input, run });
const none = z.object({}).strict();
const id = z.string().min(1).max(40);

function spendNeeds(c: Character, energy: number, fullness: number) {
  if (c.energy < energy) throw new GameError("tired", `You need ${energy} energy for that. Rest or eat something.`);
  if (c.fullness < fullness) throw new GameError("hungry", "You're too hungry to work. Get some food first.");
  // No energyAt change needed: loadCharacter's regen resets it to "now" whenever energy was full.
  c.energy = clampNeed(c.energy - energy);
  c.fullness = clampNeed(c.fullness - fullness);
}

export const ACTIONS = {
  eat: def(z.object({ foodId: id }).strict(), async ({ q, c }, { foodId }) => {
    const food = FOODS.find((f) => f.id === foodId);
    if (!food) throw new GameError("unknown_item", "That isn't on the menu.");
    if (c.fullness >= MAX_NEED) throw new GameError("full", "You're already full.");
    await post(q, c, -food.price, "food.buy", null, { foodId });
    c.fullness = clampNeed(c.fullness + food.fullness);
    addMood(c, 3);
    c.energy = clampNeed(c.energy + food.energy);
    c.stats.foodBought += 1;
    return { message: `You enjoyed ${food.name}.` };
  }),

  rest: def(none, async ({ q, c, now }) => {
    const res = residenceOf(c);
    if (res.property) {
      const [h] = await q.query<{ kind: string; paid_until: unknown }>("SELECT kind, paid_until FROM property_holdings WHERE property_id = $1 AND user_id = $2", [res.key, c.userId]);
      if (!h || (h.kind === "rent" && new Date(String(h.paid_until)).getTime() < now)) throw new GameError("rent_overdue", "Your lease on that home has ended. Renew it in the Housing app.");
    } else if (c.rentPaidUntil < now) throw new GameError("rent_overdue", "Your rent is overdue. Pay rent before resting at home.");
    requireCooldown(c, "rest", now, "Resting");
    if (c.energy >= MAX_NEED) throw new GameError("rested", "You're already full of energy.");
    const bonus = await restBonus(q, c, now);
    const gain = residenceOf(c).restEnergy + bonus.energy;
    c.energy = clampNeed(c.energy + gain);
    addMood(c, 4 + bonus.mood);
    c.energyAt = now;
    setCooldown(c, "rest", now + REST_COOLDOWN_MS);
    return { message: `You rested at home (+${gain} energy${bonus.mood ? `, +${4 + bonus.mood} mood` : ""}).` };
  }),

  work_shift: def(none, async ({ q, c, now, policy }) => {
    requireCooldown(c, "shift", now, "Your next shift");
    const pay = moodPay(c, shiftPay(c.xpEmployee, c.fullness, policy));
    addMood(c, -3);
    const before = employeeRank(c.xpEmployee).title;
    spendNeeds(c, SHIFT.energy, SHIFT.fullness);
    const ledgerId = await post(q, c, pay, "job.pay", null, { rank: before });
    c.xpEmployee += SHIFT.xp;
    c.stats.shifts += 1;
    await notify(q, c.userId, { category: "jobs", kind: "shift.paid", title: `Shift paid: +${formatNaira(pay)}`, body: `Logistics Yard, as ${before}.`, link: { app: "bank" }, amount: pay, key: `ledger:${ledgerId}` });
    setCooldown(c, "shift", now + SHIFT.cooldownMs);
    const after = employeeRank(c.xpEmployee).title;
    return { message: `Shift done at the yard: +${formatNaira(pay)}.${after !== before ? ` Promoted to ${after}!` : ""}` };
  }),

  buy_data: def(none, async ({ q, c, policy }) => {
    if (c.dataCredits + DATA_BUNDLE.credits > MAX_DATA_CREDITS) throw new GameError("too_much_data", "You already have plenty of data.");
    const price = dataBundlePrice(policy);
    await post(q, c, -price, "bills.data");
    c.dataCredits += DATA_BUNDLE.credits;
    return { message: `Data bundle loaded: +${DATA_BUNDLE.credits} gig credits for ${formatNaira(price)}.` };
  }),

  do_gig: def(z.object({ gigId: id }).strict(), async ({ q, c, now }, { gigId }) => {
    const gig = GIGS.find((g) => g.id === gigId);
    if (!gig) throw new GameError("unknown_item", "Unknown gig.");
    const level = freelanceLevel(c.xpFreelance);
    if (level < gig.minLevel) throw new GameError("locked", `Reach freelance level ${gig.minLevel} to take this gig.`);
    if (c.dataCredits < 1) throw new GameError("no_data", "You need data to work online. Buy a data bundle.");
    requireCooldown(c, "gig", now, "Your next gig");
    const pay = moodPay(c, gigPay(gig, c.xpFreelance, c.fullness));
    addMood(c, -2);
    spendNeeds(c, gig.energy, gig.fullness);
    c.dataCredits -= 1;
    await post(q, c, pay, "gig.pay", null, { gigId });
    c.xpFreelance += gig.xp;
    c.stats.gigs += 1;
    setCooldown(c, "gig", now + GIG_COOLDOWN_MS);
    const newLevel = freelanceLevel(c.xpFreelance);
    return { message: `Client paid ${formatNaira(pay)} for "${gig.name}".${newLevel > level ? ` Freelance level ${newLevel}!` : ""}` };
  }),

  buy_stock: def(z.object({ stockId: z.enum(["plantain", "fish", "pepper"]), qty: z.number().int().min(1).max(10) }).strict(), async ({ q, c, policy }, input) => {
    const item = STOCK.find((s) => s.id === input.stockId)!;
    if (qty(c, `stock:${item.id}`) + input.qty > MAX_STOCK_PER_ITEM) throw new GameError("too_much_stock", `You can store at most ${MAX_STOCK_PER_ITEM} ${item.name}.`);
    const cost = stockPrice(item.id, policy) * input.qty;
    await post(q, c, -cost, "biz.stock", null, { stockId: item.id, qty: input.qty });
    addItem(c, `stock:${item.id}`, input.qty);
    return { message: `Bought ${input.qty} × ${item.name} for ${formatNaira(cost)}.` };
  }),

  run_stand: def(none, async ({ q, c, now }) => {
    for (const [stock, n] of Object.entries(STAND_RECIPE) as [StockId, number][]) {
      if (qty(c, `stock:${stock}`) < n) throw new GameError("no_stock", "Not enough stock. You need 2 plantain, 2 fish and 1 pepper kit from Creek Market.");
    }
    requireCooldown(c, "stand", now, "Your next stand session");
    const revenue = moodPay(c, standRevenue(c.standTier, c.xpBusiness, c.fullness));
    addMood(c, -2);
    const level = businessLevel(c.xpBusiness);
    spendNeeds(c, STAND_SESSION.energy, STAND_SESSION.fullness);
    for (const [stock, n] of Object.entries(STAND_RECIPE) as [StockId, number][]) addItem(c, `stock:${stock}`, -n);
    await post(q, c, revenue, "biz.sales", null, { tier: c.standTier });
    c.xpBusiness += STAND_SESSION.xp;
    c.stats.standSessions += 1;
    setCooldown(c, "stand", now + STAND_SESSION.cooldownMs);
    const newLevel = businessLevel(c.xpBusiness);
    return { message: `Sold out of bole and fish: +${formatNaira(revenue)}.${newLevel > level ? ` Business level ${newLevel}!` : ""}` };
  }),

  upgrade_stand: def(none, async ({ q, c }) => {
    const next = nextStandTier(c.standTier);
    if (!next) throw new GameError("max_tier", "Your business is already a canteen.");
    if (businessLevel(c.xpBusiness) < next.minLevel) throw new GameError("locked", `Reach business level ${next.minLevel} to upgrade to a ${next.name}.`);
    await post(q, c, -next.upgradeCost, "biz.upgrade", `tier:${next.id}`);
    c.standTier = next.id;
    return { message: `Upgraded to a ${next.name}! Sessions now earn more.` };
  }),

  pay_rent: def(none, async ({ q, c, now }) => {
    const home = homeOf(c);
    const from = Math.max(c.rentPaidUntil, now);
    const until = from + RENT_PERIOD_DAYS * DAY_MS;
    if (until > now + MAX_RENT_PREPAY_WEEKS * RENT_PERIOD_DAYS * DAY_MS) throw new GameError("prepaid", "You can only pay up to two weeks ahead.");
    await post(q, c, -home.weeklyRent, "rent.pay", null, { home: home.id });
    c.rentPaidUntil = until;
    c.stats.rentPaid += 1;
    return { message: `Rent paid (${formatNaira(home.weeklyRent)}). The landlord says "God bless you."` };
  }),

  move_home: def(z.object({ homeId: z.enum(["selfcon", "room_parlour", "flat2"]) }).strict(), async ({ q, c, now }, { homeId }) => {
    if (homeId === c.home) throw new GameError("same_home", "You already live there.");
    const home = HOMES.find((h) => h.id === homeId)!;
    await post(q, c, -home.weeklyRent, "home.move", null, { home: home.id });
    c.home = home.id;
    c.rentPaidUntil = now + RENT_PERIOD_DAYS * DAY_MS;
    // Decorations that no longer fit go back to inventory.
    for (const [slot, item] of [...c.decor]) {
      if (slot >= home.decorSlots) {
        c.decor.delete(slot);
        c.dirtyDecor.add(slot);
        addItem(c, `decor:${item}`, 1);
      }
    }
    return { message: `You moved into a ${home.name}. First week's rent paid.` };
  }),

  buy_outfit: def(z.object({ outfitId: id }).strict(), async ({ q, c }, { outfitId }) => {
    const outfit = OUTFITS.find((o) => o.id === outfitId);
    if (!outfit || outfit.price === 0) throw new GameError("unknown_item", "That outfit isn't for sale.");
    if (ownsOutfit(c, outfitId)) throw new GameError("owned", "You already own that outfit.");
    await post(q, c, -outfit.price, "buy.outfit", `outfit:${outfitId}`);
    addItem(c, `outfit:${outfitId}`, 1);
    return { message: `Bought ${outfit.name}. Wear it from your wardrobe.` };
  }),

  equip_outfit: def(z.object({ outfitId: id }).strict(), async ({ c }, { outfitId }) => {
    if (!OUTFITS.some((o) => o.id === outfitId)) throw new GameError("unknown_item", "Unknown outfit.");
    if (!ownsOutfit(c, outfitId)) throw new GameError("not_owned", "Buy that outfit first.");
    if (c.outfit === outfitId) return { message: "You're already wearing that." };
    c.outfit = outfitId;
    if (outfitId !== STARTER_OUTFIT) c.stats.outfitsEquipped += 1;
    return { message: "Looking sharp!", lookChanged: true };
  }),

  /** Change hair, face, accessory, skin or build from the mirror (free; validated against the same lists as creation). */
  restyle: def(z.object({ appearance: AppearanceInput }).strict(), async ({ c }, { appearance }) => {
    c.appearance = appearance;
    return { message: "New look saved.", lookChanged: true };
  }),

  buy_decor: def(z.object({ decorId: id }).strict(), async ({ q, c }, { decorId }) => {
    const item = DECOR.find((d) => d.id === decorId);
    if (!item) throw new GameError("unknown_item", "Unknown decoration.");
    const placed = [...c.decor.values()].filter((d) => d === decorId).length;
    if (qty(c, `decor:${decorId}`) + placed >= MAX_DECOR_PER_ITEM) throw new GameError("too_many", "You have enough of those.");
    await post(q, c, -item.price, "buy.decor", null, { decorId });
    addItem(c, `decor:${decorId}`, 1);
    return { message: `Bought ${item.name}. Place it in your room.` };
  }),

  place_decor: def(z.object({ slot: z.number().int().min(0).max(20), decorId: id }).strict(), async ({ c }, { slot, decorId }) => {
    if (slot >= residenceOf(c).decorSlots) throw new GameError("bad_slot", "Your home doesn't have that spot.");
    if (!DECOR.some((d) => d.id === decorId)) throw new GameError("unknown_item", "Unknown decoration.");
    addItem(c, `decor:${decorId}`, -1); // throws if not owned
    const old = c.decor.get(slot);
    if (old) addItem(c, `decor:${old}`, 1);
    c.decor.set(slot, decorId);
    c.dirtyDecor.add(slot);
    c.stats.decorPlaced += 1;
    return { message: "Decoration placed." };
  }),

  remove_decor: def(z.object({ slot: z.number().int().min(0).max(20) }).strict(), async ({ c }, { slot }) => {
    const old = c.decor.get(slot);
    if (!old) throw new GameError("empty_slot", "Nothing is there.");
    c.decor.delete(slot);
    c.dirtyDecor.add(slot);
    addItem(c, `decor:${old}`, 1);
    return { message: "Decoration moved back to your inventory." };
  }),

  claim_mission: def(z.object({ missionId: id }).strict(), async ({ q, c }, { missionId }) => {
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission) throw new GameError("unknown_mission", "Unknown mission.");
    if (mission.path && mission.path !== c.lifePath) throw new GameError("wrong_path", "That goal belongs to a different life path.");
    if (!mission.done(c.stats)) throw new GameError("not_done", "Complete the mission first.");
    try {
      await q.query("INSERT INTO mission_claims (user_id, mission_id) VALUES ($1, $2)", [c.userId, missionId]);
    } catch (err) {
      if (isUniqueViolation(err)) throw new GameError("already_done", "Mission reward already claimed.", 409);
      throw err;
    }
    await post(q, c, mission.reward, "mission.reward", missionId);
    return { message: `Mission complete: ${mission.title} (+${formatNaira(mission.reward)}).` };
  }),

  claim_daily: def(none, async ({ q, c, now }) => {
    const today = watDay(now);
    if (c.lastDaily === today) throw new GameError("already_done", "You've already checked in today. Come back tomorrow!", 409);
    const streak = nextStreak(c.lastDaily, today, c.dailyStreak);
    const reward = dailyReward(streak);
    try {
      await q.query("INSERT INTO daily_claims (user_id, day, streak, reward) VALUES ($1, $2, $3, $4)", [c.userId, today, streak, reward]);
    } catch (err) {
      if (isUniqueViolation(err)) throw new GameError("already_done", "You've already checked in today.", 409);
      throw err;
    }
    await post(q, c, reward, "daily.reward", today);
    c.dailyStreak = streak;
    c.lastDaily = today;
    return { message: `Daily check-in: +${formatNaira(reward)} (streak ${streak}).` };
  }),
} as const;

export type ActionName = keyof typeof ACTIONS;
export const isActionName = (n: string): n is ActionName => Object.prototype.hasOwnProperty.call(ACTIONS, n);
