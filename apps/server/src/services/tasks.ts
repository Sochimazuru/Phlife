// Community tasks: players post paid work for other players. The reward is taken from the poster's balance
// and held (escrow) the moment the task is published, so a poster can never advertise money they don't have
// or withdraw it once someone has been chosen. Every money step is a ledger entry with a task-scoped ref,
// which makes payout and refund idempotent at the database level: a task pays out at most once.
//
// States:  open ──accept──▶ assigned ──submit──▶ submitted ──approve──▶ completed (worker paid)
//            │                 │  ▲                 │
//          cancel           (deadline passes,      └─request changes (max 2)─┘
//            ▼               no submission)         review window ends with no decision → auto-approved
//        cancelled ◀──────── cancel (refund)
//
// Workers can step back from an assigned task (it reopens). Posters can't cancel once work is submitted.
import { formatNaira } from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError } from "../errors";
import { loadCharacter, saveCharacter } from "./character";
import { post } from "./ledger";

export const TASK_RULES = {
  minReward: 500,
  maxReward: 250_000,
  maxOpenPerPoster: 5,
  maxRevisions: 2,
  /** How long the poster has to review a submission before it is approved automatically. */
  reviewHours: 72,
  minDays: 1,
  maxDays: 14,
} as const;

export const TASK_CATEGORIES = ["errand", "design", "writing", "music", "video", "tutoring", "events", "other"] as const;

const Uuid = z.string().uuid();
export const CreateTaskInput = z
  .object({
    title: z.string().trim().min(4).max(80),
    description: z.string().trim().min(10).max(600),
    category: z.enum(TASK_CATEGORIES),
    reward: z.number().int(),
    days: z.number().int().min(TASK_RULES.minDays).max(TASK_RULES.maxDays),
  })
  .strict();
export const TaskIdInput = z.object({ taskId: Uuid }).strict();
export const ApplyTaskInput = z.object({ taskId: Uuid, note: z.string().trim().min(2).max(300) }).strict();
export const AcceptInput = z.object({ taskId: Uuid, applicationId: Uuid }).strict();
export const SubmitTaskInput = z.object({ taskId: Uuid, submission: z.string().trim().min(2).max(600) }).strict();
export const ReviewTaskInput = z.object({ taskId: Uuid, decision: z.enum(["approve", "changes"]), note: z.string().trim().max(300).optional() }).strict();

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v == null ? null : new Date(String(v)).toISOString());

async function lockTask(q: Queryable, id: string) {
  const [t] = await q.query<Row>("SELECT * FROM tasks WHERE id = $1 FOR UPDATE", [id]);
  if (!t) throw new GameError("not_found", "That task no longer exists.", 404);
  return t;
}

/** Pay the worker from escrow (once) and mark the task completed. Caller holds the task lock. */
async function release(q: Queryable, t: Row, now: number) {
  if (t.escrow !== "held") return;
  const worker = await loadCharacter(q, String(t.worker_id), { lock: true, now });
  if (!worker) throw new GameError("no_character", "The worker no longer has a character.", 409);
  await post(q, worker, Number(t.reward), "task.payout", `task:${String(t.id)}`, { task: String(t.id), taskTitle: String(t.title), counterparty: String(t.poster_id) });
  await saveCharacter(q, worker);
  await q.query("UPDATE tasks SET status = 'completed', escrow = 'paid', completed_at = $2 WHERE id = $1", [t.id, new Date(now)]);
}

/** Return the escrow to the poster (once) and mark the task cancelled. Caller holds the task lock. */
async function refund(q: Queryable, t: Row, now: number) {
  if (t.escrow !== "held") return;
  const poster = await loadCharacter(q, String(t.poster_id), { lock: true, now });
  if (!poster) throw new GameError("no_character", "Create a character first.", 409);
  await post(q, poster, Number(t.reward), "task.refund", `task:${String(t.id)}`, { task: String(t.id), taskTitle: String(t.title) });
  await saveCharacter(q, poster);
  await q.query("UPDATE tasks SET status = 'cancelled', escrow = 'refunded', cancelled_at = $2 WHERE id = $1", [t.id, new Date(now)]);
  await q.query("UPDATE task_applications SET status = 'rejected' WHERE task_id = $1 AND status = 'pending'", [t.id]);
}

