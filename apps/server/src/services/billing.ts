// Wallet top-ups through Flutterwave Standard checkout — TEST MODE ONLY.
//
// Flow: the server creates a pending order (price, currency and award copied from the server catalogue,
// random tx_ref) → asks Flutterwave for a hosted checkout link → the player pays on Flutterwave's page →
// Flutterwave redirects back and/or calls the webhook → the server verifies the transaction with
// Flutterwave's API (status, tx_ref, currency, amount, order owner) → credits the ledger exactly once.
// A redirect or webhook on its own never credits anything, and no card data ever reaches this server.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { TOPUP_PACKAGES, formatNaira, packageById, type BillingConfigDTO, type OrderDTO, type OrderStatus } from "@phlife/shared";
import { z } from "zod";
import type { BillingConfig } from "../config";
import type { Db } from "../db/adapter";
import { GameError } from "../errors";
import { mutate } from "./game";
import { post } from "./ledger";

/** A transaction as reported by the payment provider's verify endpoint. */
export interface ProviderTx {
  id: string;
  txRef: string;
  status: string;
  amount: number;
  currency: string;
}

export interface PaymentProvider {
  createCheckout(o: { txRef: string; amount: number; currency: string; redirectUrl: string; email: string; title: string; description: string; orderId: string }): Promise<{ link: string }>;
  verifyTransaction(id: string): Promise<ProviderTx | null>;
  verifyByReference(txRef: string): Promise<ProviderTx | null>;
}

/** Flutterwave v3 REST client (Standard checkout + transaction verification). */
export class FlutterwaveProvider implements PaymentProvider {
  constructor(private readonly cfg: Pick<BillingConfig, "apiBase" | "secretKey" | "timeoutMs">) {}

  private async call(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<Record<string, unknown>> {
    let res: Response;
    try {
      res = await fetch(`${this.cfg.apiBase}${path}`, {
        method: init.method,
        headers: { Authorization: `Bearer ${this.cfg.secretKey}`, "Content-Type": "application/json", Accept: "application/json" },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(this.cfg.timeoutMs),
      });
    } catch (err) {
      const timeout = (err as Error)?.name === "TimeoutError" || (err as Error)?.name === "AbortError";
      throw new GameError("provider_unavailable", timeout ? "The payment provider timed out. Your order is saved; try verifying again." : "Couldn't reach the payment provider.", 502);
    }
    let json: Record<string, unknown>;
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new GameError("provider_error", "The payment provider sent an unreadable response.", 502);
    }
    if (res.status === 404) return { status: "not_found" };
    if (!res.ok) throw new GameError("provider_error", "The payment provider rejected the request.", 502);
    return json;
  }

