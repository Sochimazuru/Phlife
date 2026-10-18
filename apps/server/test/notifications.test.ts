// Notifications through the real HTTP + WebSocket stack: created only by events that committed, exactly once
// per event, with the ledger's amount, delivered live and readable later.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NotificationDTO } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { bootServer, newPlayer } from "./helpers";
import { joinAs } from "./ws";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

type Inbox = { notifications: NotificationDTO[]; unread: number };
let n = 0;
const rid = () => `nreq-${Date.now()}-${n++}`;

describe("notifications", () => {
  it("announces a received transfer once, with the ledger amount, and pushes it live", async () => {
    const a = await newPlayer(srv.url);
    const b = await joinAs(srv);
    const requestId = rid();
    const sent = await a.client.post<{ receipt: { reference: string } }>("/api/bank/transfer", { to: b.name, amount: 2_345, note: "chaw money", requestId });
    expect(sent.status).toBe(200);
    // Live: the recipient's connection gets it without asking.
    const live = await b.conn.wait("notice", (m) => m.n.kind === "transfer.in");
    expect(live.n).toMatchObject({ category: "money", amount: 2_345, link: { app: "bank" } });
    expect(live.n.title).toContain(a.name);
    expect(live.n.body).toContain(sent.body.receipt.reference);
    // A retried request (same request id) returns the original receipt and creates nothing new.
    await a.client.post("/api/bank/transfer", { to: b.name, amount: 2_345, note: "chaw money", requestId });
    const inbox = (await b.client.get<Inbox>("/api/notifications")).body;
    expect(inbox.notifications.filter((x) => x.kind === "transfer.in")).toHaveLength(1);
    // The amount is exactly what the ledger credited.
    const [row] = await srv.db.query<{ delta: number }>("SELECT delta FROM ledger WHERE user_id = $1 AND kind = 'transfer.in' ORDER BY id DESC LIMIT 1", [b.userId]);
    expect(Number(row!.delta)).toBe(inbox.notifications.find((x) => x.kind === "transfer.in")!.amount);
    // The sender isn't told they received anything.
    expect((await a.client.get<Inbox>("/api/notifications")).body.notifications.some((x) => x.kind === "transfer.in")).toBe(false);
    b.conn.ws.close();
  });

  it("never announces money that didn't arrive", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await srv.db.query("UPDATE characters SET cash = 100 WHERE user_id = $1", [a.userId]);
    const r = await a.client.post("/api/bank/transfer", { to: b.name, amount: 5_000, requestId: rid() });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await b.client.get<Inbox>("/api/notifications")).body.notifications).toHaveLength(0);
  });

  it("friend requests notify the other player; answering clears it and tells the requester", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await a.client.post("/api/friends/request", { userId: b.userId });
    await a.client.post("/api/friends/request", { userId: b.userId }); // repeat: still one request, one notice
    let inbox = (await b.client.get<Inbox>("/api/notifications")).body;
    const req = inbox.notifications.filter((x) => x.kind === "friend.request");
    expect(req).toHaveLength(1);
    expect(req[0]).toMatchObject({ category: "social", read: false, link: { app: "people", detail: a.userId } });
    expect(inbox.unread).toBe(1);
    await b.client.post("/api/friends/respond", { userId: a.userId, accept: true });
    inbox = (await b.client.get<Inbox>("/api/notifications")).body;
    expect(inbox.unread).toBe(0);
    const back = (await a.client.get<Inbox>("/api/notifications")).body.notifications;
    expect(back.filter((x) => x.kind === "friend.accepted")).toHaveLength(1);
  });

  it("messages collapse into one entry per sender and clear when the conversation is read", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    for (const text of ["wida", "make we cap later", "I dey H"]) expect((await a.client.post("/api/dm", { to: b.userId, text })).status).toBe(201);
    let inbox = (await b.client.get<Inbox>("/api/notifications")).body;
    const dms = inbox.notifications.filter((x) => x.kind === "dm");
    expect(dms).toHaveLength(1);
    expect(dms[0]).toMatchObject({ body: "I dey H", read: false, link: { app: "chat", detail: a.userId } });
    expect((await a.client.get<Inbox>("/api/notifications")).body.notifications.some((x) => x.kind === "dm")).toBe(false);
    await b.client.get(`/api/dm/thread?with=${a.userId}`);
    inbox = (await b.client.get<Inbox>("/api/notifications")).body;
    expect(inbox.notifications.find((x) => x.kind === "dm")!.read).toBe(true);
  });

  it("a paid shift is recorded with its pay; mark-all-read clears the count", async () => {
    const p = await newPlayer(srv.url);
    const r = await p.client.post<{ character: { cash: number } }>("/api/actions/work_shift");
    expect(r.status).toBe(200);
    const inbox = (await p.client.get<Inbox>("/api/notifications")).body;
    const shift = inbox.notifications.find((x) => x.kind === "shift.paid")!;
    expect(shift.category).toBe("jobs");
    const [row] = await srv.db.query<{ delta: number }>("SELECT delta FROM ledger WHERE user_id = $1 AND kind = 'job.pay' ORDER BY id DESC LIMIT 1", [p.userId]);
    expect(shift.amount).toBe(Number(row!.delta));
    expect((await p.client.post<{ unread: number }>("/api/notifications/read", { all: true })).body.unread).toBe(0);
    expect((await p.client.post("/api/notifications/read", { ids: ["not a number"] })).status).toBe(400);
  });
});
