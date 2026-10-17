// Settings that the server enforces: direct-message privacy (Everyone vs Friends only), friends, blocks,
// wallet PIN (hash, lockout), sign out other devices, anonymous problem/security reports with restricted
// admin access, in-game billboard campaigns, and the neighbours directory / visit permissions.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { RunningServer } from "../src/server";
import { setRole, setSecurityAccess } from "../src/db/admin";
import { Client, bootServer, newPlayer } from "./helpers";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

type Err = { error: { code: string; message: string } };
const PW = "correct horse battery";

describe("settings", () => {
  it("saves privacy and interface preferences and validates them", async () => {
    const a = await newPlayer(srv.url);
    const def = await a.client.get<{ settings: { dmPolicy: string; visitors: string; homeListed: boolean } }>("/api/settings");
    expect(def.body.settings).toMatchObject({ dmPolicy: "everyone", visitors: "friends", homeListed: false });
    const saved = await a.client.post<{ settings: { dmPolicy: string; prefs: { theme: string; graphics: string } } }>("/api/settings", { dmPolicy: "friends", prefs: { theme: "dark", graphics: "low", camera: "free", wallpaper: "bonny-blue" } });
    expect(saved.status).toBe(200);
    expect(saved.body.settings.dmPolicy).toBe("friends");
    // A second device sees the same settings (account-wide).
    const again = await a.client.get<{ settings: { prefs: { theme: string; graphics: string; wallpaper: string } } }>("/api/settings");
    expect(again.body.settings.prefs).toMatchObject({ theme: "dark", graphics: "low", wallpaper: "bonny-blue" });
    // Partial updates keep other keys.
    await a.client.post("/api/settings", { prefs: { theme: "auto" } });
    expect((await a.client.get<{ settings: { prefs: { graphics: string } } }>("/api/settings")).body.settings.prefs.graphics).toBe("low");
    for (const bad of [{ dmPolicy: "nobody" }, { prefs: { theme: "neon" } }, { prefs: { wallpaper: "https://x.example/img.png" } }, { extra: true }]) {
      expect((await a.client.post("/api/settings", bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await new Client(srv.url).get("/api/settings")).status).toBe(401);
  });
});

describe("friends and direct messages", () => {
  it("Everyone vs Friends only is enforced on the server, and blocks stop messages both ways", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    // Everyone (default): b can message a.
    const first = await b.client.post<{ message: { text: string } }>("/api/dm", { to: a.userId, text: "Hello neighbour" });
    expect(first.status).toBe(201);
    // a switches to Friends only: b (not a friend) is refused by the server.
    await a.client.post("/api/settings", { dmPolicy: "friends" });
    const refused = await b.client.post<Err>("/api/dm", { to: a.userId, text: "Are you there?" });
    expect(refused.status).toBe(403);
    expect(refused.body.error.code).toBe("dm_not_allowed");
    // Friend request → accept → messages allowed again.
    expect((await b.client.post<{ state: string }>("/api/friends/request", { userId: a.userId })).body.state).toBe("requested");
    const incoming = await a.client.get<{ incoming: { userId: string }[] }>("/api/friends");
    expect(incoming.body.incoming.map((x) => x.userId)).toContain(b.userId);
    expect((await a.client.post<{ state: string }>("/api/friends/respond", { userId: b.userId, accept: true })).body.state).toBe("friends");
    expect((await b.client.post("/api/dm", { to: a.userId, text: "Now we're friends" })).status).toBe(201);
    // Thread and inbox show public names only, with unread counts.
    const inbox = await a.client.get<{ threads: { userId: string; name: string; unread: number }[] }>("/api/dm");
    const t = inbox.body.threads.find((x) => x.userId === b.userId)!;
    expect(t.name).toBe(b.name);
    expect(t.unread).toBe(2);
    const thread = await a.client.get<{ messages: { mine: boolean; text: string }[] }>(`/api/dm/thread?with=${b.userId}`);
    expect(thread.body.messages.map((m) => m.text)).toEqual(["Hello neighbour", "Now we're friends"]);
    expect(JSON.stringify(thread.body)).not.toMatch(/@example\.test|password/);
    expect((await a.client.get<{ threads: { userId: string; unread: number }[] }>("/api/dm")).body.threads.find((x) => x.userId === b.userId)!.unread).toBe(0);
    // Unfriending puts the Friends-only rule back in force.
    await a.client.post("/api/friends/remove", { userId: b.userId });
    expect((await b.client.post("/api/dm", { to: a.userId, text: "hi again" })).status).toBe(403);
    // Blocks stop messages in both directions even with Everyone.
    await a.client.post("/api/settings", { dmPolicy: "everyone" });
    await a.client.post("/api/social/block", { userId: b.userId, block: true });
    expect((await b.client.post("/api/dm", { to: a.userId, text: "blocked?" })).status).toBe(403);
    expect((await a.client.post("/api/dm", { to: b.userId, text: "blocked?" })).status).toBe(403);
    expect((await b.client.post("/api/friends/request", { userId: a.userId })).status).toBe(403);
  });

  it("filters links and contact details, rejects self-messages and rate-limits bursts", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    expect((await a.client.post("/api/dm", { to: b.userId, text: "visit www.example.com" })).status).toBe(400);
    expect((await a.client.post("/api/dm", { to: b.userId, text: "call 08031234567" })).status).toBe(400);
    expect((await a.client.post("/api/dm", { to: a.userId, text: "me" })).status).toBe(403);
    expect((await a.client.post("/api/dm", { to: b.userId, text: "" })).status).toBe(400);
    let limited = false;
    for (let i = 0; i < 16 && !limited; i++) limited = (await a.client.post("/api/dm", { to: b.userId, text: `message ${i}` })).status === 429;
    expect(limited).toBe(true);
  });

  it("adding someone who already asked you accepts their request", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    await a.client.post("/api/friends/request", { userId: b.userId });
    expect((await b.client.post<{ state: string }>("/api/friends/request", { userId: a.userId })).body.state).toBe("friends");
    expect((await a.client.get<{ friends: { userId: string }[] }>("/api/friends")).body.friends.map((f) => f.userId)).toContain(b.userId);
  });
});

