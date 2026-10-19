import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SPAWN, TILE, isWalkable } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { signTicket } from "../src/auth/sessions";
import { TEST_SECRET, bootServer, newPlayer } from "./helpers";
import { Conn } from "./ws";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

const wsUrl = () => srv.url.replace("http", "ws") + "/ws";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function joinAs(name?: string) {
  const p = await newPlayer(srv.url, name);
  // These tests exercise the street: start as a returning player standing at the spawn point.
  await srv.db.query("UPDATE characters SET last_space = 'city', pos_x = $2, pos_y = $3 WHERE user_id = $1", [p.userId, SPAWN.x, SPAWN.y]);
  const { body } = await p.client.get<{ ticket: string }>("/api/realtime/ticket");
  const conn = await Conn.open(`${wsUrl()}?ticket=${encodeURIComponent(body.ticket)}`);
  const welcome = await conn.wait("welcome");
  return { ...p, conn, welcome };
}

describe("realtime rooms", () => {
  it("rejects missing, forged and expired tickets", async () => {
    const none = await Conn.open(wsUrl());
    expect((await none.waitClose()).code).toBe(4001);
    const forged = await Conn.open(`${wsUrl()}?ticket=${encodeURIComponent(signTicket("00000000-0000-0000-0000-000000000000", "wrong-secret"))}`);
    expect((await forged.waitClose()).code).toBe(4001);
    const expired = await Conn.open(`${wsUrl()}?ticket=${encodeURIComponent(signTicket("00000000-0000-0000-0000-000000000000", TEST_SECRET, Date.now() - 120_000))}`);
    expect((await expired.waitClose()).code).toBe(4001);
  });

  it("gives an invalid ticket nothing but the 4001 bye: no welcome, no players, no effect on the room", async () => {
    const watcher = await joinAs();
    const tickets = ["", "forged", signTicket("00000000-0000-0000-0000-000000000000", "wrong-secret"), signTicket(watcher.userId, "wrong-secret")];
    for (const t of tickets) {
      const bad = await Conn.open(`${wsUrl()}${t ? `?ticket=${encodeURIComponent(t)}` : ""}`);
      // A proxy may strip the close frame's code (the client then sees 1005); the bye message carries it.
      bad.send({ t: "chat", text: "should go nowhere" });
      bad.send({ t: "move", x: SPAWN.x + 4, y: SPAWN.y });
      expect((await bad.waitClose()).code).toBe(4001);
      expect(bad.messages).toEqual([{ t: "bye", code: 4001, reason: "invalid ticket" }]);
    }
    // The watcher (and, for the forged ticket naming them, the watcher's own session) is untouched.
    await sleep(200);
    expect(watcher.conn.closed).toBeNull();
    expect(watcher.conn.messages.filter((m) => m.t === "join" || m.t === "chat" || m.t === "bye")).toEqual([]);
    watcher.conn.send({ t: "ping", at: 7 });
    await watcher.conn.wait("pong", (m) => m.at === 7);
    watcher.conn.ws.close();
  });

  it("says why it replaced a connection in a bye message (4000), so clients don't fight for the session", async () => {
    const a = await joinAs();
    const again = await Conn.open(`${wsUrl()}?ticket=${encodeURIComponent((await a.client.get<{ ticket: string }>("/api/realtime/ticket")).body.ticket)}`);
    await again.wait("welcome");
    expect((await a.conn.waitClose()).code).toBe(4000);
    expect(a.conn.messages.at(-1)).toEqual({ t: "bye", code: 4000, reason: "connected elsewhere" });
    again.ws.close();
  });

  it("refuses connections from foreign origins", async () => {
    await expect(Conn.open(wsUrl(), { origin: "https://evil.example" })).rejects.toThrow(/403/);
  });

  it("lets players see each other join, move and leave", async () => {
    const a = await joinAs();
    const b = await joinAs();
    expect(b.welcome.players.map((p) => p.id)).toContain(a.userId);
    const joined = await a.conn.wait("join", (m) => m.player.id === b.userId);
    expect(joined.player).toMatchObject({ name: b.name, x: SPAWN.x, y: SPAWN.y });

    await sleep(120);
    a.conn.send({ t: "move", x: SPAWN.x, y: SPAWN.y - 12 });
    const snap = await b.conn.wait("snap", (m) => m.p.some(([id, , y]) => id === a.userId && y === SPAWN.y - 12));
    expect(snap.p.length).toBeGreaterThanOrEqual(2);

    b.conn.ws.close();
    await a.conn.wait("leave", (m) => m.id === b.userId);
    a.conn.ws.close();
  });

  it("accepts normal walking even when messages arrive bunched together", async () => {
    const a = await joinAs();
    await sleep(300);
    // Five ~100 ms steps at walking speed (14 px each, as seen from a real client) delivered back-to-back,
    // as a congested network would. A per-message speed check rejects these; the budget must not.
    for (let i = 1; i <= 5; i++) a.conn.send({ t: "move", x: SPAWN.x, y: SPAWN.y - 14 * i });
    await sleep(250);
    expect(a.conn.messages.some((m) => m.t === "correct")).toBe(false);
    a.conn.ws.close();
  });

  it("still rejects sustained over-speed", async () => {
    const a = await joinAs();
    await sleep(100);
    // 20 px every 50 ms = 400 px/s, well over MOVE_SPEED × slack, along the open promenade.
    let x = SPAWN.x;
    for (let i = 0; i < 40; i++) {
      x -= 20;
      a.conn.send({ t: "move", x, y: SPAWN.y });
      await sleep(50);
    }
    expect(a.conn.messages.some((m) => m.t === "correct")).toBe(true);
    a.conn.ws.close();
  });

  it("corrects teleports and moves into water or buildings", async () => {
    const a = await joinAs();
    await sleep(100);
    a.conn.send({ t: "move", x: SPAWN.x + 600, y: SPAWN.y });
    expect(await a.conn.wait("correct")).toMatchObject({ x: SPAWN.x, y: SPAWN.y });
    a.conn.messages.length = 0;
    await sleep(100);
    // Within the speed limit, but into the creek beside the jetty.
    const creek = { x: Math.round(107.9 * TILE), y: Math.round(150.2 * TILE) }; // ~210 px: inside the 1 s speed allowance (222 px)
    expect(isWalkable(creek.x, creek.y)).toBe(false);
    await sleep(1500);
    a.conn.send({ t: "move", ...creek });
    expect(await a.conn.wait("correct")).toMatchObject({ x: SPAWN.x, y: SPAWN.y });
    a.conn.messages.length = 0;
    a.conn.send({ t: "move", x: "NaN", y: 1 });
    expect((await a.conn.wait("error")).code).toBe("bad_message");
    a.conn.ws.close();
  });

  it("delivers filtered chat, enforces rate limits and respects blocks", async () => {
    const a = await joinAs();
    const b = await joinAs();
    const c = await joinAs();
    a.conn.send({ t: "chat", text: "  Good evening, neighbours!  " });
    expect(await b.conn.wait("chat", (m) => m.id === a.userId)).toMatchObject({ name: a.name, text: "Good evening, neighbours!" });

    a.conn.send({ t: "chat", text: "check www.example.com" });
    expect((await a.conn.wait("error", (m) => m.code === "chat_link")).message).toMatch(/Links/);

    // b blocks a: b stops receiving a's messages, c still does.
    await b.client.post("/api/social/block", { userId: a.userId, block: true });
    a.conn.send({ t: "chat", text: "second message" });
    await c.conn.wait("chat", (m) => m.text === "second message");
    await sleep(150);
    expect(b.conn.messages.some((m) => m.t === "chat" && m.text === "second message")).toBe(false);
    // Blocking works both ways: a no longer receives b's messages either.
    b.conn.send({ t: "chat", text: "from the blocker" });
    await c.conn.wait("chat", (m) => m.text === "from the blocker");
    await sleep(150);
    expect(a.conn.messages.some((m) => m.t === "chat" && m.text === "from the blocker")).toBe(false);

    for (let i = 0; i < 5; i++) a.conn.send({ t: "chat", text: `spam ${i}` });
    await a.conn.wait("error", (m) => m.code === "chat_rate");

    // Chatting counts towards the "Hello neighbours" mission.
    await sleep(100);
    const [row] = await srv.db.query<{ chats: number }>("SELECT (stats->>'chats')::int AS chats FROM characters WHERE user_id = $1", [a.userId]);
    expect(Number(row!.chats)).toBeGreaterThanOrEqual(2);
    for (const x of [a, b, c]) x.conn.ws.close();
  });

  it("replaces an older connection for the same user and pushes outfit changes", async () => {
    const a = await joinAs();
    const watcher = await joinAs();
    const { body } = await a.client.get<{ ticket: string }>("/api/realtime/ticket");
    const second = await Conn.open(`${wsUrl()}?ticket=${encodeURIComponent(body.ticket)}`);
    await second.wait("welcome");
    expect((await a.conn.waitClose()).code).toBe(4000);

    await a.client.post("/api/actions/buy_outfit", { outfitId: "hivis" });
    await a.client.post("/api/actions/equip_outfit", { outfitId: "hivis" });
    expect(await watcher.conn.wait("look", (m) => m.id === a.userId)).toMatchObject({ outfit: "hivis" });
    second.ws.close();
    watcher.conn.ws.close();
  });
});
