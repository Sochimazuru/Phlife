"use client";

import { useEffect, useState } from "react";
import {
  DECOR,
  EMPLOYEE_RANKS,
  FOODS,
  FREELANCE_LEVELS,
  GIGS,
  HOMES,
  MAX_NEED,
  OUTFITS,
  POLICIES,
  SHIFT,
  STAND_RECIPE,
  STAND_SESSION,
  STOCK,
  BUSINESS_LEVELS,
  businessLevel,
  dataBundlePrice,
  employeeRank,
  formatNaira,
  freelanceLevel,
  gigPay,
  nextStandTier,
  nextThreshold,
  shiftPay,
  standRevenue,
  standTier,
  stockPrice,
  type CouncilDTO,
  type StockId,
  type Venue,
} from "@phlife/shared";
import { Avatar } from "@/components/Avatar";
import { Cooldown, Npc, Panel } from "@/components/Panel";
import { VenueIcon } from "@/components/icons";
import { api } from "@/lib/api";
import { useGame, useNow } from "@/lib/store";

export function VenuePanel({ venue, onClose }: { venue: Venue; onClose: () => void }) {
  const body = (() => {
    switch (venue.id) {
      case "yard":
        return <Yard />;
      case "hub":
        return <Hub />;
      case "buka":
        return <Buka />;
      case "market":
        return <Market />;
      case "home":
        return <Home />;
      case "hall":
        return <Hall />;
    }
  })();
  return (
    <Panel title={venue.name} subtitle={venue.district} icon={<VenueIcon id={venue.id} size={20} />} tone={venue.color} onClose={onClose}>
      {body}
    </Panel>
  );
}