/** Apply the review-window rule to any submissions whose deadline has passed (idempotent; cheap). */
export async function settleOverdue(db: Db, now = Date.now()) {
  const due = await db.query<{ id: string }>("SELECT id FROM tasks WHERE status = 'submitted' AND review_by <= $1 LIMIT 50", [new Date(now)]);
  for (const { id } of due) {
    await db.tx(async (q) => {
      const t = await lockTask(q, id);
      if (t.status === "submitted" && new Date(String(t.review_by)).getTime() <= now) await release(q, t, now);
    });
  }
  return due.length;
}

export async function createTask(db: Db, userId: string, input: z.infer<typeof CreateTaskInput>, now = Date.now()) {
  if (!Number.isSafeInteger(input.reward) || input.reward < TASK_RULES.minReward || input.reward > TASK_RULES.maxReward) {
    throw new GameError("bad_amount", `Set a reward between ${formatNaira(TASK_RULES.minReward)} and ${formatNaira(TASK_RULES.maxReward)}.`);
  }
  return db.tx(async (q) => {
    const c = await loadCharacter(q, userId, { lock: true, now });
    if (!c) throw new GameError("no_character", "Create a character first.", 409);
    const [{ n }] = (await q.query<{ n: number }>("SELECT count(*)::int AS n FROM tasks WHERE poster_id = $1 AND status IN ('open', 'assigned', 'submitted')", [userId])) as [{ n: number }];
    if (n >= TASK_RULES.maxOpenPerPoster) throw new GameError("limit", `You can have up to ${TASK_RULES.maxOpenPerPoster} active tasks at a time.`, 429);
    if (c.cash < input.reward) throw new GameError("insufficient_funds", `You need ${formatNaira(input.reward)} to post this task; the reward is set aside when you publish.`);
    const [t] = await q.query<Row>(
      "INSERT INTO tasks (poster_id, title, description, category, reward, status, deadline, created_at) VALUES ($1, $2, $3, $4, $5, 'open', $6, $7) RETURNING *",
      [userId, input.title, input.description, input.category, input.reward, new Date(now + input.days * 86_400_000), new Date(now)],
    );
    await post(q, c, -input.reward, "task.escrow", `task:${String(t!.id)}`, { task: String(t!.id), taskTitle: input.title });
    await saveCharacter(q, c);
    return { task: String(t!.id), message: `Posted. ${formatNaira(input.reward)} is set aside until the work is approved.` };
  });
}

export async function cancelTask(db: Db, userId: string, taskId: string, now = Date.now()) {
  return db.tx(async (q) => {
    const t = await lockTask(q, taskId);
    if (t.poster_id !== userId) throw new GameError("forbidden", "Only the person who posted this task can cancel it.", 403);
    const overdue = t.status === "assigned" && new Date(String(t.deadline)).getTime() <= now;
    if (t.status !== "open" && !overdue) {
      throw new GameError("bad_state", t.status === "assigned" ? "Someone is working on this. You can cancel only if the deadline passes without a submission." : "This task can't be cancelled now.", 409);
    }
    await refund(q, t, now);
    return { message: `Cancelled. ${formatNaira(Number(t.reward))} is back in your wallet.` };
  });
}

export async function applyToTask(db: Db, userId: string, input: z.infer<typeof ApplyTaskInput>, now = Date.now()) {
  return db.tx(async (q) => {
    const t = await lockTask(q, input.taskId);
    if (t.poster_id === userId) throw new GameError("forbidden", "You can't apply to your own task.", 403);
    if (t.status !== "open") throw new GameError("bad_state", "This task isn't taking applications any more.", 409);
    if (new Date(String(t.deadline)).getTime() <= now) throw new GameError("bad_state", "This task's deadline has passed.", 409);
    const c = await loadCharacter(q, userId, { lock: false, now });
    if (!c) throw new GameError("no_character", "Create a character first.", 409);
    const [prev] = await q.query<Row>("SELECT id, status FROM task_applications WHERE task_id = $1 AND applicant_id = $2", [t.id, userId]);
    if (prev && prev.status !== "withdrawn") throw new GameError("already_done", "You've already applied.", 409);
    if (prev) await q.query("UPDATE task_applications SET status = 'pending', note = $2, created_at = $3 WHERE id = $1", [prev.id, input.note, new Date(now)]);
    else await q.query("INSERT INTO task_applications (task_id, applicant_id, note, created_at) VALUES ($1, $2, $3, $4)", [t.id, userId, input.note, new Date(now)]);
    return { message: "Applied. You'll see here if you're chosen." };
  });
}

