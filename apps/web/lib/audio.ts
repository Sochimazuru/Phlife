// PHLife audio: one manager for background music, sound effects and ambience loops.
//
// • Native Web Audio, no library. One AudioContext, created lazily and only after a user gesture (browsers
//   block audio before that, and the first visit should be silent anyway).
// • Music: the soundtrack streams through a single <audio> element routed into a GainNode, so fades and volume
//   work everywhere (iOS ignores HTMLAudioElement.volume) and a 3.7 MB track is never decoded into memory.
//   There is only ever one music element, so panels, scenes and re-renders can't duplicate or restart it.
// • Effects: small WAVs, fetched and decoded on first use and cached. Per-sound rate limits and a voice cap stop
//   spam; "specific" cues (a purchase, a reward) suppress the generic toast chime that follows them.
// • Ambience: at most one loop at a time (a vehicle, the airport, a club), faded in and out.
// • Hidden tab: music and ambience fade out and pause; they resume, faded, when the tab returns.
// • Any failure (missing file, decode error, blocked context) is swallowed: the game never depends on audio.
// Preferences live in localStorage ("phlife.audio"), wrapped in try/catch.

export type SfxName =
  | "select" | "open" | "close" | "phoneOpen" | "phoneClose" | "appOpen" | "mapOpen" | "step" | "door"
  | "purchase" | "coins" | "error" | "success" | "reward" | "achievement" | "place" | "arrive"
  | "message" | "notify" | "footstep" | "horn";
export type AmbienceName = "keke" | "car" | "cabin" | "terminal" | "club" | "gym";

export interface AudioPrefs {
  music: boolean;
  sfx: boolean;
  /** Vehicle, venue and room ambience loops (independent of the effects switch). */
  ambience: boolean;
  /** 0–1 of the track's own level. Default ≈ 15%: background, never in front. */
  musicVolume: number;
  sfxVolume: number;
}

export const DEFAULT_PREFS: AudioPrefs = { music: true, sfx: true, ambience: true, musicVolume: 0.15, sfxVolume: 0.6 };

const BASE = "/audio";
const MUSIC_URL = `${BASE}/music/phlife-background.mp3`;
const SFX: Record<SfxName, { url: string | string[]; gain: number; minGapMs: number; specific?: boolean }> = {
  select: { url: "sfx/ui/select.wav", gain: 0.35, minGapMs: 60 },
  open: { url: "sfx/ui/open.wav", gain: 0.4, minGapMs: 120 },
  close: { url: "sfx/ui/close.wav", gain: 0.35, minGapMs: 120 },
  phoneOpen: { url: "sfx/ui/phone-open.wav", gain: 0.45, minGapMs: 200 },
  phoneClose: { url: "sfx/ui/phone-close.wav", gain: 0.4, minGapMs: 200 },
  appOpen: { url: "sfx/ui/app-open.wav", gain: 0.35, minGapMs: 100 },
  mapOpen: { url: "sfx/ui/map-open.wav", gain: 0.45, minGapMs: 300 },
  step: { url: "sfx/ui/step.wav", gain: 0.45, minGapMs: 150, specific: true },
  door: { url: "sfx/ui/door.wav", gain: 0.5, minGapMs: 400 },
  purchase: { url: "sfx/gameplay/purchase.wav", gain: 0.5, minGapMs: 250, specific: true },
  coins: { url: "sfx/gameplay/coins.wav", gain: 0.45, minGapMs: 250, specific: true },
  error: { url: "sfx/gameplay/error.wav", gain: 0.45, minGapMs: 600, specific: true },
  success: { url: "sfx/gameplay/success.wav", gain: 0.35, minGapMs: 300 },
  reward: { url: "sfx/gameplay/reward.wav", gain: 0.55, minGapMs: 400, specific: true },
  achievement: { url: "sfx/gameplay/achievement.wav", gain: 0.6, minGapMs: 1500, specific: true },
  place: { url: "sfx/gameplay/place.wav", gain: 0.55, minGapMs: 250, specific: true },
  arrive: { url: "sfx/gameplay/arrive.wav", gain: 0.5, minGapMs: 800, specific: true },
  horn: { url: "sfx/gameplay/horn.wav", gain: 0.45, minGapMs: 2500, specific: true },
  message: { url: "sfx/notifications/message.wav", gain: 0.4, minGapMs: 2500 },
  notify: { url: "sfx/notifications/notify.wav", gain: 0.4, minGapMs: 1500 },
  footstep: { url: ["sfx/gameplay/step-1.wav", "sfx/gameplay/step-2.wav"], gain: 0.16, minGapMs: 220 },
};
const AMBIENCE: Record<AmbienceName, { url: string; gain: number; duck: number }> = {
  keke: { url: "ambient/engine-keke.wav", gain: 0.22, duck: 0.7 },
  car: { url: "ambient/engine-car.wav", gain: 0.2, duck: 0.75 },
  cabin: { url: "ambient/cabin.wav", gain: 0.22, duck: 0.75 },
  terminal: { url: "ambient/terminal.wav", gain: 0.25, duck: 0.85 },
  club: { url: "ambient/club.wav", gain: 0.3, duck: 0.35 }, // the club has its own music: duck ours
  gym: { url: "ambient/gym.wav", gain: 0.3, duck: 0.85 },
};
const MAX_VOICES = 6;
/**
 * Loop points for the supplied soundtrack (measured by decoding it): the music starts at 0.32 s and plays at
 * full level until ~113.4 s, then rings out to silence. Looping there, with a short crossfade, avoids the ~1 s
 * silent gap a plain `loop` leaves. Other tracks fall back to looping just before their end.
 */
