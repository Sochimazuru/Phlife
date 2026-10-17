"use client";

import { useEffect, useRef, useState } from "react";
import type { Appearance } from "@phlife/shared";
import type { CharacterPreview, PreviewFocus, PreviewView } from "@/game/three/CharacterPreview";
import { Avatar } from "./Avatar";

/** Live 3D preview of the character (falls back to the flat portrait without WebGL). */
export function CharacterPreview3D({
  appearance,
  outfit,
  still = false,
  flat = false,
  size = { w: 220, h: 240 },
  fluid = false,
  view,
  focus = "full",
  controls = true,
}: {
  appearance: Appearance;
  outfit: string;
  still?: boolean;
  flat?: boolean;
  size?: { w: number; h: number };
  /** Fill the parent (its size comes from CSS: .avatar-stage.fluid). */
  fluid?: boolean;
  /** When this changes, the character eases round to it. */
  view?: PreviewView;
  focus?: PreviewFocus;
  /** Show the Front / ¾ / Side / Back buttons. */
  controls?: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<CharacterPreview | null>(null);
  const [failed, setFailed] = useState(flat);
  const [ready, setReady] = useState(false);
  const [localView, setLocalView] = useState<PreviewView>("three");
  const lookRef = useRef({ appearance, outfit, view: localView, focus });
  lookRef.current = { appearance, outfit, view: localView, focus };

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
        preview.onReady = () => !disposed && setReady(true);
        previewRef.current = preview;
        preview.setLook(lookRef.current.appearance, lookRef.current.outfit);
        preview.setFocus(lookRef.current.focus);
        preview.setView(lookRef.current.view);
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
  // A `view` from the parent turns the character when it changes; the buttons can still turn it after that.
  useEffect(() => {
    if (view) setLocalView(view);
  }, [view]);
  const shownView = localView;
  useEffect(() => {
    previewRef.current?.setView(shownView);
  }, [shownView]);
  useEffect(() => {
    previewRef.current?.setFocus(focus);
  }, [focus]);

  if (failed) return <Avatar appearance={appearance} outfit={outfit} size={96} />;
  return (
    <div className={fluid ? "avatar-stage fluid" : "avatar-stage"} style={fluid ? undefined : { width: size.w, height: size.h }} data-ready={ready || undefined}>
      <div ref={hostRef} className="avatar-host" role="img" aria-label="3D preview of your character. Drag to turn it around." />
      {!ready && (
        <div className="avatar-loading" aria-hidden="true">
          <span />
        </div>
      )}
      {controls && (
        <div className="avatar-views" role="group" aria-label="Turn your character">
          {(
            [
              ["front", "Front"],
              ["three", "¾"],
              ["side", "Side"],
              ["back", "Back"],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={shownView === v}
              aria-label={v === "three" ? "Three-quarter view" : `${label} view`}
              onClick={() => {
                setLocalView(v);
                previewRef.current?.setView(v);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
