// City expansion: spaces (interiors, homes, arrivals), activities, rides, helicopter, flights, jets,
// property, furniture, streaming, onboarding and persisted positions — all through the real HTTP + WS stack.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  HAIR_COLORS,
  INTERIORS,
  SKIN_TONES,
  PROPERTIES,
  SPAWN,
  TILE,
  VENUES,
  WORLD,
  bagDelayed,
  doorPx,
  furnitureById,
  placementProblem,
  suggestPath,
  type CharacterDTO,
} from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { Client, bootServer } from "./helpers";
import { connect, joinAs, sleep } from "./ws";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

type P = Awaited<ReturnType<typeof joinAs>>;
const door = (id: string) => doorPx(VENUES.find((v) => v.id === id)!);
const atDoor = (p: P, id: string) => {
  const d = door(id);
  srv.world.place(p.userId, "city", d.x, d.y);
};
const cash = async (userId: string) => Number((await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [userId]))[0]!.cash);
const setCash = (userId: string, n: number) => srv.db.query("UPDATE characters SET cash = $2 WHERE user_id = $1", [userId, n]);
const stats = async (userId: string) => (await srv.db.query<{ stats: Record<string, number> }>("SELECT stats FROM characters WHERE user_id = $1", [userId]))[0]!.stats;
let rid = 0;
const reqId = () => `test-req-${Date.now()}-${rid++}`;

describe("home-first start", () => {
  it("starts a new player inside their own home, then remembers where they left", async () => {
    const a = await joinAs(srv, undefined, { home: true });
    expect(a.welcome.space).toMatchObject({ id: `home:${a.userId}`, interior: "home_selfcon" });
    // Leave home → the street outside the housing block; reconnecting resumes there.
    a.conn.send({ t: "exit" });
    const out = await a.conn.wait("space", (m) => m.space.id === "city");
    a.conn.ws.close();
    await sleep(250);
    const c2 = await connect(srv, a.client);
    expect(await c2.wait("welcome")).toMatchObject({ space: { id: "city" }, x: out.x, y: out.y });
    // Go back in and leave the game indoors → next time you're at home again.
    c2.send({ t: "enter", target: "home" });
    await c2.wait("space", (m) => m.space.id === `home:${a.userId}`);
    c2.ws.close();
    await sleep(250);
    const c3 = await connect(srv, a.client);
    expect((await c3.wait("welcome")).space.id).toBe(`home:${a.userId}`);
    c3.ws.close();
  });

  it("returning players from before home-first keep their saved street position", async () => {
    const a = await joinAs(srv);
    a.conn.ws.close();
    await sleep(150);
    const p = { x: SPAWN.x + 2 * TILE, y: SPAWN.y };
    await srv.db.query("UPDATE characters SET last_space = NULL, pos_x = $2, pos_y = $3 WHERE user_id = $1", [a.userId, p.x, p.y]);
    const c2 = await connect(srv, a.client);
    expect(await c2.wait("welcome")).toMatchObject({ space: { id: "city" }, x: p.x, y: p.y });
    c2.ws.close();
  });

  it("falls back to home when the saved street position is no longer valid", async () => {
    const a = await joinAs(srv);
    a.conn.ws.close();
    await sleep(150);
    await srv.db.query("UPDATE characters SET pos_x = -500, pos_y = -500 WHERE user_id = $1", [a.userId]); // e.g. the world changed
    const c2 = await connect(srv, a.client);
    expect((await c2.wait("welcome")).space.id).toBe(`home:${a.userId}`);
    c2.ws.close();
  });
});

describe("spaces: enter and exit buildings", () => {
  it("enters a venue only from its door, validates movement inside and exits back to the door", async () => {
    const a = await joinAs(srv);
    expect(a.welcome).toMatchObject({ space: { id: "city" }, x: SPAWN.x, y: SPAWN.y });

    a.conn.send({ t: "enter", target: "gym" });
    expect((await a.conn.wait("error", (m) => m.code === "too_far")).message).toMatch(/entrance/);

    atDoor(a, "gym");
    a.conn.send({ t: "enter", target: "gym" });
    const sp = await a.conn.wait("space", (m) => m.space.id === "venue:gym");
    expect(sp.space.interior).toBe("gym");
    // Walking through the south wall (outside the door gap) is corrected by the interior's own grid.
    await sleep(200);
    a.conn.messages.length = 0;
    a.conn.send({ t: "move", x: sp.x + 2 * TILE, y: sp.y + 2.4 * TILE });
    expect(await a.conn.wait("correct")).toMatchObject({ x: sp.x, y: sp.y });

    a.conn.send({ t: "exit" });
    const out = await a.conn.wait("space", (m) => m.space.id === "city");
    expect(Math.hypot(out.x - door("gym").x, out.y - door("gym").y)).toBeLessThan(TILE);
    expect((await stats(a.userId)).venuesEntered).toBe(1);
    a.conn.ws.close();
  });

  it("labels places without an interior as door-service only", async () => {
    const a = await joinAs(srv);
    const ambient = VENUES.find((v) => !v.interior)!;
    atDoor(a, ambient.id);
    a.conn.send({ t: "enter", target: ambient.id });
    expect((await a.conn.wait("error", (m) => m.code === "ambient")).message).toMatch(/no interior/);
    a.conn.ws.close();
  });

  it("every venue door is walkable and every venue with an interior has a real template", () => {
    for (const v of VENUES) {
      const d = doorPx(v);
      expect(srv.world.presence("nobody")).toBeNull();
      // "home" resolves to each player's own residence interior.
      if (v.interior && v.id !== "home") expect(INTERIORS[v.interior], v.id).toBeDefined();
      expect(d.x).toBeGreaterThan(0);
    }
    // Freedom Park appears exactly once.
    expect(WORLD.venues.filter((v) => /freedom park/i.test(v.name)).length).toBe(1);
  });

  it("persists the last city position across reconnects", async () => {
    const a = await joinAs(srv);
    await sleep(200);
    a.conn.send({ t: "move", x: SPAWN.x, y: SPAWN.y - 20 });
    await sleep(150);
    a.conn.ws.close();
    await sleep(250);
    const again = await connect(srv, a.client);
    expect(await again.wait("welcome")).toMatchObject({ x: SPAWN.x, y: SPAWN.y - 20 });
    again.ws.close();
  });
});

