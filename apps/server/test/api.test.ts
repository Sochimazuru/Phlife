import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OUTFITS, STARTING_CASH, type CharacterDTO } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { APPEARANCE, Client, bootServer, newPlayer, uniqueName, mail } from "./helpers";

type CharRes = { character: CharacterDTO; message?: string; error?: { code: string; message: string } };

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

const ledgerSum = async (userId: string) => {
  const [r] = await srv.db.query<{ s: number; n: number }>("SELECT coalesce(sum(delta),0)::bigint AS s, count(*)::int AS n FROM ledger WHERE user_id = $1", [userId]);
  return { sum: Number(r!.s), count: Number(r!.n) };
};
const cashOf = async (userId: string) => Number((await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [userId]))[0]!.cash);

describe("health and config", () => {
  it("reports health", async () => {
    const r = await new Client(srv.url).get("/api/health");
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ ok: true, db: srv.db.kind });
  });
  it("exposes feature flags with payments off", async () => {
    const r = await new Client(srv.url).get("/api/config");
    expect(r.body).toMatchObject({ features: { transfers: true, council: true }, paymentsEnabled: false, billing: { enabled: false, mode: "test", testMode: true } });
    expect(JSON.stringify(r.body)).not.toMatch(/FLWSECK|secret/i);
  });
});

describe("authentication", () => {
  it("registers, reads the session, logs out and logs back in", async () => {
    const c = new Client(srv.url);
    const username = uniqueName("u");
    expect((await c.post("/api/auth/register", { adult: true, email: mail(), username, password: "a strong passphrase" })).status).toBe(201);
    expect((await c.get("/api/auth/me")).body).toMatchObject({ user: { username }, hasCharacter: false });
    const oldCookie = c.cookie;
    await c.post("/api/auth/logout");
    expect((await c.get("/api/auth/me")).body).toMatchObject({ user: null });
    // The old session token no longer works after logout.
    const replay = new Client(srv.url);
    replay.cookie = oldCookie;
    expect((await replay.get("/api/auth/me")).body).toMatchObject({ user: null });
    const login = await c.post("/api/auth/login", { username: username.toUpperCase(), password: "a strong passphrase" });
    expect(login.status).toBe(200);
  });

  it("rejects duplicate usernames, wrong passwords and weak input", async () => {
    const c = new Client(srv.url);
    const username = uniqueName("u");
    await c.post("/api/auth/register", { adult: true, email: mail(), username, password: "a strong passphrase" });
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, email: mail(), username, password: "another passphrase" })).status).toBe(409);
    expect((await new Client(srv.url).post("/api/auth/login", { username, password: "wrong passphrase" })).status).toBe(401);
    expect((await new Client(srv.url).post("/api/auth/login", { username: "nobody_here", password: "wrong passphrase" })).status).toBe(401);
    expect((await new Client(srv.url).post("/api/auth/register", { adult: true, email: mail(), username: "x", password: "short" })).status).toBe(400);
  });

  it("stores passwords hashed, never in plain text", async () => {
    const username = uniqueName("u");
    await new Client(srv.url).post("/api/auth/register", { adult: true, email: mail(), username, password: "plaintext check 123" });
    const [row] = await srv.db.query<{ password_hash: string }>("SELECT password_hash FROM users WHERE username = $1", [username]);
    expect(row!.password_hash.startsWith("scrypt$")).toBe(true);
    expect(row!.password_hash).not.toContain("plaintext");
  });

  it("requires a session for game endpoints", async () => {
    const r = await new Client(srv.url).post("/api/actions/work_shift", {});
    expect(r.status).toBe(401);
  });
});

