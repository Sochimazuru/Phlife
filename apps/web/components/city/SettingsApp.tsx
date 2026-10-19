"use client";

import { ExternalLink, Info, KeyRound, LifeBuoy, LogOut, Mail, MonitorSmartphone, Settings, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LIFE_PATHS, NOTIFY_KEYS, NOTIFY_LABELS, SUPPORT_EMAIL, WALLPAPERS, type GraphicsQuality, type PlayerSettings, type SettingsSection } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { ApiError, api, type PinStatus } from "@/lib/api";
import { audio } from "@/lib/audio";
import { fullscreenSupported, setFullscreen, ui, useFullscreen, useUiPrefs } from "@/lib/settings";
import { useGame } from "@/lib/store";
import { useAudioPrefs } from "@/lib/useAudio";
import { Segmented } from "./Social";

function Section({ id, title, children }: { id: SettingsSection; title: string; children: ReactNode }) {
  return (
    <section className="set-section" id={`settings-${id}`} aria-labelledby={`settings-${id}-h`}>
      <h3 className="section-title" id={`settings-${id}-h`}>
        {title}
      </h3>
      <div className="set-group">{children}</div>
    </section>
  );
}

function Row({ title, hint, children }: { title: string; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="set-row">
      <span className="set-text">
        <b>{title}</b>
        {hint && <small>{hint}</small>}
      </span>
      {children && <span className="set-control">{children}</span>}
    </div>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="switch-row compact">
      <span className="sr-only">{label}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
    </label>
  );
}