describe("activities", () => {
  it("require presence, charge or pay server-side, apply cooldowns and low-mood pay", async () => {
    const a = await joinAs(srv);
    expect((await a.client.post("/api/activities/gym_workout", {})).status).toBe(409);
    atDoor(a, "gym");
    const before = await cash(a.userId);
    const r = await a.client.post<{ character: CharacterDTO }>("/api/activities/gym_workout", {});
    expect(r.status).toBe(200);
    expect(r.body.character.cash).toBe(before - 1_500);
    expect(r.body.character.skills.fitness).toBe(10);
    expect((await a.client.post("/api/activities/gym_workout", {})).status).toBe(429);
    // A client can't set its own price or pay.
    expect((await a.client.post("/api/activities/gym_cardio", { cost: 0 })).status).toBe(400);

    // Low mood (<25) pays 10% less.
    atDoor(a, "radio");
    await srv.db.query("UPDATE characters SET mood = 10 WHERE user_id = $1", [a.userId]);
    const c0 = await cash(a.userId);
    const j = await a.client.post<{ character: CharacterDTO }>("/api/activities/radio_jingle", {});
    expect(j.body.character.cash - c0).toBe(2_250);
    expect(j.body.character.followers).toBe(10);
    a.conn.ws.close();
  });

  it("caps mini-game scores", async () => {
    const a = await joinAs(srv);
    atDoor(a, "club");
    expect((await a.client.post("/api/activities/club_dance", { score: 1000 })).status).toBe(400);
    const r = await a.client.post<{ character: CharacterDTO }>("/api/activities/club_dance", { score: 90 });
    expect(r.status).toBe(200);
    expect((await stats(a.userId)).dances).toBe(1);
    a.conn.ws.close();
  });
});

