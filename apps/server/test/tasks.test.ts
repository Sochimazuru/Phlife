// Community tasks with escrow: funds are reserved at publication, paid exactly once, refunded only when the
// state allows it, and every balance agrees with the ledger.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { settleOverdue } from "../src/services/tasks";
import { bootServer, newPlayer } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

type P = Awaited<ReturnType<typeof newPlayer>>;
const cash = async (p: P) => (await p.client.get<{ character: { cash: number } }>("/api/character")).body.character.cash;
const post = (p: P, path: string, body: unknown) => p.client.post<{ task?: string; message?: string; error?: { code: string } }>(path, body);
const task = { title: "Design a flyer", description: "A one-page flyer for a Saturday football match.", category: "design", reward: 2_000, days: 3 };

async function ledgerMatches(p: P) {
  const [l] = await srv.db.query<{ balance_after: number }>("SELECT balance_after FROM ledger WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [p.userId]);
  expect(Number(l!.balance_after)).toBe(await cash(p));
}

async function appliedAndChosen(poster: P, worker: P) {
  const r = await post(poster, "/api/tasks", task);
  const id = r.body.task!;
  expect((await post(worker, "/api/tasks/apply", { taskId: id, note: "I design flyers for my church." })).status).toBe(200);
  const mine = await poster.client.get<{ posted: { id: string; applications: { id: string; name: string }[] }[] }>("/api/tasks/mine");
  const app = mine.body.posted.find((t) => t.id === id)!.applications[0]!;
  expect(app.name).toBe(worker.name);
  expect((await post(poster, "/api/tasks/accept", { taskId: id, applicationId: app.id })).status).toBe(200);
  return id;
}

describe("community tasks", () => {
  it("reserves the reward at publication and refuses rewards the poster can't cover", async () => {
    const poster = await newPlayer(srv.url);
    const before = await cash(poster);
    const r = await post(poster, "/api/tasks", task);
    expect(r.status).toBe(201);
    expect(await cash(poster)).toBe(before - task.reward);
    await ledgerMatches(poster);
    const tooMuch = await post(poster, "/api/tasks", { ...task, reward: before }); // more than is left
    expect(tooMuch.status).toBe(400);
    expect(tooMuch.body.error!.code).toBe("insufficient_funds");
    for (const reward of [100, 10_000_000, 2_000.5]) expect((await post(poster, "/api/tasks", { ...task, reward })).status).toBe(400);
  });

  it("runs the full flow: apply → choose → submit → approve, paying the worker once", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await newPlayer(srv.url);
    const w0 = await cash(worker);
    const id = await appliedAndChosen(poster, worker);
    // Only the chosen worker can submit; only the poster can review.
    const outsider = await newPlayer(srv.url);
    expect((await post(outsider, "/api/tasks/submit", { taskId: id, submission: "Here it is" })).status).toBe(403);
    expect((await post(worker, "/api/tasks/submit", { taskId: id, submission: "Flyer done; posted in chat." })).status).toBe(200);
    expect((await post(worker, "/api/tasks/review", { taskId: id, decision: "approve" })).status).toBe(403);
    // Two approvals racing: exactly one pays.
    const [a, b] = await Promise.all([post(poster, "/api/tasks/review", { taskId: id, decision: "approve" }), post(poster, "/api/tasks/review", { taskId: id, decision: "approve" })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await cash(worker)).toBe(w0 + task.reward);
    const payouts = await srv.db.query("SELECT 1 FROM ledger WHERE user_id = $1 AND kind = 'task.payout'", [worker.userId]);
    expect(payouts.length).toBe(1);
    await ledgerMatches(worker);
    await ledgerMatches(poster);
  });

  it("blocks self-applications, double applications and cancelling once someone is chosen", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await newPlayer(srv.url);
    const r = await post(poster, "/api/tasks", task);
    const id = r.body.task!;
    expect((await post(poster, "/api/tasks/apply", { taskId: id, note: "me!" })).status).toBe(403);
    expect((await post(worker, "/api/tasks/apply", { taskId: id, note: "Count me in" })).status).toBe(200);
    expect((await post(worker, "/api/tasks/apply", { taskId: id, note: "Again" })).status).toBe(409);
    const mine = await poster.client.get<{ posted: { id: string; applications: { id: string }[] }[] }>("/api/tasks/mine");
    const appId = mine.body.posted.find((t) => t.id === id)!.applications[0]!.id;
    expect((await post(worker, "/api/tasks/accept", { taskId: id, applicationId: appId })).status).toBe(403);
    expect((await post(poster, "/api/tasks/accept", { taskId: id, applicationId: appId })).status).toBe(200);
    const cancel = await post(poster, "/api/tasks/cancel", { taskId: id });
    expect(cancel.status).toBe(409); // funds stay reserved for the worker
  });

  it("refunds exactly once when an open task is cancelled", async () => {
    const poster = await newPlayer(srv.url);
    const before = await cash(poster);
    const id = (await post(poster, "/api/tasks", task)).body.task!;
    const [a, b] = await Promise.all([post(poster, "/api/tasks/cancel", { taskId: id }), post(poster, "/api/tasks/cancel", { taskId: id })]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await cash(poster)).toBe(before);
    await ledgerMatches(poster);
  });

  it("lets the poster cancel an assigned task only after its deadline passes without a submission", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await newPlayer(srv.url);
    const before = await cash(poster);
    const id = await appliedAndChosen(poster, worker);
    expect((await post(poster, "/api/tasks/cancel", { taskId: id })).status).toBe(409);
    await srv.db.query("UPDATE tasks SET deadline = now() - interval '1 minute' WHERE id = $1", [id]);
    expect((await post(poster, "/api/tasks/cancel", { taskId: id })).status).toBe(200);
    expect(await cash(poster)).toBe(before);
  });

  it("allows at most two change requests, then auto-approves when the review window ends", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await newPlayer(srv.url);
    const w0 = await cash(worker);
    const id = await appliedAndChosen(poster, worker);
    for (let i = 0; i < 2; i++) {
      expect((await post(worker, "/api/tasks/submit", { taskId: id, submission: `Draft ${i + 1}` })).status).toBe(200);
      expect((await post(poster, "/api/tasks/review", { taskId: id, decision: "changes", note: "Bigger title" })).status).toBe(200);
    }
    expect((await post(worker, "/api/tasks/submit", { taskId: id, submission: "Final" })).status).toBe(200);
    expect((await post(poster, "/api/tasks/review", { taskId: id, decision: "changes" })).status).toBe(409);
    await srv.db.query("UPDATE tasks SET review_by = now() - interval '1 minute' WHERE id = $1", [id]);
    await settleOverdue(srv.db);
    await settleOverdue(srv.db); // idempotent
    expect(await cash(worker)).toBe(w0 + task.reward);
    const [t] = await srv.db.query<{ status: string; escrow: string }>("SELECT status, escrow FROM tasks WHERE id = $1", [id]);
    expect(t).toEqual({ status: "completed", escrow: "paid" });
  });

  it("reopens the task when the worker steps back, and shows public names only", async () => {
    const poster = await newPlayer(srv.url);
    const worker = await newPlayer(srv.url);
    const id = await appliedAndChosen(poster, worker);
    expect((await post(worker, "/api/tasks/leave", { taskId: id })).status).toBe(200);
    const board = await worker.client.get<{ tasks: { id: string; poster: string }[] }>("/api/tasks");
    const row = board.body.tasks.find((t) => t.id === id)!;
    expect(row.poster).toBe(poster.name);
    expect(JSON.stringify(board.body)).not.toContain(poster.username);
    expect(JSON.stringify(board.body)).not.toContain(poster.userId);
  });

  it("caps active tasks per poster and requires sign-in", async () => {
    const poster = await newPlayer(srv.url);
    for (let i = 0; i < 5; i++) expect((await post(poster, "/api/tasks", { ...task, reward: 500 })).status).toBe(201);
    expect((await post(poster, "/api/tasks", { ...task, reward: 500 })).status).toBe(429);
    const anon = await fetch(`${srv.url}/api/tasks`, { method: "GET" });
    expect(anon.status).toBe(401);
  });
});
