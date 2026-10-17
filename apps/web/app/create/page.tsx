"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { QUESTIONS, STARTING_CASH, formatNaira, type Appearance } from "@phlife/shared";
import { CharacterPreview3D } from "@/components/CharacterPreview3D";
import { LifePathPicker } from "@/components/city/Onboarding";
import { CharacterEditor, DEFAULT_LOOK, EDITOR_STEPS, STEP_FIELD, type EditorStep } from "@/components/creator/CharacterEditor";
import { ApiError, api } from "@/lib/api";

type Stage = "look" | "path";
const FOCUS: Record<EditorStep, "full" | "face"> = { body: "full", hair: "face", clothes: "full", extras: "face" };
const VIEW: Record<EditorStep, "three" | "front"> = { body: "three", hair: "three", clothes: "front", extras: "three" };

const draftKey = (u: string) => `phlife.creator.${u}`;
function readDraft(u: string): { look: Appearance; step: EditorStep } | null {
  try {
    const v = JSON.parse(localStorage.getItem(draftKey(u)) ?? "null") as { look?: Appearance; step?: EditorStep } | null;
    return v?.look ? { look: { ...DEFAULT_LOOK, ...v.look }, step: v.step ?? "body" } : null;
  } catch {
    return null;
  }
}

/**
 * First run: make your character (body, hair, clothes, extras), then choose a life path. The look is kept as a
 * draft until it's saved, the questions keep their answers through a refresh, and either stage can be revisited.
 */
