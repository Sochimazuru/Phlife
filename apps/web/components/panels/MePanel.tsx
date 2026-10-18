"use client";

import { BriefcaseBusiness, ChevronRight, Laptop, Settings, Smile, Store, UserRound, UtensilsCrossed, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BUSINESS_LEVELS,
  HOMES,
  LIFE_PATHS,
  SKILLS,
  businessLevel,
  employeeRank,
  freelanceLevel,
  isHungry,
  occupation,
  propertyById,
  skillLevel,
  standTier,
  type LedgerEntryDTO,
} from "@phlife/shared";
import { CharacterPreview3D } from "@/components/CharacterPreview3D";
import { Panel } from "@/components/Panel";
import { Statement } from "@/components/Statement";
import { api, type AmbitionView, type FriendRef } from "@/lib/api";
import { useGame } from "@/lib/store";

type Tab = "profile" | "needs" | "goals" | "skills" | "people" | "career" | "settings";
const TABS: { id: Tab; label: string }[] = [
  { id: "profile", label: "Profile" },
  { id: "needs", label: "Needs" },
  { id: "goals", label: "Goals" },
  { id: "skills", label: "Skills" },
  { id: "people", label: "People" },
  { id: "career", label: "Career" },
  { id: "settings", label: "Settings" },
];

