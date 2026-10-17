"use client";

import { createContext, useContext, useEffect, useId, useRef, type ReactNode } from "react";
import { ChevronLeft, MessageSquareQuote, Timer, X } from "lucide-react";

/** When a panel renders inside the phone, it becomes an app screen with a back-to-home bar. */
export const PhoneScreen = createContext<{ onHome: () => void } | null>(null);

/** Accessible bottom sheet (mobile) / drawer (desktop). Esc closes; focus moves into the panel. */
export function Panel({
  title,
  subtitle,
  icon,
  tone,
  onClose,
  children,
  compact,
  fill,
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  /** Icon tile colour (defaults to the accent). */
  tone?: string;
  onClose: () => void;
  children: ReactNode;
  /** Shorter sheet that leaves most of the world visible (map mode). */
  compact?: boolean;
  /** The body manages its own scrolling (chat: log scrolls, composer stays put). */
  fill?: boolean;
}) {
  const phone = useContext(PhoneScreen);
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => prev?.focus?.();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (phone) {
    return (
      <section ref={ref} className="phone-app" aria-labelledby={titleId}>
        <div className="phone-app-head">
          <button ref={closeRef} className="phone-back" onClick={phone.onHome} aria-label="Back to home screen">
            <ChevronLeft size={20} aria-hidden="true" /> Home
          </button>
          <h2 id={titleId}>{title}</h2>
          <span style={{ width: 64 }} aria-hidden="true" />
        </div>
        {subtitle && <p className="phone-app-sub">{subtitle}</p>}
        <div className={`phone-app-body${fill ? " fill" : ""}`}>{children}</div>
      </section>
    );
  }
  return (
    <section ref={ref} className={`panel${compact ? " compact" : ""}${fill ? " fill" : ""}`} role="dialog" aria-modal="false" aria-labelledby={titleId}>
      <div className="panel-head">
        {icon && (
          <span className="panel-icon" aria-hidden="true" style={tone ? { background: tone, color: "#fff" } : undefined}>
            {icon}
          </span>
        )}
        <h2 id={titleId}>
          {title}
          {subtitle && <span className="sub">{subtitle}</span>}
        </h2>
        <button ref={closeRef} className="close-btn" onClick={onClose} aria-label="Close panel">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className={`panel-body${fill ? " fill" : ""}`}>{children}</div>
    </section>
  );
}

export function Npc({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="npc">
      <span className="npc-ic" aria-hidden="true">
        <MessageSquareQuote size={17} />
      </span>
      <div>
        <b>{name}</b>
        {children}
      </div>
    </div>
  );
}

export function Cooldown({ until, now, label }: { until?: string; now: number; label: string }) {
  if (!until) return null;
  const ms = Date.parse(until) - now;
  if (ms <= 0) return null;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return (
    <p className="hint" role="status" style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <Timer size={14} aria-hidden="true" /> {label} in {m}:{String(s).padStart(2, "0")}
    </p>
  );
}
