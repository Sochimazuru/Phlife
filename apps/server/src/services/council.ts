// Community Council: weekly terms. The election held during term N picks the chair of term N+1,
// who may then choose one policy with a defined game effect.
import { COUNCIL, POLICIES, filterChat, type CouncilDTO, type PolicyId } from "@phlife/shared";
import type { Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import { post } from "./ledger";
import { loadCharacter, saveCharacter } from "./character";

const TERM_MS = COUNCIL.termDays * 86_400_000;

interface TermRow {
  id: number;
  starts_at: unknown;
  ends_at: unknown;
  chair_id: string | null;
  policy: PolicyId;
}

const ms = (v: unknown) => (v instanceof Date ? v.getTime() : new Date(String(v)).getTime());

/** Return the term covering `now`, creating (and resolving elections for) any terms that have elapsed. */
export async function currentTerm(q: Queryable, now = Date.now()): Promise<TermRow> {
  for (let guard = 0; guard < 1000; guard++) {
    const rows = await q.query<TermRow>("SELECT * FROM council_terms ORDER BY starts_at DESC LIMIT 1");
    const latest = rows[0];
    if (!latest) {
      await q.query(
        "INSERT INTO council_terms (starts_at, ends_at) VALUES ($1, $2) ON CONFLICT (starts_at) DO NOTHING",
        [new Date(now), new Date(now + TERM_MS)],
      );
      continue;
    }
    if (ms(latest.ends_at) > now) return latest;
    // Term over: winner of its election chairs the next term. Ties go to the earliest candidate.
    const winner = await q.query<{ user_id: string }>(
      `SELECT c.user_id FROM council_candidates c
       LEFT JOIN council_votes v ON v.term_id = c.term_id AND v.candidate_id = c.user_id
       WHERE c.term_id = $1 GROUP BY c.user_id, c.created_at
       ORDER BY count(v.voter_id) DESC, c.created_at ASC LIMIT 1`,
      [latest.id],
    );
    const start = ms(latest.ends_at);
    await q.query(
      "INSERT INTO council_terms (starts_at, ends_at, chair_id) VALUES ($1, $2, $3) ON CONFLICT (starts_at) DO NOTHING",
      [new Date(start), new Date(start + TERM_MS), winner[0]?.user_id ?? null],
    );
  }
  throw new Error("council term resolution did not converge");
}

export async function activePolicy(q: Queryable, now = Date.now()): Promise<PolicyId> {
  return (await currentTerm(q, now)).policy;
}

export async function getCouncil(q: Queryable, userId: string, now = Date.now()): Promise<CouncilDTO> {
  const term = await currentTerm(q, now);
  const [chair] = term.chair_id
    ? await q.query<{ name: string }>("SELECT name FROM characters WHERE user_id = $1", [term.chair_id])
    : [];
  const candidates = await q.query<{ user_id: string; name: string; slogan: string; votes: number }>(
    `SELECT c.user_id, ch.name, c.slogan, count(v.voter_id)::int AS votes
     FROM council_candidates c
     JOIN characters ch ON ch.user_id = c.user_id
     LEFT JOIN council_votes v ON v.term_id = c.term_id AND v.candidate_id = c.user_id
     WHERE c.term_id = $1 GROUP BY c.user_id, ch.name, c.slogan, c.created_at
     ORDER BY votes DESC, c.created_at ASC`,
    [term.id],
  );
  const [vote] = await q.query<{ candidate_id: string }>(
    "SELECT candidate_id FROM council_votes WHERE term_id = $1 AND voter_id = $2",
    [term.id, userId],
  );
  return {
    term: { id: term.id, startsAt: new Date(ms(term.starts_at)).toISOString(), endsAt: new Date(ms(term.ends_at)).toISOString() },
    chair: term.chair_id ? { userId: term.chair_id, name: chair?.name ?? "Former resident" } : null,
    policy: term.policy,
    candidates: candidates.map((c) => ({ userId: c.user_id, name: c.name, slogan: c.slogan, votes: Number(c.votes) })),
    myVote: vote?.candidate_id ?? null,
    isCandidate: candidates.some((c) => c.user_id === userId),
    isChair: term.chair_id === userId,
    canSetPolicy: term.chair_id === userId,
  };
}

export async function standForChair(q: Queryable, userId: string, sloganRaw: string, now = Date.now()) {
  const term = await currentTerm(q, now);
  const f = filterChat(sloganRaw);
  if (!f.ok || [...f.text].length > COUNCIL.sloganMax) throw new GameError("bad_slogan", "Slogan must be 1–60 characters, with no links or contact details.");
  const c = await loadCharacter(q, userId, { lock: true, now });
  if (!c) throw new GameError("no_character", "Create a character first.", 409);
  await post(q, c, -COUNCIL.candidateFee, "council.fee", `term:${term.id}`);
  try {
    await q.query("INSERT INTO council_candidates (term_id, user_id, slogan) VALUES ($1, $2, $3)", [term.id, userId, f.text]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("already_candidate", "You are already standing this term.", 409);
    throw err;
  }
  await saveCharacter(q, c);
}

export async function voteForChair(q: Queryable, userId: string, candidateId: string, now = Date.now()) {
  const term = await currentTerm(q, now);
  const [cand] = await q.query("SELECT 1 FROM council_candidates WHERE term_id = $1 AND user_id = $2", [term.id, candidateId]);
  if (!cand) throw new GameError("no_candidate", "That person is not standing this term.", 404);
  const [me] = await q.query("SELECT 1 FROM characters WHERE user_id = $1", [userId]);
  if (!me) throw new GameError("no_character", "Create a character first.", 409);
  try {
    await q.query("INSERT INTO council_votes (term_id, voter_id, candidate_id) VALUES ($1, $2, $3)", [term.id, userId, candidateId]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new GameError("already_voted", "You have already voted this term.", 409);
    throw err;
  }
}

export async function setPolicy(q: Queryable, userId: string, policy: PolicyId, now = Date.now()) {
  if (!POLICIES.some((p) => p.id === policy)) throw new GameError("bad_policy", "Unknown policy.");
  const term = await currentTerm(q, now);
  if (term.chair_id !== userId) throw new GameError("not_chair", "Only the current council chair can set policy.", 403);
  await q.query("UPDATE council_terms SET policy = $2 WHERE id = $1", [term.id, policy]);
}
