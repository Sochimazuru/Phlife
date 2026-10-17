"use client";

import { ArrowDown, Flag, MessageCircle, MoreHorizontal, Send, ShieldOff, UserRound, WifiOff, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { CHAT_MAX, FILTER_MESSAGES, filterChat } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import type { NetStatus } from "@/game/net";
import { api } from "@/lib/api";
import { useGame } from "@/lib/store";

export interface ChatLine {
  id: string;
  name: string;
  text: string;
  at: number;
}

const GAP_MS = 5 * 60_000; // a quiet gap this long starts a new time heading
const time = (t: number) => new Date(t).toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" });
function heading(t: number) {
  const d = new Date(t);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? `Today ${time(t)}` : `${d.toLocaleDateString("en-NG", { weekday: "short", day: "numeric", month: "short" })} ${time(t)}`;
}

/**
 * Room chat. Messages are written by players (or are short authored system notes); nothing is generated.
 * Server-side moderation, rate limits, blocking and reporting still apply.
 */
export function ChatPanel({
  onClose,
  lines,
  players,
  status,
  meId,
  room,
  onSend,
  onProfile,
  onDirect,
  header,
}: {
  /** Open a private conversation with a player. */
  onDirect?: (p: { userId: string; name: string }) => void;
  /** Rendered above the log (Messages: Nearby / Direct switch). */
  header?: React.ReactNode;
  onClose: () => void;
  lines: ChatLine[];
  players: { id: string; name: string }[];
  status: NetStatus;
  meId: string;
  /** Human-readable name of the room ("Port Harcourt", "Pulse Lounge"). */
  room?: string;
  onSend: (text: string) => void;
  onProfile?: (id: string) => void;
}) {
  const { toast, run } = useGame();
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<{ id: string; name: string; text?: string } | null>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [unseen, setUnseen] = useState(0);
  const logRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seen = useRef(lines.length);

  const scrollToEnd = (smooth = false): void => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  };

  // Start at the latest message.
  // Braces matter: scrollTo() may return a Promise in newer browsers, which React would call as a cleanup.
  useLayoutEffect(() => {
    scrollToEnd();
  }, []);
  // New messages: follow them if you're at the bottom (or wrote them); otherwise count them.
  useEffect(() => {
    const added = lines.length - seen.current;
    seen.current = lines.length;
    if (added <= 0) return;
    const mine = lines.at(-1)?.id === meId;
    if (atBottom || mine) {
      requestAnimationFrame(() => scrollToEnd(true));
      setUnseen(0);
    } else setUnseen((u) => u + added);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to new lines
  }, [lines.length]);

  const onScroll = () => {
    const el = logRef.current;
    if (!el) return;
    const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setAtBottom(bottom);
    if (bottom) setUnseen(0);
  };

  function submit(e: FormEvent) {
    e.preventDefault();
    const f = filterChat(text);
    if (!f.ok) {
      if (f.reason !== "empty") toast("error", FILTER_MESSAGES[f.reason]);
      return;
    }
    onSend(text);
    setText("");
    inputRef.current?.focus();
  }

  async function block(p: { id: string; name: string }) {
    if (!window.confirm(`Block ${p.name}? You won't see their messages, and they won't see yours.`)) return;
    const r = await run("block", () => api.block(p.id, true));
    if (r) toast("success", `${p.name} is blocked. You can undo this in your profile.`);
    setSelected(null);
  }

  async function report(p: { id: string; name: string; text?: string }, reason: string) {
    const r = await run("report", () => api.report(p.id, reason, p.text));
    if (r) toast("success", r.message);
    setSelected(null);
  }

  const online = status === "online";
  const count = players.length + 1;
  const left = CHAT_MAX - text.length;

  return (
    <Panel title="Chat" subtitle={`${room ?? "This room"} · ${count} ${count === 1 ? "person" : "people"} here`} icon={<MessageCircle size={20} />} onClose={onClose} fill>
      <div className="chat-wrap">
        {header}
        {!online && (
          <p className="chat-status" role="status">
            <WifiOff size={14} aria-hidden="true" /> {status === "offline" ? "You're offline. Messages will send once you're back." : "Reconnecting…"}
          </p>
        )}
        <div className="chat-log" ref={logRef} onScroll={onScroll} role="log" aria-live="polite" aria-label="Messages">
          {lines.length === 0 ? (
            <div className="chat-empty">
              <MessageCircle size={22} aria-hidden="true" />
              <b>It&apos;s quiet here</b>
              <span>Say hello. Everyone in this room will see it.</span>
            </div>
          ) : (
            lines.map((l, i) => {
              const prev = lines[i - 1];
              const next = lines[i + 1];
              const newTime = !prev || l.at - prev.at > GAP_MS;
              if (l.id === "system")
                return (
                  <div key={`${l.at}-${i}`}>
                    {newTime && <p className="chat-time">{heading(l.at)}</p>}
                    <p className="chat-system">{l.text}</p>
                  </div>
                );
              const mine = l.id === meId;
              const first = newTime || !prev || prev.id !== l.id;
              const last = !next || next.id !== l.id || next.at - l.at > GAP_MS;
              return (
                <div key={`${l.at}-${i}`} className={`chat-item${mine ? " me" : ""}${first ? " first" : ""}${last ? " last" : ""}`}>
                  {newTime && <p className="chat-time">{heading(l.at)}</p>}
                  {first && !mine && (
                    <button className="chat-who" onClick={() => setSelected({ id: l.id, name: l.name, text: l.text })} aria-label={`${l.name}: profile and safety options`}>
                      {l.name}
                    </button>
                  )}
                  <div className="chat-bubble" title={time(l.at)}>
                    <span className="sr-only">{mine ? "You" : l.name} at {time(l.at)}: </span>
                    {l.text}
                  </div>
                </div>
              );
            })
          )}
        </div>
        {unseen > 0 && (
          <button className="chat-jump" onClick={() => scrollToEnd(true)}>
            <ArrowDown size={14} aria-hidden="true" /> {unseen} new message{unseen === 1 ? "" : "s"}
          </button>
        )}

        {selected && (
          <div className="chat-sheet" role="group" aria-label={`Options for ${selected.name}`}>
            <div className="chat-sheet-head">
              <b>{selected.name}</b>
              <button className="icon-btn" onClick={() => setSelected(null)} aria-label="Close options">
                <X size={16} />
              </button>
            </div>
            {onProfile && (
              <button className="sheet-item" onClick={() => onProfile(selected.id)}>
                <UserRound size={16} aria-hidden="true" /> View profile
              </button>
            )}
            {onDirect && (
              <button className="sheet-item" onClick={() => (onDirect({ userId: selected.id, name: selected.name }), setSelected(null))}>
                <MessageCircle size={16} aria-hidden="true" /> Message privately
              </button>
            )}
            <button className="sheet-item" onClick={() => report(selected, "harassment")}>
              <Flag size={16} aria-hidden="true" /> Report harassment
            </button>
            <button className="sheet-item" onClick={() => report(selected, "spam")}>
              <Flag size={16} aria-hidden="true" /> Report spam or a scam
            </button>
            <button className="sheet-item danger" onClick={() => block(selected)}>
              <ShieldOff size={16} aria-hidden="true" /> Block
            </button>
          </div>
        )}

        <form className="chat-composer" onSubmit={submit}>
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            ref={inputRef}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={CHAT_MAX}
            placeholder={online ? "Message" : "Waiting for connection…"}
            disabled={!online}
            autoComplete="off"
            enterKeyHint="send"
          />
          {left <= 20 && <span className="chat-left num" aria-live="polite">{left}</span>}
          <button className="chat-send" disabled={!online || !text.trim()} aria-label="Send">
            <Send size={17} aria-hidden="true" />
          </button>
        </form>
        <p className="chat-rules">No links or phone numbers. Tap a name to report or block.</p>

        {players.length > 0 && (
          <details className="chat-people">
            <summary>
              People here <span className="pill">{players.length}</span>
            </summary>
            <ul>
              {players.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <button className="icon-btn" onClick={() => setSelected(p)} aria-label={`Options for ${p.name}`}>
                    <MoreHorizontal size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  );
}
