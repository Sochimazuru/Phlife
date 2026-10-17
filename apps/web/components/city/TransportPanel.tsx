"use client";

import { useEffect, useMemo, useState } from "react";
import { Car, Footprints, Helicopter } from "lucide-react";
import { WORLD, formatNaira } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api, newRequestId, type RideQuote } from "@/lib/api";
import { useGame } from "@/lib/store";
import { allPlaces } from "./places";

const mins = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60_000)} min`);

/** Ground rides (keke, okada, bus, taxi, premium, airport transfer), walking, and the VIP helicopter. */
export function TransportPanel({ initialDest, indoors, onWalk, onLeave, onClose }: { initialDest?: string; indoors: boolean; onWalk: (dest: string) => void; onLeave: () => void; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const places = useMemo(() => allPlaces(c.residence), [c.residence]);
  const [dest, setDest] = useState(initialDest ?? "");
  const [quote, setQuote] = useState<RideQuote | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [reqId, setReqId] = useState(newRequestId);
  const [pad, setPad] = useState<string | null>(null);
  const [chop, setChop] = useState<{ to: string; fare: number; durationMs: number; km: number } | null>(null);

  useEffect(() => {
    setQuote(null);
    setMode(null);
    if (!dest || indoors) return;
    void run("quote", () => api.quote(dest)).then((q) => q && setQuote(q));
  }, [dest, indoors, run]);

  // Are we standing at a helipad? Then offer the helicopter.
  useEffect(() => {
    if (indoors) return;
    void api
      .chopperQuote("")
      .then((r) => setPad(r.at))
      .catch(() => setPad(null));
  }, [indoors]);
  useEffect(() => {
    if (!pad) return;
    const to = (WORLD.helipads ?? []).find((h) => h.id !== pad);
    if (!to) return;
    void api.chopperQuote(to.id).then((r) => r.quote && setChop({ to: to.id, fare: r.quote.fare, durationMs: r.quote.durationMs, km: r.quote.km }));
  }, [pad]);

  const confirm = async () => {
    if (!mode || !quote) return;
    const res = await run("ride", () => api.ride(dest, mode, reqId));
    if (!res) return;
    setReqId(newRequestId());
    setCharacter(res.character);
    toast("success", res.message ?? "On your way!");
    onClose();
  };

  if (indoors) {
    return (
      <Panel title="Rides" subtitle="Keke, okada, bus, taxi, premium" icon={<Car size={20} />} onClose={onClose}>
        <p className="hint">You're indoors. Step outside to catch a ride.</p>
        <button className="btn block" onClick={onLeave}>
          Leave building
        </button>
      </Panel>
    );
  }

  return (
    <Panel title="Rides" subtitle="Fares are set by the server · 1 in-game km ≈ 100 m of street" icon={<Car size={20} />} onClose={onClose}>
      <div className="field">
        <label htmlFor="dest">Where to?</label>
        <select id="dest" value={dest} onChange={(e) => setDest(e.target.value)}>
          <option value="">Choose a destination…</option>
          {places.map((p) => (
            <option key={p.id} value={p.id}>
              {p.short} — {p.district}
            </option>
          ))}
        </select>
      </div>
      {busy === "quote" && <p className="hint">Getting fares…</p>}
      {quote && (
        <>
          <p className="hint">
            {quote.dest.name}: {quote.km} km by road.
          </p>
          <ul className="list" role="radiogroup" aria-label="Ride options">
            <li className="row">
              <div className="row-lead">
                <span className="row-ic" style={{ background: "#64748b" }}>
                  <Footprints size={18} />
                </span>
                <div className="row-main">
                  <b>Walk</b>
                  <small>Free · about {mins(quote.walk.durationMs)}</small>
                </div>
              </div>
              <button className="btn small secondary" onClick={() => onWalk(dest)}>
                Walk
              </button>
            </li>
            {quote.options.map((o) => (
              <li key={o.mode} className="row" role="radio" aria-checked={mode === o.mode} tabIndex={0} onClick={() => setMode(o.mode)} onKeyDown={(e) => e.key === "Enter" && setMode(o.mode)} style={mode === o.mode ? { borderColor: "var(--accent)", boxShadow: "0 0 0 2px var(--accent-soft)" } : undefined}>
                <div className="row-main">
                  <b>{o.name}</b>
                  <small>
                    {o.blurb} · {mins(o.durationMs)}
                  </small>
                </div>
                <span className="price">{formatNaira(o.fare)}</span>
              </li>
            ))}
          </ul>
          <button className="btn block" style={{ marginTop: 12 }} disabled={!mode || busy === "ride"} onClick={confirm}>
            {mode ? `Confirm ${quote.options.find((o) => o.mode === mode)?.name} · ${formatNaira(quote.options.find((o) => o.mode === mode)?.fare ?? 0)}` : "Pick a ride"}
          </button>
          <p className="hint">You pay once when you confirm. You can skip the trip at any time; the fare is the same.</p>
        </>
      )}
      <h3 className="section-title">VIP helicopter</h3>
      {pad && chop ? (
        <div className="row">
          <div className="row-lead">
            <span className="row-ic" style={{ background: "#0f766e" }}>
              <Helicopter size={18} />
            </span>
            <div className="row-main">
              <b>To {(WORLD.helipads ?? []).find((h) => h.id === chop.to)?.name}</b>
              <small>
                {chop.km} km · {mins(chop.durationMs)}
              </small>
            </div>
          </div>
          <button
            className="btn small"
            disabled={busy === "chopper"}
            onClick={async () => {
              const res = await run("chopper", () => api.chopper(chop.to, newRequestId()));
              if (res) {
                setCharacter(res.character);
                toast("success", res.message ?? "Lifting off!");
                onClose();
              }
            }}
          >
            {formatNaira(chop.fare)}
          </button>
        </div>
      ) : (
        <p className="hint">Walk to a helipad (Airport Heliport or the Garden Crest Estate pad) to book a VIP lift.</p>
      )}
    </Panel>
  );
}
