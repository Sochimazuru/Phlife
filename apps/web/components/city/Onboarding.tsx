"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Flag } from "lucide-react";
import { AMBITIONS, AMBITION_FOR_PATH, LIFE_PATHS, QUESTIONS, suggestPath, type CharacterDTO, type LifePathId } from "@phlife/shared";
import { api } from "@/lib/api";
import { audio } from "@/lib/audio";

/** Why a path was suggested: the answers that gave it the most points (shown, never hidden). */
function reasons(answers: Record<string, string>, path: LifePathId): string[] {
  const out: { label: string; pts: number }[] = [];
  for (const q of QUESTIONS) {
    const o = q.options.find((x) => x.id === answers[q.id]);
    const pts = o?.points[path] ?? 0;
    if (o && pts > 0) out.push({ label: o.label, pts });
  }
  return out.sort((a, b) => b.pts - a.pts).slice(0, 2).map((r) => r.label);
}

/**
 * Life path + ambition. Five quick questions, one at a time; then a suggestion with its reasons, which the
 * player can change, and a long-term ambition whose milestones appear in Goals. Nothing here locks content.
 */
export function LifePathPicker({
  initial,
  onDone,
  onSkip,
  onStepChange,
  persistKey,
  submitLabel = "Start",
}: {
  /** Keep answers, position and choices in sessionStorage under this key (survives a refresh). */
  persistKey?: string;
  initial?: LifePathId | null;
  onDone: (c: CharacterDTO, message: string) => void;
  onSkip?: () => void;
  /** Progress through the questions and the result (at of total), for a surrounding progress bar. */
  onStepChange?: (at: number, of: number) => void;
  submitLabel?: string;
}) {
  const saved = (() => {
    if (!persistKey || typeof sessionStorage === "undefined") return null;
    try {
      return JSON.parse(sessionStorage.getItem(persistKey) ?? "null") as { answers: Record<string, string>; step: number; choice: LifePathId | null; ambition: string | null } | null;
    } catch {
      return null;
    }
  })();
  const [answers, setAnswers] = useState<Record<string, string>>(saved?.answers ?? {});
  const [step, setStep] = useState(saved?.step ?? 0); // 0..QUESTIONS.length-1 = questions; QUESTIONS.length = result
  // Which way the last move went, so the next card slides in from the right side.
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const go = (to: number) => {
    setDir(to < step ? "back" : "fwd");
    setStep(Math.max(0, Math.min(to, QUESTIONS.length)));
  };
  const stepChange = useRef(onStepChange);
  stepChange.current = onStepChange;
  useEffect(() => stepChange.current?.(step, QUESTIONS.length), [step]);
  const [choice, setChoice] = useState<LifePathId | null>(saved?.choice ?? initial ?? null);
  const [ambition, setAmbition] = useState<string | null>(saved?.ambition ?? null);
  useEffect(() => {
    if (!persistKey) return;
    try {
      sessionStorage.setItem(persistKey, JSON.stringify({ answers, step, choice, ambition }));
    } catch {
      // storage blocked: answers just don't survive a refresh
    }
  }, [persistKey, answers, step, choice, ambition]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { path: suggested, scores } = suggestPath(answers);
  const final = choice ?? suggested;
  const finalAmbition = ambition ?? AMBITION_FOR_PATH[final] ?? AMBITIONS[0]!.id;
  const atResult = step >= QUESTIONS.length;
  const q = QUESTIONS[Math.min(step, QUESTIONS.length - 1)]!;
  const top = Math.max(1, ...Object.values(scores));
  const why = reasons(answers, suggested);

  const root = useRef<HTMLDivElement>(null);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (advance.current) clearTimeout(advance.current);
  }, []);
  const pick = (optId: string) => {
    audio.play("select");
    setAnswers((a) => ({ ...a, [q.id]: optId }));
    // Advance after the press registers visually; no artificial delay beyond one short beat.
    if (advance.current) clearTimeout(advance.current);
    const from = step;
    advance.current = setTimeout(() => {
      setDir("fwd");
      setStep((s) => (s === from ? Math.min(s + 1, QUESTIONS.length) : s));
    }, 160);
  };
  // Keys 1–4 pick an answer (shown on each card), so the questions can be answered from the keyboard.
  useEffect(() => {
    if (atResult) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || (e.target as HTMLElement | null)?.closest?.("input, textarea")) return;
      // Only from within the questions, or the setup page itself (never the game's own keys behind a panel).
      const el = root.current;
      if (!el || !(el.contains(e.target as Node) || (e.target === document.body && el.closest(".entry")))) return;
      const i = Number(e.key) - 1;
      const opt = q.options[i];
      if (Number.isInteger(i) && opt) pick(opt.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const r = await api.submitOnboarding(answers, final, finalAmbition);
      audio.play("step");
      onDone(r.character, r.message ?? "Saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save. Try again.");
      setSaving(false);
    }
  };

  if (!atResult) {
    return (
      <div className="lifepath" ref={root}>
        <div className="lp-progress" aria-hidden="true">
          {QUESTIONS.map((x, i) => (
            <span key={x.id} className={i < step ? "done" : i === step ? "now" : ""} />
          ))}
        </div>
        <fieldset key={q.id} className={`lp-question ${dir}`}>
          <legend>
            <span className="lp-count">
              Question {step + 1} of {QUESTIONS.length}
            </span>
            {q.text}
          </legend>
          <div className="lp-options" role="radiogroup" aria-label={q.text}>
            {q.options.map((o, i) => (
              <button type="button" key={o.id} className="lp-option" role="radio" aria-checked={answers[q.id] === o.id} onClick={() => pick(o.id)} style={{ animationDelay: `${40 + i * 35}ms` }}>
                <span className="lp-key" aria-hidden="true">
                  {answers[q.id] === o.id ? <Check size={14} /> : i + 1}
                </span>
                <span className="lp-label">{o.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <div className="lp-nav">
          {step > 0 ? (
            <button type="button" className="btn ghost small" onClick={() => go(step - 1)}>
              <ArrowLeft size={15} aria-hidden="true" /> Back
            </button>
          ) : onSkip ? (
            <button type="button" className="btn ghost small" onClick={onSkip}>
              Skip for now
            </button>
          ) : (
            <span />
          )}
          {answers[q.id] && (
            <button type="button" className="btn secondary small" onClick={() => go(step + 1)}>
              Next
            </button>
          )}
        </div>
      </div>
    );
  }

  const sp = LIFE_PATHS.find((p) => p.id === suggested)!;
  return (
    <div className="lifepath lp-result">
      <section className="lp-suggest" aria-label="Suggested path">
        <small>Suggested for you</small>
        <b>{sp.name}</b>
        <p>{why.length ? `Because you chose “${why.join("” and “")}”.` : sp.blurb}</p>
      </section>

      <fieldset className="lp-block">
        <legend>Your path</legend>
        <p className="hint">This decides your first goal. You can change it later in Settings.</p>
        <div className="paths">
          {LIFE_PATHS.map((p) => (
            <button type="button" key={p.id} className="path-card" aria-pressed={final === p.id} onClick={() => setChoice(p.id)}>
              <span className="pc-head">
                <b>{p.name}</b>
                {suggested === p.id && <span className="pill">Suggested</span>}
              </span>
              <small>{p.blurb}</small>
              <span className="meter" role="img" aria-label={`Fit from your answers: ${scores[p.id]} of ${top} points`}>
                <span style={{ width: `${(scores[p.id] / top) * 100}%` }} />
              </span>
              <small className="pc-goal">First goal: {p.firstGoal}</small>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="lp-block">
        <legend>Your long-term ambition</legend>
        <p className="hint">Goals (in the menu at the bottom of the city) shows these milestones, measured from what you actually do, and your first week: your room, first work and first ride.</p>
        <div className="ambitions" role="radiogroup" aria-label="Long-term ambition">
          {AMBITIONS.map((a) => (
            <button type="button" key={a.id} className="ambition" role="radio" aria-checked={finalAmbition === a.id} onClick={() => setAmbition(a.id)}>
              <Flag size={15} aria-hidden="true" />
              <span>
                <b>{a.name}</b>
                <small>{a.pitch}</small>
                {finalAmbition === a.id && (
                  <small className="amb-first">
                    First milestones: {a.milestones.slice(0, 2).map((m) => m.title).join(", then ")}.
                  </small>
                )}
              </span>
            </button>
          ))}
        </div>
      </fieldset>

      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <div className="lp-nav">
        <button type="button" className="btn ghost small" onClick={() => go(QUESTIONS.length - 1)}>
          <ArrowLeft size={15} aria-hidden="true" /> Back
        </button>
        <button type="button" className="btn warm" disabled={saving} onClick={submit}>
          {saving ? "Saving…" : `${submitLabel} as ${LIFE_PATHS.find((p) => p.id === final)?.name}`}
        </button>
      </div>
    </div>
  );
}