describe("character creation", () => {
  it("creates exactly one character with starting state", async () => {
    const p = await newPlayer(srv.url);
    const r = await p.client.get<CharRes>("/api/character");
    expect(r.body.character).toMatchObject({ name: p.name, cash: STARTING_CASH, energy: 100, home: "selfcon", outfit: "plain_tee" });
    const again = await p.client.post("/api/character", { name: uniqueName("Dup"), appearance: APPEARANCE });
    expect(again.status).toBe(409);
    expect(await ledgerSum(p.userId)).toEqual({ sum: STARTING_CASH, count: 1 });
  });

  it("rejects invalid appearance values and offensive names", async () => {
    const c = new Client(srv.url);
    await c.post("/api/auth/register", { adult: true, email: mail(), username: uniqueName("u"), password: "a strong passphrase" });
    expect((await c.post("/api/character", { name: "Valid Name", appearance: { ...APPEARANCE, skin: "#00ff00" } })).status).toBe(400);
    expect((await c.post("/api/character", { name: "Fuck", appearance: APPEARANCE })).status).toBe(400);
  });

  it("stores the full look (build, clothes, accessories) and keeps it valid", async () => {
    const c = new Client(srv.url);
    await c.post("/api/auth/register", { adult: true, email: mail(), username: uniqueName("w"), password: "a strong passphrase" });
    // Unknown garments and colours are refused.
    expect((await c.post("/api/character", { appearance: { ...APPEARANCE, top: "spacesuit" } })).status).toBe(400);
    expect((await c.post("/api/character", { appearance: { ...APPEARANCE, topColor: "#00ff00" } })).status).toBe(400);
    expect((await c.post("/api/character", { appearance: { ...APPEARANCE, accessories: ["crown"] } })).status).toBe(400);
    const look = { body: "b", skin: "#6f4630", hair: "afro", hairColor: "#111111", build: "broad", facialHair: "beard", top: "polo", topColor: "#0f766e", bottom: "jeans", bottomColor: "#2b4a75", accessories: ["glasses", "sunglasses", "cap", "hoops", "watch"] };
    const made = await c.post<{ character: CharacterDTO }>("/api/character", { appearance: look });
    expect(made.status).toBe(201);
    // One item per slot (the later sunglasses replace the glasses), no cap over an afro, no beard on this body.
    expect(made.body.character.appearance).toMatchObject({ build: "broad", top: "polo", bottom: "jeans", facialHair: "none", accessories: ["sunglasses", "hoops", "watch"] });
    // It comes back the same after a reload, and a restyle keeps it whole.
    expect((await c.get<{ character: CharacterDTO }>("/api/character")).body.character.appearance).toMatchObject({ top: "polo", bottomColor: "#2b4a75" });
    const restyled = await c.post<{ character: CharacterDTO }>("/api/actions/restyle", { appearance: { ...look, hair: "lowcut", accessories: ["cap"] } });
    expect(restyled.status).toBe(200);
    expect(restyled.body.character.appearance).toMatchObject({ hair: "lowcut", accessories: ["cap"], top: "polo" });
  });
});