export default function CreatePage() {
  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);
  const [look, setLook] = useState<Appearance>(DEFAULT_LOOK);
  const [edit, setEdit] = useState<EditorStep>("body");
  const [stage, setStage] = useState<Stage>("look");
  const [hasCharacter, setHasCharacter] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nameClash, setNameClash] = useState(false);
  const [altName, setAltName] = useState("");
  const [saving, setSaving] = useState(false);
  const [pathAt, setPathAt] = useState({ at: 0, of: QUESTIONS.length });

  useEffect(() => {
    api
      .me()
      .then(async (me) => {
        if (!me.user) return router.replace("/");
        if (me.hasCharacter) {
          // A character but no life path yet (a refresh during the questions): carry on from there.
          const { character } = await api.character();
          if (character.onboarded) return router.replace("/play");
          setLook({ ...DEFAULT_LOOK, ...character.appearance });
          setHasCharacter(true);
          setStage("path");
        } else {
          const d = readDraft(me.user.username);
          if (d) {
            setLook(d.look);
            setEdit(d.step);
          }
        }
        setUsername(me.user.username);
      })
      .catch(() => router.replace("/"));
  }, [router]);

  useEffect(() => {
    if (!username || hasCharacter) return;
    try {
      localStorage.setItem(draftKey(username), JSON.stringify({ look, step: edit }));
    } catch {
      // storage blocked: the draft just isn't kept
    }
  }, [username, hasCharacter, look, edit]);

  const idx = EDITOR_STEPS.findIndex((s) => s.id === edit);
  const meta = EDITOR_STEPS[idx]!;
  const last = idx === EDITOR_STEPS.length - 1;
  // One track across the whole setup: four look steps, the questions and the result.
  const units = EDITOR_STEPS.length + QUESTIONS.length + 1;
  const journey = stage === "look" ? (idx + 0.5) / units : (EDITOR_STEPS.length + pathAt.at + 0.5) / units;

  async function save(e?: FormEvent) {
    e?.preventDefault();
    if (!last) return setEdit(EDITOR_STEPS[idx + 1]!.id);
    setError(null);
    setSaving(true);
    try {
      if (hasCharacter) await api.action("restyle", { appearance: look });
      else await api.createCharacter(look, nameClash ? altName.trim() : undefined);
      setHasCharacter(true);
      try {
        if (username) localStorage.removeItem(draftKey(username));
      } catch {
        // ignore
      }
      setStage("path");
    } catch (err) {
      // Very rare: someone took this name as their public name between sign-up and now.
      if (err instanceof ApiError && err.code === "name_taken") setNameClash(true);
      setError(err instanceof ApiError ? err.message.replace(/^[a-z]+: /, "") : "Couldn't save your look. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!username) {
    return (
      <main className="creator-page loading" aria-busy="true">
        <div role="status" className="cr-wait">
          <div className="spinner" />
          Loading…
        </div>
      </main>
    );
  }

  const field = stage === "look" ? STEP_FIELD[edit] : "var(--city-rust)";
  return (
    <main className={`creator-page ${stage}`} style={{ ["--field" as string]: field }}>
      <header className="cr-top">
        <span className="cr-mark">
          PH<span>Life</span>
        </span>
        <ol className="cr-journey" aria-label="Setting up">
          <li aria-current={stage === "look" ? "step" : undefined} className={stage === "path" ? "done" : ""}>
            {stage === "path" ? (
              <button type="button" className="cr-back-look" onClick={() => setStage("look")}>
                Your look
              </button>
            ) : (
              "Your look"
            )}
          </li>
          <li aria-current={stage === "path" ? "step" : undefined}>Your path</li>
        </ol>
        <div className="cr-track" role="progressbar" aria-label="Setup progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(journey * 100)}>
          <span style={{ transform: `scaleX(${journey})` }} />
        </div>
      </header>

      {stage === "look" ? (
        <form className="cr-split" onSubmit={save}>
          <section className="cr-stage" aria-label="Your character">
            <CharacterPreview3D appearance={look} outfit="plain_tee" fluid focus={FOCUS[edit]} view={VIEW[edit]} />
            <p className="cr-handle">@{username}</p>
          </section>
          <section className="cr-panel" aria-labelledby="cr-title">
            <nav className="cr-tabs" aria-label="Character steps">
              {EDITOR_STEPS.map((s, i) => (
                <button key={s.id} type="button" aria-current={s.id === edit ? "step" : undefined} className={i < idx ? "done" : ""} onClick={() => setEdit(s.id)}>
                  {s.label}
                </button>
              ))}
            </nav>
            <div className="cr-head">
              <h1 id="cr-title">{meta.title}</h1>
              <p>{meta.note}</p>
            </div>
            <div className="cr-options" key={edit}>
              <CharacterEditor step={edit} look={look} onChange={setLook} />
              {nameClash && (
                <div className="field">
                  <label htmlFor="alt">Public name</label>
                  <input id="alt" value={altName} onChange={(e) => setAltName(e.target.value)} minLength={2} maxLength={20} autoComplete="off" />
                  <span className="hint">Letters, spaces, apostrophes or hyphens. Don&apos;t use your full real name.</span>
                </div>
              )}
              {last && <p className="cr-fact">You start in a rented self-con room in New Creek Layout with {formatNaira(STARTING_CASH)} and a week&apos;s rent paid.</p>}
            </div>
            <footer className="cr-actions">
              {error && (
                <p className="error-text" role="alert">
                  {error}
                </p>
              )}
              <div className="cr-buttons">
                {idx > 0 ? (
                  <button type="button" className="cr-link" onClick={() => setEdit(EDITOR_STEPS[idx - 1]!.id)}>
                    <ArrowLeft size={16} aria-hidden="true" /> {EDITOR_STEPS[idx - 1]!.label}
                  </button>
                ) : (
                  <span />
                )}
                <button className="cr-primary" type="submit" disabled={saving || (nameClash && altName.trim().length < 2)}>
                  {saving ? "Saving…" : last ? (hasCharacter ? "Save and continue" : "Save my look") : `Next: ${EDITOR_STEPS[idx + 1]!.label}`}
                  {!saving && <ArrowRight size={17} aria-hidden="true" />}
                </button>
              </div>
            </footer>
          </section>
        </form>
      ) : (
        <div className="cr-path">
          <div className="cr-path-head">
            <h1>What will you build in PH?</h1>
            <p>Five quick questions shape your first goals, not your future. The whole city stays open to you.</p>
          </div>
          <LifePathPicker
            persistKey={`phlife.path.${username}`}
            onDone={() => {
              try {
                sessionStorage.removeItem(`phlife.path.${username}`);
              } catch {
                // ignore
              }
              router.push("/play");
            }}
            onSkip={() => router.push("/play")}
            onStepChange={(at, of) => setPathAt({ at, of })}
          />
        </div>
      )}
    </main>
  );
}