const LOOP = { start: 0.32, at: 113.42, fadeIn: 0.12, fadeOut: 0.5 };
const FADE_IN = 2.0;
const FADE_OUT = 0.6;

function loadPrefs(): AudioPrefs {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem("phlife.audio") : null;
    if (!raw) return { ...DEFAULT_PREFS };
    const p = JSON.parse(raw) as Partial<AudioPrefs>;
    const vol = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && v <= 1 ? v : d);
    return {
      music: typeof p.music === "boolean" ? p.music : DEFAULT_PREFS.music,
      sfx: typeof p.sfx === "boolean" ? p.sfx : DEFAULT_PREFS.sfx,
      ambience: typeof p.ambience === "boolean" ? p.ambience : DEFAULT_PREFS.ambience,
      musicVolume: vol(p.musicVolume, DEFAULT_PREFS.musicVolume),
      sfxVolume: vol(p.sfxVolume, DEFAULT_PREFS.sfxVolume),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

class AudioManager {
  prefs: AudioPrefs = { ...DEFAULT_PREFS };
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambGain: GainNode | null = null;
  /** Two "decks" of the same streamed track, for a crossfaded loop (only one is audible outside a crossfade). */
  private decks: { el: HTMLAudioElement; gain: GainNode }[] = [];
  private activeDeck = 0;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private get musicEl(): HTMLAudioElement | null {
    return this.decks[this.activeDeck]?.el ?? null;
  }
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private lastPlayed = new Map<SfxName, number>();
  private lastSpecific = 0;
  private voices = 0;
  private footstepAlt = 0;
  private ambience: { name: AmbienceName; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private wantAmbience: AmbienceName | null = null;
  private inGame = false;
  private unlocked = false;
  private hidden = false;
  private listeners = new Set<() => void>();
  private bound = false;
  private musicFailed = false;

  constructor() {
    if (typeof window !== "undefined") this.prefs = loadPrefs();
  }

  // ------------------------------------------------------------------ lifecycle
  /** The game screen mounted: music may play (after a gesture, if enabled). Idempotent. */
  enterGame() {
    this.inGame = true;
    this.bind();
    void this.syncMusic();
  }

  /** The game screen unmounted (signed out, navigated away): fade everything out. */
  leaveGame() {
    this.inGame = false;
    this.setAmbience(null);
    void this.syncMusic();
  }

  private bind() {
    if (this.bound || typeof window === "undefined") return;
    this.bound = true;
    const unlock = () => {
      if (this.unlocked) return;
      this.unlocked = true;
      this.ensureContext();
      void this.syncMusic();
      if (this.wantAmbience) this.setAmbience(this.wantAmbience);
    };
    // Browsers only allow audio after a real gesture; the first one unlocks it (and never before).
    for (const ev of ["pointerdown", "keydown", "touchend"]) window.addEventListener(ev, unlock, { capture: true, passive: true });
    document.addEventListener("visibilitychange", () => {
      this.hidden = document.visibilityState === "hidden";
      if (this.hidden) {
        void this.fadeMusicTo(0, 0.3).then(() => this.hidden && this.pauseMusic());
        if (this.ctx && this.ambGain) this.ambGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
        setTimeout(() => this.hidden && this.ctx?.state === "running" && void this.ctx.suspend().catch(() => undefined), 400);
      } else {
        void this.ctx?.resume().catch(() => undefined);
        if (this.ctx && this.ambGain) this.ambGain.gain.setTargetAtTime(this.ambienceLevel(), this.ctx.currentTime, 0.3);
        void this.syncMusic();
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;
      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(ctx.destination);
      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.prefs.sfx ? this.prefs.sfxVolume : 0;
      this.sfxGain.connect(ctx.destination);
      this.ambGain = ctx.createGain();
      this.ambGain.gain.value = this.ambienceLevel();
      this.ambGain.connect(ctx.destination); // ambience has its own switch; its level follows the effects volume
      return ctx;
    } catch {
      return null;
    }
  }

  // ------------------------------------------------------------------ music
  private musicTarget(): number {
    const duck = this.ambience ? AMBIENCE[this.ambience.name].duck : 1;
    return this.prefs.music ? this.prefs.musicVolume * duck : 0;
  }

  private ensureMusic(): HTMLAudioElement | null {
    if (this.decks.length || this.musicFailed) return this.musicEl;
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain) return null;
    try {
      for (let i = 0; i < 2; i++) {
        const el = new Audio();
        el.src = MUSIC_URL;
        el.loop = false; // looping is done by crossfading between the two decks (see tickLoop)
        el.preload = i === 0 ? "auto" : "metadata";
        el.crossOrigin = "anonymous";
        el.addEventListener("error", () => {
          this.musicFailed = true; // missing or unsupported file: carry on silently
          this.emit();
        });
        el.addEventListener("ended", () => i === this.activeDeck && this.swapDecks()); // safety net
        const gain = ctx.createGain();
        gain.gain.value = i === 0 ? 1 : 0;
        ctx.createMediaElementSource(el).connect(gain).connect(this.musicGain);
        this.decks.push({ el, gain });
      }
      this.activeDeck = 0;
      this.decks[0]!.el.currentTime = LOOP.start;
      return this.musicEl;
    } catch {
      this.musicFailed = true;
      return null;
    }
  }

  /** While playing, watch for the loop point (cheap: a few checks a second, never per frame). */
  private tickLoop = () => {
    const el = this.musicEl;
    if (!el || el.paused || !Number.isFinite(el.duration)) return;
    const at = Math.min(LOOP.at, el.duration - 0.3);
    const next = this.decks[1 - this.activeDeck];
    // A few seconds before the loop point, park the other deck on the first beat so it's buffered and ready.
    if (next && next.el.paused && el.currentTime >= at - 6 && Math.abs(next.el.currentTime - LOOP.start) > 0.05) {
      next.el.preload = "auto";
      next.el.currentTime = LOOP.start;
    }
    if (el.currentTime >= at) this.swapDecks();
  };

  /** Crossfade from the active deck into the other, which starts at the first beat of the track. */
  private swapDecks() {
    if (!this.ctx || this.decks.length < 2) return;
    const from = this.decks[this.activeDeck]!;
    const to = this.decks[1 - this.activeDeck]!;
    const now = this.ctx.currentTime;
    to.el.currentTime = LOOP.start;
    to.gain.gain.cancelScheduledValues(now);
    to.gain.gain.setValueAtTime(0, now);
    to.gain.gain.linearRampToValueAtTime(1, now + LOOP.fadeIn);
    from.gain.gain.cancelScheduledValues(now);
    from.gain.gain.setValueAtTime(from.gain.gain.value, now);
    from.gain.gain.linearRampToValueAtTime(0, now + LOOP.fadeOut);
    this.activeDeck = 1 - this.activeDeck;
    void to.el.play().catch(() => undefined);
    setTimeout(() => {
      if (this.decks[this.activeDeck] !== from) from.el.pause();
    }, LOOP.fadeOut * 1000 + 50);
  }

  private pauseMusic() {
    for (const d of this.decks) d.el.pause();
    if (this.loopTimer) clearInterval(this.loopTimer);
    this.loopTimer = null;
  }

  /** Make music match: in game + unlocked + visible + enabled → playing (faded in); otherwise faded out. */
  private async syncMusic() {
    const should = this.inGame && this.unlocked && !this.hidden && this.prefs.music;
    if (!should) {
      if (this.musicEl && !this.musicEl.paused) {
        await this.fadeMusicTo(0, FADE_OUT);
        if (!(this.inGame && this.unlocked && !this.hidden && this.prefs.music)) this.pauseMusic();
      }
      return;
    }
    const el = this.ensureMusic();
    if (!el || !this.ctx) return;
    try {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      if (el.paused) await el.play(); // resumes where it was; never restarts the track
      this.loopTimer ??= setInterval(this.tickLoop, 50);
    } catch {
      return; // still blocked: the next gesture tries again
    }
    await this.fadeMusicTo(this.musicTarget(), FADE_IN);
  }

  private fadeMusicTo(v: number, seconds: number): Promise<void> {
    if (!this.ctx || !this.musicGain) return Promise.resolve();
    const g = this.musicGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(v, now + seconds);
    return new Promise((r) => setTimeout(r, seconds * 1000));
  }

  /** Is the soundtrack audible right now? (For the HUD button's state, and tests.) */
  get musicPlaying() {
    return Boolean(this.musicEl && !this.musicEl.paused && this.prefs.music && !this.hidden);
  }
  get musicUnavailable() {
    return this.musicFailed;
  }

  // ------------------------------------------------------------------ preferences
  setPrefs(patch: Partial<AudioPrefs>) {
    this.prefs = { ...this.prefs, ...patch };
    try {
      localStorage.setItem("phlife.audio", JSON.stringify(this.prefs));
    } catch {
      /* private mode: preferences last for this visit */
    }
    if (this.ctx && this.sfxGain) this.sfxGain.gain.setTargetAtTime(this.prefs.sfx ? this.prefs.sfxVolume : 0, this.ctx.currentTime, 0.05);
    if (this.ctx && this.ambGain && !this.hidden) this.ambGain.gain.setTargetAtTime(this.ambienceLevel(), this.ctx.currentTime, 0.05);
    if (!this.prefs.ambience) this.setAmbience(null, true);
    else if (this.wantAmbience) this.setAmbience(this.wantAmbience);
    if (this.musicEl && !this.musicEl.paused && this.prefs.music) void this.fadeMusicTo(this.musicTarget(), 0.25);
    else void this.syncMusic();
    this.emit();
  }

  private ambienceLevel() {
    return this.prefs.ambience ? this.prefs.sfxVolume : 0;
  }

  resetPrefs() {
    this.setPrefs({ ...DEFAULT_PREFS });
  }

  /** Top-left button: music on/off only (effects untouched). Counts as a user gesture. */
  toggleMusic() {
    this.unlocked = true;
    this.setPrefs({ music: !this.prefs.music });
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn();
  }

  // ------------------------------------------------------------------ effects
  private load(rel: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(rel);
    if (!p) {
      const ctx = this.ctx;
      p = ctx
        ? fetch(`${BASE}/${rel}`)
            .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
            .then((b) => ctx.decodeAudioData(b))
            .catch(() => null) // missing/undecodable: that cue is simply silent
        : Promise.resolve(null);
      if (ctx) this.buffers.set(rel, p);
    }
    return p;
  }

  /**
   * Play an effect. `generic` cues (the toast chime) are skipped when a specific cue just played, so a purchase
   * sounds like a purchase, not a purchase plus a ding.
   */
  play(name: SfxName, opts: { generic?: boolean } = {}) {
    if (!this.prefs.sfx || !this.unlocked || this.hidden || typeof window === "undefined") return;
    // A panel that knows what's coming (a goal claim) swaps the plain money cue for something richer.
    if ((name === "coins" || name === "purchase") && this.expected && performance.now() < this.expected.until) {
      name = this.expected.name;
      this.expected = null;
    }
    const def = SFX[name];
    const now = performance.now();
    if (opts.generic && now - this.lastSpecific < 600) return;
    if (now - (this.lastPlayed.get(name) ?? -1e9) < def.minGapMs) return;
    if (this.voices >= MAX_VOICES) return;
    this.lastPlayed.set(name, now);
    if (def.specific) this.lastSpecific = now;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    const rel = Array.isArray(def.url) ? def.url[this.footstepAlt++ % def.url.length]! : def.url;
    void this.load(rel).then((b) => {
      if (!b || !this.ctx || !this.sfxGain) return;
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      const g = this.ctx.createGain();
      g.gain.value = def.gain;
      src.connect(g).connect(this.sfxGain);
      this.voices++;
      src.onended = () => {
        this.voices--;
        src.disconnect();
        g.disconnect();
      };
      src.start();
    });
  }

  private expected: { name: SfxName; until: number } | null = null;
  /** The next money cue within `ms` plays `name` instead (e.g. a goal reward instead of plain coins). */
  expect(name: SfxName, ms = 4000) {
    this.expected = { name, until: performance.now() + ms };
  }

  /** Warm the cache for cues that are about to be needed (e.g. when the phone opens). */
  preload(names: SfxName[]) {
    if (!this.ctx) return;
    for (const n of names) {
      const u = SFX[n].url;
      for (const rel of Array.isArray(u) ? u : [u]) void this.load(rel);
    }
  }

  // ------------------------------------------------------------------ ambience
  /** One background loop at a time (null = none). Music ducks under loud ones (e.g. the club). */
  setAmbience(name: AmbienceName | null, keepWish = false) {
    if (!keepWish) this.wantAmbience = name;
    const cur = this.ambience;
    if (cur?.name === name) return;
    if (cur && this.ctx) {
      cur.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
      const src = cur.src;
      setTimeout(() => {
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
        src.disconnect();
      }, 1200);
      this.ambience = null;
    }
    if (!name || !this.prefs.ambience || !this.unlocked || !this.inGame) {
      if (this.musicEl && !this.musicEl.paused) void this.fadeMusicTo(this.musicTarget(), 0.8);
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.ambGain) return;
    const def = AMBIENCE[name];
    void this.load(def.url).then((b) => {
      if (!b || !this.ctx || !this.ambGain || this.wantAmbience !== name || this.ambience) return;
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0;
      src.connect(g).connect(this.ambGain);
      src.start();
      g.gain.setTargetAtTime(def.gain, this.ctx.currentTime, 0.4);
      this.ambience = { name, src, gain: g };
      if (this.musicEl && !this.musicEl.paused) void this.fadeMusicTo(this.musicTarget(), 0.8);
    });
  }

  /** For tests and diagnostics. */
  debugState() {
    return {
      unlocked: this.unlocked,
      inGame: this.inGame,
      context: this.ctx?.state ?? "none",
      musicElements: this.decks.length ? 1 : 0, // one soundtrack (two decks of it, for the crossfaded loop)
      musicDecksPlaying: this.decks.filter((d) => !d.el.paused).length,
      musicPaused: this.musicEl ? this.musicEl.paused : null,
      musicTime: this.musicEl ? Math.round(this.musicEl.currentTime * 10) / 10 : null,
      musicGain: this.musicGain ? Math.round(this.musicGain.gain.value * 1000) / 1000 : null,
      musicLoop: this.decks.length ? "crossfade" : null,
      musicDuration: this.musicEl && Number.isFinite(this.musicEl.duration) ? Math.round(this.musicEl.duration * 10) / 10 : null,
      musicUnavailable: this.musicFailed,
      ambience: this.ambience?.name ?? null,
      voices: this.voices,
      buffers: this.buffers.size,
      prefs: this.prefs,
    };
  }
}

/** The single audio manager (module-level, so React re-renders never create another). */
export const audio = new AudioManager();
if (typeof window !== "undefined") (window as unknown as { __phlifeAudio: AudioManager }).__phlifeAudio = audio;
