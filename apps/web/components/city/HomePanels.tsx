"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Radio, ShoppingBag, Sofa } from "lucide-react";
import { FURNITURE, FURNITURE_CATEGORIES, creatorLevel, footprint, formatNaira, furnitureById, type FurnitureCategory, type PlacedFurniture } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api, type PropertyRow } from "@/lib/api";
import { useGame } from "@/lib/store";
import { TapsGame } from "./MiniGames";

// ---------------------------------------------------------------- housing

export function HousingPanel({ onWalkTo, onView, onClose }: { onWalkTo: (x: number, z: number) => void; onView: (propertyId: string) => void; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [rows, setRows] = useState<PropertyRow[] | null>(null);
  const [area, setArea] = useState("all");
  const load = useCallback(() => run("props", () => api.properties()).then((r) => r && setRows(r.properties)), [run]);
  const areas = ["all", ...new Set((rows ?? []).map((p) => p.district))];
  const shown = (rows ?? []).filter((p) => area === "all" || p.district === area);
  useEffect(() => {
    void load();
  }, [load]);
  const doAct = async (key: string, fn: () => ReturnType<typeof api.acquire>) => {
    const res = await run(key, fn);
    if (res) {
      setCharacter(res.character);
      if (res.message) toast("success", res.message);
      void load();
    }
  };
  return (
    <Panel title="Housing" subtitle="Fictional listings · prices in game naira" icon={<Building2 size={20} />} tone="#ea580c" onClose={onClose}>
      <p className="hint">
        Home now: <b>{c.residence ? rows?.find((r) => r.id === c.residence)?.name ?? c.residence : "your rented room at the housing block"}</b>. To buy or rent, view the home first (walk to its door), or sign at the estate's sales office by the gate (Garden Crest, NAF Harmony, RivTaf Golf, Reef Court). Estate names are real places; the in-game layouts, homes and prices are fictional.
      </p>
      <div className="chips" role="tablist" aria-label="Filter by area" style={{ margin: "8px 0" }}>
        {areas.map((a) => (
          <button key={a} className="chip" role="tab" aria-selected={area === a} aria-checked={area === a} onClick={() => setArea(a)}>
            {a === "all" ? "All" : a}
          </button>
        ))}
      </div>
      {c.residence && (
        <button className="btn small secondary" onClick={() => doAct("home:null", () => api.setHome(null))}>
          Switch back to my room
        </button>
      )}
      <ul className="list" style={{ marginTop: 10 }}>
        {shown.map((p) => (
          <li key={p.id} className="row" style={{ alignItems: "flex-start" }}>
            <div className="row-main">
              <b>{p.name}</b>
              <small>
                {p.district} · {p.kind ?? `${p.bedrooms} bed`} · {p.tier === "luxury" ? "luxury" : "mid-range"}
              </small>
              <small>
                Buy {formatNaira(p.price)}
                {p.weeklyRent ? ` · Rent ${formatNaira(p.weeklyRent)}/week` : " · sale only"}
              </small>
              <small>
                <span className="pill">{p.status}</span>
                {p.paidUntil ? ` paid until ${new Date(p.paidUntil).toDateString()}` : ""}
              </small>
            </div>
            <span style={{ display: "grid", gap: 6, justifyItems: "end" }}>
              {p.status !== "taken" && (
                <button className="btn small secondary" onClick={() => (onWalkTo(p.door.x, p.door.z), onClose())}>
                  Go there
                </button>
              )}
              {p.status === "available" && (
                <button className="btn small secondary" onClick={() => onView(p.id)}>
                  View inside
                </button>
              )}
              {(p.status === "available" || p.status === "renting") && (
                <button className="btn small" disabled={busy === `buy:${p.id}` || c.cash < p.price} onClick={() => doAct(`buy:${p.id}`, () => api.acquire(p.id, "buy"))}>
                  Buy
                </button>
              )}
              {p.weeklyRent && (p.status === "available" || p.status === "renting") && (
                <button className="btn small" disabled={busy === `rent:${p.id}`} onClick={() => doAct(`rent:${p.id}`, () => api.acquire(p.id, "rent"))}>
                  {p.status === "renting" ? "Renew" : "Rent"}
                </button>
              )}
              {(p.status === "owned" || p.status === "renting") && c.residence !== p.id && (
                <button className="btn small" onClick={() => doAct(`home:${p.id}`, () => api.setHome(p.id))}>
                  Make home
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="hint">“View inside” works when you're standing at the front door.</p>
    </Panel>
  );
}

// ---------------------------------------------------------------- buy catalogue (furniture, appliances, gear)

const sizeOf = (model: string) => {
  try {
    const f = footprint(model, 0, 0, 0);
    return `${f.w.toFixed(1)} × ${f.d.toFixed(1)} m`;
  } catch {
    return "";
  }
};
const MOUNT_NOTE: Record<string, string> = { surface: "Sits on a counter, table or desk", wall: "Wall-mounted" };

function Thumb({ model, thumbnail }: { model: string; thumbnail?: (model: string) => Promise<string> }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void thumbnail?.(model).then((u) => on && setSrc(u || null));
    return () => {
      on = false;
    };
  }, [model, thumbnail]);
  return <span className="thumb">{src ? <img src={src} alt="" /> : <ShoppingBag size={26} aria-hidden="true" />}</span>;
}

/**
 * The Buy catalogue: home appliances, furniture, electronics, creator gear, decor. Items are delivered to
 * your storage; at home you can place them straight away. Prices and effects come from the shared
 * catalogue and the server charges them — the client never sets a price.
 */
export function ShopPanel({
  creatorOnly,
  atHome,
  furniture = [],
  thumbnail,
  onPlace,
  onClose,
}: {
  creatorOnly?: boolean;
  atHome?: boolean;
  furniture?: PlacedFurniture[];
  thumbnail?: (model: string) => Promise<string>;
  onPlace?: (itemId: string) => void;
  onClose: () => void;
}) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const [cat, setCat] = useState<FurnitureCategory>(creatorOnly ? "creator" : "appliances");
  const items = FURNITURE.filter((f) => f.category === cat);
  const placedCount = (id: string) => furniture.filter((f) => f.itemId === id).length;
  return (
    <Panel title={creatorOnly ? "Creator gear" : "Buy"} subtitle={atHome ? "Delivered to your home storage · place it right away" : "Delivered to your home storage"} icon={<ShoppingBag size={20} />} tone="#0f766e" onClose={onClose}>
      <div className="chips" role="tablist" aria-label="Category" style={{ marginBottom: 12 }}>
        {FURNITURE_CATEGORIES.map((k) => (
          <button key={k.id} className="chip" role="tab" aria-selected={cat === k.id} aria-checked={cat === k.id} onClick={() => setCat(k.id)}>
            {k.name}
          </button>
        ))}
      </div>
      <ul className="catalog" aria-label={FURNITURE_CATEGORIES.find((k) => k.id === cat)?.name}>
        {items.map((f) => {
          const stored = c.inventory[`fur:${f.id}`] ?? 0;
          const placed = placedCount(f.id);
          return (
            <li key={f.id} className="card">
              <Thumb model={f.model} thumbnail={thumbnail} />
              <div className="card-body">
                <b>{f.name}</b>
                <small className="price">{formatNaira(f.price)}</small>
                <small>
                  {sizeOf(f.model)}
                  {f.mount && f.mount !== "floor" ? ` · ${MOUNT_NOTE[f.mount]}` : ""}
                </small>
                <small className="effect">{f.effect}</small>
                {(stored > 0 || placed > 0) && (
                  <small>
                    Owned: {stored} in storage{placed ? `, ${placed} placed` : ""}
                  </small>
                )}
              </div>
              <div className="card-actions">
                <button
                  className="btn small"
                  disabled={busy === `fur:${f.id}` || c.cash < f.price}
                  aria-label={`Buy ${f.name} for ${formatNaira(f.price)}`}
                  onClick={async () => {
                    const res = await run(`fur:${f.id}`, () => api.buyFurniture(f.id));
                    if (res) {
                      setCharacter(res.character);
                      toast("success", res.message ?? "Bought.");
                    }
                  }}
                >
                  {c.cash < f.price ? "Can't afford" : "Buy"}
                </button>
                {atHome && stored > 0 && onPlace && (
                  <button className="btn small secondary" onClick={() => onPlace(f.id)} aria-label={`Place ${f.name}`}>
                    Place
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- furnish mode (at home)

export function FurnishPanel({ furniture, onPlace, onClose }: { furniture: PlacedFurniture[]; onPlace: (itemId: string) => void; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const stored = Object.entries(c.inventory)
    .filter(([k, n]) => k.startsWith("fur:") && n > 0)
    .map(([k, n]) => ({ item: furnitureById(k.slice(4)), n }))
    .filter((x) => x.item);
  return (
    <Panel title="Furnish" subtitle="Place, move and remove furniture at home" icon={<Sofa size={20} />} onClose={onClose}>
      <h3 className="section-title">In storage</h3>
      <ul className="list">
        {stored.length === 0 && <li className="hint">Nothing in storage. Buy furniture at Garden City Mall.</li>}
        {stored.map(({ item, n }) => (
          <li key={item!.id} className="row">
            <div className="row-main">
              <b>{item!.name}</b>
              <small>× {n}</small>
            </div>
            <button className="btn small" onClick={() => onPlace(item!.id)}>
              Place
            </button>
          </li>
        ))}
      </ul>
      <h3 className="section-title">In this home</h3>
      <ul className="list">
        {furniture.length === 0 && <li className="hint">Nothing placed yet.</li>}
        {furniture.map((f) => (
          <li key={f.id} className="row">
            <div className="row-main">
              <b>{furnitureById(f.itemId)?.name ?? f.itemId}</b>
              <small>
                at {f.x}, {f.z} · {f.rot}°
              </small>
            </div>
            <button
              className="btn small secondary"
              disabled={busy === `rm:${f.id}`}
              onClick={async () => {
                const res = await run(`rm:${f.id}`, () => api.removeFurniture(f.id));
                if (res) {
                  setCharacter(res.character);
                  toast("info", res.message ?? "Moved to storage.");
                }
              }}
            >
              Store
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------- streaming (at home)

export function StreamPanel({ furniture, onClose }: { furniture: PlacedFurniture[]; onClose: () => void }) {
  const { character: c, setCharacter, toast, run } = useGame();
  const [live, setLive] = useState(false);
  const [result, setResult] = useState<{ gained: number; tips: number } | null>(null);
  const best = new Map<string, number>();
  for (const f of furniture) {
    const cr = furnitureById(f.itemId)?.creator;
    if (cr && (best.get(cr.kind) ?? 0) < cr.score) best.set(cr.kind, cr.score);
  }
  const setup = [...best.values()].reduce((a, b) => a + b, 0);
  const ready = best.has("computer") && best.has("mic");
  const cd = c.cooldowns.stream;
  return (
    <Panel title="Go live" subtitle={`Creator level ${creatorLevel(c.followers)} · ${c.followers} followers`} icon={<Radio size={20} />} tone="#db2777" onClose={onClose}>
      <dl className="kv">
        <dt>Computer</dt>
        <dd>{best.get("computer") ? `+${best.get("computer")}` : "missing"}</dd>
        <dt>Microphone</dt>
        <dd>{best.get("mic") ? `+${best.get("mic")}` : "missing"}</dd>
        <dt>Camera · light · chair · audio</dt>
        <dd>+{(best.get("camera") ?? 0) + (best.get("light") ?? 0) + (best.get("chair") ?? 0) + (best.get("audio") ?? 0)}</dd>
        <dt>Setup score</dt>
        <dd>{setup}</dd>
      </dl>
      {!ready && <p className="hint">Place a computer and a microphone in your home to stream. Creator gear is sold at Garden City Mall.</p>}
      {result && (
        <p className="npc" role="status">
          Stream ended: +{result.gained} followers, {formatNaira(result.tips)} in tips.
        </p>
      )}
      {live ? (
        <TapsGame
          label="Engage chat"
          onDone={async (score) => {
            setLive(false);
            const res = await run("stream", () => api.stream(score));
            if (res) {
              setCharacter(res.character);
              setResult(res.outcome);
              toast("success", res.message ?? "Stream ended.");
            }
          }}
        />
      ) : (
        <button className="btn block" style={{ marginTop: 12 }} disabled={!ready || (!!cd && Date.parse(cd) > Date.now())} onClick={() => setLive(true)}>
          {cd && Date.parse(cd) > Date.now() ? "Rest your voice — try again soon" : "Go live (12 energy)"}
        </button>
      )}
      <p className="hint">Followers and tips are computed on the server from your setup, creator level, mood and how well you engage chat.</p>
    </Panel>
  );
}
