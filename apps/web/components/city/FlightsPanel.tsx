"use client";

import { useCallback, useEffect, useState } from "react";
import { Plane } from "lucide-react";
import { flightNumber, formatNaira, type AirportCode } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api, newRequestId, type FlightBoard } from "@/lib/api";
import { useGame } from "@/lib/store";

type Tab = "book" | "trips" | "jets";
const STATUS: Record<string, string> = { booked: "Booked", boarded: "In flight", arrived: "Arrived", missed: "Missed", cancelled: "Cancelled (refunded)" };
const time = (iso: string) => new Date(Date.parse(iso) + 3600_000).toISOString().slice(11, 16); // West Africa Time

/** Airline booking (PHC ↔ Abuja/Lagos), trips (board/cancel, history), and private jets. */
export function FlightsPanel({ initialTab = "book", onClose }: { initialTab?: Tab; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [board, setBoard] = useState<FlightBoard | null>(null);
  const [route, setRoute] = useState<string>("");
  const [cabin, setCabin] = useState("economy");
  const [insurance, setInsurance] = useState(false);
  const [dep, setDep] = useState<string>("");
  const [reqId, setReqId] = useState(newRequestId);
  const [jetName, setJetName] = useState("");

  const load = useCallback(async () => {
    const b = await run("flights", () => api.flights());
    if (!b) return;
    setBoard(b);
    const from = b.routes.filter((r) => r.from === b.location);
    setRoute((cur) => (from.some((r) => r.id === cur) ? cur : (from[0]?.id ?? "")));
    setDep((cur) => (b.departures.includes(cur) ? cur : (b.departures[0] ?? "")));
  }, [run]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!board) return <Panel title="Flights" icon={<Plane size={20} />} onClose={onClose}><p className="hint">Loading the departures board…</p></Panel>;
  const r = board.routes.find((x) => x.id === route);
  const cab = r?.cabins.find((x) => x.id === cabin);
  const total = cab ? cab.fare + (insurance ? cab.insuranceFee : 0) : 0;
  const here = board.airports.find((a) => a.code === board.location);

  const book = async () => {
    if (!r || !dep) return;
    const res = await run("book", () => api.bookFlight(r.id, cabin, insurance, Date.parse(dep), reqId));
    if (!res) return;
    setReqId(newRequestId());
    setCharacter(res.character);
    toast("success", res.message ?? "Booked.");
    await load();
    setTab("trips");
  };

  return (
    <Panel title="PH Live Air" subtitle={`You're at ${here?.city ?? board.location} · in-game fares`} icon={<Plane size={20} />} tone="#0369a1" onClose={onClose}>
      <div className="tabs" role="tablist" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
        {(["book", "trips", "jets"] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === "book" ? "Book" : t === "trips" ? "My trips" : "My jet"}
          </button>
        ))}
      </div>

      {tab === "book" && (
        <>
          <div className="fl-hero">
            <b>{board.airline.name}</b>
            <small>Fictional in-game airline · fares in game money · no real tickets</small>
          </div>
          <h3 className="section-title">Where to?</h3>
          <div className="fl-dests" role="radiogroup" aria-label="Destination">
            {board.routes
              .filter((x) => x.from === board.location)
              .map((x) => {
                const to = board.airports.find((a) => a.code === x.to);
                return (
                  <button key={x.id} className="fl-dest" role="radio" aria-checked={route === x.id} onClick={() => setRoute(x.id)}>
                    <small>{x.to}</small>
                    <b>{to?.city}</b>
                    <small>
                      {x.minutes} min · from {formatNaira(x.cabins[0]?.fare ?? x.fare)}
                    </small>
                  </button>
                );
              })}
          </div>
          {r && <p className={`fl-note${r.to === "PHC" ? " ok" : ""}`}>{board.destinations[r.to]}</p>}
          <h3 className="section-title">Departure · West Africa Time</h3>
          <div className="fl-deps" role="radiogroup" aria-label="Departure">
            {board.departures.map((d) => (
              <button key={d} className="fl-dep" role="radio" aria-checked={dep === d} onClick={() => setDep(d)}>
                <b className="num">{time(d)}</b>
                <small className="num">{r ? flightNumber(r.id, Date.parse(d)) : ""}</small>
              </button>
            ))}
          </div>
          <p className="hint">Boarding opens when you book and closes 20 minutes after departure.</p>
          <h3 className="section-title">Cabin</h3>
          <ul className="fl-cabins" role="radiogroup" aria-label="Cabin">
            {r?.cabins.map((x) => (
              <li key={x.id}>
                <button className="fl-cabin" role="radio" aria-checked={cabin === x.id} onClick={() => setCabin(x.id)}>
                  <span>
                    <b>{x.name}</b>
                    <small>{x.perks}</small>
                  </span>
                  <span className="price num">{formatNaira(x.fare)}</span>
                </button>
              </li>
            ))}
          </ul>
          <label className="switch-row">
            <span>
              <b>Baggage insurance (+{cab ? formatNaira(cab.insuranceFee) : "—"})</b>
              <small>{board.insurance.note}</small>
            </span>
            <input type="checkbox" role="switch" checked={insurance} onChange={(e) => setInsurance(e.target.checked)} aria-label="Add baggage insurance" />
          </label>
          <h3 className="section-title">Summary</h3>
          <dl className="fl-sum">
            <dt>Base fare (Economy)</dt>
            <dd className="num">{r ? formatNaira(r.fare) : "—"}</dd>
            <dt>{cab?.name ?? "Cabin"}</dt>
            <dd className="num">{cab ? formatNaira(cab.fare) : "—"}</dd>
            <dt>Baggage insurance</dt>
            <dd className="num">{insurance && cab ? formatNaira(cab.insuranceFee) : "₦0"}</dd>
            <dt className="total">Total</dt>
            <dd className="total num">{formatNaira(total)}</dd>
            <dt>Your balance</dt>
            <dd className="num">{formatNaira(c.cash)}</dd>
            {c.cash < total && (
              <>
                <dt className="short">Short by</dt>
                <dd className="short num">{formatNaira(total - c.cash)}</dd>
              </>
            )}
          </dl>
          <p className="hint">{board.modifiers}</p>
          <button className="btn block" style={{ marginTop: 10 }} disabled={!r || !dep || busy === "book" || c.cash < total} onClick={book}>
            {c.cash < total ? `You need ${formatNaira(total - c.cash)} more` : busy === "book" ? "Booking…" : `Book ${r && dep ? flightNumber(r.id, Date.parse(dep)) : ""} · ${formatNaira(total)}`}
          </button>
        </>
      )}

      {tab === "trips" && (
        <ul className="list">
          {board.bookings.length === 0 && <li className="hint">No trips yet.</li>}
          {board.bookings.map((b) => (
            <li key={b.id} className="fl-ticket">
              <div className="fl-ticket-top">
                <small className="num">
                  {b.kind === "jet" ? "Private jet" : `${board.airline.name} ${b.flightNo}`} · Ref {b.reference}
                </small>
                <span className="pill">{STATUS[b.status] ?? b.status}</span>
              </div>
              <div className="fl-ticket-route">
                {b.from} <Plane size={16} aria-hidden="true" /> {b.to}
              </div>
              <div className="row-main">
                <small>
                  Departs {time(b.departsAt)} WAT · {b.kind === "jet" ? "Private" : b.cabin} · {formatNaira(b.total)}
                  {b.insuranceFee ? " (insured)" : ""}
                </small>
                {b.compensation > 0 && <small style={{ color: "var(--accent-strong)" }}>Bag delayed: insurance paid {formatNaira(b.compensation)}</small>}
              </div>
              {b.status === "booked" && (
                <span style={{ display: "flex", gap: 6 }}>
                  <button
                    className="btn small"
                    disabled={busy === "board"}
                    onClick={async () => {
                      const res = await run("board", () => api.board(b.id));
                      if (res) {
                        setCharacter(res.character);
                        toast("success", res.message ?? "Boarding.");
                        onClose();
                      }
                    }}
                  >
                    Board
                  </button>
                  <button
                    className="btn small ghost"
                    onClick={async () => {
                      const res = await run("cancel", () => api.cancelFlight(b.id));
                      if (res) {
                        setCharacter(res.character);
                        toast("info", res.message ?? "Cancelled.");
                        void load();
                      }
                    }}
                  >
                    Cancel
                  </button>
                </span>
              )}
            </li>
          ))}
          <li className="hint">Board at the airport: Port Harcourt's terminal (or the Abuja/Lagos arrivals hall when you're there).</li>
        </ul>
      )}

      {tab === "jets" && (
        <>
          {board.jets.length > 0 && <h3 className="section-title">Your jets</h3>}
          <ul className="list">
            {board.jets.map((j) => (
              <li key={j.id} className="row" style={{ alignItems: "flex-start" }}>
                <div className="row-main">
                  <b>{j.name}</b>
                  <small>
                    {board.jetModels.find((m) => m.id === j.model)?.name} · {j.trips} trip(s)
                  </small>
                </div>
                <span style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {(["PHC", "ABV", "LOS"] as AirportCode[])
                    .filter((to) => to !== board.location)
                    .map((to) => (
                      <button
                        key={to}
                        className="btn small"
                        disabled={busy === "flyjet"}
                        onClick={async () => {
                          const res = await run("flyjet", () => api.flyJet(j.id, to, newRequestId()));
                          if (res) {
                            setCharacter(res.character);
                            toast("success", res.message ?? "Wheels up.");
                            onClose();
                          }
                        }}
                      >
                        Fly to {to}
                      </button>
                    ))}
                </span>
              </li>
            ))}
          </ul>
          <p className="hint">Each private trip costs {formatNaira(board.jetTripFee)} for handling and fuel. Fly from the airport where you are.</p>
          <h3 className="section-title">Buy a jet</h3>
          <div className="field">
            <label htmlFor="jetname">Name your jet</label>
            <input id="jetname" value={jetName} maxLength={24} onChange={(e) => setJetName(e.target.value)} placeholder="e.g. Garden Breeze" />
          </div>
          <ul className="list">
            {board.jetModels.map((m) => (
              <li key={m.id} className="row">
                <div className="row-main">
                  <b>{m.name}</b>
                  <small>
                    {m.class} · {m.seats} seats
                  </small>
                </div>
                <button
                  className="btn small"
                  disabled={jetName.trim().length < 2 || c.cash < m.price || busy === "buyjet"}
                  onClick={async () => {
                    const res = await run("buyjet", () => api.buyJet(m.id, jetName.trim(), newRequestId()));
                    if (res) {
                      setCharacter(res.character);
                      toast("success", res.message ?? "Jet bought.");
                      setJetName("");
                      void load();
                    }
                  }}
                >
                  {formatNaira(m.price)}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">Jets are sold at the airport's private aviation desk — be at the airport to buy.</p>
        </>
      )}
    </Panel>
  );
}
