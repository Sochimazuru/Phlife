// Interface preferences: theme, graphics quality, camera behaviour, phone wallpaper and the guided tour.
// A local copy (localStorage, try/catch) makes the first frame look right; the account copy (/api/settings)
// is loaded once the game starts and wins over the local one, so devices stay consistent. Changes are applied
// immediately and saved to both.
import { useSyncExternalStore } from "react";
import { GRAPHICS, THEME_MODES, WALLPAPERS, CAMERA_MODES, daylight, resolveTheme, type CameraMode, type GraphicsQuality, type ThemeMode, type WallpaperId } from "@phlife/shared";
import { api } from "./api";

export interface UiPrefs {
  theme: ThemeMode;
  /** null = not chosen yet: the game uses the recommended tier for this device. */
  graphics: GraphicsQuality | null;
  camera: CameraMode;
  wallpaper: WallpaperId;
  tourDone: boolean;
}

export const DEFAULT_UI: UiPrefs = { theme: "auto", graphics: null, camera: "follow", wallpaper: "creek-dusk", tourDone: false };
const KEY = "phlife.ui";

function sanitize(raw: Partial<Record<keyof UiPrefs, unknown>>, base: UiPrefs): UiPrefs {
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : d);
  return {
    theme: pick(raw.theme, THEME_MODES, base.theme),
    graphics: raw.graphics === null ? null : typeof raw.graphics === "string" && (GRAPHICS as readonly string[]).includes(raw.graphics) ? (raw.graphics as GraphicsQuality) : base.graphics,
    camera: pick(raw.camera, CAMERA_MODES, base.camera),
    wallpaper: pick(raw.wallpaper, WALLPAPERS.map((w) => w.id), base.wallpaper),
    tourDone: typeof raw.tourDone === "boolean" ? raw.tourDone : base.tourDone,
  };
}

function load(): UiPrefs {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return sanitize(JSON.parse(s), DEFAULT_UI);
  } catch {
    /* storage blocked: defaults for this visit */
  }
  return { ...DEFAULT_UI };
}

class UiSettings {
  private prefs: UiPrefs = DEFAULT_UI;
  private loaded = false;
  private listeners = new Set<() => void>();
  private serverOffset = 0;
  private themeTimer: ReturnType<typeof setInterval> | null = null;

  get value(): UiPrefs {
    if (!this.loaded && typeof window !== "undefined") {
      this.loaded = true;
      this.prefs = load();
    }
    return this.prefs;
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private emit() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.prefs));
    } catch {
      /* ignore */
    }
    this.applyTheme();
    for (const fn of this.listeners) fn();
  }

  /** Change preferences: applied now, saved locally and to the account (failures stay local). */
  set(patch: Partial<UiPrefs>, sync = true) {
    this.prefs = { ...this.value, ...patch };
    this.emit();
    if (sync) {
      const prefs: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(patch)) if (v !== null && v !== undefined) prefs[k] = v;
      if (Object.keys(prefs).length) void api.saveSettings({ prefs }).catch(() => undefined);
    }
  }

  /** The account's saved preferences replace the local copy (called once per game session). */
  async syncFromAccount() {
    try {
      const { settings } = await api.settings();
      const p = settings.prefs ?? {};
      this.prefs = sanitize({ ...this.value, ...p }, this.value);
      this.emit();
      // First visit on this account: push this device's choices up so other devices get them.
      const local = this.value;
      const missing: Record<string, unknown> = {};
      if (!p.theme) missing.theme = local.theme;
      if (!p.camera) missing.camera = local.camera;
      if (!p.wallpaper) missing.wallpaper = local.wallpaper;
      if (!p.graphics && local.graphics) missing.graphics = local.graphics;
      if (Object.keys(missing).length) void api.saveSettings({ prefs: missing }).catch(() => undefined);
    } catch {
      /* offline: keep the local copy */
    }
  }

  // ---- Theme: Auto follows the game world's time of day (server clock, WAT), not this device's clock.
  setServerOffset(ms: number) {
    this.serverOffset = ms;
    this.applyTheme();
  }

  resolvedTheme(): "light" | "dark" {
    return resolveTheme(this.value.theme, daylight(Date.now() + this.serverOffset));
  }

  applyTheme() {
    if (typeof document === "undefined") return;
    const t = this.resolvedTheme();
    if (document.documentElement.dataset.theme !== t) document.documentElement.dataset.theme = t;
  }

  /** Re-evaluate Auto every minute while the game is open. */
  startThemeClock() {
    this.applyTheme();
    if (this.themeTimer) return;
    this.themeTimer = setInterval(() => this.applyTheme(), 60_000);
  }
  stopThemeClock() {
    if (this.themeTimer) clearInterval(this.themeTimer);
    this.themeTimer = null;
    if (typeof document !== "undefined") delete document.documentElement.dataset.theme;
  }
}

export const ui = new UiSettings();

export function useUiPrefs(): UiPrefs {
  return useSyncExternalStore(ui.subscribe, () => ui.value, () => DEFAULT_UI);
}

// ---- Fullscreen (browser Fullscreen API where supported)

export function fullscreenSupported(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as Document & { webkitFullscreenEnabled?: boolean };
  return Boolean(document.fullscreenEnabled || d.webkitFullscreenEnabled);
}
export function isFullscreen(): boolean {
  if (typeof document === "undefined") return false;
  const d = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || d.webkitFullscreenElement);
}
export async function setFullscreen(on: boolean): Promise<boolean> {
  try {
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    const d = document as Document & { webkitExitFullscreen?: () => Promise<void> };
    if (on && !isFullscreen()) await (el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen?.());
    if (!on && isFullscreen()) await (document.exitFullscreen ? document.exitFullscreen() : d.webkitExitFullscreen?.());
    return true;
  } catch {
    return false;
  }
}
export function useFullscreen(): boolean {
  return useSyncExternalStore(
    (fn) => {
      document.addEventListener("fullscreenchange", fn);
      document.addEventListener("webkitfullscreenchange", fn);
      return () => {
        document.removeEventListener("fullscreenchange", fn);
        document.removeEventListener("webkitfullscreenchange", fn);
      };
    },
    isFullscreen,
    () => false,
  );
}