function XpBar({ xp, thresholds }: { xp: number; thresholds: readonly number[] }) {
  const next = nextThreshold(thresholds, xp);
  const prev = [...thresholds].reverse().find((t) => t <= xp) ?? 0;
  const pct = next === null ? 100 : Math.round(((xp - prev) / (next - prev)) * 100);
  return (
    <div>
      <div className="hint">{next === null ? `${xp} XP: top level reached` : `${xp} / ${next} XP to next level`}</div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progress to next level">
        <div style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function Yard() {
  const { character: c, act, busy } = useGame();
  const now = useNow();
  const rank = employeeRank(c.xp.employee);
  const pay = shiftPay(c.xp.employee, c.fullness, c.policy);
  const cd = c.cooldowns.shift;
  const coolingDown = cd && Date.parse(cd) > now;
  return (
    <>
      <Npc name="Mr Tamuno, yard foreman">&ldquo;Boots on, hard hat on. Containers no dey wait for anybody. Shift don pay? Kabulas don enter.&rdquo;</Npc>
      <dl className="kv">
        <dt>Your position</dt>
        <dd>{c.xp.employee > 0 ? rank.title : `None yet: your first shift starts you as ${rank.title}`}</dd>
        <dt>Pay per shift</dt>
        <dd>
          {formatNaira(pay)}
          {c.policy === "yard_overtime" ? " (overtime +10%)" : ""}
        </dd>
        <dt>Shift costs</dt>
        <dd>
          ⚡{SHIFT.energy} · 🍽️{SHIFT.fullness}
        </dd>
      </dl>
      <div style={{ margin: "12px 0" }}>
        <XpBar xp={c.xp.employee} thresholds={EMPLOYEE_RANKS.map((r) => r.xp)} />
      </div>
      <button className="btn warm block" disabled={busy !== null || Boolean(coolingDown)} onClick={() => act("work_shift")}>
        {busy === "work_shift" ? "Working…" : "Work a shift (10 min cooldown)"}
      </button>
      <Cooldown until={cd} now={now} label="Next shift available" />
      <h3 className="section-title">Career ladder</h3>
      <ul className="list">
        {EMPLOYEE_RANKS.map((r) => (
          <li key={r.title} className="row">
            <div className="row-main">
              <b>{r.title}</b>
              <small>from {r.xp} XP</small>
            </div>
            <span className="price">{formatNaira(r.pay)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Hub() {
  const { character: c, act, busy } = useGame();
  const now = useNow();
  const level = freelanceLevel(c.xp.freelance);
  const cd = c.cooldowns.gig;
  const coolingDown = Boolean(cd && Date.parse(cd) > now);
  const dataPrice = dataBundlePrice(c.policy);
  return (
    <>
      <Npc name="Ada, hub manager">&ldquo;Good work + good data = good money. Kapha am: start small, deliver on time.&rdquo;</Npc>
      <dl className="kv">
        <dt>Freelance level</dt>
        <dd>{level}</dd>
        <dt>Data credits</dt>
        <dd>{c.dataCredits} gig(s)</dd>
      </dl>
      <div style={{ margin: "12px 0" }}>
        <XpBar xp={c.xp.freelance} thresholds={FREELANCE_LEVELS} />
      </div>
      <button className="btn secondary block" disabled={busy !== null || c.cash < dataPrice} onClick={() => act("buy_data")}>
        Buy data bundle (5 gigs): {formatNaira(dataPrice)}
        {c.policy === "data_subsidy" ? " (subsidised)" : ""}
      </button>
      <h3 className="section-title">Available gigs</h3>
      <ul className="list">
        {GIGS.map((g) => {
          const locked = level < g.minLevel;
          return (
            <li key={g.id} className="row">
              <div className="row-main">
                <b>{g.name}</b>
                <small>
                  {locked ? `🔒 Level ${g.minLevel}` : `⚡${g.energy} · 🍽️${g.fullness} · +${g.xp} XP`}
                </small>
              </div>
              <button
                className="btn small"
                disabled={locked || busy !== null || coolingDown || c.dataCredits < 1}
                onClick={() => act("do_gig", { gigId: g.id }, `gig:${g.id}`)}
                aria-label={`Do gig: ${g.name} for ${formatNaira(gigPay(g, c.xp.freelance, c.fullness))}`}
              >
                {busy === `gig:${g.id}` ? "…" : formatNaira(gigPay(g, c.xp.freelance, c.fullness))}
              </button>
            </li>
          );
        })}
      </ul>
      {c.dataCredits < 1 && <p className="hint">You need data credits to take gigs.</p>}
      <Cooldown until={cd} now={now} label="Next gig available" />
    </>
  );
}

function Buka() {
  const { character: c, act, busy } = useGame();
  const now = useNow();
  const tier = standTier(c.standTier);
  const next = nextStandTier(c.standTier);
  const level = businessLevel(c.xp.business);
  const have = (id: StockId) => c.inventory[`stock:${id}`] ?? 0;
  const hasStock = (Object.entries(STAND_RECIPE) as [StockId, number][]).every(([id, n]) => have(id) >= n);
  const cd = c.cooldowns.stand;
  const coolingDown = Boolean(cd && Date.parse(cd) > now);
  return (
    <>
      <Npc name="Mama Ibiere">&ldquo;My pikin, you dey H? Come chaw. Bole no dey sweet for empty belle o.&rdquo;</Npc>
      <h3 className="section-title">Menu</h3>
      <ul className="list">
        {FOODS.map((f) => (
          <li key={f.id} className="row">
            <div className="row-main">
              <b>{f.name}</b>
              <small>
                🍽️+{f.fullness}
                {f.energy ? ` · ⚡+${f.energy}` : ""} · {f.blurb}
              </small>
            </div>
            <button className="btn small warm" disabled={busy !== null || c.cash < f.price || c.fullness >= MAX_NEED} onClick={() => act("eat", { foodId: f.id }, `eat:${f.id}`)}>
              {formatNaira(f.price)}
            </button>
          </li>
        ))}
      </ul>

      <h3 className="section-title">Your bole stand</h3>
      <dl className="kv">
        <dt>Business</dt>
        <dd>{tier.name}</dd>
        <dt>Business level</dt>
        <dd>{level}</dd>
        <dt>Sales per session</dt>
        <dd>{formatNaira(standRevenue(c.standTier, c.xp.business, c.fullness))}</dd>
        <dt>Stock (need 2·2·1)</dt>
        <dd>
          🍌{have("plantain")} · 🐟{have("fish")} · 🌶️{have("pepper")}
        </dd>
      </dl>
      <div style={{ margin: "12px 0" }}>
        <XpBar xp={c.xp.business} thresholds={BUSINESS_LEVELS} />
      </div>
      <button className="btn warm block" disabled={busy !== null || !hasStock || coolingDown} onClick={() => act("run_stand")}>
        {busy === "run_stand" ? "Selling…" : `Run a stand session (⚡${STAND_SESSION.energy} · 🍽️${STAND_SESSION.fullness})`}
      </button>
      {!hasStock && <p className="hint">Buy plantain, fish and pepper at Creek Market first.</p>}
      <Cooldown until={cd} now={now} label="Next session available" />
      {next && (
        <button
          className="btn secondary block"
          style={{ marginTop: 10 }}
          disabled={busy !== null || level < next.minLevel || c.cash < next.upgradeCost}
          onClick={() => act("upgrade_stand")}
        >
          Upgrade to {next.name}: {formatNaira(next.upgradeCost)} {level < next.minLevel ? `(needs level ${next.minLevel})` : ""}
        </button>
      )}
    </>
  );
}

function Market() {
  const { character: c, act, busy } = useGame();
  const [n, setN] = useState(2);
  return (
    <>
      <Npc name="Baba Sule, trader">&ldquo;Fresh fish from the creek this morning. Sea rough, but I go do you correct price.&rdquo;</Npc>
      <p className="hint">One stand session uses 2 plantain, 2 fish and 1 pepper-sauce kit.</p>
      <div className="chips" role="radiogroup" aria-label="Quantity" style={{ margin: "8px 0 12px" }}>
        {[1, 2, 5, 10].map((q) => (
          <button key={q} type="button" className="chip" role="radio" aria-checked={n === q} onClick={() => setN(q)}>
            ×{q}
          </button>
        ))}
      </div>
      <ul className="list">
        {STOCK.map((s) => {
          const price = stockPrice(s.id, c.policy) * n;
          return (
            <li key={s.id} className="row">
              <div className="row-main">
                <b>{s.name}</b>
                <small>
                  You have {c.inventory[`stock:${s.id}`] ?? 0}
                  {c.policy === "market_relief" ? " · levy relief −10%" : ""}
                </small>
              </div>
              <button className="btn small" disabled={busy !== null || c.cash < price} onClick={() => act("buy_stock", { stockId: s.id, qty: n }, `stock:${s.id}`)}>
                {formatNaira(price)}
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Home() {
  const { character: c, act, busy } = useGame();
  const now = useNow();
  const home = HOMES.find((h) => h.id === c.home)!;
  const paidUntil = Date.parse(c.rentPaidUntil);
  const overdue = paidUntil < now;
  const daysLeft = Math.max(0, Math.ceil((paidUntil - now) / 86_400_000));
  const [slot, setSlot] = useState<number | null>(null);
  const ownedDecor = DECOR.filter((d) => (c.inventory[`decor:${d.id}`] ?? 0) > 0);
  const ownedOutfits = OUTFITS.filter((o) => o.price === 0 || (c.inventory[`outfit:${o.id}`] ?? 0) > 0);
  const restCd = c.cooldowns.rest;
  return (
    <>
      <Npc name="Uncle Boma, landlord">{overdue ? "“My tenant! Rent don pass o. Settle me before you rest.”" : "“Wida! This na your unit now. Keep am clean.”"}</Npc>
      <dl className="kv">
        <dt>Home</dt>
        <dd>{home.name}</dd>
        <dt>Weekly rent</dt>
        <dd>{formatNaira(home.weeklyRent)}</dd>
        <dt>Rent status</dt>
        <dd>{overdue ? <span className="pill bad">Overdue</span> : <span className={`pill ${daysLeft <= 2 ? "warn" : "ok"}`}>Paid · {daysLeft} day(s) left</span>}</dd>
      </dl>
      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "1fr 1fr", marginTop: 12 }}>
        <button className="btn" disabled={busy !== null || overdue || c.energy >= MAX_NEED || Boolean(restCd && Date.parse(restCd) > now)} onClick={() => act("rest")}>
          Rest (+{home.restEnergy} ⚡)
        </button>
        <button className="btn secondary" disabled={busy !== null || c.cash < home.weeklyRent} onClick={() => act("pay_rent")}>
          Pay rent {formatNaira(home.weeklyRent)}
        </button>
      </div>
      <Cooldown until={restCd} now={now} label="You can rest again" />

      <h3 className="section-title">Your room ({home.decorSlots} spots)</h3>
      <div className="room-grid" role="group" aria-label="Decoration spots">
        {c.decor.map((d, i) => {
          const item = DECOR.find((x) => x.id === d);
          return (
            <button key={i} className={`slot ${item ? "filled" : ""}`} aria-pressed={slot === i} aria-label={item ? `Spot ${i + 1}: ${item.name}` : `Empty spot ${i + 1}`} onClick={() => setSlot(slot === i ? null : i)}>
              {item?.emoji ?? "＋"}
              <small>{item ? item.name.split(" ")[0] : "empty"}</small>
            </button>
          );
        })}
      </div>
      {slot !== null && (
        <div style={{ marginTop: 10 }}>
          {c.decor[slot] && (
            <button className="btn small secondary" disabled={busy !== null} onClick={() => act("remove_decor", { slot }).then((ok) => ok && setSlot(null))}>
              Remove from spot {slot + 1}
            </button>
          )}
          {ownedDecor.length === 0 ? (
            <p className="empty">You don&apos;t have any decorations to place. Buy some below.</p>
          ) : (
            <ul className="list" style={{ marginTop: 8 }}>
              {ownedDecor.map((d) => (
                <li key={d.id} className="row">
                  <div className="row-main">
                    <b>
                      {d.emoji} {d.name}
                    </b>
                    <small>×{c.inventory[`decor:${d.id}`]}</small>
                  </div>
                  <button className="btn small" disabled={busy !== null} onClick={() => act("place_decor", { slot, decorId: d.id }).then((ok) => ok && setSlot(null))}>
                    Place here
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <h3 className="section-title">Wardrobe</h3>
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Avatar appearance={c.appearance} outfit={c.outfit} size={44} title="You" />
        <ul className="list" style={{ flex: 1 }}>
          {ownedOutfits.map((o) => (
            <li key={o.id} className="row">
              <div className="row-main">
                <b>{o.name}</b>
              </div>
              {c.outfit === o.id ? (
                <span className="pill ok">Wearing</span>
              ) : (
                <button className="btn small" disabled={busy !== null} onClick={() => act("equip_outfit", { outfitId: o.id }, `wear:${o.id}`)}>
                  Wear
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>

      <h3 className="section-title">Shop: outfits</h3>
      <ul className="list">
        {OUTFITS.filter((o) => o.price > 0 && !(c.inventory[`outfit:${o.id}`] ?? 0)).map((o) => (
          <li key={o.id} className="row">
            <Avatar appearance={c.appearance} outfit={o.id} size={26} title={o.name} />
            <div className="row-main" style={{ flex: 1 }}>
              <b>{o.name}</b>
              <small>{o.blurb}</small>
            </div>
            <button className="btn small warm" disabled={busy !== null || c.cash < o.price} onClick={() => act("buy_outfit", { outfitId: o.id }, `buy:${o.id}`)}>
              {formatNaira(o.price)}
            </button>
          </li>
        ))}
      </ul>
      <h3 className="section-title">Shop: decorations</h3>
      <ul className="list">
        {DECOR.map((d) => (
          <li key={d.id} className="row">
            <div className="row-main">
              <b>
                {d.emoji} {d.name}
              </b>
            </div>
            <button className="btn small warm" disabled={busy !== null || c.cash < d.price} onClick={() => act("buy_decor", { decorId: d.id }, `decor:${d.id}`)}>
              {formatNaira(d.price)}
            </button>
          </li>
        ))}
      </ul>

      <h3 className="section-title">Move house</h3>
      <ul className="list">
        {HOMES.filter((h) => h.id !== c.home).map((h) => (
          <li key={h.id} className="row">
            <div className="row-main">
              <b>{h.name}</b>
              <small>
                {formatNaira(h.weeklyRent)}/week · {h.decorSlots} spots · rest +{h.restEnergy}⚡
              </small>
            </div>
            <button
              className="btn small secondary"
              disabled={busy !== null || c.cash < h.weeklyRent}
              onClick={() => {
                if (window.confirm(`Move to a ${h.name}? You'll pay ${formatNaira(h.weeklyRent)} now for the first week.`)) void act("move_home", { homeId: h.id });
              }}
            >
              Move
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Hall() {
  const { character: c, run, setCharacter, toast, busy } = useGame();
  const [council, setCouncil] = useState<CouncilDTO | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [slogan, setSlogan] = useState("");
  const now = useNow(30_000);

  useEffect(() => {
    api
      .council()
      .then((r) => setCouncil(r.council))
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error-text" role="alert">{error}</p>;
  if (!council) return <div role="status" className="empty"><div className="spinner" />Loading council…</div>;

  const endsIn = Math.max(0, Date.parse(council.term.endsAt) - now);
  const days = Math.floor(endsIn / 86_400_000);
  const hours = Math.floor((endsIn % 86_400_000) / 3_600_000);
  const policy = POLICIES.find((p) => p.id === council.policy)!;

  return (
    <>
      <Npc name="Community notice board">&ldquo;The Creek Community Council chair is chosen by residents every week.&rdquo;</Npc>
      <dl className="kv">
        <dt>Current chair</dt>
        <dd>{council.chair?.name ?? "Vacant"}</dd>
        <dt>Active policy</dt>
        <dd>{policy.name}</dd>
        <dt>Election closes</dt>
        <dd>
          in {days}d {hours}h
        </dd>
      </dl>
      <p className="hint">{policy.effect}</p>

      {council.canSetPolicy && (
        <>
          <h3 className="section-title">You are chair: choose a policy</h3>
          <ul className="list">
            {POLICIES.map((p) => (
              <li key={p.id} className="row">
                <div className="row-main">
                  <b>{p.name}</b>
                  <small>{p.effect}</small>
                </div>
                <button
                  className="btn small"
                  disabled={busy !== null || council.policy === p.id}
                  onClick={async () => {
                    const r = await run("policy", () => api.setPolicy(p.id));
                    if (r) {
                      setCouncil(r.council);
                      toast("success", `Policy set: ${p.name}.`);
                    }
                  }}
                >
                  {council.policy === p.id ? "Active" : "Choose"}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="section-title">Candidates for next term</h3>
      {council.candidates.length === 0 ? (
        <p className="empty">No candidates yet. Be the first to stand!</p>
      ) : (
        <ul className="list">
          {council.candidates.map((k) => (
            <li key={k.userId} className="row">
              <div className="row-main">
                <b>{k.name}</b>
                <small>&ldquo;{k.slogan}&rdquo; · {k.votes} vote(s)</small>
              </div>
              {council.myVote === k.userId ? (
                <span className="pill ok">Your vote</span>
              ) : (
                <button
                  className="btn small"
                  disabled={busy !== null || council.myVote !== null}
                  onClick={async () => {
                    const r = await run("vote", () => api.vote(k.userId));
                    if (r) {
                      setCouncil(r.council);
                      toast("success", `You voted for ${k.name}.`);
                    }
                  }}
                >
                  Vote
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!council.isCandidate && (
        <form
          style={{ marginTop: 14 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run("stand", () => api.stand(slogan));
            if (r) {
              setCouncil(r.council);
              setCharacter(r.character);
              setSlogan("");
              toast("success", "You are now a candidate. Go and campaign!");
            }
          }}
        >
          <div className="field">
            <label htmlFor="slogan">Stand for chair (fee ₦5,000)</label>
            <input id="slogan" value={slogan} onChange={(e) => setSlogan(e.target.value)} maxLength={60} placeholder="Your campaign slogan" />
          </div>
          <button className="btn warm block" disabled={busy !== null || !slogan.trim() || c.cash < 5000}>
            Stand for election
          </button>
        </form>
      )}
    </>
  );
}