export function SettingsApp({
  onLifePath,
  onClose,
  onHelp,
  onTour,
  section,
  recommended,
}: {
  onLifePath: () => void;
  onClose: () => void;
  onHelp?: () => void;
  onTour?: () => void;
  section?: SettingsSection | null;
  /** The tier this device starts on when none is chosen. */
  recommended?: GraphicsQuality;
}) {
  const { character: c, toast } = useGame();
  const prefs = useUiPrefs();
  const full = useFullscreen();
  const [server, setServer] = useState<PlayerSettings | null>(null);

  useEffect(() => {
    api
      .settings()
      .then((r) => setServer(r.settings))
      .catch(() => setServer(null));
  }, []);
  useEffect(() => {
    if (!section) return;
    const el = document.getElementById(`settings-${section}`);
    el?.scrollIntoView({ block: "start" });
  }, [section]);

  const save = async (patch: Partial<PlayerSettings>, ok?: string) => {
    const prev = server;
    if (server) setServer({ ...server, ...patch, notify: { ...server.notify, ...(patch.notify ?? {}) } });
    try {
      const r = await api.saveSettings(patch);
      setServer(r.settings);
      if (ok) toast("success", ok);
    } catch (e) {
      setServer(prev);
      toast("error", e instanceof ApiError ? e.message : "Couldn't save that setting.");
    }
  };

  const fsOk = fullscreenSupported();
  const graphics = prefs.graphics ?? recommended ?? "high";
  return (
    <Panel title="Settings" icon={<Settings size={20} />} tone="#334155" onClose={onClose}>
      <div className="settings">
        <Section id="display" title="Display">
          <Row title="Night mode" hint={prefs.theme === "auto" ? "Auto follows the time of day in the game (WAT), not your device clock." : prefs.theme === "dark" ? "The interface and your view of the city stay at night. Other players' worlds aren't changed." : "The interface and your view of the city stay in daylight. Other players' worlds aren't changed."}>
            <Segmented
              label="Night mode"
              value={prefs.theme}
              onChange={(v) => ui.set({ theme: v })}
              options={[
                { id: "auto", label: "Auto" },
                { id: "dark", label: "On" },
                { id: "light", label: "Off" },
              ]}
            />
          </Row>
          <div className="set-row column">
            <span className="set-text">
              <b>Phone wallpaper</b>
            </span>
            <div className="wall-row" role="radiogroup" aria-label="Phone wallpaper">
              {WALLPAPERS.map((w) => (
                <button key={w.id} className="wall-swatch" role="radio" aria-checked={prefs.wallpaper === w.id} aria-label={w.name} title={w.name} onClick={() => ui.set({ wallpaper: w.id })}>
                  <span className="phone-wall" data-wall={w.id} />
                </button>
              ))}
            </div>
          </div>
          <Row
            title="Full screen"
            hint={
              fsOk ? (
                "Fills your screen. Press Esc (or swipe on phones) to leave. Some browsers still show their own bar."
              ) : (
                <>
                  This browser doesn&apos;t allow full screen for websites. On iPhone, use Share → Add to Home Screen for an app-like window.
                </>
              )
            }
          >
            <Switch
              label="Full screen"
              checked={full}
              onChange={async (v) => {
                if (!fsOk) return toast("info", "Full screen isn't available in this browser.");
                const ok = await setFullscreen(v);
                if (!ok) toast("info", "Your browser didn't allow full screen. Try again from a tap.");
              }}
            />
          </Row>
        </Section>

        <Section id="gameplay" title="Gameplay">
          <Row title="Graphics quality" hint={`${graphics === "low" ? "Fewer shadows and a shorter view distance: smoothest on older devices." : graphics === "medium" ? "Balanced shadows and resolution." : "Sharpest image, full shadows and view distance."}${recommended ? ` Recommended for this device: ${cap(recommended)}.` : ""}`}>
            <Segmented
              label="Graphics quality"
              value={graphics}
              onChange={(v) => ui.set({ graphics: v })}
              options={(["low", "medium", "high"] as const).map((q) => ({ id: q, label: cap(q) }))}
            />
          </Row>
          <Row title="Camera" hint={prefs.camera === "follow" ? "The camera stays with you and eases back after you look around." : "The camera stays where you leave it. Tap the target button to come back to you."}>
            <Segmented
              label="Camera behaviour"
              value={prefs.camera}
              onChange={(v) => ui.set({ camera: v })}
              options={[
                { id: "follow", label: "Follow me" },
                { id: "free", label: "Stay put" },
              ]}
            />
          </Row>
          <Row title="Life path" hint={`${LIFE_PATHS.find((p) => p.id === c.lifePath)?.name ?? "Not chosen yet"}. Changing path never removes progress.`}>
            <button className="btn small secondary" onClick={onLifePath}>
              Change
            </button>
          </Row>
        </Section>

        <Section id="audio" title="Sound">
          <SoundRows />
        </Section>

        <Section id="privacy" title="Privacy & notifications">
          {!server ? (
            <p className="hint">Loading your privacy settings…</p>
          ) : (
            <>
              <Row title="Who can message me" hint="Checked by the server on every message. Blocked players can never message you.">
                <Segmented
                  label="Who can message me"
                  value={server.dmPolicy}
                  onChange={(v) => save({ dmPolicy: v })}
                  options={[
                    { id: "everyone", label: "Everyone" },
                    { id: "friends", label: "Friends" },
                  ]}
                />
              </Row>
              <Row title="List my home in Neighbours" hint="Shows your public name, home type and district on the map. Never your email or account details.">
                <Switch label="List my home" checked={server.homeListed} onChange={(v) => save({ homeListed: v })} />
              </Row>
              <Row title="Who can visit my home" hint="You must be home to let visitors in. Changing this shows out anyone no longer allowed.">
                <Segmented
                  label="Who can visit"
                  value={server.visitors}
                  onChange={(v) => save({ visitors: v })}
                  options={[
                    { id: "nobody", label: "Nobody" },
                    { id: "friends", label: "Friends" },
                    { id: "everyone", label: "Everyone" },
                  ]}
                />
              </Row>
              {NOTIFY_KEYS.map((k) => (
                <Row key={k} title={NOTIFY_LABELS[k].label} hint={NOTIFY_LABELS[k].hint}>
                  <Switch label={NOTIFY_LABELS[k].label} checked={k === "system" ? true : server.notify[k] !== false} onChange={(v) => k !== "system" && save({ notify: { [k]: v } })} />
                </Row>
              ))}
              <p className="hint">These are in-game notices only. PHLife doesn&apos;t send browser push notifications.</p>
            </>
          )}
        </Section>

        <Section id="security" title="Security">
          <SecurityRows />
        </Section>

        <Section id="help" title="Help">
          <Row title="Help & Guide" hint="Answers to common questions, written by the PHLife team.">
            <button className="btn small secondary" onClick={onHelp}>
              <LifeBuoy size={15} aria-hidden="true" /> Open
            </button>
          </Row>
          <Row title="Getting-started tour" hint="A short tour of moving, the map and the phone.">
            <button className="btn small secondary" onClick={onTour}>
              Replay
            </button>
          </Row>
        </Section>

        <Section id="support" title="Support">
          <Row title="Email support" hint="Include your username, never your password or PIN. We can't promise a reply time.">
            <a className="btn small secondary" href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("PHLife support")}`}>
              <Mail size={15} aria-hidden="true" /> {SUPPORT_EMAIL}
            </a>
          </Row>
          <Row title="Report a problem or security issue" hint="Bugs, cheating, money or account problems. No sign-in needed.">
            <a className="btn small secondary" href="/report" target="_blank" rel="noopener">
              Report <ExternalLink size={14} aria-hidden="true" />
            </a>
          </Row>
        </Section>

        <Section id="legal" title="Legal">
          <Row title="Terms of service">
            <a className="link-btn" href="/legal/terms" target="_blank" rel="noopener">
              Read
            </a>
          </Row>
          <Row title="Privacy notice">
            <a className="link-btn" href="/legal/privacy" target="_blank" rel="noopener">
              Read
            </a>
          </Row>
          <Row title="Cookie notice" hint="One sign-in cookie and your settings on this device. No tracking.">
            <a className="link-btn" href="/legal/cookies" target="_blank" rel="noopener">
              Read
            </a>
          </Row>
          <Row title="Game disclaimer" hint="Fictional game money; places are real, inspired or fictional, and labelled.">
            <a className="link-btn" href="/legal/disclaimer" target="_blank" rel="noopener">
              Read
            </a>
          </Row>
        </Section>
      </div>
    </Panel>
  );
}

const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

function SoundRows() {
  const p = useAudioPrefs();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <>
      <Row title="Background music" hint="Plays softly while you're in the city.">
        <Switch label="Background music" checked={p.music} onChange={(v) => audio.setPrefs({ music: v })} />
      </Row>
      <label className="slider-row set-slider">
        <span>Music volume</span>
        <input type="range" min={0} max={100} step={1} value={Math.round(p.musicVolume * 100)} disabled={!p.music} onChange={(e) => audio.setPrefs({ musicVolume: Number(e.target.value) / 100 })} aria-valuetext={pct(p.musicVolume)} />
        <output className="num">{pct(p.musicVolume)}</output>
      </label>
      <Row title="Sound effects" hint="Taps, rewards, doors and footsteps.">
        <Switch label="Sound effects" checked={p.sfx} onChange={(v) => audio.setPrefs({ sfx: v })} />
      </Row>
      <Row title="Ambience" hint="Engines while riding, the airport hall, club beats, the gym.">
        <Switch label="Ambience" checked={p.ambience} onChange={(v) => audio.setPrefs({ ambience: v })} />
      </Row>
      <label className="slider-row set-slider">
        <span>Effects volume</span>
        <input
          type="range"
          min={0}
          max={100}
          step={1}
          value={Math.round(p.sfxVolume * 100)}
          disabled={!p.sfx && !p.ambience}
          onChange={(e) => audio.setPrefs({ sfxVolume: Number(e.target.value) / 100 })}
          onPointerUp={() => audio.play("select")}
          aria-valuetext={pct(p.sfxVolume)}
        />
        <output className="num">{pct(p.sfxVolume)}</output>
      </label>
      <div className="set-row">
        <button className="btn small secondary" onClick={() => audio.resetPrefs()}>
          Restore default sound
        </button>
      </div>
    </>
  );
}

/** Password, other devices, wallet PIN, sign out. */
function SecurityRows() {
  const router = useRouter();
  const { toast } = useGame();
  const [status, setStatus] = useState<{ pin: PinStatus; sessions: number } | null>(null);
  const [mode, setMode] = useState<null | "password" | "pin" | "unpin">(null);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    api
      .security()
      .then(setStatus)
      .catch(() => setStatus(null));
  useEffect(() => {
    void load();
  }, []);
  const reset = () => {
    setMode(null);
    setA("");
    setB("");
    setErr(null);
  };
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      if (mode === "password") toast("success", (await api.changePassword(a, b)).message);
      else if (mode === "pin") toast("success", (await api.setPin(a, b)).message);
      else if (mode === "unpin") toast("success", (await api.removePin(a)).message);
      reset();
      void load();
    } catch (e2) {
      setErr(e2 instanceof ApiError ? e2.message.replace(/^[a-z]+: /, "") : "Couldn't save that.");
    } finally {
      setBusy(false);
    }
  }
  const form = mode && (
    <form className="card set-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor="sec-a">{mode === "password" ? "Current password" : "Account password"}</label>
        <input id="sec-a" type="password" autoComplete="current-password" value={a} onChange={(e) => setA(e.target.value)} />
      </div>
      {mode !== "unpin" && (
        <div className="field">
          <label htmlFor="sec-b">{mode === "password" ? "New password" : "New 4-digit PIN"}</label>
          <input
            id="sec-b"
            type="password"
            autoComplete={mode === "password" ? "new-password" : "off"}
            inputMode={mode === "pin" ? "numeric" : undefined}
            maxLength={mode === "pin" ? 4 : 128}
            pattern={mode === "pin" ? "\\d{4}" : undefined}
            value={b}
            onChange={(e) => setB(mode === "pin" ? e.target.value.replace(/\D/g, "") : e.target.value)}
          />
          <span className="hint">{mode === "password" ? "At least 8 characters. Other devices will be signed out." : "Not 1234, 0000 or your birthday. You'll need it to send money."}</span>
        </div>
      )}
      {err && (
        <p className="error-text" role="alert">
          {err}
        </p>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn small" type="submit" disabled={busy || !a || (mode !== "unpin" && !b)}>
          {busy ? "Saving…" : mode === "unpin" ? "Remove PIN" : "Save"}
        </button>
        <button className="btn small secondary" type="button" onClick={reset}>
          Cancel
        </button>
      </div>
    </form>
  );
  return (
    <>
      <Row title="Password" hint="You'll need your current password.">
        <button className="btn small secondary" onClick={() => setMode("password")}>
          <KeyRound size={15} aria-hidden="true" /> Change
        </button>
      </Row>
      {mode === "password" && form}
      <Row title="Wallet PIN" hint={status?.pin.enabled ? (status.pin.lockedUntil ? "Locked after too many wrong tries. Remove it with your password, or wait." : "On. Needed to send money from PHLife Bank.") : "Off. Add a 4-digit PIN so nobody using your device can send your game money."}>
        <span style={{ display: "flex", gap: 6 }}>
          <button className="btn small secondary" onClick={() => setMode("pin")}>
            <ShieldCheck size={15} aria-hidden="true" /> {status?.pin.enabled ? "Change" : "Set PIN"}
          </button>
          {status?.pin.enabled && (
            <button className="btn small secondary" onClick={() => setMode("unpin")}>
              Remove
            </button>
          )}
        </span>
      </Row>
      {(mode === "pin" || mode === "unpin") && form}
      <Row title="Signed-in devices" hint={status ? `${status.sessions} active ${status.sessions === 1 ? "session" : "sessions"}, including this one.` : undefined}>
        <button
          className="btn small secondary"
          onClick={async () => {
            if (!window.confirm("Sign out of PHLife on every other device? This device stays signed in.")) return;
            try {
              toast("success", (await api.signOutOthers()).message);
              void load();
            } catch (e) {
              toast("error", e instanceof ApiError ? e.message : "Couldn't sign out other devices.");
            }
          }}
        >
          <MonitorSmartphone size={15} aria-hidden="true" /> Sign out others
        </button>
      </Row>
      <p className="hint">
        <Info size={13} aria-hidden="true" /> PHLife Bank is an in-game wallet for game money. It isn&apos;t a real bank account and never holds real money.
      </p>
      <button
        className="btn secondary block"
        data-testid="settings-sign-out"
        onClick={async () => {
          await api.logout().catch(() => undefined);
          router.replace("/");
        }}
      >
        <LogOut size={16} aria-hidden="true" /> Sign out
      </button>
    </>
  );
}

