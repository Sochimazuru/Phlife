// Bank transfers, location sharing, player companies/jobs/CVs and Cityboy, through the real HTTP stack.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { CITYBOY_REWARD, TILE, VENUES, coinsAvailable, doorPx, maxDistance, runReward, type CharacterDTO } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { Client, bootServer, newPlayer } from "./helpers";
import { joinAs } from "./ws";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

const cash = async (userId: string) => Number((await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [userId]))[0]!.cash);
const setCash = (userId: string, n: number) => srv.db.query("UPDATE characters SET cash = $2 WHERE user_id = $1", [userId, n]);
let n = 0;
const rid = () => `req-${Date.now()}-${n++}`;

describe("PHLife Bank transfers", () => {
  it("sends money atomically with a receipt; history matches on both sides", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    expect((await a.client.get<{ found: boolean; name: string }>(`/api/bank/recipient?name=${encodeURIComponent(b.name)}`)).body).toMatchObject({ found: true, name: b.name });
    expect((await a.client.get<{ found: boolean }>("/api/bank/recipient?name=Nobodyxx")).body).toEqual({ found: false });
    const r = await a.client.post<{ receipt: { reference: string; amount: number; counterparty: string }; character: CharacterDTO }>("/api/bank/transfer", { to: b.name, amount: 2_500, note: "for suya", requestId: rid() });
    expect(r.status).toBe(200);
    expect(r.body.receipt).toMatchObject({ amount: 2_500, counterparty: b.name });
    expect(r.body.receipt.reference).toMatch(/^PHB-[0-9A-F]{10}$/);
    expect(r.body.character.cash).toBe(12_500);
    expect(await cash(b.userId)).toBe(17_500);
    const ha = await a.client.get<{ transfers: { direction: string; amount: number; reference: string }[] }>("/api/bank/transfers");
    const hb = await b.client.get<{ transfers: { direction: string; amount: number; reference: string }[] }>("/api/bank/transfers");
    expect(ha.body.transfers[0]).toMatchObject({ direction: "sent", amount: 2_500 });
    expect(hb.body.transfers[0]).toMatchObject({ direction: "received", amount: 2_500, reference: ha.body.transfers[0]!.reference });
    // Ledger: one out and one in, sharing the transfer id.
    const led = await srv.db.query<{ kind: string; ref: string; delta: number }>("SELECT kind, ref, delta FROM ledger WHERE kind LIKE 'transfer.%' AND (user_id = $1 OR user_id = $2) ORDER BY kind", [a.userId, b.userId]);
    expect(led.map((l) => [l.kind, Number(l.delta)])).toEqual([
      ["transfer.in", 2_500],
      ["transfer.out", -2_500],
    ]);
    expect(led[0]!.ref).toBe(led[1]!.ref);
  });

  it("rejects bad amounts, unknown recipients, self-transfers, unaffordable sends and unauthenticated calls", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    expect((await new Client(srv.url).post("/api/bank/transfer", { to: b.name, amount: 500, requestId: rid() })).status).toBe(401);
    for (const amount of [0, -5, 50, 999_999, 1.5]) expect((await a.client.post("/api/bank/transfer", { to: b.name, amount, requestId: rid() })).status).toBe(400);
    expect((await a.client.post("/api/bank/transfer", { to: "Nobodyxx", amount: 500, requestId: rid() })).status).toBe(404);
    expect((await a.client.post("/api/bank/transfer", { to: a.name, amount: 500, requestId: rid() })).body).toMatchObject({ error: { code: "self_transfer" } });
    await setCash(a.userId, 300);
    expect((await a.client.post("/api/bank/transfer", { to: b.name, amount: 500, requestId: rid() })).body).toMatchObject({ error: { code: "insufficient_funds" } });
    expect(await cash(a.userId)).toBe(300);
    expect(await cash(b.userId)).toBe(15_000);
  });

  it("is idempotent: retries and concurrent duplicates send exactly once", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    const id = rid();
    const results = await Promise.all(Array.from({ length: 5 }, () => a.client.post<{ duplicate: boolean; receipt: { id: string } }>("/api/bank/transfer", { to: b.name, amount: 1_000, requestId: id })));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(new Set(results.map((r) => r.body.receipt.id)).size).toBe(1);
    expect(results.filter((r) => !r.body.duplicate)).toHaveLength(1);
    expect(await cash(a.userId)).toBe(14_000);
    expect(await cash(b.userId)).toBe(16_000);
  });
});