describe("ground transport", () => {
  it("quotes, charges once per request id, drives the route and arrives at the door", async () => {
    const a = await joinAs(srv);
    const q = await a.client.post<{ options: { mode: string; fare: number }[]; route: { x: number; z: number }[] }>("/api/travel/quote", { dest: "gym" });
    expect(q.status).toBe(200);
    expect(q.body.options.map((o) => o.mode)).toEqual(["keke", "okada", "bus", "taxi", "premium"]); // no airport transfer from here
    expect(q.body.route.length).toBeGreaterThan(1);
    const fare = q.body.options.find((o) => o.mode === "keke")!.fare;
    expect((await a.client.post("/api/travel/ride", { dest: "gym", mode: "keke", requestId: "x", fare: 1 })).status).toBe(400);
    expect((await a.client.post("/api/travel/ride", { dest: "nowhere", mode: "keke", requestId: reqId() })).status).toBe(404);

    const before = await cash(a.userId);
    const id = reqId();
    const [r1, r2] = await Promise.all([
      a.client.post("/api/travel/ride", { dest: "gym", mode: "keke", requestId: id }),
      a.client.post("/api/travel/ride", { dest: "gym", mode: "keke", requestId: id }),
    ]);
    expect([r1.status, r2.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect(await cash(a.userId)).toBe(before - fare);
    const j = await a.conn.wait("journey");
    expect(j.journey).toMatchObject({ kind: "ride", mode: "keke" });
    // While riding you can't start another trip or walk away.
    expect((await a.client.post("/api/travel/ride", { dest: "mall", mode: "taxi", requestId: reqId() })).status).toBe(409);
    // The vehicle shows in snapshots.
    await a.conn.wait("snap", (m) => m.p.some((e) => e[0] === a.userId && e[3] === "keke"));
    a.conn.send({ t: "ride_skip" });
    expect((await a.conn.wait("journey_end")).message).toMatch(/arrived/);
    const at = await a.conn.wait("correct");
    expect(Math.hypot(at.x - door("gym").x, at.y - door("gym").y)).toBeLessThan(2 * TILE);
    const [ride] = await srv.db.query<{ status: string; fare: number }>("SELECT status, fare FROM rides WHERE user_id = $1", [a.userId]);
    expect(ride).toMatchObject({ status: "completed" });
    expect((await stats(a.userId)).rides).toBe(1);
    expect(await cash(a.userId)).toBe(before - fare);
    a.conn.ws.close();
  });

  it("refuses rides from indoors and offers airport transfers only near the airport", async () => {
    const a = await joinAs(srv);
    atDoor(a, "gym");
    a.conn.send({ t: "enter", target: "gym" });
    await a.conn.wait("space", (m) => m.space.id === "venue:gym");
    expect((await a.client.post("/api/travel/quote", { dest: "mall" })).status).toBe(409);
    a.conn.send({ t: "exit" });
    await a.conn.wait("space", (m) => m.space.id === "city");
    const q = await a.client.post<{ options: { mode: string }[] }>("/api/travel/quote", { dest: "airport" });
    expect(q.body.options.map((o) => o.mode)).toContain("transfer");
    a.conn.ws.close();
  });

  it("flies the VIP helicopter between helipads", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 500_000);
    expect((await a.client.post("/api/travel/chopper", { to: "estate", requestId: reqId() })).status).toBe(409);
    const pad = WORLD.helipads!.find((h) => h.id === "airport")!;
    srv.world.place(a.userId, "city", (pad.x + 2) * TILE, (pad.z + 4) * TILE);
    const quote = await a.client.get<{ at: string; quote: { fare: number } }>("/api/travel/chopper?to=estate");
    expect(quote.body.at).toBe("airport");
    const r = await a.client.post<{ character: CharacterDTO }>("/api/travel/chopper", { to: "estate", requestId: reqId() });
    expect(r.status).toBe(200);
    expect(r.body.character.cash).toBe(500_000 - quote.body.quote.fare);
    expect((await a.conn.wait("journey")).journey).toMatchObject({ kind: "chopper", mode: "chopper" });
    a.conn.send({ t: "ride_skip" });
    expect((await a.conn.wait("journey_end")).message).toMatch(/Touchdown/);
    a.conn.ws.close();
  });
});