describe("server-validated economy", () => {
  it("charges exact menu prices and ignores client-supplied amounts", async () => {
    const p = await newPlayer(srv.url);
    // Extra fields such as price or cash are rejected outright.
    const tampered = await p.client.post<CharRes>("/api/actions/eat", { foodId: "native_soup", price: 1 });
    expect(tampered.status).toBe(400);
    const cashField = await p.client.post<CharRes>("/api/actions/work_shift", { cash: 9_999_999 });
    expect(cashField.status).toBe(400);
    const ok = await p.client.post<CharRes>("/api/actions/eat", { foodId: "native_soup" });
    expect(ok.status).toBe(200);
    expect(ok.body.character.cash).toBe(STARTING_CASH - 2_500);
    expect(await cashOf(p.userId)).toBe(STARTING_CASH - 2_500);
  });

  it("rejects unknown actions, non-JSON bodies and foreign origins", async () => {
    const p = await newPlayer(srv.url);
    expect((await p.client.post("/api/actions/give_me_money", {})).status).toBe(404);
    expect((await p.client.req("POST", "/api/actions/work_shift", "x=1", { "content-type": "application/x-www-form-urlencoded" })).status).toBe(415);
    expect((await p.client.post("/api/actions/work_shift", {}, { origin: "https://evil.example" })).status).toBe(403);
    expect(await cashOf(p.userId)).toBe(STARTING_CASH);
  });

  it("pays a shift, applies cooldowns and costs needs", async () => {
    const p = await newPlayer(srv.url);
    const r = await p.client.post<CharRes>("/api/actions/work_shift");
    expect(r.status).toBe(200);
    expect(r.body.character.cash).toBe(STARTING_CASH + 3_000);
    expect(r.body.character.energy).toBe(75);
    expect(r.body.character.xp.employee).toBe(20);
    const again = await p.client.post<CharRes>("/api/actions/work_shift");
    expect(again.status).toBe(429);
    expect(again.body.error?.code).toBe("cooldown");
  });

  it("refuses purchases the player cannot afford, without side effects", async () => {
    const p = await newPlayer(srv.url);
    const lace = OUTFITS.find((o) => o.id === "owambe_lace")!;
    expect(lace.price).toBeGreaterThan(STARTING_CASH);
    const r = await p.client.post<CharRes>("/api/actions/buy_outfit", { outfitId: lace.id });
    expect(r.status).toBe(400);
    expect(r.body.error?.code).toBe("insufficient_funds");
    expect(await cashOf(p.userId)).toBe(STARTING_CASH);
    expect(await ledgerSum(p.userId)).toEqual({ sum: STARTING_CASH, count: 1 });
  });

  it("runs the freelancer path: gigs need data", async () => {
    const p = await newPlayer(srv.url);
    expect((await p.client.post<CharRes>("/api/actions/do_gig", { gigId: "flyer" })).body.error?.code).toBe("no_data");
    expect((await p.client.post<CharRes>("/api/actions/buy_data")).body.character.dataCredits).toBe(5);
    expect((await p.client.post<CharRes>("/api/actions/do_gig", { gigId: "website" })).body.error?.code).toBe("locked");
    const gig = await p.client.post<CharRes>("/api/actions/do_gig", { gigId: "flyer" });
    expect(gig.status).toBe(200);
    expect(gig.body.character).toMatchObject({ cash: STARTING_CASH - 1_200 + 2_000, dataCredits: 4 });
  });

  it("runs the business path: stock is consumed and sales are paid", async () => {
    const p = await newPlayer(srv.url);
    expect((await p.client.post<CharRes>("/api/actions/run_stand")).body.error?.code).toBe("no_stock");
    await p.client.post("/api/actions/buy_stock", { stockId: "plantain", qty: 2 });
    await p.client.post("/api/actions/buy_stock", { stockId: "fish", qty: 2 });
    await p.client.post("/api/actions/buy_stock", { stockId: "pepper", qty: 1 });
    expect((await p.client.post("/api/actions/buy_stock", { stockId: "fish", qty: 1000 })).status).toBe(400);
    const run = await p.client.post<CharRes>("/api/actions/run_stand");
    expect(run.status).toBe(200);
    expect(run.body.character.cash).toBe(STARTING_CASH - 4_300 + 6_000);
    expect(run.body.character.inventory).toEqual({});
    expect((await p.client.post<CharRes>("/api/actions/upgrade_stand")).body.error?.code).toBe("locked");
  });

  it("handles rent with a two-week prepay cap", async () => {
    const p = await newPlayer(srv.url);
    const first = await p.client.post<CharRes>("/api/actions/pay_rent");
    expect(first.status).toBe(200);
    expect(first.body.character.cash).toBe(STARTING_CASH - 7_000);
    expect((await p.client.post<CharRes>("/api/actions/pay_rent")).body.error?.code).toBe("prepaid");
  });

  it("owns, equips and places cosmetics only after buying them", async () => {
    const p = await newPlayer(srv.url);
    expect((await p.client.post<CharRes>("/api/actions/equip_outfit", { outfitId: "hivis" })).body.error?.code).toBe("not_owned");
    expect((await p.client.post<CharRes>("/api/actions/place_decor", { slot: 0, decorId: "plant" })).body.error?.code).toBe("missing_item");
    await p.client.post("/api/actions/buy_outfit", { outfitId: "hivis" });
    expect((await p.client.post<CharRes>("/api/actions/buy_outfit", { outfitId: "hivis" })).body.error?.code).toBe("owned");
    const worn = await p.client.post<CharRes>("/api/actions/equip_outfit", { outfitId: "hivis" });
    expect(worn.body.character.outfit).toBe("hivis");
    await p.client.post("/api/actions/buy_decor", { decorId: "plant" });
    const placed = await p.client.post<CharRes>("/api/actions/place_decor", { slot: 0, decorId: "plant" });
    expect(placed.body.character.decor[0]).toBe("plant");
    expect(placed.body.character.inventory["decor:plant"]).toBeUndefined();
    expect((await p.client.post<CharRes>("/api/actions/place_decor", { slot: 7, decorId: "plant" })).body.error?.code).toBe("bad_slot");
  });

  it("keeps the ledger consistent with the balance after many actions", async () => {
    const p = await newPlayer(srv.url);
    for (const [a, b] of [
      ["eat", { foodId: "bole_fish" }],
      ["work_shift", {}],
      ["buy_data", {}],
      ["do_gig", { gigId: "flyer" }],
      ["buy_decor", { decorId: "lamp" }],
      ["pay_rent", {}],
    ] as const) {
      await p.client.post(`/api/actions/${a}`, b);
    }
    const { sum } = await ledgerSum(p.userId);
    expect(sum).toBe(await cashOf(p.userId));
  });
});

