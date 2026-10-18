"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Backpack, Building2, Camera, Megaphone, Compass, DoorOpen, Eye, EyeOff, House, LifeBuoy, ShoppingBag, LocateFixed, Map as MapIcon, MessageCircle, PersonStanding, RotateCcw, RotateCw, Smartphone, Target, X, ZoomIn, ZoomOut } from "lucide-react";
import {
  type HelpAction,
  type SettingsSection,
  ACTIVITIES,
  WORLD,
  propertyById,
  INTERIORS,
  MISSIONS,
  VENUES,
  activityById,
  furnitureById,
  type InteriorSpot,
  type PlacedFurniture,
  type ServerMessage,
  type SpaceInfo,
  type Venue,
  type VenueKind,
  venueAccess,
} from "@phlife/shared";
import type { NetStatus, RealtimeClient as RC } from "@/game/net";
import type { JourneyState, PlacementState, WorldStage } from "@/game/three/WorldView";
import { deviceDiag, previousDeviceDiag } from "@/game/three/quality";
import { api, onServerWaking, type SharePreview } from "@/lib/api";
import { trackUi } from "@/lib/analytics";
import { beginWorldLoad, endWorldLoad } from "@/lib/loadGuard";
import { audio, type AmbienceName } from "@/lib/audio";
import { useGame } from "@/lib/store";
import { Hud } from "./Hud";
import { Panel } from "./Panel";
import { Toasts } from "./Toasts";
import { VenueIcon } from "./icons";
import { ActivityPanel } from "./city/ActivityPanel";
import { FlightsPanel } from "./city/FlightsPanel";
import { FurnishPanel, HousingPanel, ShopPanel, StreamPanel } from "./city/HomePanels";
import { JourneyOverlay } from "./city/JourneyOverlay";
import { MapApp } from "./city/MapApp";
import { LifePathPicker } from "./city/Onboarding";
import { EducationApp, EventsApp, MarketApp, Phone } from "./city/PhoneApps";
import { NotificationsApp } from "./city/NotificationsApp";
import { SettingsApp } from "./city/SettingsApp";
import { HelpApp, Tour } from "./city/HelpApp";
import { AdsApp, GistApp } from "./city/AdsGist";
import { DirectPanel, PeopleApp, Segmented, type IncomingDm } from "./city/Social";
import { ui, useUiPrefs } from "@/lib/settings";
import { TransportPanel } from "./city/TransportPanel";
import { BankPanel } from "./city/BankPanel";
import { CityboyApp } from "./city/Cityboy";
import { MirrorPanel } from "./city/MirrorPanel";
import { CvPanel, JobsHub } from "./city/Jobs";
import { WalletPanel } from "./city/WalletPanel";
import type { Place } from "./city/places";
import { ChatPanel, type ChatLine } from "./panels/ChatPanel";
import { MePanel } from "./panels/MePanel";
import { MissionsPanel } from "./panels/MissionsPanel";
import { ProfilePanel } from "./panels/ProfilePanel";
import { BagPanel } from "./panels/BagPanel";
import { Joystick } from "./Joystick";
import { WorldLoading } from "./WorldLoading";
import { VenuePanel } from "./panels/VenuePanel";

type PanelId =
  | "phone"
  | "map"
  | "missions"
  | "chat"
  | "me"
  | "bag"
  | "wallet"
  | "transport"
  | "flights"
  | "flights:trips"
  | "flights:jets"
  | "housing"
  | "shop"
  | "shop:creator"
  | "buy"
  | "furnish"
  | "stream"
  | "jobs"
  | "events"
  | "education"
  | "market"
  | "settings"
  | "lifepath"
  | `venue:${VenueKind}`
  | `act:${VenueKind}`
  | `act1:${string}`
  | `profile:${string}`
  | null;

/** The renderer-facing surface both the 3D world and the legacy 2D scene provide. */
interface WorldLike {
  softwareGL?: boolean;
  setControlsEnabled(on: boolean): void;
  walkToVenue(id: VenueKind): void;
  debugInfo(): string;
  recenter?(): void;
  zoomBy?(f: number): void;
  rotateBy?(deg: number): void;
  bindAnchor?(key: string, el: HTMLElement | null, opts?: { maxDist?: number }): void;
  distanceTo?(id: VenueKind): number | null;
  walkToMetres?(x: number, z: number): void;
  walkToSpot?(id: string): void;
  position?(): { x: number; z: number } | null;
  setPlacement?(model: string | null): void;
  movePlacement?(dx: number, dz: number, drot?: number): void;
  thumbnail?(model: string): Promise<string>;
  enterMapMode?(insets?: { right?: number; bottom?: number }): void;
  setMapInsets?(insets?: { right?: number; bottom?: number }): void;
  exitMapMode?(): void;
  fitCity?(): void;
  previewDestination?(x: number, z: number): void;
  setQuality?(q: "low" | "medium" | "high"): void;
  setCameraMode?(m: "follow" | "free"): void;
  setView?(v: "above" | "follow" | "eyes"): void;
  setStick?(v: { x: number; y: number; speed: number } | null): void;
  setTouchRotate?(on: boolean): void;
  setDoors?(doors: { key: string; x: number; z: number }[]): void;
  photo?(): string | null;
  setInterfaceTheme?(t: "light" | "dark"): void;
  setNightMode?(mode: "auto" | "dark" | "light"): void;
  centreMapOnMe?(): void;
  zoomToCluster?(key: string): void;
  setPlayerAds?(ads: import("@/lib/api").LiveAd[]): void;
  boardNow?(slot: number): { player: import("@/lib/api").LiveAd | null; title: string; line: string; advertiser: string } | null;
  qualityTier?: "low" | "medium" | "high";
}

const BUBBLE_MS = 6000;
/** Original venues keep their full service panels (jobs, food, home, council). */
const CLASSIC = new Set<VenueKind>(["yard", "hub", "buka", "market", "home", "hall"]);

type View = "above" | "follow" | "eyes";
/** The camera view is a per-device choice (a phone may prefer Follow, a laptop Above). */
function readView(): View {
  try {
    const v = localStorage.getItem("phlife.view");
    return v === "follow" || v === "eyes" ? v : "above";
  } catch {
    return "above";
  }
}
function saveView(v: View) {
  try {
    localStorage.setItem("phlife.view", v);
  } catch {
    /* ignore */
  }
}

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") || c.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext(); // release the probe context right away
    return !!gl;
  } catch {
    return false;
  }
}

/** Which panel serves a venue's door/counter. */
function servicePanel(id: VenueKind): PanelId {
  if (CLASSIC.has(id)) return `venue:${id}`;
  if (id === "airport") return "flights";
  if (id === "heliport") return "transport";
  if (id === "keke") return "transport";
  if (id === "estate" || id === "naf" || id === "rivtaf" || id === "reef") return "housing";
  if (id === "mall") return "shop";
  return `act:${id}`;
}