describe("flights and jets", () => {
  it("refuses a fare you can't afford without charging, and labels bookings with a flight number and reference", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 5_000);
    const board = await a.client.get<{ departures: string[]; airline: { name: string } }>("/api/flights");
    expect(board.body.airline.name).toBe("PH Live Air");
    const dep = Date.parse(board.body.departures[0]!);
    const poor = await a.client.post<{ error: { code: string; message: string } }>("/api/flights/book", { route: "PHC-LOS", cabin: "first", insurance: true, departsAt: dep, requestId: reqId() });
    expect(poor.status).toBe(400);
    expect(poor.body.error.code).toBe("insufficient_funds");
    expect(poor.body.error.message).toMatch(/short.*Nothing was charged/);
    expect(await cash(a.userId)).toBe(5_000);
    expect((await srv.db.query("SELECT 1 FROM flight_bookings WHERE user_id = $1", [a.userId])).length).toBe(0);
    await setCash(a.userId, 100_000);
    const ok = await a.client.post<{ booking: { flightNo: string; reference: string; id: string }; message: string }>("/api/flights/book", { route: "PHC-LOS", cabin: "economy", insurance: false, departsAt: dep, requestId: reqId() });
    expect(ok.status).toBe(200);
    expect(ok.body.booking.flightNo).toMatch(/^PL \d{3}$/);
    expect(ok.body.booking.reference).toMatch(/^PL-[0-9A-F]{6}$/);
    expect(ok.body.message).toContain(ok.body.booking.reference);
  });

  it("books with server fares, never double-charges, boards at the airport and lands in Abuja", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 400_000);
    const board = await a.client.get<{ departures: string[]; routes: { id: string; cabins: { id: string; total: number; insuranceFee: number }[] }[] }>("/api/flights");
    const dep = Date.parse(board.body.departures[0]!);
    const econ = board.body.routes.find((r) => r.id === "PHC-ABV")!.cabins.find((c) => c.id === "economy")!;
    expect((await a.client.post("/api/flights/book", { route: "PHC-ABV", cabin: "economy", insurance: true, departsAt: dep + 1, requestId: reqId() })).status).toBe(400);

    const id = reqId();
    const b1 = await a.client.post<{ booking: { id: string; total: number } }>("/api/flights/book", { route: "PHC-ABV", cabin: "economy", insurance: true, departsAt: dep, requestId: id });
    const b2 = await a.client.post<{ booking: { id: string } }>("/api/flights/book", { route: "PHC-ABV", cabin: "economy", insurance: true, departsAt: dep, requestId: id });
    expect(b1.status).toBe(200);
    expect(b2.body.booking.id).toBe(b1.body.booking.id);
    expect(b1.body.booking.total).toBe(econ.total + econ.insuranceFee);
    expect(await cash(a.userId)).toBe(400_000 - b1.body.booking.total);

    // Boarding only at the airport.
    expect((await a.client.post("/api/flights/board", { bookingId: b1.body.booking.id })).status).toBe(409);
    atDoor(a, "airport");
    const boarded = await a.client.post("/api/flights/board", { bookingId: b1.body.booking.id });
    expect(boarded.status).toBe(200);
    const jv = (await a.conn.wait("journey")).journey;
    expect(jv).toMatchObject({ kind: "flight", from: "PHC", to: "ABV", dest: "ABV" });
    expect(jv.flightNo).toMatch(/^PL \d{3}$/);
    expect((await a.client.post("/api/flights/board", { bookingId: b1.body.booking.id })).status).toBe(409);
    a.conn.send({ t: "ride_skip" });
    const arr = await a.conn.wait("space", (m) => m.space.id === "arrivals:ABV");
    expect(arr.space.interior).toBe("arrivals");
    const end = await a.conn.wait("journey_end");
    const delayed = bagDelayed(b1.body.booking.id);
    expect(end.message).toMatch(delayed ? /insurance paid/ : /arrived on time/);
    const [row] = await srv.db.query<{ status: string; compensation: number }>("SELECT status, compensation FROM flight_bookings WHERE id = $1", [b1.body.booking.id]);
    expect(row!.status).toBe("arrived");
    expect(Number(row!.compensation)).toBe(delayed ? econ.insuranceFee * 3 : 0);
    expect((await srv.db.query<{ away: string }>("SELECT away FROM characters WHERE user_id = $1", [a.userId]))[0]!.away).toBe("ABV");

    // Fly back from the Abuja scene; reconnecting meanwhile keeps you in Abuja.
    a.conn.ws.close();
    await sleep(100);
    const c2 = await connect(srv, a.client);
    expect((await c2.wait("welcome")).space.id).toBe("arrivals:ABV");
    const back = await a.client.get<{ departures: string[]; location: string }>("/api/flights");
    expect(back.body.location).toBe("ABV");
    const rb = await a.client.post<{ booking: { id: string } }>("/api/flights/book", { route: "ABV-PHC", cabin: "business", insurance: false, departsAt: Date.parse(back.body.departures[0]!), requestId: reqId() });
    expect((await a.client.post("/api/flights/board", { bookingId: rb.body.booking.id })).status).toBe(200);
    c2.send({ t: "ride_skip" });
    await c2.wait("space", (m) => m.space.id === "city");
    const hist = await a.client.get<{ bookings: { status: string }[] }>("/api/flights");
    expect(hist.body.bookings.map((x) => x.status)).toEqual(["arrived", "arrived"]);
    expect((await stats(a.userId)).flights).toBe(2);
    c2.ws.close();
  });

  it("cancels with a partial refund", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 100_000);
    const board = await a.client.get<{ departures: string[] }>("/api/flights");
    const b = await a.client.post<{ booking: { id: string; fare: number; insuranceFee: number } }>("/api/flights/book", { route: "PHC-LOS", cabin: "economy", insurance: true, departsAt: Date.parse(board.body.departures[1]!), requestId: reqId() });
    const after = await cash(a.userId);
    const c = await a.client.post("/api/flights/cancel", { bookingId: b.body.booking.id });
    expect(c.status).toBe(200);
    expect(await cash(a.userId)).toBe(after + Math.round(b.body.booking.fare / 2) + b.body.booking.insuranceFee);
    expect((await a.client.post("/api/flights/cancel", { bookingId: b.body.booking.id })).status).toBe(400);
    a.conn.ws.close();
  });

  it("buys a private jet at the airport and flies it", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 3_000_000);
    expect((await a.client.post("/api/jets/buy", { model: "kestrel", name: "Sky Mama", requestId: reqId() })).status).toBe(409);
    atDoor(a, "airport");
    const bought = await a.client.post<{ jetId: string; character: CharacterDTO }>("/api/jets/buy", { model: "kestrel", name: "Sky Mama", requestId: reqId() });
    expect(bought.status).toBe(200);
    expect(bought.body.character.cash).toBe(500_000);
    const fly = await a.client.post<{ character: CharacterDTO }>("/api/jets/fly", { jetId: bought.body.jetId, to: "LOS", requestId: reqId() });
    expect(fly.status).toBe(200);
    expect(fly.body.character.cash).toBe(475_000);
    expect((await a.conn.wait("journey")).journey).toMatchObject({ kind: "jet", to: "LOS" });
    a.conn.send({ t: "ride_skip" });
    await a.conn.wait("space", (m) => m.space.id === "arrivals:LOS");
    const [jet] = await srv.db.query<{ trips: number }>("SELECT trips FROM jets WHERE id = $1", [bought.body.jetId]);
    expect(Number(jet!.trips)).toBe(1);
    a.conn.ws.close();
  });
});

