"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, Landmark, ShieldCheck } from "lucide-react";
import { TRANSFER, formatNaira } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api, newRequestId, type Receipt } from "@/lib/api";
import { useGame } from "@/lib/store";

type Step = { kind: "form" } | { kind: "confirm"; to: string; amount: number; note: string } | { kind: "done"; receipt: Receipt };

/** PHLife Bank — fictional, in-game money only. Send to another resident with a confirmation step. */
export function BankPanel({ onClose }: { onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [history, setHistory] = useState<Receipt[]>([]);
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [step, setStep] = useState<Step>({ kind: "form" });
  const [reqId, setReqId] = useState(newRequestId);
  const [pinOn, setPinOn] = useState(false);
  const [pin, setPin] = useState("");
  useEffect(() => {
    api
      .security()
      .then((r) => setPinOn(r.pin.enabled))
      .catch(() => undefined);
  }, []);
  const load = useCallback(() => api.bankHistory().then((r) => setHistory(r.transfers)).catch(() => undefined), []);
  useEffect(() => {
    void load();
  }, [load]);

  const review = async (e: FormEvent) => {
    e.preventDefault();
    const n = Math.round(Number(amount));
    if (!Number.isFinite(n) || n < TRANSFER.min || n > TRANSFER.max) return toast("error", `Send between ${formatNaira(TRANSFER.min)} and ${formatNaira(TRANSFER.max)}.`);
    if (n > c.cash) return toast("error", "You don't have that much.");
    const r = await run("lookup", () => api.bankRecipient(to.trim()));
    if (!r) return;
    if (!r.found) return toast("error", "No resident with that name.");
    if (r.self) return toast("error", "You can't send money to yourself.");
    setStep({ kind: "confirm", to: r.name!, amount: n, note: note.trim() });
  };

  const confirm = async () => {
    if (step.kind !== "confirm") return;
    const res = await run("send", () => api.bankTransfer(step.to, step.amount, step.note || undefined, reqId, pinOn ? pin : undefined));
    setPin("");
    if (!res) return;
    setCharacter(res.character);
    setReqId(newRequestId()); // the next transfer is a new request; retries of this one reuse reqId
    setStep({ kind: "done", receipt: res.receipt });
    setTo("");
    setAmount("");
    setNote("");
    void load();
  };

  return (
    <Panel title="PHLife Bank" subtitle="Fictional bank · game money only · not connected to real banks" icon={<Landmark size={20} />} tone="#0f766e" onClose={onClose}>
      <dl className="kv">
        <dt>Balance</dt>
        <dd>{formatNaira(c.cash)}</dd>
      </dl>
      {step.kind === "form" && (
        <form onSubmit={review} style={{ marginTop: 12 }}>
          <h3 className="section-title">Send money to a resident</h3>
          <div className="field">
            <label htmlFor="bank-to">Resident's name</label>
            <input id="bank-to" value={to} onChange={(e) => setTo(e.target.value)} required minLength={2} maxLength={20} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="bank-amount">Amount (₦{TRANSFER.min.toLocaleString("en-NG")}–₦{TRANSFER.max.toLocaleString("en-NG")})</label>
            <input id="bank-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))} required />
          </div>
          <div className="field">
            <label htmlFor="bank-note">Note (optional)</label>
            <input id="bank-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} />
          </div>
          <button className="btn block" type="submit" disabled={busy === "lookup"}>
            Review transfer
          </button>
          <p className="hint">Up to {TRANSFER.perDay} transfers a day. No fees.</p>
        </form>
      )}
      {step.kind === "confirm" && (
        <div style={{ marginTop: 12 }} role="group" aria-label="Confirm transfer">
          <h3 className="section-title">Confirm</h3>
          <dl className="kv">
            <dt>To</dt>
            <dd>{step.to}</dd>
            <dt>Amount</dt>
            <dd>{formatNaira(step.amount)}</dd>
            <dt>Fee</dt>
            <dd>₦0</dd>
            {step.note && (
              <>
                <dt>Note</dt>
                <dd>{step.note}</dd>
              </>
            )}
          </dl>
          <p className="hint" style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <ShieldCheck size={14} aria-hidden="true" /> Check the name. Transfers can't be reversed.
          </p>
          {pinOn && (
            <div className="field">
              <label htmlFor="bank-pin">Wallet PIN</label>
              <input id="bank-pin" className="input pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
              <span className="hint">Forgot it? Settings → Security → Remove PIN (needs your password).</span>
            </div>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn secondary" onClick={() => setStep({ kind: "form" })}>
              Back
            </button>
            <button className="btn block" disabled={busy === "send" || (pinOn && pin.length !== 4)} onClick={confirm}>
              Send {formatNaira(step.amount)}
            </button>
          </div>
        </div>
      )}
      {step.kind === "done" && (
        <div style={{ marginTop: 12 }} role="status">
          <h3 className="section-title">Receipt</h3>
          <dl className="kv">
            <dt>Sent to</dt>
            <dd>{step.receipt.counterparty}</dd>
            <dt>Amount</dt>
            <dd>{formatNaira(step.receipt.amount)}</dd>
            <dt>Reference</dt>
            <dd className="num">{step.receipt.reference}</dd>
            <dt>Time</dt>
            <dd>{new Date(step.receipt.createdAt).toLocaleString()}</dd>
          </dl>
          <button className="btn block" style={{ marginTop: 10 }} onClick={() => setStep({ kind: "form" })}>
            Done
          </button>
        </div>
      )}
      <h3 className="section-title">Transfers</h3>
      <ul className="list">
        {history.length === 0 && <li className="hint">No transfers yet.</li>}
        {history.map((t) => (
          <li key={t.id} className="row">
            <div className="row-lead">
              <span className="row-ic" style={{ background: t.direction === "sent" ? "#64748b" : "#0f766e" }} aria-hidden="true">
                {t.direction === "sent" ? <ArrowUpRight size={18} /> : <ArrowDownLeft size={18} />}
              </span>
              <div className="row-main">
                <b>
                  {t.direction === "sent" ? "To" : "From"} {t.counterparty}
                </b>
                <small>
                  {t.reference} · {new Date(t.createdAt).toLocaleString()}
                  {t.note ? ` · “${t.note}”` : ""}
                </small>
              </div>
            </div>
            <span className="price" style={{ color: t.direction === "received" ? "var(--accent-strong)" : "var(--ink-700)" }}>
              {t.direction === "received" ? "+" : "−"}
              {formatNaira(t.amount)}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