describe("wallet PIN", () => {
  it("is hashed, needs the password to set or remove, is required for transfers and locks after 5 wrong tries", async () => {
    const a = await newPlayer(srv.url);
    const b = await newPlayer(srv.url);
    expect((await a.client.post("/api/security/pin", { password: "wrong password!", pin: "4826" })).status).toBe(401);
    for (const pin of ["1234", "1111", "12a4", "123", "98765"]) expect((await a.client.post("/api/security/pin", { password: PW, pin })).status, pin).toBe(400);
    expect((await a.client.post("/api/security/pin", { password: PW, pin: "4826" })).status).toBe(200);
    const [row] = await srv.db.query<{ pin_hash: string }>("SELECT pin_hash FROM users WHERE id = $1", [a.userId]);
    expect(row!.pin_hash).toMatch(/^scrypt\$/);
    expect(row!.pin_hash).not.toContain("4826");

    const send = (pin?: string) => a.client.post<Err>("/api/bank/transfer", { to: b.name, amount: 500, requestId: `rq${Math.random().toString(36).slice(2, 12)}`, ...(pin ? { pin } : {}) });
    expect((await send()).body.error.code).toBe("pin_required");
    expect((await send("4826")).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await send("0000")).body.error.code).toBe("pin_wrong");
    expect((await send("0000")).body.error.code).toBe("pin_locked");
    // Locked even with the right PIN until the lock expires.
    expect((await send("4826")).body.error.code).toBe("pin_locked");
    expect((await a.client.get<{ pin: { enabled: boolean; lockedUntil: string | null } }>("/api/security")).body.pin.lockedUntil).not.toBeNull();
    // Removing a forgotten PIN needs the account password, and clears the lock.
    expect((await a.client.post("/api/security/pin/remove", { password: "nope nope nope" })).status).toBe(401);
    expect((await a.client.post("/api/security/pin/remove", { password: PW })).status).toBe(200);
    expect((await send()).status).toBe(200);
  });
});

describe("sign out other devices", () => {
  it("revokes every other session but keeps the current one", async () => {
    const a = await newPlayer(srv.url);
    const other = new Client(srv.url);
    expect((await other.post("/api/auth/login", { identifier: a.username, password: PW })).status).toBe(200);
    expect((await other.get("/api/character")).status).toBe(200);
    const out = await a.client.post<{ signedOut: number }>("/api/security/signout-others");
    expect(out.body.signedOut).toBe(1);
    expect((await other.get("/api/character")).status).toBe(401);
    expect((await a.client.get("/api/character")).status).toBe(200);
  });
});