  async createCheckout(o: Parameters<PaymentProvider["createCheckout"]>[0]) {
    const json = await this.call("/v3/payments", {
      method: "POST",
      body: {
        tx_ref: o.txRef,
        amount: o.amount,
        currency: o.currency,
        redirect_url: o.redirectUrl,
        customer: { email: o.email },
        customizations: { title: o.title, description: o.description },
        meta: { order_id: o.orderId },
      },
    });
    const link = (json.data as { link?: unknown } | undefined)?.link;
    if (json.status !== "success" || typeof link !== "string" || !/^https:\/\//.test(link)) throw new GameError("provider_error", "Couldn't start checkout.", 502);
    return { link };
  }

  async verifyTransaction(id: string) {
    if (!/^\d{1,20}$/.test(id)) return null;
    return toTx(await this.call(`/v3/transactions/${id}/verify`, { method: "GET" }));
  }

  async verifyByReference(txRef: string) {
    return toTx(await this.call(`/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`, { method: "GET" }));
  }
}

function toTx(json: Record<string, unknown>): ProviderTx | null {
  const d = json.data as Record<string, unknown> | undefined;
  if (json.status !== "success" || !d) return null;
  return { id: String(d.id ?? ""), txRef: String(d.tx_ref ?? ""), status: String(d.status ?? ""), amount: Number(d.amount), currency: String(d.currency ?? "") };
}

// ---------------------------------------------------------------- catalogue and config

/**
 * What the browser may know about top-ups. `state` drives the wallet UI:
 *   test_checkout → sandbox checkout is genuinely enabled (development/staging only) and is labelled as test;
 *   unavailable   → no checkout at all ("coming soon"); packages are shown only as a preview.
 * The configuration reason is a developer diagnostic and is withheld on production servers.
 */
/** The only wording players see when top-ups are off. */
export const BILLING_OFF_MESSAGE = "Billing is not configured yet.";

export function billingConfigDTO(cfg: BillingConfig, appEnv = "development"): BillingConfigDTO & { packages: typeof TOPUP_PACKAGES; testMode: true; label: string; state: "test_checkout" | "unavailable"; environment: string } {
  return {
    enabled: cfg.enabled,
    state: cfg.enabled ? "test_checkout" : "unavailable",
    environment: appEnv === "production" ? "production" : appEnv,
    mode: "test",
    currency: "NGN",
    // The detailed reason (which setting is missing) stays in the server log; players get one plain sentence.
    reason: cfg.enabled ? undefined : BILLING_OFF_MESSAGE,
    usdIndicativeRate: cfg.usdRate,
    packages: TOPUP_PACKAGES,
    testMode: true,
    label: "Test checkout · no real payment will be taken",
  };
}

function orderDTO(r: Record<string, unknown>): OrderDTO {
  const pkg = packageById(String(r.package_id));
  return {
    id: String(r.id),
    packageId: String(r.package_id),
    packageName: pkg?.name ?? String(r.package_id),
    amount: Number(r.amount),
    currency: String(r.currency),
    award: Number(r.award),
    status: r.status as OrderStatus,
    reference: String(r.tx_ref),
    createdAt: new Date(String(r.created_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function listOrders(db: Db, userId: string) {
  const rows = await db.query<Record<string, unknown>>("SELECT * FROM payment_orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20", [userId]);
  return rows.map(orderDTO);
}

// ---------------------------------------------------------------- checkout

export const CheckoutInput = z.object({ packageId: z.string().min(1).max(40), email: z.string().trim().email().max(120) }).strict();

const MAX_PENDING = 5;

export async function createCheckout(db: Db, cfg: BillingConfig, provider: PaymentProvider, userId: string, input: z.infer<typeof CheckoutInput>) {
  if (!cfg.enabled) throw new GameError("billing_disabled", BILLING_OFF_MESSAGE, 503);
  const pkg = packageById(input.packageId);
  if (!pkg) throw new GameError("unknown_package", "Unknown package.", 404);
  const [{ n } = { n: 0 }] = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM payment_orders WHERE user_id = $1 AND status = 'pending' AND created_at > now() - interval '1 hour'",
    [userId],
  );
  if (Number(n) >= MAX_PENDING) throw new GameError("too_many_pending", "You have several unfinished checkouts. Finish or wait for them first.", 429);
  // 128 random bits: unguessable, so a forged redirect can't name someone else's order.
  const txRef = `phl_${randomBytes(16).toString("hex")}`;
  const [row] = await db.query<Record<string, unknown>>(
    "INSERT INTO payment_orders (user_id, tx_ref, package_id, amount, currency, award, status, mode) VALUES ($1, $2, $3, $4, 'NGN', $5, 'pending', 'test') RETURNING *",
    [userId, txRef, pkg.id, pkg.priceNgn, pkg.award],
  );
  const order = orderDTO(row!);
  try {
    const { link } = await provider.createCheckout({
      txRef,
      amount: pkg.priceNgn,
      currency: "NGN",
      redirectUrl: `${cfg.publicBaseUrl}/api/billing/return`,
      email: input.email,
      title: "PHLife wallet top-up (TEST MODE)",
      description: `${pkg.name}: ${formatNaira(pkg.award)} game money`,
      orderId: order.id,
    });
    return { order, link };
  } catch (err) {
    await db.query("UPDATE payment_orders SET status = 'error', failure = 'checkout_init_failed', updated_at = now() WHERE id = $1 AND status = 'pending'", [order.id]);
    throw err;
  }
}

// ---------------------------------------------------------------- verification and crediting

export type ConfirmResult = { order: OrderDTO; credited: boolean; message: string };

/**
 * Verify an order with the provider and credit it once. `hint` may carry the provider transaction id from a
 * redirect or webhook; it's only used to look the transaction up — every field is re-checked against the
 * provider's own response and the stored order.
 */
export async function confirmOrder(db: Db, provider: PaymentProvider, txRef: string, hint: { transactionId?: string } = {}, now = Date.now()): Promise<ConfirmResult> {
  const [order] = await db.query<Record<string, unknown>>("SELECT * FROM payment_orders WHERE tx_ref = $1", [txRef]);
  if (!order) throw new GameError("not_found", "Order not found.", 404);
  if (order.status === "paid") return { order: orderDTO(order), credited: false, message: "Already paid and credited." };
  if (order.status !== "pending") return { order: orderDTO(order), credited: false, message: `This order is ${String(order.status)}.` };

  let tx = hint.transactionId ? await provider.verifyTransaction(hint.transactionId) : null;
  if (!tx || tx.txRef !== txRef) tx = await provider.verifyByReference(txRef);
  if (!tx) return { order: orderDTO(order), credited: false, message: "Payment not found yet. If you completed checkout, try again in a moment." };

  const status = tx.status.toLowerCase();
  if (status === "failed" || status === "cancelled") {
    const [r] = await db.query<Record<string, unknown>>("UPDATE payment_orders SET status = 'failed', failure = $2, updated_at = now() WHERE id = $1 AND status = 'pending' RETURNING *", [order.id, `provider_${status}`]);
    return { order: orderDTO(r ?? order), credited: false, message: "The payment did not go through. Nothing was charged to your wallet." };
  }
  if (status !== "successful") return { order: orderDTO(order), credited: false, message: "Payment is still processing." };
  const problems = [
    tx.txRef !== txRef && "reference",
    tx.currency !== String(order.currency) && "currency",
    !(Number.isFinite(tx.amount) && tx.amount >= Number(order.amount)) && "amount",
  ].filter(Boolean);
  if (problems.length) {
    const [r] = await db.query<Record<string, unknown>>("UPDATE payment_orders SET status = 'error', failure = $2, updated_at = now() WHERE id = $1 AND status = 'pending' RETURNING *", [order.id, `mismatch:${problems.join(",")}`]);
    console.warn(`[billing] order ${String(order.id)} verification mismatch (${problems.join(", ")}); not credited`);
    return { order: orderDTO(r ?? order), credited: false, message: "Payment details didn't match this order, so nothing was credited. Contact support with your reference." };
  }

  // Credit inside one transaction: lock the order row, re-check it's still pending, post to the ledger with
  // the order id as the idempotency key (unique per user/kind/ref), mark paid.
  const userId = String(order.user_id);
  const out = await mutate(
    db,
    userId,
    async (q, c) => {
      const [locked] = await q.query<Record<string, unknown>>("SELECT * FROM payment_orders WHERE id = $1 FOR UPDATE", [order.id]);
      if (!locked || locked.status !== "pending") return { credited: false, row: locked ?? order };
      const [taken] = await q.query("SELECT 1 FROM payment_orders WHERE provider_tx_id = $1 AND id <> $2", [tx.id, order.id]);
      if (taken) {
        const [r] = await q.query<Record<string, unknown>>("UPDATE payment_orders SET status = 'error', failure = 'provider_tx_reused', updated_at = now() WHERE id = $1 RETURNING *", [order.id]);
        return { credited: false, row: r! };
      }
      await post(q, c, Number(locked.award), "topup.credit", `order:${String(locked.id)}`, { package: locked.package_id, mode: "test" });
      const [r] = await q.query<Record<string, unknown>>("UPDATE payment_orders SET status = 'paid', provider_tx_id = $2, updated_at = now() WHERE id = $1 RETURNING *", [order.id, tx.id]);
      return { credited: true, row: r! };
    },
    now,
  );
  const dto = orderDTO(out.result.row);
  return {
    order: dto,
    credited: out.result.credited,
    message: out.result.credited ? `Payment verified. ${formatNaira(dto.award)} added to your wallet (TEST MODE).` : dto.status === "paid" ? "Already paid and credited." : "This order could not be credited.",
  };
}

export async function cancelOrder(db: Db, txRef: string) {
  await db.query("UPDATE payment_orders SET status = 'cancelled', updated_at = now() WHERE tx_ref = $1 AND status = 'pending'", [txRef]);
}

/** Constant-time comparison of the webhook's `verif-hash` header with FLW_SECRET_HASH. */
export function webhookHashOk(header: unknown, secretHash: string): boolean {
  if (typeof header !== "string" || !header || !secretHash) return false;
  const a = createHash("sha256").update(header).digest();
  const b = createHash("sha256").update(secretHash).digest();
  return timingSafeEqual(a, b);
}