/** Your profile in tabs. Every number comes from the server's character record; nothing is decorative. */
export function MePanel({ onClose, onOpenGoals, onOpenSettings, onOpenPeople, onMirror }: { onClose: () => void; onOpenGoals?: () => void; onOpenSettings?: () => void; onOpenPeople?: () => void; onMirror?: () => void }) {
  const router = useRouter();
  const { character: c, run } = useGame();
  const [tab, setTab] = useState<Tab>("profile");
  const [ledger, setLedger] = useState<LedgerEntryDTO[] | null>(null);
  const [blocks, setBlocks] = useState<{ userId: string; name: string }[] | null>(null);
  const [friends, setFriends] = useState<FriendRef[] | null>(null);
  const [amb, setAmb] = useState<AmbitionView | null>(null);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    // The live 3D preview needs a second WebGL context; software-rendered browsers use the portrait.
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      setFlat(!gl || /swiftshader|llvmpipe|software/i.test(info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ""));
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      setFlat(true);
    }
  }, []);
  useEffect(() => {
    if (tab === "career") api.ledger().then((r) => setLedger(r.entries)).catch(() => setLedger([]));
    if (tab === "people") {
      api.blocks().then((r) => setBlocks(r.blocks)).catch(() => setBlocks([]));
      api.friends().then((r) => setFriends(r.friends)).catch(() => setFriends([]));
    }
    if (tab === "goals") api.ambition().then(setAmb).catch(() => setAmb(null));
  }, [tab, c.cash]);

  const prop = c.residence ? propertyById(c.residence) : undefined;
  const hungry = isHungry(c.fullness);
  const need = (icon: React.ReactNode, label: string, value: number, low: boolean, how: string) => (
    <li className="need-row">
      <span className="need-ic" aria-hidden="true">
        {icon}
      </span>
      <span className="need-main">
        <span className="need-top">
          <b>{label}</b>
          <span className="num">{value}/100</span>
        </span>
        <span className="progress" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
          <span style={{ width: `${value}%`, background: low ? "var(--danger)" : value < 50 ? "var(--amber)" : "var(--accent)" }} />
        </span>
        <small>{how}</small>
      </span>
    </li>
  );

  return (
    <Panel title={c.name} subtitle="Your profile" icon={<UserRound size={20} />} onClose={onClose}>
      <div className="chips map-chips profile-tabs" role="tablist" aria-label="Profile sections">
        {TABS.map((t) => (
          <button key={t.id} className="chip" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "profile" && (
        <>
          <CharacterPreview3D appearance={c.appearance} outfit={c.outfit} still flat={flat} size={{ w: 240, h: 260 }} />
          <p className="hint" style={{ textAlign: "center" }}>
            Drag to turn your character around.
          </p>
          <dl className="kv">
            <dt>Name</dt>
            <dd>{c.name}</dd>
            <dt>Home</dt>
            <dd>{prop ? prop.name : HOMES.find((h) => h.id === c.home)?.name}</dd>
            <dt>Work</dt>
            <dd>{occupation(c.xp) ?? "No job yet"}</dd>
            <dt>Life path (your aim)</dt>
            <dd>{LIFE_PATHS.find((p) => p.id === c.lifePath)?.name ?? "Not chosen yet"}</dd>
            <dt>Daily streak</dt>
            <dd>{c.dailyStreak} day(s)</dd>
          </dl>
          {onMirror && (
            <button className="btn secondary block" style={{ marginTop: 10 }} onClick={onMirror}>
              Change your look (Mirror)
            </button>
          )}
          <p className="hint">Your email stays private. Only your name and look are shown to other players.</p>
        </>
      )}

      {tab === "needs" && (
        <ul className="need-list">
          {need(<Zap size={16} />, "Energy", c.energy, c.energy < 25, "Rest in your bed at home, or get a check-up. Comes back slowly by itself.")}
          {need(<UtensilsCrossed size={16} />, hungry ? "Fullness (hungry)" : "Fullness", c.fullness, hungry, hungry ? "You're hungry: earnings are 25% lower until you eat." : "Eat at a buka, a restaurant or the market.")}
          {need(<Smile size={16} />, "Mood", c.mood, c.mood < 25, c.mood < 25 ? "Low mood: earnings are 10% lower. Relax, eat or have fun." : "Parks, matches, dancing and friends keep it up.")}
        </ul>
      )}

      {tab === "goals" && (
        <>
          {amb?.ambition ? (
            <div className="amb-card">
              <small>Your ambition</small>
              <b style={{ display: "block" }}>{amb.ambition.name}</b>
              <small>
                {amb.done} of {amb.milestones?.length ?? 0} milestones reached
              </small>
            </div>
          ) : (
            <p className="hint">You haven&apos;t chosen a long-term ambition yet.</p>
          )}
          <button className="btn block" onClick={onOpenGoals}>
            Open Goals <ChevronRight size={16} aria-hidden="true" />
          </button>
        </>
      )}

      {tab === "skills" && (
        <ul className="list">
          {SKILLS.map((s) => (
            <li key={s.id} className="row">
              <div className="row-main">
                <b>{s.name}</b>
                <small>{c.skills[s.id] ?? 0} points</small>
              </div>
              <span className="pill">Level {skillLevel(c.skills[s.id] ?? 0)}</span>
            </li>
          ))}
        </ul>
      )}

      {tab === "people" && (
        <>
          <h3 className="section-title">Friends</h3>
          {friends === null ? (
            <p className="empty">Loading…</p>
          ) : friends.length === 0 ? (
            <p className="empty">No friends yet. Tap a player&apos;s name tag, then Add friend.</p>
          ) : (
            <ul className="list">
              {friends.map((f) => (
                <li key={f.userId} className="row">
                  <span>{f.name}</span>
                </li>
              ))}
            </ul>
          )}
          {onOpenPeople && (
            <button className="btn secondary block" style={{ marginTop: 8 }} onClick={onOpenPeople}>
              Requests and messages
            </button>
          )}
          <h3 className="section-title">Blocked players</h3>
          {blocks === null ? (
            <p className="empty">Loading…</p>
          ) : blocks.length === 0 ? (
            <p className="empty">You haven&apos;t blocked anyone.</p>
          ) : (
            <ul className="list">
              {blocks.map((b) => (
                <li key={b.userId} className="row">
                  <span>{b.name}</span>
                  <button
                    className="btn small secondary"
                    onClick={async () => {
                      const r = await run("unblock", () => api.block(b.userId, false));
                      if (r) setBlocks(r.blocks);
                    }}
                  >
                    Unblock
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === "career" && (
        <>
          <ul className="list">
            <li className="row">
              <div className="row-main">
                <b>
                  <BriefcaseBusiness size={14} aria-hidden="true" /> Employee
                </b>
                <small>
                  {c.xp.employee > 0 ? `${employeeRank(c.xp.employee).title} · ${c.xp.employee} XP` : "Not started: your first yard shift makes you a Yard Assistant"}
                </small>
              </div>
            </li>
            <li className="row">
              <div className="row-main">
                <b>
                  <Laptop size={14} aria-hidden="true" /> Freelancer
                </b>
                <small>
                  {c.xp.freelance > 0 ? `Level ${freelanceLevel(c.xp.freelance)} · ${c.xp.freelance} XP` : "Not started: gigs at the Co-Work Hub"}
                </small>
              </div>
            </li>
            <li className="row">
              <div className="row-main">
                <b>
                  <Store size={14} aria-hidden="true" /> Business owner
                </b>
                <small>
                  {c.xp.business > 0 ? `${standTier(c.standTier).name} · level ${businessLevel(c.xp.business)}/${BUSINESS_LEVELS.length} · ${c.xp.business} XP` : "Not started: run your bole stand"}
                </small>
              </div>
            </li>
          </ul>
          <h3 className="section-title">Recent activity</h3>
          <Statement entries={ledger} limit={6} />
        </>
      )}

      {tab === "settings" && (
        <>
          <p className="hint">Display, sound, privacy, security and your wallet PIN live in Settings on your phone.</p>
          <button className="btn block" onClick={onOpenSettings}>
            <Settings size={16} aria-hidden="true" /> Open Settings
          </button>
          <button
            className="btn secondary block"
            style={{ marginTop: 10 }}
            onClick={async () => {
              await api.logout().catch(() => undefined);
              router.replace("/");
            }}
            data-testid="sign-out"
          >
            Sign out
          </button>
        </>
      )}
    </Panel>
  );
}