describe("public problem and security reports", () => {
  const good = { category: "other", title: "Map drawer closes the map", description: "Closing the places list also closed the whole map.", elapsedMs: 9000 };

  it("accepts anonymous reports with a reference, validates and bounds every field", async () => {
    const anon = new Client(srv.url);
    const ok = await anon.post<{ reference: string }>("/api/public/reports", good, { "x-forwarded-for": "10.0.0.1" });
    expect(ok.status).toBe(201);
    expect(ok.body.reference).toMatch(/^PHR-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const bad = [
      { ...good, category: "spam" },
      { ...good, title: "ab" },
      { ...good, description: "short" },
      { ...good, description: "x".repeat(4001) },
      { ...good, email: "not-an-email" },
      { ...good, username: "x".repeat(41) },
      { ...good, extra: "field" },
    ];
    for (const b of bad) expect((await anon.post("/api/public/reports", b)).status, JSON.stringify(b).slice(0, 60)).toBe(400);
  });

  it("silently drops bot submissions (honeypot or instant submit)", async () => {
    const anon = new Client(srv.url);
    const before = (await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM public_reports"))[0]!.n;
    expect((await anon.post("/api/public/reports", { ...good, website: "http://spam.example" })).status).toBe(201);
    expect((await anon.post("/api/public/reports", { ...good, elapsedMs: 200 })).status).toBe(201);
    expect((await srv.db.query<{ n: number }>("SELECT count(*)::int AS n FROM public_reports"))[0]!.n).toBe(before);
  });

  it("limits reports per address", async () => {
    // Reports from the same address beyond the hourly limit are refused (the IP is stored only as a hash).
    const anon = new Client(srv.url);
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await anon.post("/api/public/reports", { ...good, title: `Repeated report ${i}` })).status);
    expect(statuses).toContain(429);
    const rows = await srv.db.query<{ ip_hash: string }>("SELECT ip_hash FROM public_reports LIMIT 5");
    for (const r of rows) expect(r.ip_hash).toMatch(/^[0-9a-f]{32}$/);
  });

  it("keeps security reports to admins with security access; players and anonymous users can't read any", async () => {
    await srv.db.query("DELETE FROM public_reports WHERE ip_hash IS NOT NULL AND created_at > now() - interval '2 hours' AND category = 'other'");
    const anon = new Client(srv.url);
    const sec = await anon.post<{ reference: string }>("/api/public/reports", { ...good, category: "security", title: "Session cookie issue" });
    expect(sec.status).toBe(201);
    const player = await newPlayer(srv.url);
    expect((await anon.get("/api/admin/reports")).status).toBe(401);
    expect((await player.client.get("/api/admin/reports")).status).toBe(403);
    const admin = await newPlayer(srv.url);
    await setRole(srv.db, admin.username, "admin");
    const limited = await admin.client.get<{ canSecurity: boolean; hiddenSecurity: number; reports: { reference: string; security: boolean }[] }>("/api/admin/reports");
    expect(limited.body.canSecurity).toBe(false);
    expect(limited.body.reports.some((r) => r.security)).toBe(false);
    expect(limited.body.hiddenSecurity).toBeGreaterThan(0);
    const [secRow] = await srv.db.query<{ id: string }>("SELECT id FROM public_reports WHERE reference = $1", [sec.body.reference]);
    expect((await admin.client.post("/api/admin/reports/review", { id: secRow!.id, status: "triaged" })).status).toBe(403);
    await setSecurityAccess(srv.db, admin.username, true);
    const full = await admin.client.get<{ reports: { reference: string; security: boolean }[] }>("/api/admin/reports");
    expect(full.body.reports.find((r) => r.reference === sec.body.reference)?.security).toBe(true);
    expect((await admin.client.post("/api/admin/reports/review", { id: secRow!.id, status: "triaged", note: "Looking into it" })).status).toBe(200);
  });
});