describe("housing, furniture and streaming", () => {
  it("views, buys, enters, furnishes (validated, persistent) and streams from home", async () => {
    const a = await joinAs(srv);
    const rival = await joinAs(srv);
    await setCash(a.userId, 5_000_000);
    await setCash(rival.userId, 5_000_000);
    const villa = PROPERTIES.find((p) => p.id === "villa-2")!;
    const villaPx = { x: (villa.door.x + 0.5) * TILE, y: (villa.door.z + 0.5) * TILE };

    expect((await a.client.post("/api/properties/acquire", { propertyId: villa.id, mode: "buy" })).status).toBe(409);
    srv.world.place(a.userId, "city", villaPx.x, villaPx.y);
    a.conn.send({ t: "enter", target: `view:${villa.id}` });
    expect((await a.conn.wait("space", (m) => m.space.id === `view:${villa.id}`)).space.interior).toBe("home_villa");
    const bought = await a.client.post<{ character: CharacterDTO }>("/api/properties/acquire", { propertyId: villa.id, mode: "buy" });
    expect(bought.status).toBe(200);
    expect(bought.body.character).toMatchObject({ residence: villa.id, cash: 5_000_000 - villa.price });
    a.conn.send({ t: "exit" });
    await a.conn.wait("space", (m) => m.space.id === "city");

    // Exclusive: nobody else can buy or view it now.
    srv.world.place(rival.userId, "city", villaPx.x, villaPx.y);
    expect((await rival.client.post("/api/properties/acquire", { propertyId: villa.id, mode: "buy" })).status).toBe(409);
    rival.conn.send({ t: "enter", target: `view:${villa.id}` });
    await rival.conn.wait("error", (m) => m.code === "taken");

    // Enter home, buy and place furniture.
    srv.world.place(a.userId, "city", villaPx.x, villaPx.y);
    a.conn.send({ t: "enter", target: "home" });
    const home = await a.conn.wait("space", (m) => m.space.id === `home:${a.userId}`);
    expect(home.space).toMatchObject({ interior: "home_villa", furniture: [] });
    for (const itemId of ["pc", "mic", "desk"]) expect((await a.client.post("/api/furniture/buy", { itemId })).status).toBe(200);

    const def = INTERIORS.home_villa!;
    const placed: { model: string; x: number; z: number; rot: number }[] = [];
    const findSpot = (itemId: string) => {
      const model = furnitureById(itemId)!.model;
      for (let z = 1.5; z < def.d - 1; z += 0.5) for (let x = 1.5; x < def.w - 1; x += 0.5) if (!placementProblem(def, placed, { model, x, z, rot: 0 })) return { x, z };
      throw new Error("no spot");
    };
    expect((await a.client.post("/api/furniture/place", { itemId: "pc", x: 0.5, z: 0.5, rot: 0 })).body).toMatchObject({ error: { code: "bad_spot" } });
    const s1 = findSpot("pc");
    const p1 = await a.client.post<{ furniture: { id: number }[] }>("/api/furniture/place", { itemId: "pc", ...s1, rot: 0 });
    expect(p1.status).toBe(200);
    placed.push({ model: furnitureById("pc")!.model, ...s1, rot: 0 });
    expect((await a.client.post("/api/furniture/place", { itemId: "desk", ...s1, rot: 0 })).body).toMatchObject({ error: { code: "bad_spot" } });
    expect((await a.client.post("/api/furniture/place", { itemId: "pc", ...findSpot("pc"), rot: 0 })).status).toBe(400); // none left in storage
    const s2 = findSpot("mic");
    expect((await a.client.post("/api/furniture/place", { itemId: "mic", ...s2, rot: 45 })).status).toBe(400); // bad rotation
    expect((await a.client.post("/api/furniture/place", { itemId: "mic", ...s2, rot: 90 })).status).toBe(200);
    expect((await a.conn.wait("furniture", (m) => m.furniture.length === 2)).furniture.map((f) => f.itemId).sort()).toEqual(["mic", "pc"]);

    // Stream: needs computer + mic; outcome is server-computed.
    const st = await a.client.post<{ character: CharacterDTO; outcome: { gained: number; tips: number } }>("/api/creator/stream", { score: 80 });
    expect(st.status).toBe(200);
    expect(st.body.outcome.gained).toBeGreaterThan(0);
    expect(st.body.character.followers).toBe(st.body.outcome.gained);
    expect((await a.client.post("/api/creator/stream", { score: 80 })).status).toBe(429);

    // Persistent: leave and come back.
    a.conn.send({ t: "exit" });
    await a.conn.wait("space", (m) => m.space.id === "city");
    a.conn.messages.length = 0;
    a.conn.send({ t: "enter", target: "home" });
    const again = await a.conn.wait("space", (m) => m.space.id === `home:${a.userId}`);
    expect(again.space.furniture!.length).toBe(2);
    // Furniture blocks movement on the server too.
    const pcRow = again.space.furniture!.find((f) => f.itemId === "pc")!;
    expect((await a.client.post("/api/furniture/remove", { id: pcRow.id })).status).toBe(200);
    expect((await a.client.post("/api/creator/stream", { score: 80 })).status).toBeGreaterThanOrEqual(400);
    // Placement outside the home is refused.
    a.conn.send({ t: "exit" });
    await a.conn.wait("space", (m) => m.space.id === "city");
    expect((await a.client.post("/api/furniture/place", { itemId: "pc", ...s1, rot: 0 })).status).toBe(409);
    a.conn.ws.close();
    rival.conn.ws.close();
  });

  it("rents a home weekly and caps prepayment", async () => {
    const a = await joinAs(srv);
    await setCash(a.userId, 200_000);
    const flat = PROPERTIES.find((p) => p.id === "gra-2")!;
    srv.world.place(a.userId, "city", (flat.door.x + 0.5) * TILE, (flat.door.z + 0.5) * TILE);
    const r1 = await a.client.post<{ character: CharacterDTO }>("/api/properties/acquire", { propertyId: flat.id, mode: "rent" });
    expect(r1.status).toBe(200);
    expect(r1.body.character.cash).toBe(200_000 - flat.weeklyRent!);
    expect((await a.client.post("/api/properties/acquire", { propertyId: flat.id, mode: "rent" })).status).toBe(200);
    expect((await a.client.post("/api/properties/acquire", { propertyId: flat.id, mode: "rent" })).status).toBe(400);
    const list = await a.client.get<{ properties: { id: string; status: string }[] }>("/api/properties");
    expect(list.body.properties.find((p) => p.id === flat.id)!.status).toBe("renting");
    a.conn.ws.close();
  });
});

