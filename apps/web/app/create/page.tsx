"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { HAIR_COLORS, SKIN_TONES, STARTING_CASH, formatNaira, type Appearance } from "@phlife/shared";
import { AppearanceFields } from "@/components/AppearancePicker";
import { CharacterPreview3D } from "@/components/CharacterPreview3D";
import { LifePathPicker } from "@/components/city/Onboarding";
import { ApiError, api } from "@/lib/api";

type Step = "look" | "path";

/** First run: choose a look, then a life path. Both steps are short and can be changed later. */
export default function CreatePage() {
  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);
  const [look, setLook] = useState<Appearance>({ body: "a", skin: SKIN_TONES[2], hair: "lowcut", hairColor: HAIR_COLORS[0] });
  const [error, setError] = useState<string | null>(null);
  const [nameClash, setNameClash] = useState(false);
  const [altName, setAltName] = useState("");
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<Step>("look");

  useEffect(() => {
    api
      .me()
      .then((me) => {
        if (!me.user) router.replace("/");
        else if (me.hasCharacter) router.replace("/play");
        else setUsername(me.user.username);
      })
      .catch(() => router.replace("/"));
  }, [router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.createCharacter(look, nameClash ? altName.trim() : undefined);
      setStep("path");
      setSaving(false);
    } catch (err) {
      // Very rare: someone took this name as their public name between sign-up and now.
      if (err instanceof ApiError && err.code === "name_taken") setNameClash(true);
      setError(err instanceof ApiError ? err.message.replace(/^[a-z]+: /, "") : "Couldn't save your look. Please try again.");
      setSaving(false);
    }
  }

  if (!username) {
    return (
      <main className="entry">
        <div role="status" className="auth-loading" style={{ color: "#cbd5e1" }}>
          <div className="spinner" />
          Loading…
        </div>
      </main>
    );
  }

  return (
    <main className="entry">
      <div className="entry-card creator">
        <ol className="steps" aria-label="Setting up">
          <li aria-current={step === "look" ? "step" : undefined} className={step === "path" ? "done" : ""}>
            Your look
          </li>
          <li aria-current={step === "path" ? "step" : undefined}>Your path</li>
        </ol>
        {step === "path" ? (
          <>
            <div>
              <h1 className="creator-title">What do you want to build in PH?</h1>
              <p className="tagline">Your answers shape your first goals, not your future. The city stays open to you.</p>
            </div>
            <LifePathPicker onDone={() => router.push("/play")} onSkip={() => router.push("/play")} />
          </>
        ) : (
          <form onSubmit={submit} className="creator-form">
            <div>
              <h1 className="creator-title">How do you want to look?</h1>
              <p className="tagline">
                You&apos;ll appear as <b>@{username}</b>. You can change your hair and clothes later.
              </p>
            </div>
            <div className="creator-preview">
              <CharacterPreview3D appearance={look} outfit="plain_tee" />
            </div>
            <AppearanceFields look={look} onChange={setLook} />
            {nameClash && (
              <div className="field" style={{ marginBottom: 0 }}>
                <label htmlFor="alt">Public name</label>
                <input id="alt" value={altName} onChange={(e) => setAltName(e.target.value)} minLength={2} maxLength={20} autoComplete="off" />
                <span className="hint">Letters, spaces, apostrophes or hyphens. Don&apos;t use your full real name.</span>
              </div>
            )}
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <p className="hint">
              You start in a rented self-con room in New Creek Layout with {formatNaira(STARTING_CASH)} and a week&apos;s rent paid.
            </p>
            <button className="btn warm block" type="submit" disabled={saving || (nameClash && altName.trim().length < 2)}>
              {saving ? "Saving…" : "Continue"}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