export function GameShell() {
  const { character, setCharacter, toast, serverOffsetMs, act } = useGame();
  const hostRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<WorldLike | null>(null);
  const netRef = useRef<RC | null>(null);
  const offsetRef = useRef(serverOffsetMs);
  offsetRef.current = serverOffsetMs;
  const [status, setStatus] = useState<NetStatus>("connecting");
  // The world is built and drawing (worldReady); the player enters once the game server has also welcomed
  // them (entered stays true through later reconnects, which the HUD shows instead).
  const [worldReady, setWorldReady] = useState(false);
  const [entered, setEntered] = useState(false);
  const ready = entered;
  const [progress, setProgress] = useState<{ f: number; label: string }>({ f: 0, label: "Starting" });
  const [stage, setStage] = useState<{ stage: WorldStage | null; detail?: string }>({ stage: null });
  const [lighter, setLighter] = useState(false);
  const stageRef = useRef<WorldStage | null>(null);
  const [waking, setWaking] = useState(false);
  useEffect(() => onServerWaking(setWaking), []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<"3d" | "2d">("3d");
  const [near, setNear] = useState<Venue | null>(null);
  const [panel, setPanel] = useState<PanelId>(null);
  const [players, setPlayers] = useState<{ id: string; name: string }[]>([]);
  const [chat, setChat] = useState<ChatLine[]>([]);
  const [bubbles, setBubbles] = useState<Record<string, { text: string; at: number }>>({});
  const [unread, setUnread] = useState(0);
  const [following, setFollowing] = useState(true);
  const [area, setArea] = useState("New Creek Layout");
  const [debug, setDebug] = useState<string | null>(null);
  const [space, setSpace] = useState<SpaceInfo>({ id: "city", title: "Port Harcourt" });
  const [spot, setSpot] = useState<{ spot: InteriorSpot | null; atExit: boolean }>({ spot: null, atExit: false });
  const [journey, setJourney] = useState<JourneyState | null>(null);
  const [placement, setPlacementState] = useState<PlacementState | null>(null);
  const [placingItem, setPlacingItem] = useState<string | null>(null);
  const [furniture, setFurniture] = useState<PlacedFurniture[]>([]);
  const [transportDest, setTransportDest] = useState<string | undefined>();
  const [topupReturn, setTopupReturn] = useState<string | null>(null);
  const [onboardDismissed, setOnboardDismissed] = useState(false);
  const [mapPick, setMapPick] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const uiPrefs = useUiPrefs();
  const [doorHere, setDoorHere] = useState<string | null>(null);
  const [visitTarget, setVisitTarget] = useState<{ userId: string; name: string; x: number; z: number } | null>(null);
  const [controlsHidden, setControlsHidden] = useState(false);
  const [mapLabels, setMapLabels] = useState(true);
  const [mapCat, setMapCat] = useState("all");
  const [adsBoard, setAdsBoard] = useState<number | undefined>();
  const [touch, setTouch] = useState(false);
  const [dms, setDms] = useState<IncomingDm[]>([]);
  const [dmUnread, setDmUnread] = useState(0);
  // Notification centre: the server's unread count, and a counter that makes an open inbox reload.
  const [noticeUnread, setNoticeUnread] = useState(0);
  const [noticeRefresh, setNoticeRefresh] = useState(0);
  const [dmWith, setDmWith] = useState<{ userId: string; name: string } | null>(null);
  const [chatTab, setChatTab] = useState<"nearby" | "direct">("nearby");
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const [touring, setTouring] = useState(false);
  const [recommended, setRecommended] = useState<"low" | "medium" | "high" | undefined>();
  const notifyRef = useRef<Record<string, boolean>>({});
  const panelRef = useRef<PanelId>(null);
  panelRef.current = panel;
  const pendingWalk = useRef<(() => void) | null>(null);

  // Boot realtime + the world renderer once.
  useEffect(() => {
    let cancelled = false;
    let net: RC | null = null;
    let dispose: (() => void) | null = null;
    // An earlier attempt that never finished (crash, out of memory, tab killed while loading) → lighter tier.
    const unfinished = beginWorldLoad();
    if (unfinished > 0) {
      setLighter(true);
      trackUi("client.error", { kind: "load_interrupted", ...previousDeviceDiag() });
    }
    (async () => {
      try {
        const params = new URLSearchParams(location.search);
        const forced2d = params.get("renderer") === "2d";
        const use2d = forced2d || !webglAvailable();
        if (use2d && !forced2d) console.warn("[phlife] WebGL is unavailable in this browser; using the 2D renderer.");
        setMode(use2d ? "2d" : "3d");
        const { RealtimeClient } = await import("@/game/net");
        if (cancelled || !hostRef.current) return;
        net = new RealtimeClient();
        netRef.current = net;
        // Coming back online after having been online is a reconnect: counted as a health signal, nothing else.
        let connectedBefore = false;
        let online = false;
        net.onStatus((st) => {
          if (st === "online" && !online) {
            if (connectedBefore) trackUi("client.reconnect");
            connectedBefore = true;
          }
          online = st === "online";
          setStatus(st);
        });
        net.on((m: ServerMessage) => {
          if (m.t === "chat") {
            setChat((c) => [...c.slice(-99), { id: m.id, name: m.name, text: m.text, at: m.at }]);
            setBubbles((b) => ({ ...b, [m.id]: { text: m.text, at: Date.now() } }));
            if (panelRef.current !== "chat") setUnread((u) => u + 1);
            if (m.id !== character.userId) audio.play("message"); // rate-limited in the manager
          } else if (m.t === "error" && m.code.startsWith("chat_")) {
            toast("error", m.message);
          } else if (m.t === "error") {
            toast("info", m.message);
          } else if (m.t === "system") {
            toast("info", m.text);
          } else if (m.t === "welcome") {
            setSpace(m.space);
            const others = m.players.length - 1;
            setChat((c) => [...c, { id: "system", name: "PHLife", text: `You're in ${m.space.title}. ${others === 0 ? "Nobody else is here right now." : others === 1 ? "One other person is here." : `${others} other people are here.`}`, at: Date.now() }]);
          } else if (m.t === "space") {
            audio.play("door"); // entering or leaving a place
            setSpace(m.space);
            setFurniture(m.space.furniture ?? []);
            setPanel(null);
          } else if (m.t === "furniture") {
            setFurniture(m.furniture);
          } else if (m.t === "dm") {
            setDms((d) => [...d.slice(-199), { id: m.id, from: m.from, fromName: m.fromName, text: m.text, at: m.at }]);
            const inDirect = panelRef.current === "phone" && phoneAppRef.current === "chat" && chatTabRef.current === "direct";
            if (!inDirect) {
              setDmUnread((u) => u + 1);
              if (notifyRef.current.messages !== false) toast("info", `${m.fromName}: ${m.text.length > 60 ? `${m.text.slice(0, 60)}…` : m.text}`);
            }
            audio.play("message");
          } else if (m.t === "notice") {
            setNoticeUnread(m.unread);
            setNoticeRefresh((x) => x + 1);
            // Your own actions (a shift, a Cityboy run, an arrival) and messages already show their own toast.
            const own = m.n.kind === "dm" || m.n.kind === "shift.paid" || m.n.kind === "cityboy.reward" || m.n.kind.endsWith(".arrived");
            if (!own && (m.n.category === "system" || notifyRef.current[m.n.category] !== false)) toast(m.n.category === "money" ? "success" : "info", m.n.body ? `${m.n.title}. ${m.n.body}` : m.n.title);
            if (m.n.category === "money") {
              audio.play("message");
              void api.character().then((r) => setCharacter(r.character)).catch(() => undefined);
            }
          } else if (m.t === "journey_end") {
            audio.play("arrive");
            toast("success", m.message);
            void api.character().then((r) => setCharacter(r.character)).catch(() => undefined);
          }
        });
        const bridge = {
          net,
          meId: character.userId,
          onNear: (v: Venue | null) => setNear(v),
          onPlayerTap: (id: string) => setPanel(`profile:${id}`),
          onPlayers: setPlayers,
          serverOffsetMs: () => offsetRef.current,
          onReady: () => setWorldReady(true),
          onFootstep: () => audio.play("footstep"),
          onHorn: () => audio.play("horn"),
          quality: ui.value.graphics,
          cameraMode: ui.value.camera,
          onSlow: (q: "low" | "medium" | "high") => toast("info", `The city is running slowly on this device. Graphics: ${q[0]!.toUpperCase()}${q.slice(1)} (Settings → Gameplay) would be smoother.`),
          onProgress: (f: number, label: string) => setProgress({ f, label }),
          onStage: (st: WorldStage, detail?: string) => {
            stageRef.current = st;
            setStage({ stage: st, detail });
          },
          lighter: unfinished > 0,
          onGraphicsLost: () => setLoadError("The graphics device was reset. Reload to continue playing."),
          onFollowChange: setFollowing,
          onArea: setArea,
          onSpace: (s: SpaceInfo) => {
            setSpace(s);
            if (s.id === "city" && pendingWalk.current) {
              const go = pendingWalk.current;
              pendingWalk.current = null;
              setTimeout(go, 50);
            }
          },
          onSpot: (s: InteriorSpot | null, atExit: boolean) => setSpot({ spot: s, atExit }),
          onJourney: (s: JourneyState | null) => setJourney(s),
          onPlacement: (p: PlacementState | null) => setPlacementState(p),
          onDoor: (k: string | null) => setDoorHere(k),
        };
        if (use2d) {
          const [PhaserLib, { WorldScene }] = await Promise.all([import("phaser"), import("@/game/legacy2d/WorldScene")]);
          if (cancelled || !hostRef.current) return;
          const scene = new WorldScene();
          worldRef.current = scene;
          const game = new PhaserLib.Game({
            type: PhaserLib.AUTO,
            parent: hostRef.current,
            backgroundColor: "#1f6f8b",
            pixelArt: true,
            scale: { mode: PhaserLib.Scale.RESIZE, width: "100%", height: "100%" },
            fps: { target: 30, limit: 30, min: 5 },
            render: { antialias: false, powerPreference: "low-power" },
            audio: { noAudio: true },
            banner: false,
          });
          game.scene.add("world", scene, true, { bridge });
          dispose = () => game.destroy(true);
        } else {
          const { WorldView } = await import("@/game/three/WorldView");
          if (cancelled || !hostRef.current) return;
          const view = new WorldView(hostRef.current, bridge);
          worldRef.current = view;
          // Diagnostics only (?debug=1): lets scripted checks read the camera.
          if (params.has("debug")) (window as unknown as { __phlifeWorld?: unknown }).__phlifeWorld = view;
          dispose = () => view.dispose();
          // Connect while the 3D assets load; the world queues messages until it is ready.
          const connecting = net.connect();
          await view.init();
          if (cancelled) return;
          setRecommended(view.recommended);
          const savedView = readView();
          if (savedView !== "above") view.setView(savedView);
          await connecting;
          return;
        }
        if (!cancelled) await net.connect();
      } catch (err) {
        if (cancelled) return;
        console.error(err);
        const st = stageRef.current;
        trackUi("client.error", { kind: "load_failed", ...(st && st !== "ready" ? { stage: st } : {}), ...deviceDiag() });
        setLoadError(
          st === "models"
            ? "The city's 3D models didn't download. Check your connection, then try again."
            : st === "building" || st === "graphics"
              ? "Your device couldn't set up the city's graphics. Try lighter graphics, or close other tabs and try again."
              : "The game world failed to load. Your browser may not support 3D graphics (WebGL).",
        );
      }
    })();
    return () => {
      cancelled = true;
      net?.close();
      dispose?.();
      worldRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- boot exactly once
  }, []);

  // Back from Flutterwave checkout (?topup=<orderId>): open the wallet to verify. The query is only a hint.
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    const t = p.get("topup");
    if (!t) return;
    p.delete("topup");
    history.replaceState(null, "", `${location.pathname}${p.toString() ? `?${p}` : ""}`);
    if (t === "invalid") toast("error", "That payment link wasn't recognised.");
    else {
      setTopupReturn(t);
      setPanel("wallet");
    }
  }, [toast]);

  // Arriving from a "meet me" link (?share=<token>, or remembered through login): offer the route there.
  const [arrival, setArrival] = useState<(SharePreview & { token: string }) | null>(null);
  useEffect(() => {
    const p = new URLSearchParams(location.search);
    let token = p.get("share");
    try {
      token ??= sessionStorage.getItem("phlife.share");
      sessionStorage.removeItem("phlife.share");
    } catch {
      /* ignore */
    }
    if (!token) return;
    if (p.has("share")) {
      p.delete("share");
      history.replaceState(null, "", `${location.pathname}${p.toString() ? `?${p}` : ""}`);
    }
    const t = token;
    api
      .resolveShare(t)
      .then((r) => setArrival({ ...r.share, token: t }))
      .catch(() => toast("error", "That meeting link has expired or was turned off."));
  }, [toast]);

  // Audio: the soundtrack belongs to the game screen. The manager is a singleton, so re-renders, panels and
  // scene changes never create or restart a second player.
  useEffect(() => {
    audio.enterGame();
    return () => audio.leaveGame();
  }, []);

  // Interface settings: the account's copy wins over this device's; the theme follows in-game time on Auto;
  // graphics and camera choices apply to the running renderer immediately.
  useEffect(() => {
    void ui.syncFromAccount();
    ui.startThemeClock();
    void api
      .settings()
      .then((r) => (notifyRef.current = r.settings.notify as Record<string, boolean>))
      .catch(() => undefined);
    // Unread state survives a reload: the inbox count and unread direct messages come from the server.
    void api
      .notifications()
      .then((r) => setNoticeUnread(r.unread))
      .catch(() => undefined);
    void api
      .dmInbox()
      .then((r) => setDmUnread(r.threads.reduce((s, t) => s + t.unread, 0)))
      .catch(() => undefined);
    let last = ui.value;
    const off = ui.subscribe(() => {
      const v = ui.value;
      if (v.graphics && v.graphics !== last.graphics) worldRef.current?.setQuality?.(v.graphics);
      if (v.camera !== last.camera) worldRef.current?.setCameraMode?.(v.camera);
      last = v;
    });
    return () => {
      off();
      ui.stopThemeClock();
    };
  }, []);
  useEffect(() => ui.setServerOffset(serverOffsetMs), [serverOffsetMs]);
  // One preference (Settings → Night mode) drives the interface theme and how this player's city is lit:
  // On is a night city, Off a daylight city, Auto follows the game clock (as the interface does).
  useEffect(() => {
    if (ready) worldRef.current?.setNightMode?.(uiPrefs.theme);
  }, [ready, uiPrefs.theme]);
  // The map view also follows the resolved interface theme.
  useEffect(() => {
    if (!ready) return;
    const sync = () => worldRef.current?.setInterfaceTheme?.(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => mo.disconnect();
  }, [ready]);
  // Notification preferences changed in Settings: re-read them when Settings closes.
  useEffect(() => {
    if (panel === null)
      void api
        .settings()
        .then((r) => (notifyRef.current = r.settings.notify as Record<string, boolean>))
        .catch(() => undefined);
  }, [panel]);

  // Panel transitions make one short, quiet sound each (keyboard or mouse alike).
  const prevPanel = useRef<PanelId>(null);
  useEffect(() => {
    const prev = prevPanel.current;
    prevPanel.current = panel;
    if (prev === panel) return;
    if (panel === "phone") {
      audio.play("phoneOpen");
      audio.preload(["appOpen", "select", "phoneClose"]);
    } else if (prev === "phone" && panel === null) audio.play("phoneClose");
    else if (panel === "map") audio.play("mapOpen");
    else if (panel === null) audio.play("close");
    else audio.play("open");
  }, [panel]);

  // Ambience: a vehicle while travelling, otherwise the room you're in (where a loop exists).
  useEffect(() => {
    const j = journey?.journey;
    let amb: AmbienceName | null = null;
    if (j) amb = j.kind === "flight" || j.kind === "jet" || j.kind === "chopper" ? "cabin" : j.mode === "keke" || j.mode === "okada" ? "keke" : "car";
    else if (space.interior === "terminal" || space.interior === "arrivals") amb = "terminal";
    else if (space.interior === "club" || space.interior === "lounge_blackbox" || space.interior === "arena") amb = "club";
    else if (space.interior === "gym") amb = "gym";
    audio.setAmbience(amb);
  }, [journey?.journey, space.interior]);
  useEffect(() => () => audio.setAmbience(null), []);

  // Enter once the world is drawn and the server has welcomed us (the 2D fallback has no connection gate).
  useEffect(() => {
    if (entered || !worldReady || (status !== "online" && mode !== "2d")) return;
    setEntered(true);
    endWorldLoad();
    // A finished load, with the tier it ran at (seconds since the page started): pairs with load_interrupted.
    if (mode === "3d") trackUi("client.loaded", { ...deviceDiag(), secs: Math.round(performance.now() / 100) / 10 });
  }, [entered, worldReady, status, mode]);
  // Leaving on purpose while it's still loading isn't an interrupted load.
  useEffect(() => {
    const leave = () => endWorldLoad();
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  // If entering the city takes unusually long, offer a way out instead of spinning forever; after 3 minutes
  // stop waiting and say what failed (the work may still finish: if it does, the player goes straight in).
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (ready) {
      setSlow(false);
      setTimedOut(false);
      return;
    }
    const t = setTimeout(() => setSlow(true), 45_000);
    const t2 = setTimeout(() => {
      setTimedOut(true);
      const st = stageRef.current;
      trackUi("client.error", { kind: "load_timeout", stage: st === "ready" || !st ? "connecting" : st, ...deviceDiag() });
    }, 180_000);
    return () => {
      clearTimeout(t);
      clearTimeout(t2);
    };
  }, [ready]);
  const retryLoad = () => location.reload();
  const retryLighter = () => {
    const cur = ui.value.graphics ?? recommended ?? "high";
    ui.set({ graphics: cur === "high" ? "medium" : "low" });
    // Give the settings sync a moment to leave, then reload.
    setTimeout(() => location.reload(), 300);
  };
  const leaveLoad = () => {
    endWorldLoad();
    location.href = "/";
  };
  const freshStart = character.stats.venuesEntered === 0 && character.stats.activities === 0;

  // Optional diagnostics: add ?debug=1 to the URL.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("debug")) return;
    const id = setInterval(() => setDebug(worldRef.current?.debugInfo() ?? "world not ready"), 250);
    return () => clearInterval(id);
  }, []);

  // The camera toolbar sits below the HUD's right-hand column (status, notifications, wallet, alerts), whose
  // height changes with what it shows; measure it so the toolbar never rolls out over the wallet.
  useEffect(() => {
    const root = document.documentElement;
    let col: Element | null = null;
    const measure = () => {
      col = document.querySelector(".hud-right");
      root.style.setProperty("--hud-right-bottom", `${Math.round(col ? col.getBoundingClientRect().bottom : 64)}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    const attach = () => {
      ro.disconnect();
      const el = document.querySelector(".hud-right");
      if (el) ro.observe(el);
      measure();
    };
    attach();
    window.addEventListener("resize", measure);
    const t = window.setInterval(attach, 2000); // the HUD remounts (map open/close)
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.clearInterval(t);
      root.style.removeProperty("--hud-right-bottom");
    };
  }, []);

  // Movement and camera input pause while a panel is open (furnish placement keeps the camera).
  useEffect(() => {
    worldRef.current?.setControlsEnabled(panel === null && !journey);
  }, [panel, ready, journey]);

  // Chat bubbles fade after a few seconds.
  useEffect(() => {
    const keys = Object.keys(bubbles);
    if (!keys.length) return;
    const id = setTimeout(() => {
      const now = Date.now();
      setBubbles((b) => Object.fromEntries(Object.entries(b).filter(([, v]) => now - v.at < BUBBLE_MS)));
    }, 1000);
    return () => clearTimeout(id);
  }, [bubbles]);

  const indoors = space.id !== "city";
  const venueHere = space.id.startsWith("venue:") ? (space.id.slice(6) as VenueKind) : null;
  const atHome = space.id === `home:${character.userId}`;

  const enter = useCallback(
    (v: Venue) => {
      if (mode === "3d" && (v.interior || v.id === "home")) netRef.current?.send({ t: "enter", target: v.id });
      else setPanel(servicePanel(v.id));
    },
    [mode],
  );
  const leave = useCallback(() => netRef.current?.send({ t: "exit" }), []);
  const enterDoor = useCallback((key: string) => netRef.current?.send({ t: "enter", target: key === "home" ? "home" : key }), []);

  /** Run a spot's action (activity, home action or a panel). */
  const runSpot = useCallback(
    (s: InteriorSpot) => {
      const a = activityById(s.action);
      if (a) return setPanel(`act1:${a.id}`);
      if (s.action.startsWith("use:")) {
        const id = Number(s.action.slice(4));
        void api
          .useFurniture(id)
          .then((r) => {
            setCharacter(r.character);
            if (r.message) toast("success", r.message);
          })
          .catch((e) => toast("error", e instanceof Error ? e.message : "Couldn't use that."));
        return;
      }
      if (s.action === "rest") return void act("rest");
      const p = s.action.replace(/^panel:/, "");
      const map: Record<string, PanelId> = {
        venue: venueHere ? `venue:${venueHere}` : null,
        flights: "flights",
        board: "flights:trips",
        jets: "flights:jets",
        wardrobe: "venue:home",
        "wardrobe-shop": "venue:home",
        "furniture-shop": "shop",
        "creator-shop": "shop:creator",
        furnish: "furnish",
        stream: "stream",
        food: "venue:buka",
        bar: "act:club",
      };
      setPanel(map[p] ?? null);
    },
    [act, venueHere, setCharacter, toast],
  );

  // "E" enters/uses what you're next to. Reads live values from refs.
  const live = useRef({ near, spot, enter, runSpot, leave, doorHere, enterDoor });
  live.current = { near, spot, enter, runSpot, leave, doorHere, enterDoor };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT")) return;
      if ((e.key === "e" || e.key === "E") && !panelRef.current) {
        const L = live.current;
        const target = L.spot.spot;
        if (target) {
          e.preventDefault();
          L.runSpot(target);
        } else if (L.spot.atExit) {
          e.preventDefault();
          L.leave();
        } else if (L.near) {
          e.preventDefault();
          L.enter(L.near);
        } else if (L.doorHere) {
          e.preventDefault();
          L.enterDoor(L.doorHere);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  // Touch screens get the joystick; while it's shown, a drag turns the camera instead of panning.
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    const upd = () => setTouch(mq.matches);
    upd();
    mq.addEventListener("change", upd);
    return () => mq.removeEventListener("change", upd);
  }, []);
  const showStick = touch && ready && mode === "3d" && !panel && !journey && !placement && !controlsHidden;
  useEffect(() => {
    worldRef.current?.setTouchRotate?.(showStick);
    if (!showStick) worldRef.current?.setStick?.(null);
  }, [showStick]);

  // Doors the UI watches outside venues: your own home (when it's a property) and a neighbour you chose to visit.
  const myProp = character.residence ? propertyById(character.residence) : undefined;
  useEffect(() => {
    const doors: { key: string; x: number; z: number }[] = [];
    if (myProp) doors.push({ key: "home", x: myProp.door.x, z: myProp.door.z });
    if (visitTarget) doors.push({ key: `visit:${visitTarget.userId}`, x: visitTarget.x, z: visitTarget.z });
    worldRef.current?.setDoors?.(doors);
  }, [ready, myProp, visitTarget]);

  // Approved player billboard campaigns (My Ads): refreshed every minute while you play.
  useEffect(() => {
    if (!ready || mode !== "3d") return;
    const load = () =>
      api
        .liveAds()
        .then((r) => worldRef.current?.setPlayerAds?.(r.ads))
        .catch(() => undefined);
    void load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [ready, mode]);

  const takePhoto = () => {
    const url = worldRef.current?.photo?.();
    if (!url) return toast("error", "Couldn't take a photo on this device.");
    const a = document.createElement("a");
    a.href = url;
    a.download = `phlife-${space.title.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.png`;
    a.click();
    audio.play("select");
    toast("success", "Photo saved to your downloads.");
  };

  const openPanel = useCallback((p: PanelId) => {
    setPanel((cur) => (cur === p ? null : p));
    if (p === "chat") setUnread(0);
  }, []);
  const close = useCallback(() => setPanel(null), []);

  const claimable = useMemo(
    () => MISSIONS.filter((m) => (!m.path || m.path === character.lifePath) && m.done(character.stats) && !character.missionsClaimed.includes(m.id)).length,
    [character.stats, character.missionsClaimed, character.lifePath],
  );
  // A goal just became claimable: a short two-note cue (not on load).
  const prevClaimable = useRef<number | null>(null);
  useEffect(() => {
    if (prevClaimable.current !== null && claimable > prevClaimable.current) audio.play("step");
    prevClaimable.current = claimable;
  }, [claimable]);

  /** Walk somewhere in the city (leaving the building first if needed). */
  const walkTo = useCallback(
    (go: () => void) => {
      setPanel(null);
      if (indoors) {
        pendingWalk.current = go;
        leave();
      } else setTimeout(go, 0); // let the controls re-enable first
    },
    [indoors, leave],
  );
  const walkToVenue = (id: VenueKind) => walkTo(() => worldRef.current?.walkToVenue(id));
  const walkToPlace = (p: Place) => walkTo(() => (p.venue ? worldRef.current?.walkToVenue(p.venue.id) : worldRef.current?.walkToMetres?.(p.door.x, p.door.z)));
  const rideTo = (dest: string) => {
    setTransportDest(dest);
    setPanel("transport");
  };

  // ---- Phone: apps open inside the handset; Map hands over to the full 3D overview.
  const [phoneApp, setPhoneApp] = useState<string | null>(null);
  const phoneAppRef = useRef<string | null>(null);
  phoneAppRef.current = phoneApp;
  const chatTabRef = useRef(chatTab);
  chatTabRef.current = chatTab;
  const [view, setViewState] = useState<View>("above");
  useEffect(() => setViewState(readView()), []);
  const chooseView = (v: View) => {
    setViewState(v);
    saveView(v);
    worldRef.current?.setView?.(v);
    audio.play("select");
  };
  const clearDmUnread = useCallback(() => setDmUnread(0), []);
  /** Open a private conversation (from a profile, a chat name or People). */
  const openDirect = (p: { userId: string; name: string }) => {
    setDmWith(p);
    setChatTab("direct");
    setPhoneApp("chat");
    setPanel("phone");
  };
  /** Where a notification leads: the conversation, the bank, People, Jobs or the game it came from. */
  const openNoticeLink = (link: { app: string; detail?: string }, name?: string) => {
    if (link.app === "chat" && link.detail) return openDirect({ userId: link.detail, name: name ?? "" });
    setPhoneApp(link.app);
    setPanel("phone");
  };
  const openSettings = (section: SettingsSection | null) => {
    setSettingsSection(section);
    setPhoneApp("settings");
    setPanel("phone");
  };
  const startTour = () => {
    setPhoneApp(null);
    setPanel(null);
    setTimeout(() => setTouring(true), 60);
  };
  const helpAction = (a: HelpAction) => {
    if (a.kind === "tour") return startTour();
    if (a.kind === "app") return a.id === "map" ? (setPhoneApp(null), setPanel("map")) : (setPhoneApp(a.id), setPanel("phone"));
    if (a.kind === "panel") return (setPhoneApp(null), setPanel(a.id));
    if (a.kind === "settings") return openSettings(a.section);
  };
  const closePhone = useCallback(() => {
    setPhoneApp(null);
    setPanel(null);
  }, []);
  const openApp = (id: string) => {
    trackUi("app.launch", { app: id });
    if (id !== "map") audio.play("appOpen");
    if (id === "map") {
      setPhoneApp(null);
      setPanel("map");
      return;
    }
    if (id === "transport") setTransportDest(undefined);
    if (id === "chat") {
      if (chatTab === "direct") setDmUnread(0);
      else setUnread(0);
    }
    if (id === "settings") setSettingsSection(null);
    setPhoneApp(id);
  };
  /** Leave the phone and do something in the world. */
  const fromPhone = (go: () => void) => {
    setPhoneApp(null);
    setPanel(null);
    setTimeout(go, 0);
  };
  const renderApp = (id: string) => {
    const c = closePhone;
    switch (id) {
      case "notifications":
        return <NotificationsApp onClose={c} onUnread={setNoticeUnread} refresh={noticeRefresh} onOpen={openNoticeLink} />;
      case "wallet":
        return <WalletPanel returnedOrder={topupReturn} onClose={c} />;
      case "bank":
        return <BankPanel onClose={c} />;
      case "topup":
        return <WalletPanel returnedOrder={topupReturn} topUpOnly onClose={c} />;
      case "transport":
        return <TransportPanel initialDest={transportDest} indoors={indoors} onWalk={(d) => fromPhone(() => worldRef.current?.walkToVenue(d as VenueKind))} onLeave={() => fromPhone(leave)} onClose={c} />;
      case "flights":
        return <FlightsPanel onClose={c} />;
      case "jobs":
        return <JobsHub onWalk={(v) => fromPhone(() => walkToVenue(v))} onRide={(v) => fromPhone(() => rideTo(v))} onClose={c} />;
      case "cv":
        return <CvPanel onClose={c} />;
      case "creator":
        return atHome ? <StreamPanel furniture={furniture} onClose={c} /> : <ShopPanel creatorOnly atHome={false} furniture={furniture} thumbnail={thumb} onClose={c} />;
      case "events":
        return <EventsApp onWalk={(v) => fromPhone(() => walkToVenue(v))} onRide={(v) => fromPhone(() => rideTo(v))} onClose={c} />;
      case "housing":
        return <HousingPanel onWalkTo={(x, z) => fromPhone(() => walkTo(() => worldRef.current?.walkToMetres?.(x, z)))} onView={(pid) => fromPhone(() => netRef.current?.send({ t: "enter", target: `view:${pid}` }))} onClose={c} />;
      case "market":
        return <MarketApp onWalk={(v) => fromPhone(() => walkToVenue(v))} onRide={(v) => fromPhone(() => rideTo(v))} onClose={c} />;
      case "education":
        return <EducationApp onWalk={(v) => fromPhone(() => walkToVenue(v))} onRide={(v) => fromPhone(() => rideTo(v))} onClose={c} />;
      case "wardrobe":
        return <VenuePanel venue={VENUES.find((v) => v.id === "home")!} onClose={c} />;
      case "chat": {
        const tabs = (
          <Segmented
            label="Messages"
            value={chatTab}
            onChange={(t) => {
              setChatTab(t);
              if (t === "direct") setDmUnread(0);
              else setUnread(0);
            }}
            options={[
              { id: "nearby", label: `Nearby${unread ? ` · ${unread > 9 ? "9+" : unread}` : ""}` },
              { id: "direct", label: `Direct${dmUnread ? ` · ${dmUnread > 9 ? "9+" : dmUnread}` : ""}` },
            ]}
          />
        );
        return chatTab === "direct" ? (
          <DirectPanel onClose={c} header={tabs} openWith={dmWith} incoming={dms} onSeen={phoneApp === "chat" ? clearDmUnread : undefined} />
        ) : (
          <ChatPanel header={tabs} onClose={c} lines={chat} players={players} status={status} meId={character.userId} room={space.title} onSend={(text) => netRef.current?.chat(text)} onProfile={(pid) => fromPhone(() => setPanel(`profile:${pid}`))} onDirect={openDirect} />
        );
      }
      case "people":
        return <PeopleApp onClose={c} onMessage={openDirect} onProfile={(pid) => fromPhone(() => setPanel(`profile:${pid}`))} />;
      case "help":
        return <HelpApp onClose={c} onAction={helpAction} />;
      case "ads":
        return <AdsApp key={adsBoard ?? "ads"} initialBoard={adsBoard} onClose={c} />;
      case "gist":
        return <GistApp onClose={c} serverOffsetMs={serverOffsetMs} />;
      case "missions":
        return <MissionsPanel onClose={c} />;
      case "profile":
        return <MePanel onClose={c} onOpenGoals={() => setPhoneApp("missions")} onOpenSettings={() => setPhoneApp("settings")} onOpenPeople={() => setPhoneApp("people")} onMirror={() => setPhoneApp("mirror")} />;
      case "settings":
        return <SettingsApp section={settingsSection} recommended={recommended} onLifePath={() => fromPhone(() => setPanel("lifepath"))} onHelp={() => setPhoneApp("help")} onTour={startTour} onClose={c} />;
      case "cityboy":
        return <CityboyApp onClose={c} />;
      case "mirror":
        return <MirrorPanel flat={mode !== "3d" || !!worldRef.current?.softwareGL} onClose={c} />;
      default:
        return null;
    }
  };

  /** Ref callback factory: lets the renderer position this element over a world point. */
  const anchor = useCallback((key: string, maxDist?: number) => (el: HTMLElement | null) => worldRef.current?.bindAnchor?.(key, el, { maxDist }), []);

  const panelVenue = (id: string) => VENUES.find((v) => v.id === id) ?? null;
  const venueId = panel?.startsWith("venue:") ? (panel.slice(6) as VenueKind) : null;
  const venue = venueId ? panelVenue(venueId) : null;
  const actVenue = panel?.startsWith("act:") ? panelVenue(panel.slice(4)) : null;
  const act1 = panel?.startsWith("act1:") ? activityById(panel.slice(5)) : undefined;
  const placeLabel = indoors ? space.title : near ? near.short : area;
  const show3dOverlay = ready && mode === "3d";
  const interiorDef = space.interior ? INTERIORS[space.interior] : undefined;
  const showOnboard = ready && !character.onboarded && !onboardDismissed && !panel && !journey;

  const startPlacing = (itemId: string) => {
    const item = furnitureById(itemId);
    if (!item) return;
    setPanel(null);
    setPlacingItem(itemId);
    setTimeout(() => worldRef.current?.setPlacement?.(item.model), 0);
  };
  const thumb = useCallback((model: string) => worldRef.current?.thumbnail?.(model) ?? Promise.resolve(""), []);

  const placeFurniture = async () => {
    if (!placement || !placingItem) return;
    try {
      const res = await api.placeFurniture(placingItem, placement.x, placement.z, placement.rot);
      setCharacter(res.character);
      setFurniture(res.furniture);
      audio.play("place");
      toast("success", res.message ?? "Placed.");
      setPlacingItem(null);
      worldRef.current?.setPlacement?.(null);
    } catch (e) {
      toast("error", e instanceof Error ? e.message : "Couldn't place that there.");
    }
  };

  // On the map, a drag that starts on a place pin pans the map (a tap still opens the place). With pins
  // everywhere on a small screen, most drags start on one; the pin used to swallow them.
  const pinDrag = useRef<{ id: number; x: number; y: number; type: string; primary: boolean; target: Element } | null>(null);
  const pinPointerDown = (e: React.PointerEvent) => {
    const t = e.target as Element;
    pinDrag.current = panel === "map" && t.closest(".anchor") ? { id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, primary: e.isPrimary, target: t } : null;
  };
  const pinPointerMove = (e: React.PointerEvent) => {
    const d = pinDrag.current;
    if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
    pinDrag.current = null;
    const canvas = hostRef.current?.querySelector("canvas");
    if (!canvas) return;
    try {
      d.target.releasePointerCapture?.(d.id);
    } catch {
      // not captured
    }
    const init = { pointerId: d.id, pointerType: d.type, isPrimary: d.primary, button: 0, buttons: 1, bubbles: true, cancelable: true };
    canvas.dispatchEvent(new PointerEvent("pointerdown", { ...init, clientX: d.x, clientY: d.y }));
    canvas.dispatchEvent(new PointerEvent("pointermove", { ...init, clientX: e.clientX, clientY: e.clientY }));
  };
  const pinPointerEnd = (e: React.PointerEvent) => {
    if (pinDrag.current?.id === e.pointerId) pinDrag.current = null;
  };

  return (
    <main className="game-root">
      <h1 className="sr-only">PHLife — Port Harcourt</h1>
      <div ref={hostRef} className="game-canvas" aria-label="Game world. Use arrow keys or WASD to walk, tap the map to walk there, drag to look around." role="application" />

      {show3dOverlay && (
        <div className="world-overlay" aria-hidden={panel !== null} onPointerDownCapture={pinPointerDown} onPointerMoveCapture={pinPointerMove} onPointerUpCapture={pinPointerEnd} onPointerCancelCapture={pinPointerEnd}>
          {(!indoors || panel === "map") &&
            VENUES.filter((v) => panel !== "map" || (mapLabels && (mapCat === "all" || v.category === mapCat))).map((v) => (
              <div key={`${v.id}:${panel === "map"}`} className={`anchor vmarker${near?.id === v.id ? " active" : ""}${venueAccess(v).kind === "construction" ? " construction" : ""}${panel === "map" && mapPick?.startsWith(`${v.id}#`) ? " picked" : ""}`} ref={anchor(`venue:${v.id}`, panel === "map" ? undefined : 170)}>
                <button
                  onClick={(e) => {
                    if (panel !== "map") return near?.id === v.id ? enter(v) : walkToVenue(v.id);
                    // A grouped pin (it shows a count) zooms in to separate its places; a single pin opens its card.
                    if ((e.currentTarget.parentElement as HTMLElement | null)?.dataset.cluster) return worldRef.current?.zoomToCluster?.(`venue:${v.id}`);
                    setMapPick(`${v.id}#${Date.now()}`);
                  }}
                  aria-label={panel === "map" ? `Show ${v.name}` : near?.id === v.id ? `Enter ${v.name}` : `Walk to ${v.name}`}
                >
                  <span className="ic" style={{ background: v.color }}>
                    <VenueIcon id={v.id} size={15} />
                  </span>
                  <span className="lbl">{v.short}</span>
                </button>
              </div>
            ))}
          {/* Your location: a landmark-style pin (same body, icon disc and pointed tail) with your head in the disc;
              its tip sits on the point just above your character's head. On the map and in the overhead view. */}
          {(panel === "map" || (panel === null && view === "above" && !indoors)) && (
            <div className="anchor vmarker me-pin" ref={anchor("me:pin")}>
              <button type="button" onClick={() => (panel === "map" ? worldRef.current?.centreMapOnMe?.() : worldRef.current?.recenter?.())} aria-label={panel === "map" ? "You are here. Centre the map on you." : "You are here. Centre the view on you."} data-testid="me-pin">
                <span className="ic me-head" style={{ background: character.appearance.skin }} aria-hidden="true">
                  <span className="me-hair" style={{ background: character.appearance.hairColor ?? "#111" }} />
                  <span className="me-face" />
                </span>
                <span className="lbl">You</span>
              </button>
            </div>
          )}
          {panel === "map" &&
            mapLabels &&
            mapCat === "billboards" &&
            WORLD.billboards.map((_b, i) => (
              <div key={`board:${i}`} className="anchor vmarker" ref={anchor(`board:${i}`)}>
                <button onClick={() => setMapPick(`board:${i}#${Date.now()}`)} aria-label={`Billboard ${i + 1}`}>
                  <span className="ic" style={{ background: "#c026d3" }}>
                    <Megaphone size={14} />
                  </span>
                </button>
              </div>
            ))}
          {indoors &&
            panel !== "map" &&
            interiorDef?.spots.map((s) => (
              <div key={`${space.id}:${s.id}`} className={`anchor spotlabel${spot.spot?.id === s.id ? " active" : ""}`} ref={anchor(`spot:${s.id}`)}>
                <button onClick={() => (spot.spot?.id === s.id ? runSpot(s) : worldRef.current?.walkToSpot?.(s.id))} aria-label={spot.spot?.id === s.id ? `Use: ${s.label}` : `Walk to ${s.label}`}>
                  {s.label}
                </button>
              </div>
            ))}
          {indoors && panel !== "map" && (
            <div key={`${space.id}:exit`} className="anchor spotlabel exit" ref={anchor("spot:exit")}>
              <button onClick={() => (spot.atExit ? leave() : worldRef.current?.walkToSpot?.("exit"))} aria-label="Exit">
                Exit
              </button>
            </div>
          )}
          {players.map((p) => (
            <div key={p.id} className="anchor" ref={anchor(`player:${p.id}`)}>
              <button className="nametag" onClick={() => setPanel(`profile:${p.id}`)} aria-label={`${p.name}: view profile`}>
                {p.name}
              </button>
            </div>
          ))}
          {/* Rendered after other players so your own tag stays on top. */}
          <div className="anchor" ref={anchor("player:me")}>
            <span className="nametag me">{character.name}</span>
          </div>
          {Object.entries(bubbles).map(([id, b]) => (
            <div key={`${id}:${b.at}`} className="anchor" ref={anchor(`bubble:${id === character.userId ? "me" : id}`)}>
              <div className="bubble">{b.text}</div>
            </div>
          ))}
        </div>
      )}

      {!ready && (
        <WorldLoading
          title={freshStart ? "Getting your home ready" : "Opening Port Harcourt"}
          stage={stage.stage}
          detail={stage.detail}
          progress={progress.f}
          net={status}
          slow={slow}
          failed={loadError ?? (timedOut ? (stage.stage === "ready" ? "The game server didn't answer in time." : "Opening the city took too long and was stopped.") : null)}
          lighter={lighter}
          waking={waking}
          onRetry={retryLoad}
          onLighter={retryLighter}
          onBack={leaveLoad}
        />
      )}
      {ready && loadError && (
        <div className="loading-screen" role="alert">
          <div className="loading-card">
            <h2>Couldn&apos;t continue</h2>
            <p className="loading-error">{loadError}</p>
            <div className="loading-slow">
              <div>
                <button className="btn small" onClick={() => location.reload()}>
                  Reload
                </button>
                <button className="btn small secondary" onClick={retryLighter}>
                  Reload with lighter graphics
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {debug && (
        <pre data-testid="debug" style={{ position: "absolute", top: 76, left: 10, zIndex: 25, pointerEvents: "none", background: "#000b", color: "#4ade80", fontSize: 11, padding: 6, margin: 0, borderRadius: 8, maxWidth: "70vw", whiteSpace: "pre-wrap" }}>
          {debug}
        </pre>
      )}

      {panel !== "map" && <Hud status={status} online={players.length + (status === "online" ? 1 : 0)} place={placeLabel} onOpenMe={() => openPanel("me")} onOpenWallet={() => openPanel("wallet")} notices={noticeUnread} onOpenNotices={() => openNoticeLink({ app: "notifications" })} />}
      <Toasts />

      {mode === "3d" && ready && !panel && !journey && !controlsHidden && (
        <div className="map-controls glass" role="toolbar" aria-label="Camera" data-tour="camera">
          <div className="view-pick" role="radiogroup" aria-label="Camera view">
            {(
              [
                ["above", Building2, "Above: see the area from overhead"],
                ["follow", PersonStanding, "Follow: just behind you"],
                ["eyes", Eye, "Eyes: first person"],
              ] as const
            ).map(([v, Icon, label]) => (
              <button key={v} className="icon-btn" role="radio" aria-checked={view === v} onClick={() => chooseView(v)} aria-label={label} title={label} data-view={v}>
                <Icon size={18} />
              </button>
            ))}
          </div>
          <hr />
          {view !== "eyes" && (
            <>
              <button className="icon-btn" onClick={() => worldRef.current?.zoomBy?.(0.75)} aria-label="Zoom in" title="Zoom in">
                <ZoomIn size={18} />
              </button>
              <button className="icon-btn" onClick={() => worldRef.current?.zoomBy?.(1.33)} aria-label="Zoom out" title="Zoom out">
                <ZoomOut size={18} />
              </button>
            </>
          )}
          <button className="icon-btn rotate" onClick={() => worldRef.current?.rotateBy?.(indoors ? 90 : 45)} aria-label={indoors ? "Turn the room view 90°" : "Rotate view"} title={indoors ? "Turn the room 90°" : "Rotate view (or right-drag)"}>
            <RotateCcw size={18} />
          </button>
          <button className={`icon-btn${following ? "" : " attention"}`} onClick={() => worldRef.current?.recenter?.()} aria-label="Centre on me" title="Centre on me">
            <LocateFixed size={18} />
          </button>
          <hr />
          <button className="icon-btn" onClick={takePhoto} aria-label="Take a photo of this view" title="Take a photo">
            <Camera size={18} />
          </button>
          <button className="icon-btn" onClick={() => setControlsHidden(true)} aria-label="Hide controls" title="Hide controls">
            <EyeOff size={18} />
          </button>
        </div>
      )}
      {controlsHidden && ready && !panel && (
        <button className="show-controls glass" onClick={() => setControlsHidden(false)} aria-label="Show controls">
          <Eye size={16} aria-hidden="true" /> <span className="show-controls-label">Show controls</span>
        </button>
      )}
      {showStick && <Joystick onChange={(v) => worldRef.current?.setStick?.(v)} />}
      {/* Your home's label at its door (only you see your own home marked). */}
      {show3dOverlay && !indoors && panel !== "map" && myProp && (
        <div key={`homelabel:${myProp.id}`} className="anchor homelabel" ref={anchor("door:home", 70)}>
          <span>
            <House size={12} aria-hidden="true" /> {myProp.name}
          </span>
        </div>
      )}

      {/* Indoors: a clear way out. */}
      {indoors && !panel && !journey && !placement && !controlsHidden && (
        <button className="leave-btn glass" onClick={leave} aria-label={`Go outside: leave ${space.title}`}>
          <DoorOpen size={16} aria-hidden="true" /> Go outside <span className="leave-where">· {space.title}</span>
        </button>
      )}
      {/* Every bottom card lives in one stack: they line up instead of drawing over each other, and on touch
          screens the stack sits above the joystick rather than covering it. */}
      <div className={`context-stack${showStick ? " above-stick" : ""}`}>
        {indoors && mode === "2d" && (
          <div className="context-card" role="region" aria-label="Indoor scene">
            <span className="txt">
              <b>{space.title}</b>
              <small>Indoor scenes need the 3D renderer. Use the phone apps, or leave.</small>
            </span>
            <button className="btn small" onClick={leave}>
              Leave
            </button>
          </div>
        )}

        {!indoors && near && !panel && !journey && (
          <div className="context-card" role="region" aria-label="Nearby place">
            <span className="tile" style={{ background: near.color }} aria-hidden="true">
              <VenueIcon id={near.id} size={20} />
            </span>
            <span className="txt">
              <b>{near.name}</b>
              <small>
                {near.district}
                {near.realness === "fictional" ? " · fictional" : near.realness === "inspired" ? " · inspired by a real place" : ""}
                {venueAccess(near).kind !== "inside" ? ` · ${venueAccess(near).label}` : ""}
              </small>
            </span>
            {mode === "3d" && (near.interior || near.id === "home") ? (
              <>
                <button className="btn small" onClick={() => enter(near)}>
                  Go inside <kbd aria-hidden="true">E</kbd>
                </button>
                <button className="btn small secondary" onClick={() => setPanel(servicePanel(near.id))}>
                  Services
                </button>
              </>
            ) : (
              <button className="btn small" onClick={() => setPanel(servicePanel(near.id))}>
                Open <kbd aria-hidden="true">E</kbd>
              </button>
            )}
          </div>
        )}


        {!indoors && doorHere && !near && !panel && !journey && (
          <div className="context-card" role="region" aria-label="Front door">
            <span className="tile" style={{ background: "#a16207" }} aria-hidden="true">
              <House size={20} />
            </span>
            <span className="txt">
              <b>{doorHere === "home" ? (myProp?.name ?? "Your home") : `${visitTarget?.name ?? "A neighbour"}'s home`}</b>
              <small>{doorHere === "home" ? "Your front door" : "Visits need the owner to be home and to allow you in."}</small>
            </span>
            <button className="btn small" onClick={() => enterDoor(doorHere)}>
              {doorHere === "home" ? "Go inside" : "Visit"} <kbd aria-hidden="true">E</kbd>
            </button>
          </div>
        )}
        {indoors && (spot.spot || spot.atExit) && !panel && !journey && !placement && (
          <div className="context-card" role="region" aria-label="Here">
            <span className="txt">
              <b>{spot.spot ? spot.spot.label : "Exit"}</b>
              <small>{space.title}</small>
            </span>
            {spot.spot ? (
              <button className="btn small" onClick={() => runSpot(spot.spot!)}>
                {spot.spot.action === "rest" ? "Rest" : "Use"} <kbd aria-hidden="true">E</kbd>
              </button>
            ) : (
              <button className="btn small" onClick={leave}>
                Leave <kbd aria-hidden="true">E</kbd>
              </button>
            )}
          </div>
        )}

        {showOnboard && (
          <div className="context-card onboard" role="region" aria-label="Choose a life path">
            <span className="txt">
              <b>What do you want to build in PH?</b>
              <small>Five quick questions set your first goals.</small>
            </span>
            <button className="btn small" onClick={() => setPanel("lifepath")}>
              Start
            </button>
            <button className="btn small secondary" onClick={() => setOnboardDismissed(true)} aria-label="Later">
              <X size={15} />
            </button>
          </div>
        )}

        {ready && character.onboarded && !uiPrefs.tourDone && !touring && !panel && !journey && !near && !indoors && (
          <div className="context-card onboard" role="region" aria-label="Getting started">
            <span className="tile" style={{ background: "#0284c7" }} aria-hidden="true">
              <LifeBuoy size={20} />
            </span>
            <span className="txt">
              <b>New to PHLife?</b>
              <small>A one-minute tour: walking, the camera, the map and your phone.</small>
            </span>
            <button className="btn small" onClick={startTour}>
              Show me
            </button>
            <button className="btn small secondary" onClick={() => ui.set({ tourDone: true })} aria-label="No thanks">
              <X size={15} />
            </button>
          </div>
        )}
      </div>
      {touring && (
        <Tour
          onDone={(completed) => {
            setTouring(false);
            ui.set({ tourDone: true });
            if (completed) toast("success", "You're set. Help & Guide on your phone has more answers.");
          }}
        />
      )}
      {journey && <JourneyOverlay state={journey} onSkip={() => netRef.current?.send({ t: "ride_skip" })} />}

      {placement && placingItem && (
        <div className="placement-bar glass" role="toolbar" aria-label="Place furniture">
          <span className="txt">
            <b>{furnitureById(placingItem)?.name}</b>
            <small style={{ color: placement.problem ? "var(--danger)" : "var(--accent-strong)" }}>{placement.problem ?? "Fits here. Tap the floor to move it."}</small>
          </span>
          <button className="icon-btn" onClick={() => worldRef.current?.movePlacement?.(0, 0, 90)} aria-label="Rotate 90°">
            <RotateCw size={18} />
          </button>
          <button className="btn small" disabled={!!placement.problem} onClick={placeFurniture}>
            Place
          </button>
          <button
            className="btn small secondary"
            onClick={() => {
              setPlacingItem(null);
              worldRef.current?.setPlacement?.(null);
            }}
          >
            Cancel
          </button>
        </div>
      )}

      {venue && <VenuePanel venue={venue} onClose={close} />}
      {actVenue && <ActivityPanel venue={actVenue} onClose={close} />}
      {act1 && <ActivityPanel venue={panelVenue(act1.venue)!} only={[act1.id, ...ACTIVITIES.filter((x) => x.venue === act1.venue && x.id !== act1.id).map((x) => x.id)]} onClose={close} />}
      {panel?.startsWith("profile:") && <ProfilePanel userId={panel.slice(8)} onClose={close} onMessage={openDirect} />}
      {arrival && (
        <div className="share-card" role="dialog" aria-label="Meeting point">
          <div className="row-main">
            <b>Meet {arrival.sender} at {arrival.label}</b>
            {arrival.message && <small>“{arrival.message}”</small>}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              className="btn small"
              data-testid="share-walk"
              onClick={() => {
                const a = arrival;
                setArrival(null);
                if (a.placeId && VENUES.some((v) => v.id === a.placeId)) walkToVenue(a.placeId as VenueKind);
                else walkTo(() => worldRef.current?.walkToMetres?.(a.x, a.z));
              }}
            >
              Walk there
            </button>
            {arrival.placeId && (
              <button
                className="btn small secondary"
                onClick={() => {
                  const id = arrival.placeId!;
                  setArrival(null);
                  rideTo(id);
                }}
              >
                Ride
              </button>
            )}
            <button className="icon-btn" aria-label="Dismiss" onClick={() => setArrival(null)}>
              <X size={16} />
            </button>
          </div>
        </div>
      )}
      {panel === "map" && (
        <MapApp
          position={worldRef.current?.position?.() ?? null}
          outside={!indoors}
          world={mode === "3d" ? worldRef.current : null}
          focusId={mapPick}
          onWalk={walkToPlace}
          onRide={(p) => rideTo(p.id)}
          onClose={close}
          labels={mapLabels}
          onLabels={setMapLabels}
          onFilter={setMapCat}
          onFly={() => setPanel("flights")}
          onVisit={(n) => {
            setVisitTarget({ userId: n.userId, name: n.name, x: n.door.x, z: n.door.z });
            walkTo(() => worldRef.current?.walkToMetres?.(n.door.x, n.door.z));
          }}
          onAdvertise={(b) => {
            setAdsBoard(b);
            setPhoneApp("ads");
            setPanel("phone");
          }}
        />
      )}
      {panel === "phone" && <Phone app={phoneApp} badges={{ missions: claimable, chat: unread + dmUnread, notifications: noticeUnread }} renderApp={renderApp} onOpen={openApp} onHome={() => (audio.play("select"), setPhoneApp(null))} onClose={closePhone} onVenue={(v) => fromPhone(() => walkToVenue(v))} />}
      {panel === "missions" && <MissionsPanel onClose={close} />}
      {panel === "bag" && <BagPanel onClose={close} onWardrobe={() => setPanel("venue:home")} onFurnish={atHome ? () => setPanel("furnish") : undefined} />}
      {panel === "me" && (
        <MePanel
          onClose={close}
          onOpenGoals={() => setPanel("missions")}
          onOpenSettings={() => openSettings(null)}
          onOpenPeople={() => (setPhoneApp("people"), setPanel("phone"))}
          onMirror={() => (setPhoneApp("mirror"), setPanel("phone"))}
        />
      )}
      {panel === "wallet" && <WalletPanel returnedOrder={topupReturn} onClose={close} />}
      {panel === "transport" && <TransportPanel initialDest={transportDest} indoors={indoors} onWalk={(d) => walkToVenue(d as VenueKind)} onLeave={leave} onClose={close} />}
      {(panel === "flights" || panel === "flights:trips" || panel === "flights:jets") && <FlightsPanel initialTab={panel === "flights:trips" ? "trips" : panel === "flights:jets" ? "jets" : "book"} onClose={close} />}
      {panel === "housing" && (
        <HousingPanel
          onWalkTo={(x, z) => walkTo(() => worldRef.current?.walkToMetres?.(x, z))}
          onView={(id) => {
            setPanel(null);
            netRef.current?.send({ t: "enter", target: `view:${id}` });
          }}
          onClose={close}
        />
      )}
      {(panel === "shop" || panel === "shop:creator") && <ShopPanel creatorOnly={panel === "shop:creator"} atHome={atHome} furniture={furniture} thumbnail={thumb} onPlace={startPlacing} onClose={close} />}
      {panel === "buy" && (
        <Panel title="Buy" subtitle="What are you shopping for?" icon={<ShoppingBag size={20} />} tone="#0f766e" onClose={close}>
          <ul className="list">
            <li className="row">
              <div className="row-main">
                <b>Furniture, appliances & electronics</b>
                <small>Delivered to your home storage; place them when you're home.</small>
              </div>
              <button className="btn small" onClick={() => setPanel("shop")}>
                Browse
              </button>
            </li>
            <li className="row">
              <div className="row-main">
                <b>Clothes</b>
                <small>Outfits for your wardrobe.</small>
              </div>
              <button className="btn small" onClick={() => setPanel("venue:home")}>
                Wardrobe
              </button>
            </li>
            <li className="row">
              <div className="row-main">
                <b>Homes (property market)</b>
                <small>Buy or rent a home — separate from the item catalogue.</small>
              </div>
              <button className="btn small secondary" onClick={() => setPanel("housing")}>
                Housing
              </button>
            </li>
          </ul>
        </Panel>
      )}
      {panel === "furnish" && (
        <FurnishPanel
          furniture={furniture}
          onPlace={startPlacing}
          onClose={close}
        />
      )}
      {panel === "stream" && <StreamPanel furniture={furniture} onClose={close} />}
      {panel === "jobs" && <JobsHub onWalk={walkToVenue} onRide={rideTo} onClose={close} />}
      {panel === "events" && <EventsApp onWalk={walkToVenue} onRide={rideTo} onClose={close} />}
      {panel === "education" && <EducationApp onWalk={walkToVenue} onRide={rideTo} onClose={close} />}
      {panel === "market" && <MarketApp onWalk={walkToVenue} onRide={rideTo} onClose={close} />}
      {panel === "settings" && <SettingsApp section={settingsSection} recommended={recommended} onLifePath={() => setPanel("lifepath")} onHelp={() => (setPhoneApp("help"), setPanel("phone"))} onTour={startTour} onClose={close} />}
      {panel === "lifepath" && (
        <Panel title="Your path" subtitle="Your answers shape your first goals, not your future" icon={<Compass size={20} />} onClose={close}>
          <LifePathPicker
            initial={character.lifePath}
            submitLabel="Save"
            onDone={(c, msg) => {
              setCharacter(c);
              toast("success", msg);
              setPanel("missions");
            }}
          />
        </Panel>
      )}
      {panel === "chat" && (
        <ChatPanel
          onClose={close}
          lines={chat}
          players={players}
          status={status}
          meId={character.userId}
          room={space.title}
          onSend={(text) => netRef.current?.chat(text)}
          onProfile={(id) => setPanel(`profile:${id}`)}
        />
      )}

      <nav className="dock glass" aria-label="Game menu" hidden={panel === "map" || (!!journey && (journey.journey.kind === "flight" || journey.journey.kind === "jet"))}>
        <button aria-pressed={panel === "map"} onClick={() => openPanel("map")} data-tour="map">
          <MapIcon size={20} aria-hidden="true" />
          Map
        </button>
        <button aria-pressed={panel === "phone"} onClick={() => (panel !== "phone" && trackUi("phone.open"), setPhoneApp(null), openPanel("phone"))} data-testid="phone-btn" data-tour="phone">
          <Smartphone size={20} aria-hidden="true" />
          Phone
        </button>
        <button aria-pressed={panel === "missions"} onClick={() => openPanel("missions")}>
          <Target size={20} aria-hidden="true" />
          Goals
          {claimable > 0 && (
            <>
              <span className="badge" aria-hidden="true">
                {claimable}
              </span>
              <span className="sr-only">, {claimable} reward(s) ready</span>
            </>
          )}
        </button>
        <button aria-pressed={panel === "chat"} onClick={() => openPanel("chat")}>
          <MessageCircle size={20} aria-hidden="true" />
          Chat
          {unread + dmUnread > 0 && (
            <>
              <span className="badge" aria-hidden="true">
                {unread + dmUnread > 9 ? "9+" : unread + dmUnread}
              </span>
              <span className="sr-only">, {unread + dmUnread} unread</span>
            </>
          )}
        </button>
        <button aria-pressed={panel === "shop" || panel === "buy"} onClick={() => openPanel(atHome ? "shop" : "buy")} data-testid="buy-btn">
          <ShoppingBag size={20} aria-hidden="true" />
          Buy
        </button>
        <button aria-pressed={panel === "bag"} onClick={() => openPanel("bag")}>
          <Backpack size={20} aria-hidden="true" />
          Bag
        </button>
      </nav>
    </main>
  );
}