describe("missions and daily rewards", () => {
  it("only pays a mission once, and only when done", async () => {
    const p = await newPlayer(srv.url);
    expect((await p.client.post<CharRes>("/api/actions/claim_mission", { missionId: "first_taste" })).body.error?.code).toBe("not_done");
    await p.client.post("/api/actions/eat", { foodId: "corn_ube" });
    const ok = await p.client.post<CharRes>("/api/actions/claim_mission", { missionId: "first_taste" });
    expect(ok.status).toBe(200);
    expect(ok.body.character.missionsClaimed).toContain("first_taste");
    expect((await p.client.post("/api/actions/claim_mission", { missionId: "first_taste" })).status).toBe(409);
  });

  it("pays the daily check-in exactly once even under concurrent requests", async () => {
    const p = await newPlayer(srv.url);
    const results = await Promise.all(Array.from({ length: 10 }, () => p.client.post<CharRes>("/api/actions/claim_daily")));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(9);
    expect(await cashOf(p.userId)).toBe(STARTING_CASH + 1_000);
  });

  it("never lets concurrent spending overdraw the balance", async () => {
    const p = await newPlayer(srv.url);
    // 15 000 cash; 8 parallel ₦4 000 purchases (fan) → at most 3 can succeed.
    const results = await Promise.all(Array.from({ length: 8 }, () => p.client.post("/api/actions/buy_decor", { decorId: "fan" })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(3);
    expect(await cashOf(p.userId)).toBe(STARTING_CASH - 12_000);
  });
});

describe("transfers", () => {
  it("moves money atomically between players with limits", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    const r = await a.client.post<CharRes>("/api/transfer", { to: b.name, amount: 2_500 });
    expect(r.status).toBe(200);
    expect(await cashOf(a.userId)).toBe(STARTING_CASH - 2_500);
    expect(await cashOf(b.userId)).toBe(STARTING_CASH + 2_500);
    expect((await a.client.post("/api/transfer", { to: a.name, amount: 500 })).status).toBe(400);
    expect((await a.client.post("/api/transfer", { to: b.name, amount: 50 })).status).toBe(400);
    expect((await a.client.post("/api/transfer", { to: b.name, amount: 100_000 })).status).toBe(400);
    expect((await a.client.post("/api/transfer", { to: "Nobody Atall", amount: 500 })).status).toBe(404);
    for (let i = 0; i < 4; i++) expect((await a.client.post("/api/transfer", { to: b.name, amount: 100 })).status).toBe(200);
    expect((await a.client.post("/api/transfer", { to: b.name, amount: 100 })).status).toBe(429);
    expect((await ledgerSum(a.userId)).sum).toBe(await cashOf(a.userId));
    expect((await ledgerSum(b.userId)).sum).toBe(await cashOf(b.userId));
  });
});

describe("safety endpoints", () => {
  it("blocks and reports players", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    const blocked = await a.client.post<{ blocks: { userId: string }[] }>("/api/social/block", { userId: b.userId, block: true });
    expect(blocked.body.blocks.map((x) => x.userId)).toEqual([b.userId]);
    expect((await a.client.post("/api/social/block", { userId: a.userId, block: true })).status).toBe(400);
    expect((await a.client.post("/api/social/report", { userId: b.userId, reason: "spam", message: "buy my thing" })).status).toBe(200);
    const [row] = await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM reports WHERE reporter_id = $1", [a.userId]);
    expect(Number(row!.n)).toBe(1);
  });
});

