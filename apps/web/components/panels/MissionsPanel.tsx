"use client";

import { Check, ChevronDown, Flag, Gift, Target } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AMBITIONS, HOMES, KEKE_HOME_TO_GYM, LIFE_PATHS, MISSIONS, STARTER_WORK, VENUES, dailyReward, formatNaira, nextStreak, occupation, watDay, type CharacterDTO } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { api, type AmbitionView } from "@/lib/api";
import { audio } from "@/lib/audio";
import { useGame } from "@/lib/store";

const fmtCount = (n: number) => (n >= 1_000_000 ? `${formatNaira(n)}` : n.toLocaleString("en-NG"));

/** Goals: your long-term ambition, today's check-in, your path's first goal, then everything else. Every
 *  number shown here comes from the server's counters, never from the client. */
export function MissionsPanel({ onClose }: { onClose: () => void }) {
  const { character: c, act, busy, setCharacter, serverOffsetMs, toast } = useGame();
  const [amb, setAmb] = useState<AmbitionView | null>(null);
  const [changing, setChanging] = useState(false);
  const [showDone, setShowDone] = useState(false);

  const loadAmbition = useCallback(() => api.ambition().then(setAmb).catch(() => setAmb({ chosen: false, ambition: null })), []);
  // Chat counts are updated by the realtime server; refresh so progress is current.
  useEffect(() => {
    api.character().then((r) => setCharacter(r.character)).catch(() => undefined);
  }, [setCharacter]);
  useEffect(() => {
    void loadAmbition();
  }, [loadAmbition, c.stats, c.cash]);
  // Reaching a new ambition milestone while Goals is open is worth a small fanfare.
  const doneRef = useRef<number | null>(null);
  useEffect(() => {
    if (amb?.done === undefined) return;
    if (doneRef.current !== null && amb.done > doneRef.current) audio.play("achievement");
    doneRef.current = amb.done;
  }, [amb?.done]);

  const today = watDay(Date.now() + serverOffsetMs);
  const claimedToday = c.lastDaily === today;
  const streak = claimedToday ? c.dailyStreak : nextStreak(c.lastDaily, today, c.dailyStreak);

  const mine = MISSIONS.filter((m) => !m.path || m.path === c.lifePath);
  const pathGoal = mine.find((m) => m.path);
  const rows = mine.map((m) => {
    const [have, need] = m.progress(c.stats);
    return { m, have, need, claimed: c.missionsClaimed.includes(m.id), done: m.done(c.stats) };
  });
  const ready = rows.filter((r) => r.done && !r.claimed);
  const active = rows.filter((r) => !r.done && !r.claimed && r.m.id !== pathGoal?.id);
  const finished = rows.filter((r) => r.claimed);
  const pathRow = rows.find((r) => r.m.id === pathGoal?.id && !r.claimed && !r.done);

  const chooseAmbition = async (id: string) => {
    try {
      setAmb(await api.setAmbition(id));
      setChanging(false);
      toast("success", "Ambition updated.");
    } catch {
      toast("error", "Couldn't change your ambition. Try again.");
    }
  };

  const nextM = amb?.milestones?.find((m) => m.id === amb.next);
  return (
    <Panel title="Goals" subtitle={c.lifePath ? `${LIFE_PATHS.find((p) => p.id === c.lifePath)?.name} path` : undefined} icon={<Target size={20} />} onClose={onClose}>
      <FirstWeek c={c} />
      {amb?.ambition && !changing ? (
        <section className="amb-card" aria-label="Your ambition">
          <div className="amb-head">
            <span className="amb-ic" aria-hidden="true">
              <Flag size={16} />
            </span>
            <div>
              <small>Your ambition</small>
              <b>{amb.ambition.name}</b>
            </div>
            <button className="link-btn small" onClick={() => setChanging(true)}>
              Change
            </button>
          </div>
          <p className="amb-steps" aria-label={`${amb.done} of ${amb.milestones!.length} milestones reached`}>
            {amb.milestones!.map((m) => (
              <span key={m.id} className={m.done ? "done" : m.id === amb.next ? "now" : ""} />
            ))}
          </p>
          {nextM ? (
            <div className="amb-next">
              <small>Next milestone</small>
              <b>{nextM.title}</b>
              <p>{nextM.how}</p>
              {nextM.target > 1 && (
                <div className="progress" role="progressbar" aria-label={`${nextM.title} progress`} aria-valuenow={nextM.value} aria-valuemin={0} aria-valuemax={nextM.target}>
                  <div style={{ width: `${(nextM.value / nextM.target) * 100}%` }} />
                </div>
              )}
              {nextM.target > 1 && (
                <small className="num">
                  {fmtCount(nextM.value)} of {fmtCount(nextM.target)}
                </small>
              )}
            </div>
          ) : (
            <p className="amb-done">You&apos;ve reached every milestone. Few people get here.</p>
          )}
          <details className="amb-ladder">
            <summary>
              All milestones <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <ol>
              {amb.milestones!.map((m) => (
                <li key={m.id} className={m.done ? "done" : ""}>
                  {m.done ? <Check size={14} aria-hidden="true" /> : <span className="dot" aria-hidden="true" />}
                  <span>{m.title}</span>
                </li>
              ))}
            </ol>
          </details>
        </section>
      ) : amb && (changing || !amb.ambition) ? (
        <section className="amb-card" aria-label="Choose an ambition">
          <b style={{ display: "block", marginBottom: 8 }}>What are you working toward?</b>
          <div className="ambitions" role="radiogroup" aria-label="Long-term ambition">
            {AMBITIONS.map((a) => (
              <button type="button" key={a.id} className="ambition" role="radio" aria-checked={amb.ambition?.id === a.id} onClick={() => chooseAmbition(a.id)}>
                <Flag size={15} aria-hidden="true" />
                <span>
                  <b>{a.name}</b>
                  <small>{a.pitch}</small>
                </span>
              </button>
            ))}
          </div>
          {amb.ambition && (
            <button className="btn small secondary" style={{ marginTop: 8 }} onClick={() => setChanging(false)}>
              Keep {amb.ambition.name.toLowerCase()}
            </button>
          )}
        </section>
      ) : (
        <div className="stmt-loading" role="status" aria-label="Loading your ambition">
          <span />
        </div>
      )}

      <div className={`goal-row daily${claimedToday ? " claimed" : ""}`}>
        <span className="goal-ic" aria-hidden="true">
          <Gift size={16} />
        </span>
        <div className="goal-main">
          <b>Daily check-in</b>
          <small>{claimedToday ? `Done for today · ${c.dailyStreak}-day streak. Come back tomorrow.` : `Day ${streak} of your streak · ${formatNaira(dailyReward(streak))}`}</small>
        </div>
        <button className="btn small warm" disabled={claimedToday || busy !== null} onClick={() => (audio.expect("reward"), act("claim_daily"))}>
          {claimedToday ? "Claimed" : "Claim"}
        </button>
      </div>

      {ready.length > 0 && (
        <>
          <h3 className="section-title">Ready to claim</h3>
          <ul className="goal-list">
            {ready.map(({ m }) => (
              <li key={m.id} className="goal-row ready">
                <span className="goal-ic ok" aria-hidden="true">
                  <Check size={16} />
                </span>
                <div className="goal-main">
                  <b>{m.title}</b>
                  <small>{m.description}</small>
                </div>
                <button className="btn small" disabled={busy !== null} onClick={() => (audio.expect("reward"), act("claim_mission", { missionId: m.id }, `m:${m.id}`))}>
                  Claim {formatNaira(m.reward)}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {pathRow && (
        <>
          <h3 className="section-title">Your path</h3>
          <GoalRow {...pathRow} highlight />
        </>
      )}

      {active.length > 0 && (
        <>
          <h3 className="section-title">Up next</h3>
          <ul className="goal-list">
            {active.map((r) => (
              <GoalRow key={r.m.id} {...r} />
            ))}
          </ul>
        </>
      )}

      {finished.length > 0 && (
        <button className="disclosure" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
          {showDone ? "Hide" : "Show"} {finished.length} completed goal{finished.length === 1 ? "" : "s"} <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
      {showDone && (
        <ul className="goal-list">
          {finished.map(({ m }) => (
            <li key={m.id} className="goal-row claimed">
              <span className="goal-ic ok" aria-hidden="true">
                <Check size={16} />
              </span>
              <div className="goal-main">
                <b>{m.title}</b>
                <small>Claimed {formatNaira(m.reward)}</small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function GoalRow({ m, have, need, highlight }: { m: (typeof MISSIONS)[number]; have: number; need: number; highlight?: boolean }) {
  return (
    <li className={`goal-row${highlight ? " path" : ""}`} style={highlight ? { listStyle: "none" } : undefined}>
      <span className="goal-ic" aria-hidden="true">
        <Target size={16} />
      </span>
      <div className="goal-main">
        <b>{m.title}</b>
        <small>{m.description}</small>
        {need > 1 && (
          <span className="goal-prog">
            <span className="progress" role="progressbar" aria-label={`${m.title} progress`} aria-valuenow={have} aria-valuemin={0} aria-valuemax={need}>
              <span style={{ width: `${(have / need) * 100}%` }} />
            </span>
            <small className="num">
              {have}/{need}
            </small>
          </span>
        )}
      </div>
      <span className="goal-reward">{formatNaira(m.reward)}</span>
    </li>
  );
}

/**
 * Your first week (formerly a section of the public homepage): the room you start in, your first work, getting
 * around and your balance — each line read from your own character, ticked when it's really done. It goes away
 * once you've worked and taken a ride.
 */
function FirstWeek({ c }: { c: CharacterDTO }) {
  const room = HOMES.find((h) => h.id === c.home);
  const rentTo = new Date(c.rentPaidUntil).toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" });
  const job = occupation(c.xp);
  const starter = (c.lifePath ? STARTER_WORK[c.lifePath][0] : null) ?? STARTER_WORK.professional[0]!;
  const starterPlace = VENUES.find((v) => v.id === starter.venue)?.name ?? "the city";
  const rode = c.stats.rides > 0;
  if (job && rode) return null;
  // done: null marks an information line (no tick).
  const steps: { done: boolean | null; title: string; detail: string }[] = [
    { done: true, title: room ? `${room.name}, rent paid` : "Your room, rent paid", detail: `Paid until ${rentTo}. Rest there to get your energy back.` },
    { done: !!job, title: job ? `Working: ${job}` : "Do your first work", detail: job ? "Your first pay is in." : `Suggested for you: ${starterPlace}. ${starter.why.charAt(0).toUpperCase()}${starter.why.slice(1)}. Any job counts.` },
    { done: rode, title: "Get around", detail: rode ? "You've taken your first ride." : `A keke from home to Iron Rivers Gym is ${formatNaira(KEKE_HOME_TO_GYM)}; the fare is quoted before you get in.` },
    { done: null, title: `Your balance: ${formatNaira(c.cash)}`, detail: "Game money. Rent comes round every week." },
  ];
  return (
    <section className="first-week" aria-labelledby="first-week-title">
      <h3 id="first-week-title" className="section-title">
        Your first week
      </h3>
      <ol className="list">
        {steps.map((s) => (
          <li key={s.title} className="row" data-done={s.done || undefined}>
            <span className="fw-tick" aria-hidden="true" data-info={s.done === null || undefined}>
              {s.done ? <Check size={14} /> : null}
            </span>
            <div className="row-main">
              <b>
                {s.title}
                {s.done && <span className="sr-only"> (done)</span>}
              </b>
              <small>{s.detail}</small>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