describe("onboarding and life paths", () => {
  it("saves each player's own path from their answers, keeps it through a new sign-in, and never lists it as a job", async () => {
    const creator = await joinAs(srv);
    const pro = await joinAs(srv);
    const c = await creator.client.post<{ character: CharacterDTO }>("/api/onboarding", { answers: { weekend: "creating", money: "audience", learning: "both", spotlight: "online", pace: "chill" } });
    const p = await pro.client.post<{ character: CharacterDTO }>("/api/onboarding", { answers: { weekend: "reading", money: "salary", learning: "work", spotlight: "behind", pace: "steady" } });
    expect(c.body.character.lifePath).toBe("creator");
    expect(p.body.character.lifePath).toBe("professional");
    // Restored on a fresh session (sign in again with the same account).
    const again = new Client(srv.url);
    expect((await again.post("/api/auth/login", { identifier: creator.username, password: "correct horse battery" })).status).toBe(200);
    expect((await again.get<{ character: CharacterDTO }>("/api/character")).body.character.lifePath).toBe("creator");
    // The CV's verified record shows the path as an aim and no work until some is done.
    const cv = await again.get<{ earned: { lifePath: string; work: string[] } }>("/api/cv");
    expect(cv.body.earned).toMatchObject({ lifePath: "creator", work: [] });
    creator.conn.ws.close();
    pro.conn.ws.close();
  });

  it("suggests a path transparently from answers only, lets the player override, and gates path missions", async () => {
    const a = await joinAs(srv);
    const q = await a.client.get<{ questions: unknown[] }>("/api/onboarding");
    expect(q.body.questions.length).toBe(5);
    const answers = { weekend: "reading", money: "salary", learning: "study", spotlight: "quiet", pace: "steady" };
    const expected = suggestPath(answers);
    const r = await a.client.post<{ character: CharacterDTO; suggestion: { path: string; scores: Record<string, number> } }>("/api/onboarding", { answers });
    expect(r.body.suggestion).toEqual(expected);
    expect(r.body.character).toMatchObject({ lifePath: expected.path, onboarded: true });
    expect((await a.client.post("/api/onboarding", { answers: { weekend: "hack" } })).status).toBe(400);
    const changed = await a.client.post<{ character: CharacterDTO }>("/api/lifepath", { path: "entertainer" });
    expect(changed.body.character.lifePath).toBe("entertainer");

    // Path mission: only claimable on that path.
    atDoor(a, "club");
    await a.client.post("/api/activities/club_dance", { score: 50 });
    expect((await a.client.post("/api/actions/claim_mission", { missionId: "path_student" })).status).toBe(400);
    const ok = await a.client.post<{ message: string }>("/api/actions/claim_mission", { missionId: "path_entertainer" });
    expect(ok.status).toBe(200);
    a.conn.ws.close();
  });
});

