import WebSocket from "ws";
import { SPAWN, type ServerMessage } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { newPlayer } from "./helpers";

export class Conn {
  readonly messages: ServerMessage[] = [];
  private waiters: { pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }[] = [];
  closed: { code: number; reason: string } | null = null;
  private closeWaiters: ((c: { code: number }) => void)[] = [];

  constructor(readonly ws: WebSocket) {
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString()) as ServerMessage;
      this.messages.push(m);
      this.waiters = this.waiters.filter((w) => (w.pred(m) ? (w.resolve(m), false) : true));
    });
    ws.on("close", (code, reason) => {
      this.closed = { code, reason: reason.toString() };
      for (const w of this.closeWaiters) w(this.closed);
    });
  }

  static async open(url: string, headers: Record<string, string> = { origin: "http://localhost:3000" }) {
    const ws = new WebSocket(url, { headers });
    const conn = new Conn(ws);
    await new Promise<void>((resolve, reject) => {
      ws.once("open", () => resolve());
      ws.once("error", reject);
    });
    return conn;
  }

  wait<T extends ServerMessage["t"]>(t: T, pred: (m: Extract<ServerMessage, { t: T }>) => boolean = () => true, ms = 3000) {
    const existing = this.messages.find((m) => m.t === t && pred(m as Extract<ServerMessage, { t: T }>));
    if (existing) return Promise.resolve(existing as Extract<ServerMessage, { t: T }>);
    return new Promise<Extract<ServerMessage, { t: T }>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${t}`)), ms);
      this.waiters.push({
        pred: (m) => m.t === t && pred(m as Extract<ServerMessage, { t: T }>),
        resolve: (m) => {
          clearTimeout(timer);
          resolve(m as Extract<ServerMessage, { t: T }>);
        },
      });
    });
  }

  waitClose(ms = 3000) {
    if (this.closed) return Promise.resolve(this.closed);
    return new Promise<{ code: number }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout waiting for close")), ms);
      this.closeWaiters.push((c) => {
        clearTimeout(timer);
        resolve(c);
      });
    });
  }

  send(m: unknown) {
    this.ws.send(JSON.stringify(m));
  }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Register a player and open their realtime connection. By default they start on the street at the spawn
 *  point (like a returning player); pass { home: true } to get the new-player home start. */
export async function joinAs(srv: RunningServer, name?: string, opts: { home?: boolean } = {}) {
  const p = await newPlayer(srv.url, name);
  if (!opts.home) await srv.db.query("UPDATE characters SET last_space = 'city', pos_x = $2, pos_y = $3 WHERE user_id = $1", [p.userId, SPAWN.x, SPAWN.y]);
  const conn = await connect(srv, p.client);
  const welcome = await conn.wait("welcome");
  return { ...p, conn, welcome };
}

export async function connect(srv: RunningServer, client: { get: <T>(p: string) => Promise<{ body: T }> }) {
  const { body } = await client.get<{ ticket: string }>("/api/realtime/ticket");
  return Conn.open(`${srv.url.replace("http", "ws")}/ws?ticket=${encodeURIComponent(body.ticket)}`);
}
