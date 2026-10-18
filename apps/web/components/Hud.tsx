"use client";

import { useEffect, useState } from "react";
import { ChevronRight, House, Volume2, VolumeX, MapPin, Moon, Smile, Sun, UsersRound, UtensilsCrossed, Wallet, Zap, Bell } from "lucide-react";
import { OUTFITS, formatNaira, isHungry, statusLine, watHour } from "@phlife/shared";
import type { NetStatus } from "@/game/net";
import { useGame } from "@/lib/store";
import { audio } from "@/lib/audio";
import { useAudioPrefs } from "@/lib/useAudio";

const STATUS_TEXT: Record<NetStatus, string> = {
  connecting: "Connecting",
  online: "Online",
  reconnecting: "Reconnecting",
  offline: "Offline",
};

function Need({ icon, label, value, low }: { icon: React.ReactNode; label: string; value: number; low: boolean }) {
  const color = low ? "var(--danger)" : value < 50 ? "var(--amber)" : "var(--accent)";
  return (
    <div className={`need${low ? " low" : ""}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}>
      {icon}
      <div className="bar">
        <div style={{ width: `${value}%`, background: color }} />
      </div>
      <span>{value}</span>
    </div>
  );
}

function useWatClock(offsetMs: number) {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() + offsetMs), 20_000);
    return () => clearInterval(id);
  }, [offsetMs]);
  const d = new Date(now + 60 * 60_000); // West Africa Time (UTC+1)
  const hh = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return { label: `${hh}:${mm}`, night: watHour(now) < 6 || watHour(now) >= 19 };
}

/** Expanded or collapsed status, remembered per device (expanded by default on wider screens). */
function useHudOpen(): [boolean, (v: boolean) => void] {
  const [open, setOpenState] = useState(true);
  useEffect(() => {
    try {
      const v = localStorage.getItem("phlife.hud");
      if (v === "0" || v === "1") setOpenState(v === "1");
      else if (window.matchMedia("(max-width: 640px)").matches) setOpenState(false);
    } catch {
      /* storage unavailable: keep the default */
    }
  }, []);
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try {
      localStorage.setItem("phlife.hud", v ? "1" : "0");
    } catch {
      /* ignore */
    }
  };
  return [open, setOpen];
}

export function Hud({ status, online, place, onOpenMe, onOpenWallet, notices = 0, onOpenNotices }: { status: NetStatus; online: number; place: string; onOpenMe: () => void; onOpenWallet?: () => void; notices?: number; onOpenNotices?: () => void }) {
  const { character: c, serverOffsetMs } = useGame();
  const hungry = isHungry(c.fullness);
  const outfit = OUTFITS.find((o) => o.id === c.outfit) ?? OUTFITS[0]!;
  const clock = useWatClock(serverOffsetMs);
  const rentOverdue = Date.parse(c.rentPaidUntil) < Date.now() + serverOffsetMs;
  // What you actually do, or the path you set out on: never a job you haven't had.
  const title = statusLine(c.xp, c.lifePath);
  const [open, setOpen] = useHudOpen();
  return (
    <header className="hud">
      <div className="hud-left">
      <div className="hud-id glass" data-open={open || undefined}>
        <button
          className="hud-toggle"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="hud-details"
          aria-label={open ? "Hide your status" : `Show your status: ${c.name}, ${formatNaira(c.cash)}`}
          data-testid="hud-toggle"
        >
          <span className="hud-avatar" style={{ background: `linear-gradient(140deg, ${outfit.top}, ${c.appearance.skin})` }} aria-hidden="true">
            <span>{c.name.trim().charAt(0).toUpperCase()}</span>
          </span>
          {(hungry || c.energy < 25 || c.mood < 25) && !open && <span className="hud-flag" aria-hidden="true" />}
        </button>
        <div id="hud-details" className="hud-details" inert={!open} aria-hidden={!open}>
          <div className="hud-details-inner">
            <span className="hud-who">
              <b>{c.name}</b>
              <small>{title}</small>
            </span>
            <span className="hud-sep first" aria-hidden="true" />
            <span className="hud-cash" aria-label={`Cash ${formatNaira(c.cash)}, fictional game money`}>
              <b>{formatNaira(c.cash)}</b>
              <small>
                <Wallet size={11} aria-hidden="true" /> game money
              </small>
            </span>
            <span className="hud-sep" aria-hidden="true" />
            <span className="needs">
              <Need icon={<Zap size={13} aria-hidden="true" />} label="Energy" value={c.energy} low={c.energy < 25} />
              <Need icon={<UtensilsCrossed size={13} aria-hidden="true" />} label={hungry ? "Fullness (hungry)" : "Fullness"} value={c.fullness} low={hungry} />
              <Need icon={<Smile size={13} aria-hidden="true" />} label={c.mood < 25 ? "Mood (low: earnings −10%)" : "Mood"} value={c.mood} low={c.mood < 25} />
            </span>
            <button className="hud-profile" onClick={onOpenMe} aria-label="Open your profile">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      <MusicButton />
      </div>
      <div className="hud-right">
        <div className="hud-status glass" role="status" aria-live="polite">
          <span className="stat place" title="Where you are">
            <MapPin size={14} aria-hidden="true" />
            <span>{place}</span>
          </span>
          <span className={`stat ${status}`}>
            <span className="dot" aria-hidden="true" />
            {status === "online" ? (
              <>
                <UsersRound size={14} aria-hidden="true" /> {online} <span className="sr-only">players in this room</span>
              </>
            ) : (
              STATUS_TEXT[status]
            )}
          </span>
          <span className="stat clock" title="West Africa Time">
            {clock.night ? <Moon size={14} aria-hidden="true" /> : <Sun size={14} aria-hidden="true" />}
            <span className="num">{clock.label}</span>
          </span>
        </div>
        {hungry && <span className="alert-pill">You&apos;re hungry: earnings −25%</span>}
        {c.mood < 25 && <span className="alert-pill amber">Low mood: earnings −10%. Relax, eat, or have fun.</span>}
        {onOpenNotices && (
          <button className="alert-pill wallet-pill notice-pill" onClick={onOpenNotices} aria-label={notices ? `Notifications: ${notices} new` : "Notifications"} data-testid="notices-btn">
            <Bell size={13} aria-hidden="true" />
            {notices > 0 ? <span className="notice-count num">{notices > 99 ? "99+" : notices}</span> : <span className="sr-only">Notifications</span>}
          </button>
        )}
        {onOpenWallet && (
          <button className="alert-pill wallet-pill" onClick={onOpenWallet} aria-label="Open wallet">
            <Wallet size={13} aria-hidden="true" /> Wallet
          </button>
        )}
        {rentOverdue && (
          <span className="alert-pill amber">
            <House size={13} aria-hidden="true" /> Rent overdue
          </span>
        )}
      </div>
    </header>
  );
}

/** Background music on/off (music only — sound effects keep their own setting). */
function MusicButton() {
  const prefs = useAudioPrefs();
  const on = prefs.music;
  const label = on ? "Mute background music" : "Enable background music";
  return (
    <button className="music-btn glass" data-on={on || undefined} onClick={() => audio.toggleMusic()} aria-label={label} aria-pressed={on} title={label} data-testid="music-toggle">
      <span className="music-ic" aria-hidden="true">
        {on ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </span>
    </button>
  );
}
