"use client";

import { useEffect, useRef, useState } from "react";
import type { Appearance } from "@phlife/shared";
import type { CharacterPreview } from "@/game/three/CharacterPreview";
import { Avatar } from "./Avatar";

/** Live 3D preview of the character (falls back to the flat portrait without WebGL). */
export function CharacterPreview3D({ appearance, outfit, still = false, flat = false, size = { w: 220, h: 240 }, fluid = false }: { appearance: Appearance; outfit: string; still?: boolean; flat?: boolean; size?: { w: number; h: number }; /** Fill the parent's width; height comes from CSS (.avatar-stage.fluid). */ fluid?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<CharacterPreview | null>(null);
  const [failed, setFailed] = useState(flat);
  const lookRef = useRef({ appearance, outfit });
  lookRef.current = { appearance, outfit };

  useEffect(() => {
    if (failed) return;
    let disposed = false;
    let preview: CharacterPreview | null = null;
    (async () => {
      try {
        const { CharacterPreview } = await import("@/game/three/CharacterPreview");
        if (disposed || !hostRef.current) return;
        preview = new CharacterPreview(hostRef.current);
        preview.still = still;
        previewRef.current = preview;
        preview.setLook(lookRef.current.appearance, lookRef.current.outfit);
        await preview.init();
      } catch (err) {
        console.warn("[phlife] 3D preview unavailable", err);
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      preview?.dispose();
      previewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one renderer per mount; "still" is fixed per use
  }, []);

  useEffect(() => {
    previewRef.current?.setLook(appearance, outfit);
  }, [appearance, outfit]);

  if (failed) return <Avatar appearance={appearance} outfit={outfit} size={96} />;
  return (
    <div className={fluid ? "avatar-stage fluid" : "avatar-stage"} style={fluid ? undefined : { width: size.w, height: size.h }}>
      <div ref={hostRef} className="avatar-host" role="img" aria-label="3D preview of your character. Drag to turn it around." />
      <button type="button" className="link-btn small avatar-reset" onClick={() => previewRef.current?.resetView()}>
        Face me
      </button>
    </div>
  );
}
