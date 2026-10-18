// Wallet top-ups (Flutterwave TEST MODE) with a mocked provider. No network calls leave this machine.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { TOPUP_PACKAGES, type CharacterDTO, type OrderDTO } from "@phlife/shared";
import { REPO_ROOT, loadBillingConfig } from "../src/config";
import type { RunningServer } from "../src/server";
import { FlutterwaveProvider, type PaymentProvider, type ProviderTx } from "../src/services/billing";
import { Client, bootServer, newPlayer } from "./helpers";

// Obviously fake test-format values; never real keys.
const FAKE_SECRET = "FLWSECK_TEST-unit0000000000000000000000000000-X";
const FAKE_HASH = "unit-test-webhook-hash-0123456789";
const BILLING_ENV = {
  BILLING_ENABLED: "true",
  FLW_MODE: "test",
  FLW_PUBLIC_KEY: "FLWPUBK_TEST-unit0000000000000000000000000000-X",
  FLW_SECRET_KEY: FAKE_SECRET,
  FLW_SECRET_HASH: FAKE_HASH,
  FLW_CURRENCY: "NGN",
};

/** In-memory stand-in for Flutterwave: records checkouts, returns whatever transactions a test sets. */
class MockProvider implements PaymentProvider {
  checkouts: Parameters<PaymentProvider["createCheckout"]>[0][] = [];
  txs = new Map<string, ProviderTx>(); // by tx_ref
  calls = 0;
  delayMs = 0;
  async createCheckout(o: Parameters<PaymentProvider["createCheckout"]>[0]) {
    this.checkouts.push(o);
    return { link: `https://checkout.example.test/pay/${o.txRef}` };
  }
  async verifyTransaction(id: string) {
    this.calls++;
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    return [...this.txs.values()].find((t) => t.id === id) ?? null;
  }
  async verifyByReference(txRef: string) {
    this.calls++;
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    return this.txs.get(txRef) ?? null;
  }
  pay(txRef: string, over: Partial<ProviderTx> = {}) {
    const order = this.checkouts.find((c) => c.txRef === txRef)!;
    const tx = { id: String(1_000_000 + this.txs.size), txRef, status: "successful", amount: order.amount, currency: order.currency, ...over };
    this.txs.set(txRef, tx);
    return tx;
  }
}

const mock = new MockProvider();
let srv: RunningServer;
let off: RunningServer;
const logs: string[] = [];

beforeAll(async () => {
  for (const k of ["log", "warn", "error", "info"] as const) {
    const orig = console[k].bind(console);
    vi.spyOn(console, k).mockImplementation((...args: unknown[]) => {
      logs.push(args.map(String).join(" "));
      orig(...args);
    });
  }
  srv = await bootServer(BILLING_ENV, undefined, { payments: mock });
  off = await bootServer();
});
afterAll(async () => {
  await srv.close();
  await off.close();
  vi.restoreAllMocks();
});

const cash = async (userId: string) => Number((await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [userId]))[0]!.cash);
const EMAIL = "player@example.com";

async function checkout(c: Client, packageId = "small_enjoyment") {
  const r = await c.post<{ order: OrderDTO; link: string }>("/api/billing/checkout", { packageId, email: EMAIL });
  expect(r.status).toBe(201);
  return r.body;
}