describe("PHLife Bank under contention and failure", () => {
  it("never overspends when different transfers race, and the ledger matches balances", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    const c = await newPlayer(srv.url);
    // ₦15,000 starting cash; four concurrent ₦5,000 sends to two people → exactly three can succeed.
    const sends = await Promise.all([b, c, b, c].map((to) => a.client.post("/api/bank/transfer", { to: to.name, amount: 5_000, requestId: rid() })));
    expect(sends.filter((r) => r.status === 200)).toHaveLength(3);
    expect(sends.filter((r) => r.status !== 200).every((r) => (r.body as { error: { code: string } }).error.code === "insufficient_funds")).toBe(true);
    expect(await cash(a.userId)).toBe(0);
    expect((await cash(b.userId)) + (await cash(c.userId))).toBe(30_000 + 15_000);
    const [{ sum }] = (await srv.db.query<{ sum: number }>("SELECT coalesce(sum(delta), 0)::int AS sum FROM ledger WHERE kind LIKE 'transfer.%' AND user_id = ANY($1)", [[a.userId, b.userId, c.userId]])) as [{ sum: number }];
    expect(Number(sum)).toBe(0); // money moved, none created or destroyed
  });

  it("rolls back both balances and the ledger if the transfer fails part-way", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    // Make the receipt insert fail after the balances and ledger rows were written inside the transaction.
    await srv.db.query(`CREATE OR REPLACE FUNCTION test_fail_transfer() RETURNS trigger AS $$
      BEGIN IF NEW.note = 'fail-me' THEN RAISE EXCEPTION 'injected failure'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await srv.db.query("DROP TRIGGER IF EXISTS test_fail_transfer ON transfers");
    await srv.db.query("CREATE TRIGGER test_fail_transfer BEFORE INSERT ON transfers FOR EACH ROW EXECUTE FUNCTION test_fail_transfer()");
    try {
      const r = await a.client.post("/api/bank/transfer", { to: b.name, amount: 1_000, note: "fail-me", requestId: rid() });
      expect(r.status).toBe(500);
      expect(await cash(a.userId)).toBe(15_000);
      expect(await cash(b.userId)).toBe(15_000);
      expect(await srv.db.query("SELECT 1 FROM ledger WHERE kind LIKE 'transfer.%' AND user_id = ANY($1)", [[a.userId, b.userId]])).toHaveLength(0);
      // The same sender can transfer normally afterwards.
      expect((await a.client.post("/api/bank/transfer", { to: b.name, amount: 1_000, requestId: rid() })).status).toBe(200);
    } finally {
      await srv.db.query("DROP TRIGGER IF EXISTS test_fail_transfer ON transfers");
    }
  });
});

describe("location sharing", () => {
  it("shares a public place by unguessable link, resolves publicly, and can be revoked", async () => {
    const a = await newPlayer(srv.url);
    const r = await a.client.post<{ token: string; label: string }>("/api/share", { kind: "place", placeId: "club", message: "See you at 8", hours: 2 });
    expect(r.status).toBe(201);
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    const pub = await new Client(srv.url).get<{ share: Record<string, unknown> }>(`/api/share/${r.body.token}`);
    expect(pub.body.share).toMatchObject({ label: "Pulse Lounge", message: "See you at 8", sender: a.name, placeId: "club" });
    expect(JSON.stringify(pub.body)).not.toMatch(/user_id|cash|username/);
    // Homes are private.
    expect((await a.client.post("/api/share", { kind: "place", placeId: "home" })).status).toBe(400);
    // Revoke → the link stops working.
    expect((await a.client.post(`/api/share/${r.body.token}/revoke`)).status).toBe(200);
    expect((await new Client(srv.url).get(`/api/share/${r.body.token}`)).status).toBe(404);
    expect((await new Client(srv.url).get("/api/share/not-a-real-token-at-all")).status).toBe(404);
  });

  it("shares your current street position only when you're outside, and expires", async () => {
    const p = await joinAs(srv);
    expect((await p.client.post("/api/share", { kind: "position", hours: 1 })).status).toBe(201);
    // Indoors: refused.
    const d = doorPx(VENUES.find((v) => v.id === "gym")!);
    srv.world.place(p.userId, "city", d.x, d.y);
    p.conn.send({ t: "enter", target: "gym" });
    await p.conn.wait("space", (m) => m.space.id === "venue:gym");
    expect((await p.client.post("/api/share", { kind: "position" })).status).toBe(409);
    // Expired links don't resolve.
    const r = await p.client.post<{ token: string }>("/api/share", { kind: "place", placeId: "mall", hours: 1 });
    await srv.db.query("UPDATE location_shares SET expires_at = now() - interval '1 minute' WHERE token = $1", [r.body.token]);
    expect((await new Client(srv.url).get(`/api/share/${r.body.token}`)).status).toBe(404);
    p.conn.ws.close();
  });
});

describe("companies, vacancies, CVs and applications", () => {
  it("runs the full hiring flow with ownership and privacy checks", async () => {
    const owner = await newPlayer(srv.url);
    const seeker = await newPlayer(srv.url);
    const other = await joinAs(srv);
    await setCash(owner.userId, 100_000);
    const co = await owner.client.post<{ company: { id: string } }>("/api/companies", { name: "Garden Bytes", category: "tech", description: "Websites and apps for PH businesses.", venueId: "hub" });
    expect(co.status).toBe(201);
    expect(await cash(owner.userId)).toBe(75_000);
    expect((await other.client.post("/api/companies", { name: "Garden Bytes", category: "tech", description: "Copycat company name here.", venueId: "hub" })).status).toBe(409);
    // Only the owner can publish.
    const vac = { companyId: co.body.company.id, title: "Junior developer", description: "Build small sites for clients in Rumuola.", requirements: "Study level 2", employment: "part_time", pay: 4_000, days: 7 };
    expect((await other.client.post("/api/companies/vacancies", vac)).status).toBe(403);
    const pub = await owner.client.post<{ vacancy: { id: string } }>("/api/companies/vacancies", vac);
    expect(pub.status).toBe(201);
    expect((await owner.client.post("/api/companies/vacancies", { ...vac, pay: 50_000 })).status).toBe(400);

    // Apply needs a CV; you can't apply to your own company.
    expect((await seeker.client.post("/api/jobs/apply", { vacancyId: pub.body.vacancy.id, cover: "I'd love to build for local businesses." })).body).toMatchObject({ error: { code: "no_cv" } });
    expect((await seeker.client.post("/api/cv", { headline: "Self-taught web dev", about: "Learning fast.", education: [{ title: "Diploma", place: "Choba Campus", years: "2025" }], experience: [], goals: "Ship products" })).status).toBe(200);
    expect((await seeker.client.post("/api/jobs/apply", { vacancyId: pub.body.vacancy.id, cover: "I'd love to build for local businesses." })).status).toBe(200);
    expect((await seeker.client.post("/api/jobs/apply", { vacancyId: pub.body.vacancy.id, cover: "Applying twice should fail here." })).status).toBe(409);
    await owner.client.post("/api/cv", { headline: "Owner", about: "", education: [], experience: [], goals: "" });
    expect((await owner.client.post("/api/jobs/apply", { vacancyId: pub.body.vacancy.id, cover: "Applying to myself should fail." })).body).toMatchObject({ error: { code: "own_company" } });

    // The owner sees the applicant's public name + shared CV with the earned record, never private fields.
    const mine = await owner.client.get<{ companies: { vacancies: { applications: { id: string; applicant: string; cv: Record<string, unknown> }[] }[] }[] }>("/api/companies/mine");
    const app = mine.body.companies[0]!.vacancies[0]!.applications[0]!;
    expect(app.applicant).toBe(seeker.name);
    expect(app.cv).toMatchObject({ headline: "Self-taught web dev", earned: { name: seeker.name } });
    expect(JSON.stringify(mine.body)).not.toMatch(/"cash"|password|username/);
    // Others can't decide.
    expect((await other.client.post("/api/companies/decide", { applicationId: app.id, status: "accepted" })).status).toBe(403);
    expect((await owner.client.post("/api/companies/decide", { applicationId: app.id, status: "accepted" })).status).toBe(200);
    expect((await owner.client.post("/api/companies/decide", { applicationId: app.id, status: "rejected" })).status).toBe(409);
    const apps = await seeker.client.get<{ applications: { status: string; employed: boolean }[] }>("/api/jobs/applications");
    expect(apps.body.applications[0]).toMatchObject({ status: "accepted", employed: true });

    // Hired: work a shift at the company's venue (the hub) for the vacancy's pay.
    expect((await seeker.client.post("/api/jobs/shift", { vacancyId: pub.body.vacancy.id })).status).toBe(409);
    const hub = doorPx(VENUES.find((v) => v.id === "hub")!);
    srv.world.place(seeker.userId, "city", hub.x, hub.y);
    const shift = await seeker.client.post<{ character: CharacterDTO }>("/api/jobs/shift", { vacancyId: pub.body.vacancy.id });
    expect(shift.status).toBe(200);
    expect(shift.body.character.cash).toBe(15_000 + 4_000);
    expect((await seeker.client.post("/api/jobs/shift", { vacancyId: pub.body.vacancy.id })).status).toBe(429);
    // Not hired for it → can't work it.
    srv.world.place(other.userId, "city", hub.x, hub.y);
    expect((await other.client.post("/api/jobs/shift", { vacancyId: pub.body.vacancy.id })).status).toBe(403);

    // Closed vacancies take no applications.
    await owner.client.post(`/api/companies/vacancies/${pub.body.vacancy.id}/close`);
    await other.client.post("/api/cv", { headline: "Late applicant", about: "", education: [], experience: [], goals: "" });
    expect((await other.client.post("/api/jobs/apply", { vacancyId: pub.body.vacancy.id, cover: "Too late for this one, sadly." })).status).toBe(409);
    other.conn.ws.close();
  });
});

describe("Cityboy", () => {
  it("validates runs against the issued seed and elapsed time, pays once, and caps rewards", async () => {
    const p = await newPlayer(srv.url);
    const run = await p.client.post<{ runId: string; seed: number }>("/api/cityboy/start");
    expect(run.status).toBe(200);
    // Pretend the run lasted 60 s.
    await srv.db.query("UPDATE cityboy_runs SET started_at = now() - interval '60 seconds' WHERE id = $1", [run.body.runId]);
    const possible = Math.floor(maxDistance(65)); // 60 s + 2 s slack + request latency
    const before = await cash(p.userId);
    const res = await p.client.post<{ result: { score: number; distance: number; coins: number; reward: number; clamped: boolean } }>("/api/cityboy/finish", { runId: run.body.runId, distance: 999_999, coins: 99_999 });
    expect(res.status).toBe(200);
    // Distance and coins are clamped to what was possible on this seed in this time.
    expect(res.body.result.distance).toBeLessThanOrEqual(possible);
    expect(res.body.result.coins).toBeLessThanOrEqual(coinsAvailable(run.body.seed, res.body.result.distance));
    expect(res.body.result.clamped).toBe(true);
    expect(res.body.result.reward).toBe(runReward(res.body.result.distance, res.body.result.coins));
    expect(await cash(p.userId)).toBe(before + res.body.result.reward);
    // Replays are refused.
    expect((await p.client.post("/api/cityboy/finish", { runId: run.body.runId, distance: 10, coins: 0 })).status).toBe(409);
    // Daily cap.
    let total = res.body.result.reward;
    for (let i = 0; i < 8; i++) {
      const r = await p.client.post<{ runId: string }>("/api/cityboy/start");
      await srv.db.query("UPDATE cityboy_runs SET started_at = now() - interval '600 seconds' WHERE id = $1", [r.body.runId]);
      const f = await p.client.post<{ result: { reward: number } }>("/api/cityboy/finish", { runId: r.body.runId, distance: 999_999, coins: 99_999 });
      total += f.body.result.reward;
    }
    expect(total).toBe(CITYBOY_REWARD.maxPerDay);
    const board = await p.client.get<{ best: number; top: { name: string }[] }>("/api/cityboy");
    expect(board.body.best).toBeGreaterThan(0);
    expect(board.body.top.some((t) => t.name === p.name)).toBe(true);
    void TILE;
  });
});