export async function withdrawApplication(db: Db, userId: string, taskId: string) {
  const rows = await db.query("UPDATE task_applications SET status = 'withdrawn' WHERE task_id = $1 AND applicant_id = $2 AND status = 'pending' RETURNING id", [taskId, userId]);
  if (!rows.length) throw new GameError("not_found", "No pending application to withdraw.", 404);
  return { message: "Application withdrawn." };
}

export async function acceptApplicant(db: Db, userId: string, input: z.infer<typeof AcceptInput>, now = Date.now()) {
  return db.tx(async (q) => {
    const t = await lockTask(q, input.taskId);
    if (t.poster_id !== userId) throw new GameError("forbidden", "Only the poster can choose who does the task.", 403);
    if (t.status !== "open") throw new GameError("bad_state", "Someone has already been chosen.", 409);
    const [a] = await q.query<Row>("SELECT * FROM task_applications WHERE id = $1 AND task_id = $2 FOR UPDATE", [input.applicationId, t.id]);
    if (!a || a.status !== "pending") throw new GameError("not_found", "That application isn't available.", 404);
    await q.query("UPDATE task_applications SET status = 'accepted' WHERE id = $1", [a.id]);
    await q.query("UPDATE task_applications SET status = 'rejected' WHERE task_id = $1 AND id <> $2 AND status = 'pending'", [t.id, a.id]);
    await q.query("UPDATE tasks SET status = 'assigned', worker_id = $2, assigned_at = $3 WHERE id = $1", [t.id, a.applicant_id, new Date(now)]);
    return { message: "Chosen. The reward stays set aside until you approve the work." };
  });
}

/** The chosen worker steps back: the task reopens for applications. */
export async function leaveTask(db: Db, userId: string, taskId: string) {
  return db.tx(async (q) => {
    const t = await lockTask(q, taskId);
    if (t.worker_id !== userId || t.status !== "assigned") throw new GameError("bad_state", "You're not working on this task.", 409);
    await q.query("UPDATE tasks SET status = 'open', worker_id = NULL, assigned_at = NULL, revisions = 0, review_note = NULL WHERE id = $1", [t.id]);
    await q.query("UPDATE task_applications SET status = 'withdrawn' WHERE task_id = $1 AND applicant_id = $2", [t.id, userId]);
    return { message: "You've stepped back. The task is open again." };
  });
}

export async function submitTask(db: Db, userId: string, input: z.infer<typeof SubmitTaskInput>, now = Date.now()) {
  return db.tx(async (q) => {
    const t = await lockTask(q, input.taskId);
    if (t.worker_id !== userId) throw new GameError("forbidden", "Only the chosen worker can submit this task.", 403);
    if (t.status !== "assigned") throw new GameError("bad_state", t.status === "submitted" ? "Already submitted. Waiting for review." : "This task can't take a submission now.", 409);
    await q.query("UPDATE tasks SET status = 'submitted', submission = $2, submitted_at = $3, review_by = $4 WHERE id = $1", [t.id, input.submission, new Date(now), new Date(now + TASK_RULES.reviewHours * 3_600_000)]);
    return { message: `Submitted. The poster has ${TASK_RULES.reviewHours} hours to review; after that it's approved automatically.` };
  });
}

export async function reviewTask(db: Db, userId: string, input: z.infer<typeof ReviewTaskInput>, now = Date.now()) {
  return db.tx(async (q) => {
    const t = await lockTask(q, input.taskId);
    if (t.poster_id !== userId) throw new GameError("forbidden", "Only the poster can review this task.", 403);
    if (t.status !== "submitted") throw new GameError("bad_state", t.status === "completed" ? "Already approved and paid." : "There's nothing to review yet.", 409);
    if (input.decision === "approve") {
      await release(q, t, now);
      return { message: `Approved. ${formatNaira(Number(t.reward))} paid.` };
    }
    if (Number(t.revisions) >= TASK_RULES.maxRevisions) throw new GameError("limit", `You've asked for changes ${TASK_RULES.maxRevisions} times. Approve the work or let the review window run out.`, 409);
    await q.query("UPDATE tasks SET status = 'assigned', revisions = revisions + 1, review_note = $2, review_by = NULL WHERE id = $1", [t.id, input.note ?? null]);
    return { message: "Changes requested. The worker can submit again." };
  });
}