describe("My Ads (in-game billboard campaigns)", () => {
  it("charges once, validates links and text, refunds on rejection or cancel, shows only approved campaigns", async () => {
    const a = await newPlayer(srv.url);
    await srv.db.query("UPDATE characters SET cash = 200000 WHERE user_id = $1", [a.userId]);
    const base = { board: 0, title: "Tonye Phones", line: "Repairs while you wait", colour: "creek", days: 2 };
    for (const url of ["http://example.com", "javascript:alert(1)", "https://user:pw@example.com", "https://127.0.0.1/x", "https://localhost/x", "ftp://example.com"]) {
      expect((await a.client.post("/api/ads", { ...base, url, requestId: `ad${Math.random().toString(36).slice(2, 10)}` })).status, url).toBe(400);
    }
    expect((await a.client.post("/api/ads", { ...base, title: "see www.x.com", requestId: "adlinkintitle1" })).status).toBe(400);
    expect((await a.client.post("/api/ads", { ...base, board: 999, requestId: "adbadboard01" })).status).toBe(400);
    const req = { ...base, url: "https://example.com/shop", requestId: "adrequest0001" };
    const made = await a.client.post<{ campaign: { id: string; status: string; cost: number }; character: { cash: number } }>("/api/ads", req);
    expect(made.status).toBe(201);
    expect(made.body.campaign.status).toBe("pending");
    expect(made.body.character.cash).toBe(200000 - made.body.campaign.cost);
    // Same request id: no second charge.
    const again = await a.client.post<{ duplicate: boolean; character: { cash: number } }>("/api/ads", req);
    expect(again.body.duplicate).toBe(true);
    expect(again.body.character.cash).toBe(200000 - made.body.campaign.cost);
    // Not live until approved.
    expect((await a.client.get<{ ads: { id: string }[] }>("/api/ads/live")).body.ads.some((x) => x.id === made.body.campaign.id)).toBe(false);
    const admin = await newPlayer(srv.url);
    await setRole(srv.db, admin.username, "admin");
    expect((await a.client.post("/api/admin/ads/review", { id: made.body.campaign.id, approve: true })).status).toBe(403);
    expect((await admin.client.post("/api/admin/ads/review", { id: made.body.campaign.id, approve: true })).status).toBe(200);
    const live = await a.client.get<{ ads: { id: string; url: string; advertiser: string }[] }>("/api/ads/live");
    const shown = live.body.ads.find((x) => x.id === made.body.campaign.id)!;
    expect(shown.url).toBe("https://example.com/shop");
    expect(shown.advertiser).toBe(a.name);
    // Rejection refunds; cancel before review refunds.
    const second = await a.client.post<{ campaign: { id: string } }>("/api/ads", { ...base, requestId: "adrequest0002" });
    await admin.client.post("/api/admin/ads/review", { id: second.body.campaign.id, approve: false, note: "Too similar" });
    const third = await a.client.post<{ campaign: { id: string } }>("/api/ads", { ...base, requestId: "adrequest0003" });
    expect((await a.client.post("/api/ads/cancel", { id: third.body.campaign.id })).status).toBe(200);
    expect((await a.client.post("/api/ads/cancel", { id: third.body.campaign.id })).status).toBe(400);
    const cash = (await a.client.get<{ character: { cash: number } }>("/api/character")).body.character.cash;
    expect(cash).toBe(200000 - made.body.campaign.cost);
    const ledger = await srv.db.query<{ s: string }>("SELECT sum(delta)::text AS s FROM ledger WHERE user_id = $1 AND kind LIKE 'ads.%'", [a.userId]);
    expect(Number(ledger[0]!.s)).toBe(-made.body.campaign.cost);
  });
});

describe("neighbours directory", () => {
  it("lists only opted-in homes with public fields, and visit permission follows the owner's setting", async () => {
    const owner = await newPlayer(srv.url);
    const friend = await newPlayer(srv.url);
    const stranger = await newPlayer(srv.url);
    const listed = async (c: Client) => (await c.get<{ neighbours: { userId: string; canVisit: boolean; name: string }[] }>("/api/neighbours")).body.neighbours.find((n) => n.userId === owner.userId);
    expect(await listed(stranger.client)).toBeUndefined();
    await owner.client.post("/api/settings", { homeListed: true, visitors: "friends" });
    await owner.client.post("/api/friends/request", { userId: friend.userId });
    await friend.client.post("/api/friends/respond", { userId: owner.userId, accept: true });
    expect((await listed(stranger.client))?.canVisit).toBe(false);
    expect((await listed(friend.client))?.canVisit).toBe(true);
    const raw = JSON.stringify((await stranger.client.get("/api/neighbours")).body);
    expect(raw).not.toContain(owner.username);
    expect(raw).not.toMatch(/@example\.test/);
    await owner.client.post("/api/settings", { visitors: "everyone" });
    expect((await listed(stranger.client))?.canVisit).toBe(true);
    await owner.client.post("/api/settings", { visitors: "nobody" });
    expect((await listed(friend.client))?.canVisit).toBe(false);
    await owner.client.post("/api/settings", { homeListed: false });
    expect(await listed(friend.client)).toBeUndefined();
  });
});
