"use client";

// Direct messages and people. Everything here is checked again by the server: who may message whom
// (Everyone / Friends only), blocks, the chat filter and rate limits. Only public names are shown.
import { ArrowDown, Check, ChevronLeft, MessageCircle, Send, ShieldOff, UserMinus, UserPlus, UsersRound, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CHAT_MAX, FILTER_MESSAGES, filterChat } from "@phlife/shared";
import { Panel } from "@/components/Panel";
import { ApiError, api, type DmThread, type DmThreadSummary, type FriendRef, type FriendState } from "@/lib/api";
import { useGame } from "@/lib/store";

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString("en-NG", { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString("en-NG", { day: "numeric", month: "short" });
};

/** Segmented control shared by Messages (Nearby / Direct). */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A live DM pushed over the realtime connection (see GameShell). */
export interface IncomingDm {
  id: string;
  from: string;
  fromName: string;
  text: string;
  at: string;
}

export function DirectPanel({ onClose, header, openWith, incoming, onSeen }: { onClose: () => void; header?: ReactNode; openWith?: { userId: string; name: string } | null; incoming: IncomingDm[]; onSeen?: () => void }) {
  const [threads, setThreads] = useState<DmThreadSummary[] | null>(null);
  const [current, setCurrent] = useState<{ userId: string; name: string } | null>(openWith ?? null);
  const load = useCallback(() => api.dmInbox().then((r) => setThreads(r.threads)).catch(() => setThreads([])), []);
  useEffect(() => {
    void load();
  }, [load, incoming.length]);
  useEffect(() => {
    if (openWith) setCurrent(openWith);
  }, [openWith]);
  useEffect(() => onSeen?.(), [onSeen, incoming.length]);

  if (current) return <DmConversation key={current.userId} who={current} incoming={incoming} onBack={() => (setCurrent(null), void load())} onClose={onClose} header={header} />;
  return (
    <Panel title="Messages" subtitle="Private conversations" icon={<MessageCircle size={20} />} onClose={onClose}>
      {header}
      {threads === null ? (
        <div className="stmt-loading" role="status" aria-label="Loading conversations">
          <span />
        </div>
      ) : threads.length === 0 ? (
        <div className="soon-card">
          <MessageCircle size={20} aria-hidden="true" />
          <div>
            <b>No conversations yet</b>
            <p className="hint" style={{ margin: "2px 0 0" }}>
              Tap a player&apos;s name tag, then Message. Some players only accept messages from friends.
            </p>
          </div>
        </div>
      ) : (
        <ul className="dm-list">
          {threads.map((t) => (
            <li key={t.userId}>
              <button className="dm-row" onClick={() => setCurrent({ userId: t.userId, name: t.name })}>
                <span className="dm-avatar" aria-hidden="true">
                  {t.name.charAt(0).toUpperCase()}
                </span>
                <span className="dm-main">
                  <b>{t.name}</b>
                  <small>
                    {t.lastMine ? "You: " : ""}
                    {t.last}
                  </small>
                </span>
                <span className="dm-meta">
                  <small>{when(t.at)}</small>
                  {t.unread > 0 && (
                    <span className="dm-unread" aria-label={`${t.unread} unread`}>
                      {t.unread}
                    </span>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

type Local = { id: string; mine: boolean; text: string; at: string; state?: "sending" | "failed" };

function DmConversation({ who, incoming, onBack, onClose, header }: { who: { userId: string; name: string }; incoming: IncomingDm[]; onBack: () => void; onClose: () => void; header?: ReactNode }) {
  const { toast, run } = useGame();
  const [thread, setThread] = useState<DmThread | null>(null);
  const [msgs, setMsgs] = useState<Local[]>([]);
  const [text, setText] = useState("");
  const [atBottom, setAtBottom] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const seenIncoming = useRef(incoming.length);

  const reload = useCallback(
    () =>
      api
        .dmThread(who.userId)
        .then((t) => {
          setThread(t);
          setMsgs(t.messages);
        })
        .catch((e) => setError(e instanceof ApiError ? e.message : "Couldn't load this conversation.")),
    [who.userId],
  );
  useEffect(() => {
    void reload();
  }, [reload]);
  // New messages from this person arrive over the realtime connection.
  useEffect(() => {
    const fresh = incoming.slice(seenIncoming.current).filter((m) => m.from === who.userId);
    seenIncoming.current = incoming.length;
    if (fresh.length) setMsgs((cur) => [...cur, ...fresh.map((m) => ({ id: m.id, mine: false, text: m.text, at: m.at }))]);
  }, [incoming, who.userId]);
  const toEnd = (smooth = false): void => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  useLayoutEffect(() => {
    if (atBottom) toEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow new messages only when already at the bottom
  }, [msgs.length]);

  async function send(e?: FormEvent, retry?: Local) {
    e?.preventDefault();
    const body = retry?.text ?? text;
    const f = filterChat(body);
    if (!f.ok) {
      if (f.reason !== "empty") toast("error", FILTER_MESSAGES[f.reason]);
      return;
    }
    const tmp: Local = retry ?? { id: `tmp-${Date.now()}`, mine: true, text: f.text, at: new Date().toISOString(), state: "sending" };
    setMsgs((cur) => (retry ? cur.map((m) => (m.id === retry.id ? { ...m, state: "sending" } : m)) : [...cur, tmp]));
    if (!retry) setText("");
    try {
      const r = await api.dmSend(who.userId, body);
      setMsgs((cur) => cur.map((m) => (m.id === tmp.id ? { id: r.message.id, mine: true, text: r.message.text, at: r.message.at } : m)));
    } catch (err) {
      setMsgs((cur) => cur.map((m) => (m.id === tmp.id ? { ...m, state: "failed" } : m)));
      toast("error", err instanceof ApiError ? err.message : "Message not sent.");
    }
  }

  const friend = thread?.with.friend ?? "none";
  const setFriend = (s: FriendState) => setThread((t) => (t ? { ...t, with: { ...t.with, friend: s } } : t));
  return (
    <Panel title={who.name} subtitle="Private conversation" icon={<MessageCircle size={20} />} onClose={onClose} fill>
      <div className="chat-wrap">
        {header}
        <div className="dm-head">
          <button className="link-btn small" onClick={onBack}>
            <ChevronLeft size={15} aria-hidden="true" /> All messages
          </button>
          <FriendButton userId={who.userId} name={who.name} state={friend} onChange={setFriend} />
        </div>
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        <div
          className="chat-log"
          ref={logRef}
          role="log"
          aria-live="polite"
          aria-label={`Messages with ${who.name}`}
          onScroll={() => {
            const el = logRef.current;
            if (el) setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
          }}
        >
          {thread && msgs.length === 0 && (
            <div className="chat-empty">
              <MessageCircle size={22} aria-hidden="true" />
              <b>Say hello to {who.name}</b>
              <span>Only the two of you can see this conversation.</span>
            </div>
          )}
          {msgs.map((m, i) => (
            <div key={m.id} className={`chat-item${m.mine ? " me" : ""}${i === 0 || msgs[i - 1]!.mine !== m.mine ? " first" : ""} last`}>
              <div className="chat-bubble" data-state={m.state}>
                <span className="sr-only">{m.mine ? "You" : who.name}: </span>
                {m.text}
              </div>
              {m.mine && m.state && (
                <small className={`dm-state${m.state === "failed" ? " failed" : ""}`}>
                  {m.state === "sending" ? (
                    "Sending…"
                  ) : (
                    <>
                      Not sent ·{" "}
                      <button className="link-btn small" onClick={() => void send(undefined, m)}>
                        Try again
                      </button>
                    </>
                  )}
                </small>
              )}
            </div>
          ))}
        </div>
        {!atBottom && (
          <button className="chat-jump" onClick={() => toEnd(true)}>
            <ArrowDown size={14} aria-hidden="true" /> Latest
          </button>
        )}
        {thread && !thread.with.canMessage ? (
          <p className="dm-blocked" role="status">
            {thread.with.reason}
          </p>
        ) : (
          <form className="chat-composer" onSubmit={send}>
            <label htmlFor="dm-input" className="sr-only">
              Message {who.name}
            </label>
            <input id="dm-input" value={text} onChange={(e) => setText(e.target.value)} maxLength={CHAT_MAX} placeholder="Message" autoComplete="off" enterKeyHint="send" />
            <button className="chat-send" disabled={!text.trim()} aria-label="Send">
              <Send size={17} aria-hidden="true" />
            </button>
          </form>
        )}
        <p className="chat-rules">
          No links or phone numbers.{" "}
          <button
            className="link-btn small"
            onClick={async () => {
              if (!window.confirm(`Block ${who.name}? Neither of you will be able to message the other.`)) return;
              const r = await run("block", () => api.block(who.userId, true));
              if (r) {
                toast("success", `${who.name} is blocked.`);
                onBack();
              }
            }}
          >
            <ShieldOff size={13} aria-hidden="true" /> Block
          </button>
        </p>
      </div>
    </Panel>
  );
}

/** Add friend / Requested / Accept / Friends (with unfriend). */
export function FriendButton({ userId, name, state, onChange }: { userId: string; name: string; state: FriendState; onChange: (s: FriendState) => void }) {
  const { toast } = useGame();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<{ state: FriendState }>, ok: string) => {
    setBusy(true);
    try {
      const r = await fn();
      onChange(r.state);
      toast("success", ok);
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "Couldn't update that.");
    } finally {
      setBusy(false);
    }
  };
  if (state === "friends")
    return (
      <button className="btn small secondary" disabled={busy} onClick={() => window.confirm(`Remove ${name} from your friends?`) && act(() => api.friendRemove(userId), `${name} removed from friends.`)}>
        <Check size={15} aria-hidden="true" /> Friends
      </button>
    );
  if (state === "requested")
    return (
      <button className="btn small secondary" disabled={busy} onClick={() => act(() => api.friendRemove(userId), "Request cancelled.")}>
        Requested · Cancel
      </button>
    );
  if (state === "incoming")
    return (
      <button className="btn small" disabled={busy} onClick={() => act(() => api.friendRespond(userId, true), `You and ${name} are now friends.`)}>
        <UserPlus size={15} aria-hidden="true" /> Accept request
      </button>
    );
  return (
    <button className="btn small" disabled={busy} onClick={() => act(() => api.friendRequest(userId), `Friend request sent to ${name}.`)}>
      <UserPlus size={15} aria-hidden="true" /> Add friend
    </button>
  );
}

/** People: friends, requests waiting for you, and requests you sent. */
export function PeopleApp({ onClose, onMessage, onProfile }: { onClose: () => void; onMessage: (p: FriendRef) => void; onProfile: (id: string) => void }) {
  const { toast } = useGame();
  const [data, setData] = useState<{ friends: FriendRef[]; incoming: FriendRef[]; outgoing: FriendRef[] } | null>(null);
  const load = useCallback(() => api.friends().then(setData).catch(() => setData({ friends: [], incoming: [], outgoing: [] })), []);
  useEffect(() => {
    void load();
  }, [load]);
  const respond = async (p: FriendRef, accept: boolean) => {
    try {
      await api.friendRespond(p.userId, accept);
      toast("success", accept ? `You and ${p.name} are now friends.` : "Request declined.");
      void load();
    } catch (e) {
      toast("error", e instanceof ApiError ? e.message : "Couldn't update that.");
    }
  };
  return (
    <Panel title="People" subtitle="Friends and requests" icon={<UsersRound size={20} />} onClose={onClose}>
      {data === null ? (
        <div className="stmt-loading" role="status" aria-label="Loading">
          <span />
        </div>
      ) : (
        <>
          {data.incoming.length > 0 && (
            <>
              <h3 className="section-title">Waiting for you</h3>
              <ul className="list">
                {data.incoming.map((p) => (
                  <li key={p.userId} className="row">
                    <button className="link-btn" onClick={() => onProfile(p.userId)}>
                      {p.name}
                    </button>
                    <span style={{ display: "flex", gap: 6 }}>
                      <button className="btn small" onClick={() => respond(p, true)}>
                        Accept
                      </button>
                      <button className="icon-btn" aria-label={`Decline ${p.name}`} onClick={() => respond(p, false)}>
                        <X size={16} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h3 className="section-title">Friends</h3>
          {data.friends.length === 0 ? (
            <p className="empty">No friends yet. Tap a player&apos;s name tag in the city, then Add friend.</p>
          ) : (
            <ul className="list">
              {data.friends.map((p) => (
                <li key={p.userId} className="row">
                  <button className="link-btn" onClick={() => onProfile(p.userId)}>
                    {p.name}
                  </button>
                  <span style={{ display: "flex", gap: 6 }}>
                    <button className="btn small secondary" onClick={() => onMessage(p)}>
                      <MessageCircle size={15} aria-hidden="true" /> Message
                    </button>
                    <button
                      className="icon-btn"
                      aria-label={`Remove ${p.name}`}
                      onClick={async () => {
                        if (!window.confirm(`Remove ${p.name} from your friends?`)) return;
                        await api.friendRemove(p.userId).catch(() => undefined);
                        void load();
                      }}
                    >
                      <UserMinus size={16} />
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {data.outgoing.length > 0 && (
            <>
              <h3 className="section-title">Requests you sent</h3>
              <ul className="list">
                {data.outgoing.map((p) => (
                  <li key={p.userId} className="row">
                    <span>{p.name}</span>
                    <button
                      className="btn small secondary"
                      onClick={async () => {
                        await api.friendRemove(p.userId).catch(() => undefined);
                        void load();
                      }}
                    >
                      Cancel
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="hint">Who can message you and visit your home: Settings → Privacy.</p>
        </>
      )}
    </Panel>
  );
}