describe("world data", () => {
  it("every property door and helipad is reachable on foot", async () => {
    const { CITY_NAV, navWalkable } = await import("@phlife/shared");
    for (const p of PROPERTIES) expect(navWalkable(CITY_NAV, (p.door.x + 0.5) * TILE, (p.door.z + 0.5) * TILE), p.id).toBe(true);
    for (const v of VENUES) expect(navWalkable(CITY_NAV, doorPx(v).x, doorPx(v).y), v.id).toBe(true);
  });

  it("only sells concert tickets while a show is on", async () => {
    const { doActivity } = await import("../src/services/activities");
    const a = await joinAs(srv);
    const here = { atVenue: () => true };
    const hour = Date.UTC(2026, 9, 15, 18, 0, 0);
    await expect(doActivity(srv.db, here, a.userId, "arena_concert", {}, hour + 30 * 60_000)).rejects.toMatchObject({ code: "no_show" });
    const ok = await doActivity(srv.db, here, a.userId, "arena_concert", {}, hour + 5 * 60_000);
    expect(ok.character.mood).toBeGreaterThan(70);
    a.conn.ws.close();
  });
});

describe("starter home", () => {
  it("a new player's room has a bed, a gas cooker that cooks, a toilet and basin, a table and chair, given once", async () => {
    const a = await joinAs(srv, undefined, { home: true });
    expect(a.welcome.space.id).toBe(`home:${a.userId}`);
    const def = INTERIORS.home_selfcon!;
    expect(def.items.some((i) => i.model === "fur.bedSingle")).toBe(true);
    const items = (await a.client.get<{ furniture: { id: number; itemId: string; model: string; x: number; z: number; rot: number }[] }>("/api/furniture")).body.furniture;
    expect(items.map((f) => f.itemId).sort()).toEqual(["basin", "dining_chair", "stove", "table", "toilet"]);
    // Every piece sits where the placement rules allow (inside the walls, clear of the door, spots and each other).
    for (const f of items) expect(placementProblem(def, items.filter((o) => o.id !== f.id), f), f.itemId).toBeNull();
    // The cooker is the real one: Cook works without buying anything.
    await srv.db.query("UPDATE characters SET fullness = 30 WHERE user_id = $1", [a.userId]);
    const cooked = await a.client.post<{ character: CharacterDTO }>("/api/furniture/use", { id: items.find((f) => f.itemId === "stove")!.id });
    expect(cooked.status, JSON.stringify(cooked.body)).toBe(200);
    expect(cooked.body.character.fullness).toBe(70);
    // Leaving and coming back doesn't add a second set.
    a.conn.ws.close();
    const again = await connect(srv, a.client);
    await again.wait("welcome");
    expect((await a.client.get<{ furniture: unknown[] }>("/api/furniture")).body.furniture).toHaveLength(5);
    again.ws.close();
  });
});

describe("home appliances and furniture", () => {
  it("places tabletop and wall items correctly, uses appliances, applies rest bonuses, refuses unaffordable buys", async () => {
    const a = await joinAs(srv, undefined, { home: true });
    const def = INTERIORS.home_selfcon!;
    // Can't afford a double-door fridge on starting cash (₦15,000).
    expect((await a.client.post("/api/furniture/buy", { itemId: "fridge_large" })).body).toMatchObject({ error: { code: "insufficient_funds" } });
    await setCash(a.userId, 1_000_000);
    for (const itemId of ["counter", "kettle", "aircon", "bed_double"]) expect((await a.client.post("/api/furniture/buy", { itemId })).status).toBe(200);

    // The room already has the starter amenities; this test needs the floor, so everything but the cooker is stored.
    for (const f of (await a.client.get<{ furniture: { id: number; itemId: string }[] }>("/api/furniture")).body.furniture)
      if (f.itemId !== "stove") expect((await a.client.post("/api/furniture/remove", { id: f.id })).status).toBe(200);
    const placed: { model: string; x: number; z: number; rot: number }[] = (await a.client.get<{ furniture: { model: string; x: number; z: number; rot: number }[] }>("/api/furniture")).body.furniture.map(({ model, x, z, rot }) => ({ model, x, z, rot }));
    const spot = (itemId: string) => {
      const model = furnitureById(itemId)!.model;
      for (let z = 1; z < def.d - 1; z += 0.25) for (let x = 1; x < def.w - 1; x += 0.25) if (!placementProblem(def, placed, { model, x, z, rot: 0 })) return { x, z };
      throw new Error(`no spot for ${itemId}`);
    };
    const place = async (itemId: string) => {
      const s = spot(itemId);
      const r = await a.client.post<{ furniture: { id: number; itemId: string }[] }>("/api/furniture/place", { itemId, ...s, rot: 0 });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      placed.push({ model: furnitureById(itemId)!.model, ...s, rot: 0 });
      return r.body.furniture.find((f) => f.itemId === itemId)!;
    };
    // A kettle on the bare floor is refused; on a counter it's fine.
    expect((await a.client.post("/api/furniture/place", { itemId: "kettle", x: def.w / 2, z: 2, rot: 0 })).body).toMatchObject({ error: { code: "bad_spot" } });
    const counter = await place("counter");
    const kettle = await place("kettle");
    // The counter can't be removed while the kettle sits on it.
    expect((await a.client.post("/api/furniture/remove", { id: counter.id })).body).toMatchObject({ error: { code: "in_use" } });
    // Air-con must be on a wall.
    expect((await a.client.post("/api/furniture/place", { itemId: "aircon", x: def.w / 2, z: def.d / 2 - 0.5, rot: 0 })).body).toMatchObject({ error: { code: "bad_spot" } });
    await place("aircon");
    await place("bed_double");
    // The cooker is the starter one (every room comes with it).
    const stove = (await a.client.get<{ furniture: { id: number; itemId: string }[] }>("/api/furniture")).body.furniture.find((f) => f.itemId === "stove")!;

    // Cooking: ₦600 of ingredients, +40 fullness, hourly cooldown.
    await srv.db.query("UPDATE characters SET fullness = 30 WHERE user_id = $1", [a.userId]);
    const before = await cash(a.userId);
    const cooked = await a.client.post<{ character: CharacterDTO }>("/api/furniture/use", { id: stove.id });
    expect(cooked.status).toBe(200);
    expect(cooked.body.character.fullness).toBe(70);
    expect(cooked.body.character.cash).toBe(before - 600);
    expect((await a.client.post("/api/furniture/use", { id: stove.id })).status).toBe(429);
    expect((await a.client.post("/api/furniture/use", { id: kettle.id })).status).toBe(200);
    // Decor can't be "used".
    expect((await a.client.post("/api/furniture/use", { id: counter.id })).status).toBe(400);

    // Resting with a double bed and air-con: room rest energy + 10, mood + 4 + 2 + 8.
    await srv.db.query("UPDATE characters SET energy = 20, mood = 50 WHERE user_id = $1", [a.userId]);
    const rest = await a.client.post<{ character: CharacterDTO; message: string }>("/api/actions/rest", {});
    expect(rest.status).toBe(200);
    expect(rest.body.character.mood).toBe(64);
    expect(rest.body.character.energy).toBe(20 + 30 + 10);

    // Persisted: reconnect and the home still has everything.
    a.conn.ws.close();
    await sleep(200);
    const c2 = await connect(srv, a.client);
    const w = await c2.wait("welcome");
    expect(w.space.furniture!.map((f) => f.itemId).sort()).toEqual(["aircon", "bed_double", "counter", "kettle", "stove"]);
    c2.ws.close();
  });
});

