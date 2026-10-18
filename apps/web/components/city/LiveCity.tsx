"use client";

import { LocateFixed, Maximize, Minimize, Minus, Plus, RotateCcw, RotateCw, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VENUES, WORLD, type ServerMessage } from "@phlife/shared";
import type { WorldView } from "@/game/three/WorldView";

/** Where the welcome view opens: New Creek Layout from the south-east, the creek and market in frame. */
const HOME_VIEW = { x: WORLD.spawn.x + 20, z: WORLD.spawn.z - 40, dist: 235, yaw: 28 };
/** Public places labelled in the view: the ones within reach of the opening shot (static map data only). */
const LABELS = VENUES.filter((v) => Math.hypot(v.marker.x - HOME_VIEW.x, v.marker.z - HOME_VIEW.z) < 170).slice(0, 7);

export type LiveCityState = "poster" | "loading" | "ready" | "failed";

function canRender3D() {
  try {
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    if (nav.connection?.saveData) return false; // the visitor asked for less data: keep the picture
    if (nav.deviceMemory !== undefined && nav.deviceMemory < 2) return false;
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    // Software rendering (no GPU acceleration) draws the city on the CPU and would make the sign-up form lag:
    // keep the picture there.
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|software/i.test(name);
  } catch {
    return false;
  }
}

/**
 * The welcome page's city: the game's own renderer (WorldView) in preview mode, with no player and no
 * connection. A real in-game render sits underneath from the first paint, so the page is a city even before
 * (or without) WebGL; the live view fades in over it once its first frame is ready.
 */
