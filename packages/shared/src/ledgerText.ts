// Player-facing wording for ledger entries. Ledger `kind` keys are internal and permanent (accounting and
// audits rely on them); the wallet shows these curated titles instead, and anything unknown falls back to a
// neutral "Game transaction" — a raw key is never shown to players.
import { activityById } from "./activities";
import { ROUTES } from "./aviation";
import { DECOR, FOODS, GIGS, OUTFITS, STOCK } from "./catalog";
import { furnitureById } from "./furniture";
import { PROPERTIES } from "./property";
import { RIDE_MODES } from "./transport";
import { TOPUP_PACKAGES } from "./billing";

export type LedgerGroup = "earned" | "spent" | "transfer" | "reward" | "topup" | "home" | "travel" | "other";

/** The only context a client receives about an entry: public names and catalogue ids, nothing private. */
export interface LedgerContext {
  /** Public name of the other player in a transfer or task. */
  counterparty?: string;
  item?: string;
  activity?: string;
  ride?: string;
  route?: string;
  property?: string;
  pkg?: string;
  task?: string;
}

const T: Record<string, { title: string; group: LedgerGroup }> = {
  "start.grant": { title: "Starting allowance", group: "reward" },
  "daily.reward": { title: "Daily check-in", group: "reward" },
  "mission.reward": { title: "Goal reward", group: "reward" },
  "cityboy.reward": { title: "Cityboy reward", group: "reward" },
  "topup.credit": { title: "Wallet top-up", group: "topup" },
  "transfer.in": { title: "Transfer received", group: "transfer" },
  "transfer.out": { title: "Transfer sent", group: "transfer" },
  "job.pay": { title: "Shift pay", group: "earned" },
  "gig.pay": { title: "Freelance gig", group: "earned" },
  "company.pay": { title: "Job payment", group: "earned" },
  "activity.earn": { title: "Earnings", group: "earned" },
  "creator.tips": { title: "Stream tips", group: "earned" },
  "biz.sales": { title: "Stand sales", group: "earned" },
  "task.payout": { title: "Task payment", group: "earned" },
  "task.escrow": { title: "Task reward set aside", group: "spent" },
  "task.refund": { title: "Task reward returned", group: "reward" },
  "food.buy": { title: "Food", group: "spent" },
  "activity.pay": { title: "Activity", group: "spent" },
  "bills.data": { title: "Data bundle", group: "spent" },
  "biz.stock": { title: "Stock for your stand", group: "spent" },
  "biz.upgrade": { title: "Stand upgrade", group: "spent" },
  "buy.outfit": { title: "Clothing", group: "spent" },
  "buy.decor": { title: "Home decoration", group: "home" },
  "furniture.buy": { title: "Home item purchase", group: "home" },
  "home.use": { title: "Home appliance", group: "home" },
  "rent.pay": { title: "Rent", group: "home" },
  "home.move": { title: "Moving house", group: "home" },
  "property.buy": { title: "Property purchase", group: "home" },
  "property.rent": { title: "Property rent", group: "home" },
  "ride.fare": { title: "Ride fare", group: "travel" },
  "chopper.fare": { title: "Helicopter fare", group: "travel" },
  "flight.fare": { title: "Flight booking", group: "travel" },
  "flight.refund": { title: "Flight refund", group: "travel" },
  "flight.insurance": { title: "Travel insurance payout", group: "travel" },
  "jet.buy": { title: "Private jet purchase", group: "travel" },
  "jet.trip": { title: "Private jet trip", group: "travel" },
  "council.fee": { title: "Council candidacy fee", group: "spent" },
  "company.register": { title: "Company registration", group: "spent" },
  "ads.campaign": { title: "Billboard campaign", group: "spent" },
  "ads.refund": { title: "Billboard campaign refund", group: "reward" },
};

export function ledgerTitle(kind: string, delta: number, ctx: LedgerContext = {}): string {
  if (kind === "transfer.in") return ctx.counterparty ? `Transfer from ${ctx.counterparty}` : "Transfer received";
  if (kind === "transfer.out") return ctx.counterparty ? `Transfer to ${ctx.counterparty}` : "Transfer sent";
  return T[kind]?.title ?? (delta > 0 ? "Money received" : "Game transaction");
}

export const ledgerGroup = (kind: string): LedgerGroup => T[kind]?.group ?? "other";

/** A short second line ("Mama Ibiere's Bole Spot", "Keke", "PHC → ABV"), from safe context only. */
export function ledgerDetail(kind: string, ctx: LedgerContext = {}): string | null {
  if (ctx.task) return ctx.task;
  if (ctx.item) return ctx.item;
  if (ctx.activity) return ctx.activity;
  if (ctx.ride) return ctx.ride;
  if (ctx.route) return ctx.route;
  if (ctx.property) return ctx.property;
  if (ctx.pkg) return ctx.pkg;
  if (kind === "start.grant") return "Welcome to Port Harcourt";
  return null;
}

/** Turn a ledger row's stored meta into safe display context (server side; names resolved by the caller). */
export function ledgerContext(kind: string, meta: Record<string, unknown> | null | undefined, counterparty?: string | null): LedgerContext {
  const m = meta ?? {};
  const s = (k: string) => (typeof m[k] === "string" ? (m[k] as string) : undefined);
  const ctx: LedgerContext = {};
  if (counterparty) ctx.counterparty = counterparty;
  const act = s("activity") && activityById(s("activity")!);
  if (act) ctx.activity = act.name;
  if (kind === "food.buy") ctx.item = FOODS.find((f) => f.id === s("foodId"))?.name;
  if (kind === "gig.pay") ctx.item = GIGS.find((g) => g.id === s("gigId"))?.name;
  if (kind === "biz.stock") ctx.item = STOCK.find((x) => x.id === s("stockId"))?.name;
  if (kind === "buy.decor") ctx.item = DECOR.find((d) => d.id === s("decorId"))?.name;
  if (kind === "furniture.buy" || kind === "home.use") ctx.item = furnitureById(s("item") ?? "")?.name;
  if (kind === "ride.fare") ctx.ride = RIDE_MODES.find((r) => r.id === s("mode"))?.name;
  if (kind === "flight.fare" || kind === "flight.refund" || kind === "flight.insurance") {
    const r = ROUTES.find((x) => x.id === s("route"));
    if (r) ctx.route = `${r.from} → ${r.to}`;
  }
  if (kind === "property.buy" || kind === "property.rent") ctx.property = PROPERTIES.find((p) => p.id === s("property"))?.name;
  if (kind === "topup.credit") ctx.pkg = TOPUP_PACKAGES.find((p) => p.id === s("package"))?.name;
  if (s("taskTitle")) ctx.task = s("taskTitle");
  for (const k of Object.keys(ctx) as (keyof LedgerContext)[]) if (ctx[k] === undefined) delete ctx[k];
  return ctx;
}

/** Outfit names for "buy.outfit" entries, whose ref is `outfit:<id>`. */
export const outfitNameFromRef = (ref: string | null | undefined) => (ref?.startsWith("outfit:") ? OUTFITS.find((o) => o.id === ref.slice(7))?.name : undefined);