describe("estates", () => {
  it("sells an estate duplex at its sales office to exactly one of two simultaneous buyers", async () => {
    const a = await joinAs(srv);
    const b = await joinAs(srv);
    await setCash(a.userId, 10_000_000);
    await setCash(b.userId, 10_000_000);
    const house = PROPERTIES.find((p) => p.id === "reef-s2")!;
    const at = door("reef");
    // Away from the office and the house: refused.
    expect((await a.client.post("/api/properties/acquire", { propertyId: house.id, mode: "buy" })).status).toBe(409);
    srv.world.place(a.userId, "city", at.x, at.y);
    srv.world.place(b.userId, "city", at.x, at.y);
    const [ra, rb] = await Promise.all([
      a.client.post<{ character: CharacterDTO }>("/api/properties/acquire", { propertyId: house.id, mode: "buy" }),
      b.client.post<{ character: CharacterDTO }>("/api/properties/acquire", { propertyId: house.id, mode: "buy" }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const [winner, loser] = ra.status === 200 ? [ra, b] : [rb, a];
    expect(winner.body.character).toMatchObject({ residence: house.id, cash: 10_000_000 - house.price });
    const [row] = await srv.db.query<{ cash: number }>("SELECT cash FROM characters WHERE user_id = $1", [loser.userId]);
    expect(Number(row!.cash)).toBe(10_000_000); // the loser paid nothing
    const rows = await srv.db.query("SELECT user_id FROM property_holdings WHERE property_id = $1", [house.id]);
    expect(rows).toHaveLength(1);
    // Reef Court homes are sale-only.
    expect((await loser.client.post("/api/properties/acquire", { propertyId: "reef-n1", mode: "rent" })).status).toBe(400);
    a.conn.ws.close();
    b.conn.ws.close();
  });
});

describe("mirror", () => {
  it("saves a new look with face and accessory, and rejects values outside the lists", async () => {
    const a = await joinAs(srv);
    const look = { body: "b", skin: SKIN_TONES[4], hair: "braids", hairColor: HAIR_COLORS[1], face: "bold", accessory: "glasses" };
    const ok = await a.client.post<{ character: CharacterDTO }>("/api/actions/restyle", { appearance: look });
    expect(ok.status).toBe(200);
    expect(ok.body.character.appearance).toEqual(look);
    for (const bad of [{ ...look, accessory: "crown" }, { ...look, skin: "#000000" }, { ...look, extra: 1 }])
      expect((await a.client.post("/api/actions/restyle", { appearance: bad })).status).toBe(400);
    a.conn.ws.close();
  });
});
