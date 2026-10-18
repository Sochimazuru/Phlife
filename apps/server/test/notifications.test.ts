// Notifications through the real HTTP + WebSocket stack: created only by events that committed, exactly once
// per event, with the ledger's amount, delivered live and readable later.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { NotificationDTO } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { bootServer, newPlayer } from "./helpers";
import { joinAs, sleep } from "./ws";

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

  it("a task paid while the worker is away is announced once, unread, with the ledger's amount", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await joinAs(srv);
    const t = (await poster.client.post<{ task: string }>("/api/tasks", { title: "Design a flyer", description: "A one-page flyer for a Saturday football match.", category: "design", reward: 2_000, days: 3 })).body.task;
    await worker.client.post("/api/tasks/apply", { taskId: t, note: "I design flyers for my church." });
    const mine = await poster.client.get<{ posted: { id: string; applications: { id: string }[] }[] }>("/api/tasks/mine");
    await poster.client.post("/api/tasks/accept", { taskId: t, applicationId: mine.body.posted.find((x) => x.id === t)!.applications[0]!.id });
    await worker.client.post("/api/tasks/submit", { taskId: t, submission: "Flyer done; posted in chat." });
    // Approving twice (a retry) pays once and announces once.
    await Promise.all([poster.client.post("/api/tasks/review", { taskId: t, decision: "approve" }), poster.client.post("/api/tasks/review", { taskId: t, decision: "approve" })]);
    const live = await worker.conn.wait("notice", (m) => m.n.kind === "ledger.task.payout");
    expect(live.n).toMatchObject({ category: "money", amount: 2_000, title: "Task payment", body: "Design a flyer", read: false, link: { app: "bank" } });
    const inbox = (await worker.client.get<Inbox>("/api/notifications")).body;
    expect(inbox.notifications.filter((x) => x.kind === "ledger.task.payout")).toHaveLength(1);
    const [row] = await srv.db.query<{ delta: number }>("SELECT delta FROM ledger WHERE user_id = $1 AND kind = 'task.payout'", [worker.userId]);
    expect(Number(row!.delta)).toBe(2_000);
    // The poster's own escrow payment isn't announced to anyone.
    expect((await poster.client.get<Inbox>("/api/notifications")).body.notifications.some((x) => x.kind.startsWith("ledger.task"))).toBe(false);
    worker.conn.ws.close();
  });

  it("a rent payment leaves a read receipt (signed ledger amount) that neither raises the badge nor pops up", async () => {
    const p = await joinAs(srv);
    const before = (await p.client.get<Inbox>("/api/notifications")).body.unread;
    expect((await p.client.post("/api/actions/pay_rent")).status).toBe(200);
    const inbox = (await p.client.get<Inbox>("/api/notifications")).body;
    const receipt = inbox.notifications.find((x) => x.kind === "ledger.rent.pay")!;
    const [row] = await srv.db.query<{ delta: number }>("SELECT delta FROM ledger WHERE user_id = $1 AND kind = 'rent.pay' ORDER BY id DESC LIMIT 1", [p.userId]);
    expect(receipt).toMatchObject({ category: "money", title: "Rent", read: true, amount: Number(row!.delta) });
    expect(receipt.amount!).toBeLessThan(0);
    expect(inbox.unread).toBe(before);
    // A refused second payment (prepaid limit reached) leaves no receipt.
    await p.client.post("/api/actions/pay_rent");
    await p.client.post("/api/actions/pay_rent");
    const rows = await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM ledger WHERE user_id = $1 AND kind = 'rent.pay'", [p.userId]);
    expect((await p.client.get<Inbox>("/api/notifications")).body.notifications.filter((x) => x.kind === "ledger.rent.pay")).toHaveLength(Number(rows[0]!.n));
    await sleep(300);
    expect(p.conn.messages.some((m) => m.t === "notice" && m.n.kind === "ledger.rent.pay")).toBe(false);
    p.conn.ws.close();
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