/** Public board: open tasks from others, with poster public names only. */
export async function taskBoard(db: Db, userId: string, now = Date.now()) {
  await settleOverdue(db, now);
  const rows = await db.query<Row>(
    `SELECT t.id, t.title, t.description, t.category, t.reward, t.deadline, t.created_at, c.name AS poster,
            (SELECT status FROM task_applications a WHERE a.task_id = t.id AND a.applicant_id = $1) AS my_application,
            (SELECT count(*)::int FROM task_applications a WHERE a.task_id = t.id AND a.status = 'pending') AS applicants
       FROM tasks t JOIN characters c ON c.user_id = t.poster_id
      WHERE t.status = 'open' AND t.deadline > $2 AND t.poster_id <> $1
      ORDER BY t.created_at DESC LIMIT 50`,
    [userId, new Date(now)],
  );
  return rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    description: String(r.description),
    category: String(r.category),
    reward: Number(r.reward),
    deadline: iso(r.deadline)!,
    postedAt: iso(r.created_at)!,
    poster: String(r.poster),
    applicants: Number(r.applicants),
    myApplication: r.my_application == null ? null : String(r.my_application),
  }));
}

/** Tasks you posted (with applicants and their shared CV summary) and tasks you're working on. */
export async function myTasks(db: Db, userId: string, now = Date.now()) {
  await settleOverdue(db, now);
  const posted = await db.query<Row>(
    `SELECT t.*, w.name AS worker_name FROM tasks t LEFT JOIN characters w ON w.user_id = t.worker_id
      WHERE t.poster_id = $1 ORDER BY t.created_at DESC LIMIT 30`,
    [userId],
  );
  const ids = posted.map((t) => String(t.id));
  const apps = ids.length
    ? await db.query<Row>(
        `SELECT a.id, a.task_id, a.note, a.status, a.created_at, c.name, cv.headline, cv.about, cv.experience
           FROM task_applications a JOIN characters c ON c.user_id = a.applicant_id LEFT JOIN cvs cv ON cv.user_id = a.applicant_id
          WHERE a.task_id = ANY($1::uuid[]) AND a.status IN ('pending', 'accepted') ORDER BY a.created_at`,
        [ids],
      )
    : [];
  const working = await db.query<Row>(
    `SELECT t.*, c.name AS poster_name FROM tasks t JOIN characters c ON c.user_id = t.poster_id
      WHERE t.worker_id = $1 ORDER BY t.assigned_at DESC NULLS LAST LIMIT 30`,
    [userId],
  );
  const applied = await db.query<Row>(
    `SELECT t.id, t.title, t.reward, t.status AS task_status, a.status, c.name AS poster_name FROM task_applications a
       JOIN tasks t ON t.id = a.task_id JOIN characters c ON c.user_id = t.poster_id
      WHERE a.applicant_id = $1 AND a.status IN ('pending', 'rejected') AND t.worker_id IS DISTINCT FROM $1 ORDER BY a.created_at DESC LIMIT 20`,
    [userId],
  );
  const base = (t: Row) => ({
    id: String(t.id),
    title: String(t.title),
    description: String(t.description),
    category: String(t.category),
    reward: Number(t.reward),
    status: String(t.status) as "open" | "assigned" | "submitted" | "completed" | "cancelled",
    escrow: String(t.escrow) as "held" | "paid" | "refunded",
    deadline: iso(t.deadline)!,
    reviewBy: iso(t.review_by),
    submission: t.submission == null ? null : String(t.submission),
    reviewNote: t.review_note == null ? null : String(t.review_note),
    revisions: Number(t.revisions),
    overdue: t.status === "assigned" && new Date(String(t.deadline)).getTime() <= now,
  });
  return {
    posted: posted.map((t) => ({
      ...base(t),
      worker: t.worker_name == null ? null : String(t.worker_name),
      applications: apps
        .filter((a) => a.task_id === t.id)
        .map((a) => ({
          id: String(a.id),
          name: String(a.name),
          note: String(a.note),
          status: String(a.status),
          cv: a.headline == null ? null : { headline: String(a.headline), about: String(a.about ?? ""), experience: Array.isArray(a.experience) ? (a.experience as { title?: string; org?: string }[]).slice(0, 3) : [] },
        })),
    })),
    working: working.map((t) => ({ ...base(t), poster: String(t.poster_name) })),
    applied: applied.map((a) => ({ id: String(a.id), title: String(a.title), reward: Number(a.reward), poster: String(a.poster_name), status: String(a.status) })),
  };
}
