"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Clock, HandCoins, Plus, ShieldCheck } from "lucide-react";
import { formatNaira } from "@phlife/shared";
import { api, type MyTasks, type TaskListing, type TaskRules } from "@/lib/api";
import { useGame } from "@/lib/store";

const CATEGORY: Record<string, string> = { errand: "Errand", design: "Design", writing: "Writing", music: "Music", video: "Video", tutoring: "Tutoring", events: "Events", other: "Other" };
const STATUS: Record<string, { label: string; tone: string }> = {
  open: { label: "Taking applications", tone: "" },
  assigned: { label: "In progress", tone: "warn" },
  submitted: { label: "Waiting for review", tone: "warn" },
  completed: { label: "Completed · paid", tone: "ok" },
  cancelled: { label: "Cancelled · refunded", tone: "" },
};
const when = (iso: string) => new Date(iso).toLocaleString("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

type View = "board" | "mine" | "post";

/** Paid tasks between players. Rewards are set aside when a task is posted and paid once on approval. */
export function TasksTab() {
  const { character: c, setCharacter, toast, run } = useGame();
  const [view, setView] = useState<View>("board");
  const [board, setBoard] = useState<TaskListing[] | null>(null);
  const [rules, setRules] = useState<TaskRules | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [mine, setMine] = useState<MyTasks | null>(null);
  const [applyFor, setApplyFor] = useState<TaskListing | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const [b, m] = await Promise.all([api.tasks().catch(() => null), api.myTasks().catch(() => null)]);
    if (b) {
      setBoard(b.tasks);
      setRules(b.rules);
      setCategories(b.categories);
    } else setBoard([]);
    if (m) setMine(m);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const act = async <T extends { message: string; character?: typeof c }>(key: string, fn: () => Promise<T>) => {
    const r = await run(key, fn);
    if (!r) return null;
    if (r.character) setCharacter(r.character);
    toast("success", r.message);
    void load();
    return r;
  };

  const active = (mine?.posted.filter((t) => t.status !== "completed" && t.status !== "cancelled").length ?? 0) + (mine?.working.filter((t) => t.status === "assigned" || t.status === "submitted").length ?? 0);

  return (
    <div className="tasks">
      <div className="seg" role="tablist" aria-label="Tasks">
        <button role="tab" aria-selected={view === "board"} onClick={() => setView("board")}>
          Open tasks
        </button>
        <button role="tab" aria-selected={view === "mine"} onClick={() => setView("mine")}>
          Yours{active ? ` (${active})` : ""}
        </button>
        <button role="tab" aria-selected={view === "post"} onClick={() => setView("post")}>
          <Plus size={14} aria-hidden="true" /> Post
        </button>
      </div>

      {view === "board" &&
        (applyFor ? (
          <form
            className="card"
            onSubmit={async (e: FormEvent) => {
              e.preventDefault();
              const r = await act("tapply", () => api.applyTask(applyFor.id, note.trim()));
              if (r) {
                setApplyFor(null);
                setNote("");
              }
            }}
          >
            <b>{applyFor.title}</b>
            <p className="hint" style={{ margin: "4px 0 10px" }}>
              {applyFor.poster} sees your note and your CV (if you&apos;ve saved one). Never share contact details.
            </p>
            <div className="field">
              <label htmlFor="tnote">Why you&apos;re a good fit</label>
              <textarea id="tnote" className="input" rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. I designed the flyer for our street's carnival." />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn small" disabled={note.trim().length < 2}>
                Send application
              </button>
              <button type="button" className="btn small secondary" onClick={() => setApplyFor(null)}>
                Cancel
              </button>
            </div>
          </form>
        ) : board === null ? (
          <div className="stmt-loading" role="status" aria-label="Loading tasks">
            <span />
            <span />
          </div>
        ) : board.length === 0 ? (
          <p className="empty">No open tasks from other players right now. Check back later, or post one yourself.</p>
        ) : (
          <ul className="list">
            {board.map((t) => (
              <li key={t.id} className="task-card">
                <div className="task-top">
                  <span className="pill">{CATEGORY[t.category] ?? t.category}</span>
                  <b className="task-reward">{formatNaira(t.reward)}</b>
                </div>
                <b>{t.title}</b>
                <p>{t.description}</p>
                <small className="task-meta">
                  Posted by {t.poster} · due {when(t.deadline)} · {t.applicants} applied
                </small>
                <div className="task-actions">
                  {t.myApplication === "pending" ? (
                    <button className="btn small secondary" onClick={() => act("twithdraw", () => api.withdrawTask(t.id))}>
                      Withdraw application
                    </button>
                  ) : t.myApplication === "rejected" ? (
                    <span className="pill">Not selected</span>
                  ) : (
                    <button className="btn small" onClick={() => setApplyFor(t)}>
                      Apply
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ))}

      {view === "mine" && <Yours mine={mine} act={act} />}

      {view === "post" && rules && <PostTask rules={rules} categories={categories} cash={c.cash} onPosted={() => setView("mine")} act={act} />}
    </div>
  );
}

type Act = <T extends { message: string }>(key: string, fn: () => Promise<T>) => Promise<T | null>;

function Yours({ mine, act }: { mine: MyTasks | null; act: Act }) {
  const [submitText, setSubmitText] = useState<Record<string, string>>({});
  const [changeNote, setChangeNote] = useState<Record<string, string>>({});
  if (!mine)
    return (
      <div className="stmt-loading" role="status" aria-label="Loading your tasks">
        <span />
      </div>
    );
  if (!mine.posted.length && !mine.working.length && !mine.applied.length) return <p className="empty">You haven&apos;t posted or picked up any tasks yet.</p>;
  return (
    <>
      {mine.working.length > 0 && (
        <>
          <h3 className="section-title">Working on</h3>
          <ul className="list">
            {mine.working.map((t) => (
              <li key={t.id} className="task-card">
                <div className="task-top">
                  <span className={`pill ${STATUS[t.status]!.tone}`}>{STATUS[t.status]!.label}</span>
                  <b className="task-reward">{formatNaira(t.reward)}</b>
                </div>
                <b>{t.title}</b>
                <p>{t.description}</p>
                <small className="task-meta">
                  For {t.poster} · due {when(t.deadline)}
                </small>
                {t.reviewNote && t.status === "assigned" && <p className="notice warn">Changes requested: {t.reviewNote}</p>}
                {t.status === "assigned" && (
                  <div className="task-form">
                    <label htmlFor={`sub-${t.id}`} className="sr-only">
                      What you did
                    </label>
                    <textarea id={`sub-${t.id}`} className="input" rows={2} maxLength={600} placeholder="Describe what you did." value={submitText[t.id] ?? ""} onChange={(e) => setSubmitText({ ...submitText, [t.id]: e.target.value })} />
                    <div className="task-actions">
                      <button className="btn small" disabled={(submitText[t.id] ?? "").trim().length < 2} onClick={() => act("tsubmit", () => api.submitTask(t.id, submitText[t.id]!.trim()))}>
                        Submit work
                      </button>
                      <button className="btn small secondary" onClick={() => act("tleave", () => api.leaveTask(t.id))}>
                        Step back
                      </button>
                    </div>
                  </div>
                )}
                {t.status === "submitted" && t.reviewBy && (
                  <small className="task-meta">
                    <Clock size={12} aria-hidden="true" /> Approved automatically if not reviewed by {when(t.reviewBy)}
                  </small>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {mine.posted.length > 0 && (
        <>
          <h3 className="section-title">Posted by you</h3>
          <ul className="list">
            {mine.posted.map((t) => (
              <li key={t.id} className="task-card">
                <div className="task-top">
                  <span className={`pill ${STATUS[t.status]!.tone}`}>{STATUS[t.status]!.label}</span>
                  <b className="task-reward">{formatNaira(t.reward)}</b>
                </div>
                <b>{t.title}</b>
                {t.escrow === "held" && (
                  <small className="task-meta">
                    <ShieldCheck size={12} aria-hidden="true" /> {formatNaira(t.reward)} set aside from your balance
                  </small>
                )}
                {t.status === "open" && (
                  <>
                    {t.applications.length === 0 ? (
                      <p className="hint">No applications yet.</p>
                    ) : (
                      <ul className="applicants">
                        {t.applications.map((a) => (
                          <li key={a.id}>
                            <div>
                              <b>{a.name}</b>
                              <p>{a.note}</p>
                              {a.cv ? (
                                <small>
                                  CV: {a.cv.headline}
                                  {a.cv.experience.length ? ` · ${a.cv.experience.map((x) => [x.title, x.org].filter(Boolean).join(" at ")).join("; ")}` : ""}
                                </small>
                              ) : (
                                <small>No CV saved</small>
                              )}
                            </div>
                            <button className="btn small" onClick={() => act("taccept", () => api.acceptApplicant(t.id, a.id))}>
                              Choose
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button className="btn small secondary" onClick={() => act("tcancel", () => api.cancelTask(t.id))}>
                      Cancel and refund
                    </button>
                  </>
                )}
                {t.status === "assigned" && (
                  <>
                    <small className="task-meta">
                      {t.worker} is working on it · due {when(t.deadline)}
                    </small>
                    {t.overdue && (
                      <button className="btn small secondary" onClick={() => act("tcancel", () => api.cancelTask(t.id))}>
                        Deadline passed: cancel and refund
                      </button>
                    )}
                  </>
                )}
                {t.status === "submitted" && (
                  <div className="task-form">
                    <p className="notice">
                      <b>{t.worker} says:</b> {t.submission}
                    </p>
                    <div className="task-actions">
                      <button className="btn small" onClick={() => act("treview", () => api.reviewTask(t.id, "approve"))}>
                        <CheckCircle2 size={14} aria-hidden="true" /> Approve and pay {formatNaira(t.reward)}
                      </button>
                    </div>
                    {t.revisions < 2 && (
                      <div className="task-actions">
                        <input className="input" placeholder="What needs changing?" maxLength={300} value={changeNote[t.id] ?? ""} onChange={(e) => setChangeNote({ ...changeNote, [t.id]: e.target.value })} />
                        <button className="btn small secondary" onClick={() => act("treview", () => api.reviewTask(t.id, "changes", (changeNote[t.id] ?? "").trim() || undefined))}>
                          Ask for changes
                        </button>
                      </div>
                    )}
                    {t.reviewBy && <small className="task-meta">Approved automatically on {when(t.reviewBy)} if you don&apos;t decide.</small>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {mine.applied.length > 0 && (
        <>
          <h3 className="section-title">Applications</h3>
          <ul className="list">
            {mine.applied.map((a) => (
              <li key={a.id} className="row">
                <div className="row-main">
                  <b>{a.title}</b>
                  <small>
                    {a.poster} · {formatNaira(a.reward)}
                  </small>
                </div>
                <span className="pill">{a.status === "pending" ? "Waiting" : "Not selected"}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function PostTask({ rules, categories, cash, onPosted, act }: { rules: TaskRules; categories: string[]; cash: number; onPosted: () => void; act: Act }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(categories[0] ?? "other");
  const [reward, setReward] = useState(rules.minReward * 2);
  const [days, setDays] = useState(3);
  const affordable = reward <= cash;
  const valid = title.trim().length >= 4 && description.trim().length >= 10 && reward >= rules.minReward && reward <= rules.maxReward && affordable;
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        const r = await act("tpost", () => api.createTask({ title: title.trim(), description: description.trim(), category, reward, days }));
        if (r) onPosted();
      }}
    >
      <p className="notice">
        <HandCoins size={15} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 6 }} />
        The reward comes out of your balance now and is held until you approve the work. Cancel before you choose someone and you get it all back.
      </p>
      <div className="field">
        <label htmlFor="tt">Task</label>
        <input id="tt" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="e.g. Design a flyer for my shop" />
      </div>
      <div className="field">
        <label htmlFor="td">Details</label>
        <textarea id="td" className="input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={600} placeholder="What needs doing, and what 'done' looks like." />
      </div>
      <div className="task-grid">
        <div className="field">
          <label htmlFor="tc">Type</label>
          <select id="tc" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((k) => (
              <option key={k} value={k}>
                {CATEGORY[k] ?? k}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="tdays">Due in</label>
          <select id="tdays" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {[1, 2, 3, 5, 7, 14].filter((d) => d >= rules.minDays && d <= rules.maxDays).map((d) => (
              <option key={d} value={d}>
                {d} day{d === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="tr">Reward (game money)</label>
        <input id="tr" type="number" inputMode="numeric" min={rules.minReward} max={rules.maxReward} step={100} value={reward} onChange={(e) => setReward(Math.round(Number(e.target.value) || 0))} aria-describedby="tr-h" />
        <span id="tr-h" className={`hint${affordable ? "" : " bad"}`}>
          {affordable ? `Between ${formatNaira(rules.minReward)} and ${formatNaira(rules.maxReward)}. You have ${formatNaira(cash)}.` : `You have ${formatNaira(cash)}, so you can't offer that much yet.`}
        </span>
      </div>
      <button className="btn block" disabled={!valid}>
        Post task · set aside {formatNaira(reward)}
      </button>
    </form>
  );
}