describe("billing configuration", () => {
  it("is off without keys, and the game still runs", async () => {
    const p = await newPlayer(off.url);
    const cfg = await p.client.get<{ enabled: boolean; reason: string; label: string; packages: unknown[] }>("/api/billing/config");
    expect(cfg.body).toMatchObject({ enabled: false, state: "unavailable", label: "Test checkout · no real payment will be taken" });
    expect(cfg.body.reason).toMatch(/not configured/);
    // Players get one plain sentence: no setting names or other configuration details.
    expect(cfg.body.reason).toBe("Billing is not configured yet.");
    expect(JSON.stringify(cfg.body)).not.toMatch(/BILLING_ENABLED|FLW_|Developer/);
    expect((cfg.body.packages as { name: string }[]).map((x) => x.name)).toEqual(["JJC", "Hot cake", "Senior man", "Idan"]);
    expect(cfg.body.packages).toHaveLength(4);
    const r = await p.client.post("/api/billing/checkout", { packageId: "owambe", email: EMAIL });
    expect(r.status).toBe(503);
    expect(r.body).toMatchObject({ error: { code: "billing_disabled" } });
    expect((await p.client.post("/api/actions/claim_daily")).status).toBe(200);
  });

  it("refuses live mode, live keys, missing hash and non-NGN currency", () => {
    const origins = ["http://localhost:3000"];
    expect(loadBillingConfig({ ...BILLING_ENV }, origins).enabled).toBe(true);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_MODE: "live" }, origins).reason).toMatch(/test/);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_SECRET_KEY: "FLWSECK-livekey000-X" }, origins).reason).toMatch(/TEST keys/);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_PUBLIC_KEY: "FLWPUBK-livekey000-X" }, origins).enabled).toBe(false);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_SECRET_HASH: "" }, origins).enabled).toBe(false);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_CURRENCY: "USD" }, origins).enabled).toBe(false);
    expect(loadBillingConfig({ ...BILLING_ENV, FLW_API_BASE: "https://evil.example" }, origins).enabled).toBe(false);
    expect(loadBillingConfig({ ...BILLING_ENV, PUBLIC_BASE_URL: "https://evil.example" }, origins).enabled).toBe(false);
    expect(loadBillingConfig({ ...BILLING_ENV, BILLING_ENABLED: "false" }, origins).enabled).toBe(false);
  });

  it("never exposes keys in public config", async () => {
    const r = await new Client(srv.url).get("/api/billing/config");
    const all = JSON.stringify(r.body) + JSON.stringify((await new Client(srv.url).get("/api/config")).body);
    expect(all).not.toContain(FAKE_SECRET);
    expect(all).not.toContain(FAKE_HASH);
    expect(all).not.toContain("FLWPUBK");
    expect(r.body).toMatchObject({ enabled: true, mode: "test", currency: "NGN" });
  });
});

