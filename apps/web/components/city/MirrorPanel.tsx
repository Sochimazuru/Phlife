"use client";

import { useState } from "react";
import { ScanFace } from "lucide-react";
import type { Appearance } from "@phlife/shared";
import { CharacterPreview3D } from "@/components/CharacterPreview3D";
import { CharacterEditor, DEFAULT_LOOK, EDITOR_STEPS, STEP_FIELD, type EditorStep } from "@/components/creator/CharacterEditor";
import { Panel } from "@/components/Panel";
import { useGame } from "@/lib/store";

/** Mirror: change your look any time (free), with the same editor as character creation. The preview is the
 *  same 3D model the city uses (a flat portrait when the city runs on a software renderer or in 2D, where a
 *  second live 3D context is too costly). */
export function MirrorPanel({ flat = false, onClose }: { flat?: boolean; onClose: () => void }) {
  const { character: c, act, busy } = useGame();
  const [look, setLook] = useState<Appearance>({ ...DEFAULT_LOOK, ...c.appearance });
  const [step, setStep] = useState<EditorStep>("hair");
  const changed = JSON.stringify(look) !== JSON.stringify({ ...DEFAULT_LOOK, ...c.appearance });
  return (
    <Panel title="Mirror" subtitle="Change your look · free" icon={<ScanFace size={20} />} tone="#475569" onClose={onClose}>
      <div className="mirror-stage" style={{ ["--field" as string]: STEP_FIELD[step] }}>
        <CharacterPreview3D appearance={look} outfit={c.outfit} still flat={flat} size={{ w: 320, h: 300 }} focus={step === "hair" || step === "extras" ? "face" : "full"} controls={false} />
      </div>
      <nav className="cr-tabs compact" aria-label="Mirror sections">
        {EDITOR_STEPS.map((s) => (
          <button key={s.id} type="button" aria-current={s.id === step ? "step" : undefined} onClick={() => setStep(s.id)}>
            {s.label}
          </button>
        ))}
      </nav>
      <div className="cr-options compact" key={step}>
        <CharacterEditor step={step} look={look} onChange={setLook} />
      </div>
      <div className="mirror-actions">
        <button className="btn secondary" disabled={!changed} onClick={() => setLook({ ...DEFAULT_LOOK, ...c.appearance })}>
          Reset
        </button>
        <button className="btn block" disabled={!changed || busy === "restyle"} onClick={() => void act("restyle", { appearance: look })}>
          Save look
        </button>
      </div>
    </Panel>
  );
}
