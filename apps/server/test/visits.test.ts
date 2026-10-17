// Home visits: the owner's "who can visit" setting is enforced by the realtime server, the owner must be at
// home, visitors share the owner's room, and they are shown out when the owner leaves or changes the rule.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VENUES, doorPx } from "@phlife/shared";
import type { RunningServer } from "../src/server";
import { bootServer } from "./helpers";
import { connect, joinAs, sleep } from "./ws";

let srv: RunningServer;
beforeAll(async () => {
  srv = await bootServer();
});
afterAll(async () => {
  await srv.close();
});

const door = doorPx(VENUES.find((v) => v.id === "home")!);

async function visitorAtDoor() {
  const v = await joinAs(srv);
  v.conn.ws.close();
  await v.conn.waitClose();
  await sleep(150); // the server saves the street position on close; set the door position after that
  await srv.db.query("UPDATE characters SET last_space = 'city', pos_x = $2, pos_y = $3 WHERE user_id = $1", [v.userId, door.x, door.y]);
  const conn = await connect(srv, v.client);
  await conn.wait("welcome");
  return { ...v, conn };
}

describe("home visits", () => {
  it("enforces the owner's rule, needs the owner at home, and shows visitors out when the owner leaves", async () => {
    const owner = await joinAs(srv, undefined, { home: true });
    expect(owner.welcome.space.id).toBe(`home:${owner.userId}`);
    const v = await visitorAtDoor();

    // Default rule is Friends only: a stranger is refused.
    v.conn.send({ t: "enter", target: `visit:${owner.userId}` });
    expect((await v.conn.wait("error", (m) => m.code === "no_visit")).message).toMatch(/friends/i);

    // Everyone: allowed, and the visitor joins the owner's room.
    await owner.client.post("/api/settings", { visitors: "everyone" });
    v.conn.send({ t: "enter", target: `visit:${owner.userId}` });
    const sp = await v.conn.wait("space", (m) => m.space.id === `home:${owner.userId}`);
    expect(sp.players.map((p) => p.id)).toContain(owner.userId);
    await owner.conn.wait("join", (m) => m.player.id === v.userId);
    await owner.conn.wait("system", (m) => m.text.includes("visit"));

    // Visitors can't use the owner's furniture or place items (those APIs act on your own home only).
    const furn = await v.client.post("/api/furniture/place", { itemId: "fur.bed-basic", x: 2, z: 2, rot: 0 });
    expect(furn.status).not.toBe(200);

    // The owner switches to Nobody: the visitor is shown out to the street.
    await owner.client.post("/api/settings", { visitors: "nobody" });
    await v.conn.wait("space", (m) => m.space.id === "city");

    // Owner away: no visits even when allowed.
    await owner.client.post("/api/settings", { visitors: "everyone" });
    owner.conn.send({ t: "exit" });
    await owner.conn.wait("space", (m) => m.space.id === "city");
    v.conn.send({ t: "enter", target: `visit:${owner.userId}` });
    await v.conn.wait("error", (m) => m.code === "not_home");
  });

  it("shows visitors out when the owner leaves home", async () => {
    const owner = await joinAs(srv, undefined, { home: true });
    await owner.client.post("/api/settings", { visitors: "everyone" });
    const v = await visitorAtDoor();
    v.conn.send({ t: "enter", target: `visit:${owner.userId}` });
    await v.conn.wait("space", (m) => m.space.id === `home:${owner.userId}`);
    owner.conn.send({ t: "exit" });
    await v.conn.wait("space", (m) => m.space.id === "city");
    await v.conn.wait("system", (m) => m.text.includes("owner"));
  });

  it("refuses visits from far away", async () => {
    const owner = await joinAs(srv, undefined, { home: true });
    await owner.client.post("/api/settings", { visitors: "everyone" });
    const far = await joinAs(srv); // at the spawn point
    far.conn.send({ t: "enter", target: `visit:${owner.userId}` });
    await far.conn.wait("error", (m) => m.code === "too_far");
  });
});
