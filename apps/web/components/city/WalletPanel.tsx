"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Clock, FlaskConical, Sparkles, Wallet } from "lucide-react";
import { formatNaira, type LedgerEntryDTO, type OrderDTO, type TopUpPackage } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { Statement } from "@/components/Statement";
import { api } from "@/lib/api";
import { useGame } from "@/lib/store";

type Billing = Awaited<ReturnType<typeof api.billing>>;

// What each order status means for the player. Only "paid" ever adds money, and only after the server has
// verified the payment with the provider.
const ORDER_STATUS: Record<OrderDTO["status"], { label: string; tone: "ok" | "warn" | "bad" | "" }> = {
  pending: { label: "Waiting for confirmation", tone: "warn" },
  paid: { label: "Added to your wallet", tone: "ok" },
  failed: { label: "Payment failed · nothing added", tone: "bad" },
  cancelled: { label: "Cancelled · nothing added", tone: "" },
  error: { label: "Not confirmed · nothing added yet", tone: "bad" },
};

/** Balance, top-ups (only when the server genuinely offers them) and a readable statement. */
export function WalletPanel({ returnedOrder, topUpOnly, onClose }: { returnedOrder?: string | null; topUpOnly?: boolean; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [billing, setBilling] = useState<Billing | null>(null);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [ledger, setLedger] = useState<LedgerEntryDTO[] | null>(null);
  const [pick, setPick] = useState<TopUpPackage | null>(null);
  const [email, setEmail] = useState("");

  const load = useCallback(async () => {
    const [b, l] = await Promise.all([api.billing().catch(() => null), api.ledger(30).catch(() => null)]);
    setBilling(b);
    setLedger(l ? l.entries : []);
    if (b?.state === "test_checkout") {
      const o = await api.orders().catch(() => null);
      if (o) setOrders(o.orders);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, c.cash]);

  // Back from checkout: verify on the server (never trusting the redirect), poll briefly.
  useEffect(() => {
    if (!returnedOrder || returnedOrder === "invalid") return;
    let tries = 0;
    let stop = false;
    const tick = async () => {
      const r = await api.verifyOrder(returnedOrder).catch(() => null);
      if (stop) return;
      if (r) {
        setCharacter(r.character);
        if (r.order.status !== "pending" || tries >= 5) {
          toast(r.order.status === "paid" ? "success" : "info", r.message);
          void load();
          return;
        }
      }
      if (++tries <= 5) setTimeout(tick, 2000);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [returnedOrder, setCharacter, toast, load]);

  const checkout = async (e: FormEvent) => {
    e.preventDefault();
    if (!pick || billing?.state !== "test_checkout") return;
    const res = await run("checkout", () => api.checkout(pick.id, email.trim()));
    if (res) window.location.assign(res.link);
  };

  const live = billing?.state === "test_checkout";

  return (
    <Panel title={topUpOnly ? "Top up" : "Wallet"} subtitle="Game money · no cash value" icon={<Wallet size={20} />} tone="#0f766e" onClose={onClose}>
      <div className="wallet-hero">
        <small>Balance</small>
        <b className="num">{formatNaira(c.cash)}</b>
        <span>Earn it in the city; spend it in the city. It can&apos;t be withdrawn.</span>
      </div>

      <h3 className="section-title">Top up</h3>
      {billing === null ? (
        <div className="stmt-loading" role="status" aria-label="Checking top-ups">
          <span />
        </div>
      ) : live ? (
        <>
          <p className="notice warn" role="note">
            <FlaskConical size={16} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 6 }} />
            <b>{billing.label}.</b> This server uses a payment sandbox for testing.
          </p>
          <ul className="pkg-grid" role="radiogroup" aria-label="Top-up packages">
            {billing.packages.map((p) => (
              <li key={p.id}>
                <button type="button" className="pkg" role="radio" aria-checked={pick?.id === p.id} onClick={() => setPick(p)}>
                  <b>{p.name}</b>
                  <span className="pkg-award">{formatNaira(p.award)}</span>
                  <small>₦{p.priceNgn.toLocaleString("en-NG")} (test)</small>
                </button>
              </li>
            ))}
          </ul>
          <form onSubmit={checkout} style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="topup-email">Email for the receipt</label>
              <input id="topup-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              <span className="hint">Sent to the payment provider for the receipt; PHLife doesn&apos;t store it.</span>
            </div>
            <button className="btn block" disabled={!pick || busy === "checkout"} type="submit">
              {pick ? `Continue to test checkout · ₦${pick.priceNgn.toLocaleString("en-NG")}` : "Choose a package"}
            </button>
            <p className="hint">Money is added only after the server confirms the payment with the provider.</p>
          </form>
        </>
      ) : (
        <div className="soon-card" role="note">
          <Sparkles size={18} aria-hidden="true" />
          <div>
            <b>Wallet top-ups are coming soon</b>
            <p>You can keep playing and earning game money in the city. Nothing here costs real money.</p>
            <ul className="pkg-preview" aria-label="Planned packages (not available yet)">
              {billing.packages.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <span>{formatNaira(p.award)}</span>
                </li>
              ))}
            </ul>
            {billing.reason && <p className="billing-status">{billing.reason}</p>}
          </div>
        </div>
      )}

      {live && orders.length > 0 && (
        <>
          <h3 className="section-title">Top-up history</h3>
          <ul className="list">
            {orders.map((o) => (
              <li key={o.id} className="row">
                <div className="row-main">
                  <b>{o.packageName}</b>
                  <small>
                    <Clock size={12} aria-hidden="true" style={{ verticalAlign: "-2px" }} /> {new Date(o.createdAt).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })} · ref {o.reference.slice(0, 12)}…
                  </small>
                </div>
                <span className={`pill ${ORDER_STATUS[o.status].tone}`}>{ORDER_STATUS[o.status].label}</span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!topUpOnly && (
        <>
          <h3 className="section-title">Recent activity</h3>
          <Statement entries={ledger} />
        </>
      )}
    </Panel>
  );
}