describe("checkout", () => {
  it("requires login and a known package; prices come only from the server", async () => {
    expect((await new Client(srv.url).post("/api/billing/checkout", { packageId: "owambe", email: EMAIL })).status).toBe(401);
    const p = await newPlayer(srv.url);
    expect((await p.client.post("/api/billing/checkout", { packageId: "free_money", email: EMAIL })).status).toBe(404);
    expect((await p.client.post("/api/billing/checkout", { packageId: "owambe", email: EMAIL, amount: 1 })).status).toBe(400);
    expect((await p.client.post("/api/billing/checkout", { packageId: "owambe", email: "not-an-email" })).status).toBe(400);
    const { order, link } = await checkout(p.client, "owambe");
    expect(link).toMatch(/^https:\/\//);
    expect(order).toMatchObject({ status: "pending", amount: 4_000, currency: "NGN", award: 350_000 });
    expect(order.reference).toMatch(/^phl_[0-9a-f]{32}$/);
    const sent = mock.checkouts.at(-1)!;
    expect(sent).toMatchObject({ amount: 4_000, currency: "NGN", redirectUrl: "http://localhost:3000/api/billing/return" });
  });

  it("names each package and its game-money award exactly as set (JJC, Hot cake, Senior man, Idan)", () => {
    expect(TOPUP_PACKAGES.map((p) => [p.id, p.name, p.award])).toEqual([
      ["small_enjoyment", "JJC", 70_000],
      ["owambe", "Hot cake", 350_000],
      ["big_step", "Senior man", 800_000],
      ["odogwu", "Idan", 1_750_000],
    ]);
  });

  it("matches the provisional price list (20–25% under the reference prices)", () => {
    for (const p of TOPUP_PACKAGES) {
      const discount = 1 - p.priceNgn / p.referenceNgn;
      expect(discount).toBeGreaterThanOrEqual(0.2 - 1e-9);
      expect(discount).toBeLessThanOrEqual(0.25 + 1e-9);
    }
    expect(TOPUP_PACKAGES.map((p) => [p.award, p.priceNgn])).toEqual([
      [70_000, 800],
      [350_000, 4_000],
      [800_000, 8_000],
      [1_750_000, 15_000],
    ]);
  });
});

describe("verification and crediting", () => {
  it("never credits on the redirect alone ('I paid' does nothing)", async () => {
    const p = await newPlayer(srv.url);
    const before = await cash(p.userId);
    const { order } = await checkout(p.client);
    const res = await fetch(`${srv.url}/api/billing/return?status=successful&tx_ref=${order.reference}&transaction_id=999`, { redirect: "manual" });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`http://localhost:3000/play?topup=${order.id}`);
    expect(await cash(p.userId)).toBe(before);
    const v = await p.client.post<{ credited: boolean; order: OrderDTO }>(`/api/billing/orders/${order.id}/verify`);
    expect(v.body).toMatchObject({ credited: false, order: { status: "pending" } });
  });

  it("credits exactly once after provider verification, even with concurrent verifies, webhooks and redirects", async () => {
    const p = await newPlayer(srv.url);
    const before = await cash(p.userId);
    const { order } = await checkout(p.client, "big_step");
    const tx = mock.pay(order.reference);
    mock.delayMs = 30;
    const results = await Promise.all([
      ...Array.from({ length: 4 }, () => p.client.post<{ credited: boolean }>(`/api/billing/orders/${order.id}/verify`)),
      fetch(`${srv.url}/api/billing/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", "verif-hash": FAKE_HASH },
        body: JSON.stringify({ event: "charge.completed", data: { id: Number(tx.id), tx_ref: order.reference, status: "successful", amount: 1, currency: "NGN" } }),
      }),
      fetch(`${srv.url}/api/billing/return?status=successful&tx_ref=${order.reference}&transaction_id=${tx.id}`, { redirect: "manual" }),
    ]);
    mock.delayMs = 0;
    await new Promise((r) => setTimeout(r, 300)); // let the async webhook verification finish
    const credited = results.slice(0, 4).filter((r) => (r as { body: { credited: boolean } }).body.credited).length;
    expect(credited).toBeLessThanOrEqual(1);
    expect(await cash(p.userId)).toBe(before + 800_000);
    const ledger = await srv.db.query("SELECT 1 FROM ledger WHERE user_id = $1 AND kind = 'topup.credit'", [p.userId]);
    expect(ledger).toHaveLength(1);
    const orders = await p.client.get<{ orders: OrderDTO[] }>("/api/billing/orders");
    expect(orders.body.orders[0]).toMatchObject({ status: "paid", award: 800_000 });
    // Verifying again later is a no-op.
    const again = await p.client.post<{ credited: boolean; character: CharacterDTO }>(`/api/billing/orders/${order.id}/verify`);
    expect(again.body.credited).toBe(false);
    expect(again.body.character.cash).toBe(before + 800_000);
  });

  it("rejects amount, currency and reference mismatches", async () => {
    for (const over of [{ amount: 799 }, { currency: "USD" }, { status: "successful", txRef: "phl_" + "0".repeat(32) }]) {
      const p = await newPlayer(srv.url);
      const before = await cash(p.userId);
      const { order } = await checkout(p.client);
      mock.pay(order.reference, over);
      if ("txRef" in over) {
        // The provider returns a transaction for a different reference under this one.
        mock.txs.set(order.reference, { ...mock.txs.get(order.reference)!, txRef: over.txRef! });
      }
      const v = await p.client.post<{ credited: boolean; order: OrderDTO }>(`/api/billing/orders/${order.id}/verify`);
      expect(v.body.credited).toBe(false);
      expect(v.body.order.status).toBe("error");
      expect(await cash(p.userId)).toBe(before);
    }
  });

  it("marks failed and cancelled payments without crediting", async () => {
    const p = await newPlayer(srv.url);
    const before = await cash(p.userId);
    const a = await checkout(p.client);
    mock.pay(a.order.reference, { status: "failed" });
    expect((await p.client.post<{ order: OrderDTO }>(`/api/billing/orders/${a.order.id}/verify`)).body.order.status).toBe("failed");
    const b = await checkout(p.client);
    await fetch(`${srv.url}/api/billing/return?status=cancelled&tx_ref=${b.order.reference}`, { redirect: "manual" });
    const orders = await p.client.get<{ orders: OrderDTO[] }>("/api/billing/orders");
    expect(orders.body.orders.find((o) => o.id === b.order.id)!.status).toBe("cancelled");
    expect(await cash(p.userId)).toBe(before);
  });

  it("won't let one provider transaction pay for two orders", async () => {
    const p = await newPlayer(srv.url);
    const first = await checkout(p.client);
    const tx = mock.pay(first.order.reference);
    await p.client.post(`/api/billing/orders/${first.order.id}/verify`);
    const second = await checkout(p.client);
    mock.txs.set(second.order.reference, { ...tx, txRef: second.order.reference });
    const v = await p.client.post<{ credited: boolean; order: OrderDTO }>(`/api/billing/orders/${second.order.id}/verify`);
    expect(v.body.credited).toBe(false);
    expect(v.body.order.status).toBe("error");
  });

  it("keeps orders private to their owner", async () => {
    const owner = await newPlayer(srv.url);
    const other = await newPlayer(srv.url);
    const { order } = await checkout(owner.client);
    expect((await other.client.post(`/api/billing/orders/${order.id}/verify`)).status).toBe(404);
    expect((await other.client.get<{ orders: OrderDTO[] }>("/api/billing/orders")).body.orders.some((o) => o.id === order.id)).toBe(false);
  });

  it("rejects webhooks without the right verif-hash", async () => {
    const p = await newPlayer(srv.url);
    const { order } = await checkout(p.client);
    const tx = mock.pay(order.reference);
    const before = await cash(p.userId);
    for (const hash of [undefined, "wrong", FAKE_HASH + "x"]) {
      const r = await fetch(`${srv.url}/api/billing/webhook`, {
        method: "POST",
        headers: { "content-type": "application/json", ...(hash ? { "verif-hash": hash } : {}) },
        body: JSON.stringify({ data: { id: Number(tx.id), tx_ref: order.reference } }),
      });
      expect(r.status).toBe(401);
    }
    await new Promise((r) => setTimeout(r, 100));
    expect(await cash(p.userId)).toBe(before);
  });
});

describe("Flutterwave client", () => {
  /** A local fake of the Flutterwave API (never the real one). */
  async function fakeApi(handler: http.RequestListener) {
    const server = http.createServer(handler);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    return { server, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
  }

  it("sends the documented checkout request with the secret only in the Authorization header", async () => {
    let seen: { url?: string; auth?: string; body?: Record<string, unknown> } = {};
    const { server, base } = await fakeApi((req, res) => {
      let data = "";
      req.on("data", (c) => (data += c));
      req.on("end", () => {
        seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(data || "{}") };
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ status: "success", data: { link: "https://checkout-testing.flutterwave.com/v3/hosted/pay/abc" } }));
      });
    });
    const fw = new FlutterwaveProvider({ apiBase: base, secretKey: FAKE_SECRET, timeoutMs: 2_000 });
    const out = await fw.createCheckout({ txRef: "phl_x", amount: 800, currency: "NGN", redirectUrl: "http://localhost:3000/api/billing/return", email: EMAIL, title: "t", description: "d", orderId: "o" });
    expect(out.link).toMatch(/^https:/);
    expect(seen.url).toBe("/v3/payments");
    expect(seen.auth).toBe(`Bearer ${FAKE_SECRET}`);
    expect(seen.body).toMatchObject({ tx_ref: "phl_x", amount: 800, currency: "NGN", customer: { email: EMAIL } });
    expect(JSON.stringify(seen.body)).not.toContain(FAKE_SECRET);
    server.close();
  });

  it("times out cleanly and leaves the order pending", async () => {
    const { server, base } = await fakeApi(() => undefined); // never answers
    const fw = new FlutterwaveProvider({ apiBase: base, secretKey: FAKE_SECRET, timeoutMs: 150 });
    await expect(fw.verifyByReference("phl_x")).rejects.toMatchObject({ code: "provider_unavailable" });
    server.closeAllConnections();
    server.close();
  });

  it("parses verify responses and ignores malformed transaction ids", async () => {
    const { server, base } = await fakeApi((req, res) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ status: "success", data: { id: 42, tx_ref: "phl_y", status: "successful", amount: 800, currency: "NGN" } }));
    });
    const fw = new FlutterwaveProvider({ apiBase: base, secretKey: FAKE_SECRET, timeoutMs: 2_000 });
    expect(await fw.verifyTransaction("42")).toEqual({ id: "42", txRef: "phl_y", status: "successful", amount: 800, currency: "NGN" });
    expect(await fw.verifyTransaction("../../etc")).toBeNull();
    server.close();
  });
});

describe("secrets", () => {
  it("never appear in server logs", () => {
    const all = logs.join("\n");
    expect(all).not.toContain(FAKE_SECRET);
    expect(all).not.toContain(FAKE_HASH);
  });

  it("never appear in the browser bundle or in NEXT_PUBLIC_ variables", () => {
    const envExample = fs.readFileSync(path.join(REPO_ROOT, ".env.example"), "utf8");
    expect(envExample).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(FLW|SECRET|HASH)/);
    expect(envExample).not.toMatch(/FLWSECK_TEST-[A-Za-z0-9]{10,}/);
    const staticDir = path.join(REPO_ROOT, "apps/web/.next/static");
    if (!fs.existsSync(staticDir)) return; // not built yet; `npm run build` then re-run to cover the bundle
    const env = fs.existsSync(path.join(REPO_ROOT, ".env")) ? fs.readFileSync(path.join(REPO_ROOT, ".env"), "utf8") : "";
    const secrets = [...env.matchAll(/^(FLW_SECRET_KEY|FLW_SECRET_HASH|SESSION_SECRET)=(.+)$/gm)].map((m) => m[2]!.trim()).filter((v) => v.length >= 8);
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    for (const f of walk(staticDir).filter((f) => f.endsWith(".js"))) {
      const src = fs.readFileSync(f, "utf8");
      expect(src.includes("FLWSECK"), f).toBe(false);
      for (const s of secrets) expect(src.includes(s), f).toBe(false);
    }
  });
});
