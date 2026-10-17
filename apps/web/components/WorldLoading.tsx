"use client";

import { Check, LoaderCircle, TriangleAlert } from "lucide-react";
import type { NetStatus } from "@/game/net";
import { dayPhase, useNow } from "@/lib/cityClock";
import type { WorldStage } from "@/game/three/WorldView";

/** The city's roofline (the welcome page's gable) holding a real render of the street at this hour. */
function CityPicture() {
  const now = useNow();
  const phase = now === null ? "dusk" : dayPhase(now);
  const src = phase === "night" ? "street-night" : phase === "dusk" ? "street-dusk" : "street-day";
  return (
    <div className="wl-gable" aria-hidden="true">
      <img src={`/assets/welcome/${src}-1600.webp`} srcSet={`/assets/welcome/${src}-800.webp 800w, /assets/welcome/${src}-1600.webp 1600w`} sizes="70vw" alt="" />
    </div>
  );
}

export type LoadStep = "character" | "server" | "models" | "building" | "graphics";
const STEPS: { id: LoadStep; label: string }[] = [
  { id: "character", label: "Your character" },
  { id: "server", label: "Connecting to the city" },
  { id: "models", label: "Loading 3D models" },
  { id: "building", label: "Building Port Harcourt" },
  { id: "graphics", label: "Preparing graphics" },
];
const ORDER: WorldStage[] = ["models", "building", "graphics", "ready"];

/**
 * The way into the city. Every line is a real task: the server line follows the realtime connection, the
 * others follow WorldView's startup stages. The bar is the renderer's own progress (models by file, then the
 * build and graphics steps), not a timer.
 */
export function WorldLoading({
  title,
  stage,
  detail,
  progress,
  net,
  slow,
  failed,
  lighter,
  onRetry,
  onLighter,
  onBack,
  characterReady = true,
  waking = false,
}: {
  /** Requests are being retried because the game server is starting up. */
  waking?: boolean;
  /** False only on the page that is still fetching the character. */
  characterReady?: boolean;
  title: string;
  stage: WorldStage | null;
  detail?: string;
  progress: number;
  net: NetStatus;
  slow: boolean;
  /** Set when startup failed or timed out: shown instead of the spinner, with what to do next. */
  failed: string | null;
  lighter: boolean;
  onRetry: () => void;
  onLighter: () => void;
  onBack: () => void;
}) {
  const at = stage ? ORDER.indexOf(stage) : -1;
  const online = net === "online";
  const state = (id: LoadStep): "done" | "now" | "todo" | "bad" => {
    if (id === "character") return characterReady ? "done" : failed ? "bad" : "now";
    if (!characterReady) return "todo";
    if (id === "server") return online ? "done" : failed || net === "offline" ? "bad" : "now";
    const i = ORDER.indexOf(id as WorldStage);
    if (at > i) return "done";
    if (at === i) return failed ? "bad" : "now";
    return "todo";
  };
  // Waiting only on the connection once the world is built.
  const waitingOnServer = at >= ORDER.indexOf("ready") && !online;
  const message = failed
    ? failed
    : waking
      ? "The game server is starting up. This can take up to a minute; PHLife keeps trying by itself."
      : waitingOnServer
      ? net === "offline"
        ? "Can't reach the game server. Check your connection and try again."
        : "The city is ready. Waiting for the game server to answer (it can take up to a minute to wake up)."
      : slow
        ? "This is taking longer than usual. A slow connection or a busy device can do this. You can keep waiting."
        : null;

  return (
    <div className="loading-screen world-loading" role={failed ? "alert" : "status"} aria-live="polite" data-stage={stage ?? "starting"}>
      <CityPicture />
      <div className="wl-inner">
        <div className="wl-card">
          <div className="wl-brand" aria-hidden="true">
            <span className="brand-name">
              PH<span>Life</span>
            </span>
          </div>
          <h2>{failed ? "Couldn't open the city" : title}</h2>
          <ol className="wl-steps">
            {STEPS.map((s) => {
              const st = state(s.id);
              return (
                <li key={s.id} className={`wl-step ${st}`} aria-current={st === "now" ? "step" : undefined}>
                  <span className="wl-ic" aria-hidden="true">
                    {st === "done" ? <Check size={14} /> : st === "now" ? <LoaderCircle size={14} className="wl-spin" /> : st === "bad" ? <TriangleAlert size={14} /> : <span className="wl-dot" />}
                  </span>
                  <span className="wl-label">{s.label}</span>
                  {s.id === "models" && st === "now" && detail && <span className="wl-detail num">{detail}</span>}
                  {waking && st === "now" && (s.id === "server" || s.id === "character") && <span className="wl-detail">Server starting</span>}
                  <span className="sr-only">{st === "done" ? ", done" : st === "now" ? ", in progress" : st === "bad" ? ", failed" : ", waiting"}</span>
                </li>
              );
            })}
          </ol>
          <div className="loadbar" aria-hidden="true">
            <div style={{ transform: `scaleX(${Math.max(0.04, Math.min(1, progress))})` }} />
          </div>
          {lighter && !failed && <p className="wl-note">The last visit didn&apos;t finish loading, so the city is opening with lighter graphics. You can change this in Settings.</p>}
          {message && <p className={failed ? "loading-error" : "wl-note"}>{message}</p>}
          {(slow || failed || net === "offline") && (
            <div className="wl-actions">
              <button className="btn small" onClick={onRetry}>
                Try again
              </button>
              {characterReady && (
                <button className="btn small secondary" onClick={onLighter}>
                  Try lighter graphics
                </button>
              )}
              <button className="btn small ghost" onClick={onBack}>
                Back
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
