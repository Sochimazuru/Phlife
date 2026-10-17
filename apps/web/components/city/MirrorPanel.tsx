"use client";

import { useState } from "react";
import { ScanFace } from "lucide-react";
import type { Appearance } from "@phlife/shared";
import { AppearanceFields } from "@/components/AppearancePicker";
import { CharacterPreview3D } from "@/components/CharacterPreview3D";
import { Panel } from "@/components/Panel";
import { useGame } from "@/lib/store";

/** Mirror: change your look any time (free). The preview is the same 3D model the city uses (a flat portrait
 *  when the city runs on a software renderer or in 2D, where a second live 3D context is too costly). */
export function MirrorPanel({ flat = false, onClose }: { flat?: boolean; onClose: () => void }) {
  const { character: c, act, busy } = useGame();
  const [look, setLook] = useState<Appearance>(c.appearance);
  const changed = JSON.stringify(look) !== JSON.stringify(c.appearance);
  return (
    <Panel title="Mirror" subtitle="Change your look · free" icon={<ScanFace size={20} />} tone="#475569" onClose={onClose}>
      <div className="creator-preview">
        <CharacterPreview3D appearance={look} outfit={c.outfit} still flat={flat} />
      </div>
      <div className="creator">
        <AppearanceFields look={look} onChange={setLook} />
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
        <button className="btn secondary" disabled={!changed} onClick={() => setLook(c.appearance)}>
          Reset
        </button>
        <button className="btn block" disabled={!changed || busy === "restyle"} onClick={() => void act("restyle", { appearance: look })}>
          Save look
        </button>
      </div>
    </Panel>
  );
}
