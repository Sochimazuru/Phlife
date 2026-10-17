"use client";

import { useState } from "react";
import { ACTIVITIES, SKILLS, formatNaira, isShowLive, skillLevel, type ActivityDef, type Venue } from "@phlife/shared";
import { Cooldown, Npc, Panel } from "@/components/Panel";
import { VenueIcon } from "@/components/icons";
import { api } from "@/lib/api";
import { useGame, useNow } from "@/lib/store";
import { GREETING } from "./culture";
import { QuizGame, RhythmGame, TapsGame } from "./MiniGames";

const skillName = (id: string) => SKILLS.find((s) => s.id === id)?.name ?? id;

function effects(a: ActivityDef) {
  const out: string[] = [];
  if (a.cost) out.push(`−${formatNaira(a.cost)}`);
  if (a.pay) out.push(`+${formatNaira(a.pay)}`);
  if (a.scoreBonus) out.push(`up to +${formatNaira(a.scoreBonus)} bonus`);
  if (a.energy) out.push(`${a.energy > 0 ? "+" : ""}${a.energy} energy`);
  if (a.fullness) out.push(`${a.fullness > 0 ? "+" : ""}${a.fullness} fullness`);
  if (a.mood) out.push(`${a.mood > 0 ? "+" : ""}${a.mood} mood`);
  for (const [k, v] of Object.entries(a.skills ?? {})) out.push(`+${v} ${skillName(k)}`);
  if (a.followers) out.push(`+${a.followers} followers`);
  return out.join(" · ");
}

/** All activities for one venue (or just the ones listed), with mini-games where they apply. */
export function ActivityPanel({ venue, only, onClose }: { venue: Venue; only?: string[]; onClose: () => void }) {
  const { character: c, setCharacter, toast, run, busy } = useGame();
  const now = useNow();
  const [playing, setPlaying] = useState<ActivityDef | null>(null);
  const list = ACTIVITIES.filter((a) => a.venue === venue.id && (!only || only.includes(a.id)));
  const greet = GREETING[venue.id];

  const submit = async (a: ActivityDef, score?: number) => {
    setPlaying(null);
    const res = await run(`act:${a.id}`, () => api.activity(a.id, score));
    if (res) {
      setCharacter(res.character);
      if (res.message) toast("success", score !== undefined ? `${res.message} Score ${score}.` : res.message);
    }
  };

  return (
    <Panel title={venue.short} subtitle={`${venue.district} · ${venue.realness === "real" ? "real place" : venue.realness === "inspired" ? "inspired by a real place" : "fictional"}`} icon={<VenueIcon id={venue.id} size={20} />} tone={venue.color} onClose={onClose}>
      {greet && (
        <Npc name={greet.who}>
          <span>“{greet.line}”</span>
        </Npc>
      )}
      {playing ? (
        <div>
          <h3 className="section-title">{playing.name}</h3>
          {playing.minigame === "rhythm" && <RhythmGame onDone={(s) => submit(playing, s)} label="Dance" />}
          {playing.minigame === "taps" && (playing.id === "fic_quiz" ? <QuizGame onDone={(s) => submit(playing, s)} /> : <TapsGame onDone={(s) => submit(playing, s)} label="Go" />)}
          <button className="btn ghost block" onClick={() => setPlaying(null)} style={{ marginTop: 8 }}>
            Cancel
          </button>
        </div>
      ) : (
        <ul className="list">
          {list.map((a) => {
            const cd = c.cooldowns[`act:${a.id}`];
            const locked = Object.entries(a.requires ?? {}).find(([k, lvl]) => skillLevel(c.skills[k as keyof typeof c.skills] ?? 0) < (lvl ?? 0));
            const noShow = a.needsShow && !isShowLive(now);
            const coolingDown = !!cd && Date.parse(cd) > now;
            return (
              <li key={a.id} className="row" style={{ alignItems: "flex-start" }}>
                <div className="row-main">
                  <b>{a.name}</b>
                  <small>{a.description}</small>
                  <small>{effects(a)}</small>
                  {locked && <small style={{ color: "var(--amber)" }}>Needs {skillName(locked[0])} level {locked[1]}</small>}
                  {noShow && <small style={{ color: "var(--amber)" }}>Next show starts on the hour (West Africa Time).</small>}
                  <Cooldown until={cd} now={now} label="Again" />
                </div>
                <button
                  className="btn small"
                  disabled={!!locked || noShow || coolingDown || busy === `act:${a.id}`}
                  onClick={() => (a.minigame ? setPlaying(a) : submit(a))}
                >
                  {a.cost ? formatNaira(a.cost) : a.pay ? "Work" : "Go"}
                </button>
              </li>
            );
          })}
          {!list.length && <li className="hint">Nothing to do here yet.</li>}
        </ul>
      )}
    </Panel>
  );
}