export function LiveCity({ night, onState }: { night: boolean; onState?: (s: LiveCityState) => void }) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<WorldView | null>(null);
  const nightRef = useRef(night);
  const [state, setState] = useState<LiveCityState>("poster");
  const [hint, setHint] = useState(true);
  const [canFullscreen, setCanFullscreen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  nightRef.current = night;

  // Fullscreen where the browser allows it (not on iPhone Safari): the whole entrance, so sign-in stays usable.
  useEffect(() => {
    setCanFullscreen(!!document.fullscreenEnabled);
    const sync = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  };

  // A place label that lands under the title, account or toolbar boards is hidden rather than half-covered.
  useEffect(() => {
    if (state !== "ready") return;
    const root = host.current?.parentElement;
    if (!root) return;
    const boards = () => [...document.querySelectorAll<HTMLElement>(".w-account, .w-city-copy, .live-city-tools, .live-city-hint, .w-nav > *")].map((e) => e.getBoundingClientRect());
    const t = window.setInterval(() => {
      const covers = boards();
      for (const el of root.querySelectorAll<HTMLElement>(".live-city-place")) {
        const r = (el.firstElementChild as HTMLElement | null)?.getBoundingClientRect();
        const hit = !!r && covers.some((b) => r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom);
        el.classList.toggle("covered", hit);
      }
    }, 250);
    return () => window.clearInterval(t);
  }, [state]);

  useEffect(() => onState?.(state), [state, onState]);

  useEffect(() => {
    const el = host.current;
    if (!el || !canRender3D()) return setState("failed");
    let disposed = false;
    let view: WorldView | null = null;
    let io: IntersectionObserver | null = null;
    // Let the page (and its sign-in form) settle first: the city loads after the first idle moment.
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
    const kick = () => {
      if (disposed) return;
      setState("loading");
      void (async () => {
        try {
          const { WorldView } = await import("@/game/three/WorldView");
          if (disposed) return;
          const listeners = new Set<(m: ServerMessage) => void>();
          // No connection: the preview is the empty city (no players, nothing private).
          const net = { you: null, on: (fn: (m: ServerMessage) => void) => (listeners.add(fn), () => listeners.delete(fn)), move() {}, chat() {} };
          view = new WorldView(el, {
            net: net as never,
            meId: "",
            preview: true,
            onNear: () => {},
            onPlayerTap: () => {},
            onPlayers: () => {},
            // Day/Night: the lighting reads this clock (noon or 11 pm in Port Harcourt, WAT = UTC+1).
            serverOffsetMs: () => {
              const now = new Date();
              const target = new Date(now);
              target.setUTCHours(nightRef.current ? 22 : 11, 0, 0, 0);
              return target.getTime() - now.getTime();
            },
            onGraphicsLost: () => !disposed && setState("failed"),
            onReady: () => {},
          });
          viewRef.current = view;
          await view.init();
          if (disposed) return;
          view.setView("above");
          view.debugLook(HOME_VIEW.x, HOME_VIEW.z, HOME_VIEW.dist, HOME_VIEW.yaw);
          for (const v of LABELS) view.bindAnchor(`venue:${v.id}`, el.parentElement?.querySelector<HTMLElement>(`[data-place="${v.id}"]`) ?? null);
          setState("ready");
          // Diagnostics only (?debug): lets scripted checks read the camera, as on /play.
          if (new URLSearchParams(location.search).has("debug")) (window as unknown as { __phlifeCity?: unknown }).__phlifeCity = view;
          // Off screen (scrolled down to the sign-up form on a phone): stop drawing.
          io = new IntersectionObserver(([e]) => view?.setPaused(!e!.isIntersecting), { threshold: 0.02 });
          io.observe(el);
        } catch (err) {
          console.warn("[phlife] welcome city unavailable", err);
          if (!disposed) setState("failed");
          view?.dispose();
          viewRef.current = view = null;
        }
      })();
    };
    const hasIdle = typeof idle === "function";
    const handle = hasIdle ? idle(kick, { timeout: 1500 }) : window.setTimeout(kick, 300);
    return () => {
      disposed = true;
      io?.disconnect();
      if (hasIdle) (window as Window & { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(handle);
      else clearTimeout(handle);
      view?.dispose();
      viewRef.current = null;
    };
  }, []);

  useEffect(() => viewRef.current?.refreshLighting(), [night, state]);

  const v = viewRef.current;
  const poster = night ? "street-night" : "street-day";
  return (
    <div className={`live-city ${state}`} onPointerDown={() => setHint(false)}>
      <img className="live-city-poster" src={`/assets/welcome/${poster}-1600.webp`} srcSet={`/assets/welcome/${poster}-800.webp 800w, /assets/welcome/${poster}-1600.webp 1600w`} sizes="100vw" alt={`In-game render: New Creek Layout ${night ? "at night" : "by day"}`} />
      <div ref={host} className="live-city-host" aria-label="Port Harcourt in PHLife, live. Drag to move around, pinch or Ctrl and scroll to zoom." role="img" />
      {/* Always in the DOM so the renderer can bind them; it shows each one only when its place is in view. */}
      {LABELS.map((p) => (
        <span key={p.id} className="live-city-place" data-place={p.id} style={{ visibility: "hidden" }}>
          <span>{p.short}</span>
        </span>
      ))}
      {state === "ready" && (
        <>
          {/* One toolbar anchored to the city view's right edge (below the navigation), not to the page. Closed it
              is a single button; open, the controls slide out of it as one strip. Opening it never moves the camera. */}
          <div className="live-city-tools" data-open={toolsOpen || undefined}>
            <button type="button" className="tools-toggle" onClick={() => setToolsOpen((o) => !o)} aria-expanded={toolsOpen} aria-controls="city-view-tools" aria-label={toolsOpen ? "Hide city view controls" : "Show city view controls"} title={toolsOpen ? "Hide controls" : "City view controls"}>
              {toolsOpen ? <X size={18} aria-hidden="true" /> : <SlidersHorizontal size={18} aria-hidden="true" />}
            </button>
            <div id="city-view-tools" className="tools-panel" role="toolbar" aria-label="City view" aria-orientation="vertical" inert={!toolsOpen} aria-hidden={!toolsOpen}>
              <button type="button" onClick={() => v?.zoomBy(0.75)} aria-label="Zoom in" title="Zoom in">
                <Plus size={18} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => v?.zoomBy(1.33)} aria-label="Zoom out" title="Zoom out">
                <Minus size={18} aria-hidden="true" />
              </button>
              <span className="sep rot" aria-hidden="true" />
              <button type="button" className="rot" onClick={() => v?.rotateBy(-30)} aria-label="Turn left" title="Turn left">
                <RotateCcw size={17} aria-hidden="true" />
              </button>
              <button type="button" className="rot" onClick={() => v?.rotateBy(30)} aria-label="Turn right" title="Turn right">
                <RotateCw size={17} aria-hidden="true" />
              </button>
              <span className="sep" aria-hidden="true" />
              <button type="button" onClick={() => v?.debugLook(HOME_VIEW.x, HOME_VIEW.z, HOME_VIEW.dist, HOME_VIEW.yaw)} aria-label="Back to the opening view" title="Back to the opening view">
                <LocateFixed size={17} aria-hidden="true" />
              </button>
              {canFullscreen && (
                <button type="button" onClick={toggleFullscreen} aria-label={fullscreen ? "Leave full screen" : "Full screen"} aria-pressed={fullscreen} title={fullscreen ? "Leave full screen" : "Full screen"}>
                  {fullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
                </button>
              )}
            </div>
          </div>
          {hint && (
            <p className="live-city-hint" aria-hidden="true">
              <span className="for-touch">Drag to explore · pinch to zoom and turn</span>
              <span className="for-mouse">Drag to explore · Ctrl + scroll to zoom · right-drag to turn</span>
            </p>
          )}
        </>
      )}
      {state === "loading" && (
        <p className="live-city-status" role="status">
          Loading the live city…
        </p>
      )}
    </div>
  );
}
