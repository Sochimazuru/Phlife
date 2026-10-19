// Realtime client: tickets, reconnects with backoff, throttled movement.
import type { ClientMessage, ServerMessage } from "@phlife/shared";
import { api } from "@/lib/api";

export type NetStatus = "connecting" | "online" | "reconnecting" | "offline";

type Listener = (msg: ServerMessage) => void;

export function wsUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_WS_URL;
  if (explicit) return explicit;
  const proto = location.protocol === "https:" ? "wss" : "ws";
  const port = process.env.NEXT_PUBLIC_WS_PORT || "2567";
  return `${proto}://${location.hostname}:${port}/ws`;
}

export class RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Set<Listener>();
  private statusListeners = new Set<(s: NetStatus) => void>();
  private attempts = 0;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private lastMoveSent = 0;
  private pendingMove: { x: number; y: number } | null = null;
  private moveTimer: ReturnType<typeof setTimeout> | null = null;
  status: NetStatus = "connecting";
  you: string | null = null;

  on(fn: Listener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onStatus(fn: (s: NetStatus) => void) {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }

  private setStatus(s: NetStatus) {
    this.status = s;
    for (const fn of this.statusListeners) fn(s);
  }

  async connect() {
    this.stopped = false;
    this.setStatus(this.attempts === 0 ? "connecting" : "reconnecting");
    let ticket: string;
    try {
      ticket = (await api.ticket()).ticket;
    } catch {
      return this.scheduleRetry();
    }
    if (this.stopped) return;
    const ws = new WebSocket(`${wsUrl()}?ticket=${encodeURIComponent(ticket)}`);
    this.ws = ws;
    // The server's close code, from its "bye" message: proxies may strip it from the close frame (1005).
    let byeCode: number | null = null;
    ws.onmessage = (ev) => {
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      if (msg.t === "bye") byeCode = msg.code;
      if (msg.t === "welcome") {
        this.you = msg.you;
        this.attempts = 0;
        this.setStatus("online");
      }
      for (const fn of this.listeners) fn(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.stopped || (byeCode ?? ev.code) === 4000) {
        this.setStatus("offline");
        return;
      }
      this.scheduleRetry();
    };
  }

  private scheduleRetry() {
    if (this.stopped) return;
    this.attempts += 1;
    this.setStatus(this.attempts > 6 ? "offline" : "reconnecting");
    const delay = Math.min(15_000, 500 * 2 ** Math.min(this.attempts, 5));
    this.retryTimer = setTimeout(() => void this.connect(), delay);
  }

  send(msg: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  /** Throttled to 20 messages/second; the latest position always gets sent. */
  move(x: number, y: number) {
    this.pendingMove = { x: Math.round(x), y: Math.round(y) };
    if (this.moveTimer) return;
    const wait = Math.max(0, 50 - (performance.now() - this.lastMoveSent));
    this.moveTimer = setTimeout(() => {
      this.moveTimer = null;
      if (!this.pendingMove) return;
      this.send({ t: "move", ...this.pendingMove });
      this.pendingMove = null;
      this.lastMoveSent = performance.now();
    }, wait);
  }

  chat(text: string) {
    this.send({ t: "chat", text });
  }

  close() {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.moveTimer) clearTimeout(this.moveTimer);
    this.ws?.close(1000);
    this.ws = null;
    this.setStatus("offline");
  }
}