describe("public profiles", () => {
  it("shows public fields only, and whether I blocked them", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    const r = await a.client.get<{ player: Record<string, unknown>; blockedByMe: boolean }>(`/api/players/${b.userId}`);
    expect(r.status).toBe(200);
    // A newcomer has no job yet: no universal "Yard Assistant" before any shift is worked.
    expect(r.body.player).toMatchObject({ name: b.name, home: "Self-con room", work: [], occupation: null });
    await b.client.post("/api/actions/work_shift");
    const worked = await a.client.get<{ player: Record<string, unknown> }>(`/api/players/${b.userId}`);
    expect(worked.body.player).toMatchObject({ work: ["Yard Assistant, Logistics Yard"], occupation: "Yard Assistant, Logistics Yard" });
    expect(Object.keys(r.body.player)).not.toContain("cash");
    expect(JSON.stringify(r.body)).not.toMatch(/cash|inventory|stats|password|username/);
    expect(r.body.blockedByMe).toBe(false);
    await a.client.post("/api/social/block", { userId: b.userId, block: true });
    expect((await a.client.get<{ blockedByMe: boolean }>(`/api/players/${b.userId}`)).body.blockedByMe).toBe(true);
    expect((await a.client.get("/api/players/not-a-uuid")).status).toBe(400);
    expect((await a.client.get("/api/players/00000000-0000-4000-8000-000000000000")).status).toBe(404);
  });
});

describe("progression upgrades", () => {
  it("upgrades the stand once the level is reached, and moves house keeping decorations safe", async () => {
    const p = await newPlayer(srv.url);
    // Give enough XP and cash directly (test setup only), then use the real actions.
    await srv.db.query("UPDATE characters SET xp_business = 120, cash = 60000 WHERE user_id = $1", [p.userId]);
    await srv.db.query("INSERT INTO ledger (user_id, delta, balance_after, kind, ref) VALUES ($1, 45000, 60000, 'test.grant', 'setup')", [p.userId]);
    const up = await p.client.post<CharRes>("/api/actions/upgrade_stand");
    expect(up.status).toBe(200);
    expect(up.body.character).toMatchObject({ standTier: "kiosk", cash: 35_000 });
    expect((await p.client.post<CharRes>("/api/actions/upgrade_stand")).body.error?.code).toBe("locked"); // canteen needs L4

    // Move to a 6-slot home, decorate slot 5, then move back to a 4-slot home: the decoration returns to inventory.
    await p.client.post("/api/actions/move_home", { homeId: "room_parlour" });
    await p.client.post("/api/actions/buy_decor", { decorId: "plant" });
    const placed = await p.client.post<CharRes>("/api/actions/place_decor", { slot: 5, decorId: "plant" });
    expect(placed.body.character.decor).toHaveLength(6);
    expect(placed.body.character.decor[5]).toBe("plant");
    const back = await p.client.post<CharRes>("/api/actions/move_home", { homeId: "selfcon" });
    expect(back.body.character.decor).toHaveLength(4);
    expect(back.body.character.inventory["decor:plant"]).toBe(1);
    expect(back.body.character.cash).toBe(35_000 - 15_000 - 2_000 - 7_000);
    expect((await p.client.post<CharRes>("/api/actions/move_home", { homeId: "selfcon" })).body.error?.code).toBe("same_home");
    expect((await ledgerSum(p.userId)).sum).toBe(await cashOf(p.userId));
  });
});
