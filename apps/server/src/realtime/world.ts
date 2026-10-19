// Authoritative realtime rooms: presence, validated movement, chat, spaces (city, interiors, homes,
// destination scenes) and server-driven journeys (rides, helicopter, flights). The last city position is
// persisted; indoor positions are not (players re-enter at the door they came in by).
import { ensureStarterKit } from "../services/starterHome";
import { latestNotificationId, listNotifications, notificationsAfter, notify } from "../services/notifications";
import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket, type RawData } from "ws";
import {
  AIRPORTS,
  CITY_NAV,
  ClientMessage,
  FILTER_MESSAGES,
  INTERACT_RADIUS,
  INTERIORS,
  MOVE_SPEED,
  ROOM_CAPACITY,
  SNAPSHOT_HZ,
  SPAWN,
  TILE,
  VENUES,
  doorPx,
  filterChat,
  furnitureById,
  furnitureByModel,
  homeInteriorFor,
  interiorNav,
  interiorSpawn,
  navWalkable,
  pointAlong,
  polylineLength,
  propertyById,
  type Appearance,
  type InteriorItem,
  type JourneyView,
  type NavGrid,
  type PlacedFurniture,
  type PlayerView,
  type ServerMessage,
  type SpaceInfo,
} from "@phlife/shared";
import type { Config } from "../config";
import type { Db } from "../db/adapter";
import type { Bus } from "../events";
import { verifyTicket } from "../auth/sessions";
import { blockedSet } from "../services/social";
import { mayVisit } from "../services/neighbours";
import { track } from "../services/analytics";

const CHAT_WINDOW_MS = 10_000;
const CHAT_MAX_PER_WINDOW = 5;
const MAX_MSGS_PER_SEC = 40;
const HEARTBEAT_MS = 30_000;
const MOVE_SLACK = 1.35; // sustained speed may be at most 35% over MOVE_SPEED
const MOVE_SLACK_PX = 6;
/** Movement budget cap: up to one second of travel may arrive in a burst (network jitter bunches
 *  messages), but teleports beyond that and sustained over-speed are still rejected. */
const MOVE_BUDGET_MAX = MOVE_SPEED * MOVE_SLACK + MOVE_SLACK_PX;
/** How close (px) to a door the player must be to go in: a little more generous than the interact
 *  radius so a player standing on the step is never refused. */
export const ENTER_RADIUS = INTERACT_RADIUS * 1.5;

/** Where a space is and how to leave it. */
interface Space {
  info: SpaceInfo;
  nav: NavGrid;
  /** City pixel position to return to on exit (the door you came in by). */
  exitTo: { x: number; y: number };
}

/** Where the player ends up after a journey. */
export type Destination = { space: "city"; x: number; y: number } | { space: "arrivals"; code: string };

export interface JourneySpec extends JourneyView {
  /** Settle in the database (idempotent). Returns the arrival message. */
  settle: () => Promise<string>;
  end: Destination;
}

interface Player {
  id: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  x: number;
  y: number;
  lastMoveAt: number;
  /** Distance (px) the player may still travel; refills at MOVE_SPEED × MOVE_SLACK per second. */
  moveBudget: number;
  socket: WebSocket;
  room: Room;
  space: Space;
  shard: string;
  blocked: Set<string>;
  chatTimes: number[];
  msgWindowStart: number;
  msgCount: number;
  alive: boolean;
  /** Vehicle shown under the player while a ride/helicopter journey moves them. */
  veh?: string;
  /** Newest notification id already known to this connection (null until read at connect). */
  lastNotice?: string | null;
  noticeChain?: Promise<void>;
}

class Room {
  readonly players = new Map<string, Player>();
  dirty = false;
  constructor(readonly id: string) {}

  view(p: Player): PlayerView {
    return { id: p.id, name: p.name, appearance: p.appearance, outfit: p.outfit, x: Math.round(p.x), y: Math.round(p.y) };
  }

  broadcast(msg: ServerMessage, filter?: (p: Player) => boolean) {
    const data = JSON.stringify(msg);
    for (const p of this.players.values()) {
      if (p.socket.readyState === WebSocket.OPEN && (!filter || filter(p))) p.socket.send(data);
    }
  }
}

export interface WorldOptions {
  db: Db;
  config: Config;
  bus: Bus;
  now?: () => number;
  /** Complete rides/flights left active in the database (e.g. after a restart). Returns where the
   *  player should appear if a journey moved them. */
  settleOverdue?: (userId: string) => Promise<Destination | null>;
}

export interface Presence {
  space: string;
  x: number;
  y: number;
  journey: JourneyView | null;
}

/** Metres (cell coordinates) → world pixels at the cell centre. */
const toPx = (m: { x: number; z: number }) => ({ x: (m.x + 0.5) * TILE, y: (m.z + 0.5) * TILE });
const spawnPx = (interior: string) => {
  const s = interiorSpawn(INTERIORS[interior]!);
  return { x: s.x * TILE, y: s.z * TILE };
};

export class World {
  private readonly rooms = new Map<string, Room>();
  private readonly byUser = new Map<string, Player>();
  private readonly journeys = new Map<string, JourneySpec>();
  /** Presence for users with no socket — integration tests only (see place()). */
  private readonly virtual = new Map<string, { space: string; x: number; y: number }>();
  private wss: WebSocketServer | null = null;
  private timers: NodeJS.Timeout[] = [];
  private readonly now: () => number;
  private readonly city: Space = { info: { id: "city", title: "Port Harcourt" }, nav: CITY_NAV, exitTo: SPAWN };

  constructor(private readonly opts: WorldOptions) {
    this.now = opts.now ?? Date.now;
    opts.bus.on("look", ({ userId, name, appearance, outfit }) => {
      const p = this.byUser.get(userId);
      if (!p) return;
      Object.assign(p, { name, appearance, outfit });
      p.room.broadcast({ t: "look", id: p.id, name, appearance, outfit });
    });
    opts.bus.on("dm", (m) => {
      const p = this.byUser.get(m.to);
      if (p && !p.blocked.has(m.from)) this.send(p.socket, { t: "dm", id: m.id, from: m.from, fromName: m.fromName, text: m.text, at: m.at });
    });
    opts.bus.on("notices", ({ userId }) => this.deliverNotices(userId));
    opts.bus.on("visitors", ({ ownerId }) => void this.enforceVisitors(ownerId).catch((err) => console.error("[ws] visitors check failed", err)));
    opts.bus.on("block", ({ userId, blockedId, on }) => {
      const p = this.byUser.get(userId);
      if (!p) return;
      if (on) p.blocked.add(blockedId);
      else p.blocked.delete(blockedId);
    });
  }

  get online(): number {
    return this.byUser.size;
  }

  roomSummary() {
    return [...this.rooms.values()].map((r) => ({ id: r.id, players: r.players.size }));
  }

  // ---------------------------------------------------------------- presence API (HTTP services)

  presence(userId: string): Presence | null {
    const journey = this.journeyView(userId);
    const p = this.byUser.get(userId);
    if (p) return { space: p.space.info.id, x: p.x, y: p.y, journey };
    const v = this.virtual.get(userId);
    return v ? { ...v, journey } : null;
  }

  /** Inside this venue, or standing near its door outside (and not mid-journey)? */
  atVenue(userId: string, venueId: string): boolean {
    const pr = this.presence(userId);
    if (!pr || pr.journey) return false;
    if (pr.space === `venue:${venueId}`) return true;
    const v = VENUES.find((x) => x.id === venueId);
    if (!v || pr.space !== "city") return false;
    const d = doorPx(v);
    return Math.hypot(d.x - pr.x, d.y - pr.y) <= ENTER_RADIUS * 1.5;
  }

  /** In the city within r metres of a point (metres)? */
  near(userId: string, m: { x: number; z: number }, r: number): boolean {
    const pr = this.presence(userId);
    if (!pr || pr.journey || pr.space !== "city") return false;
    const d = toPx(m);
    return Math.hypot(d.x - pr.x, d.y - pr.y) <= r * TILE;
  }

  /** Test helper: move a connected player (same space) or give a socketless user a presence. */
  place(userId: string, space: string, x: number, y: number) {
    const p = this.byUser.get(userId);
    if (p && p.space.info.id === space) {
      p.x = x;
      p.y = y;
      p.moveBudget = MOVE_BUDGET_MAX;
      p.room.dirty = true;
      this.send(p.socket, { t: "correct", x: Math.round(x), y: Math.round(y) });
      return;
    }
    this.virtual.set(userId, { space, x, y });
  }

  /** Start a server-driven journey. The player stops walking and follows it until it ends or is skipped. */
  startJourney(userId: string, spec: JourneySpec) {
    this.journeys.set(userId, spec);
    const p = this.byUser.get(userId);
    if (!p) return;
    // Ground and helicopter trips run through the city; flights play as a sequence wherever you boarded.
    if ((spec.kind === "ride" || spec.kind === "chopper") && p.space !== this.city) this.moveTo(p, this.city, p.space.exitTo.x, p.space.exitTo.y);
    p.veh = spec.kind === "ride" || spec.kind === "chopper" ? spec.mode : undefined;
    this.send(p.socket, { t: "journey", journey: publicJourney(spec) });
  }

  journeyView(userId: string): JourneyView | null {
    const j = this.journeys.get(userId);
    return j ? publicJourney(j) : null;
  }

  /** Jump to the end of the current journey (settles exactly as if it had run). */
  async skipJourney(userId: string) {
    const j = this.journeys.get(userId);
    if (j) await this.finishJourney(userId, j);
  }

  /** A home's furniture changed: rebuild its collision and tell everyone inside. */
  async refreshHome(ownerId: string) {
    const p = this.byUser.get(ownerId);
    if (!p || p.space.info.id !== `home:${ownerId}`) return;
    const fresh = await this.homeSpace(ownerId, p.space.exitTo);
    if (!fresh) return;
    p.space.nav = fresh.nav;
    p.space.info = fresh.info;
    p.room.broadcast({ t: "furniture", furniture: fresh.info.furniture ?? [] });
  }

  // ---------------------------------------------------------------- lifecycle

  attach(server: HttpServer) {
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 2048 });
    server.on("upgrade", (req, socket, head) => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname !== "/ws") return socket.destroy();
      const origin = req.headers.origin;
      if (origin && !this.opts.config.allowedOrigins.includes(origin)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        return socket.destroy();
      }
      this.wss!.handleUpgrade(req, socket, head, (ws) => void this.onConnect(ws, req, url));
    });
    this.timers.push(setInterval(() => this.tick(), 1000 / SNAPSHOT_HZ));
    this.timers.push(setInterval(() => this.heartbeat(), HEARTBEAT_MS));
  }

  async close() {
    for (const t of this.timers) clearInterval(t);
    await Promise.all([...this.byUser.values()].map((p) => this.savePosition(p)));
    for (const p of this.byUser.values()) this.closeWith(p.socket, 1001, "server shutting down");
    await new Promise<void>((resolve) => (this.wss ? this.wss.close(() => resolve()) : resolve()));
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }

  /** Close with a code the client can rely on: the code also goes in a final "bye" message, because a proxy
   *  may drop the status code from the close frame (the client then sees 1005). */
  private closeWith(ws: WebSocket, code: number, reason: string) {
    this.send(ws, { t: "bye", code, reason });
    ws.close(code, reason);
  }

  private pickShard(): string {
    for (let i = 1; ; i++) {
      const id = `creek-${i}`;
      const room = this.rooms.get(`${id}|city`);
      if (!room || room.players.size < ROOM_CAPACITY) return id;
    }
  }

  private roomFor(shard: string, spaceId: string): Room {
    const key = `${shard}|${spaceId}`;
    let room = this.rooms.get(key);
    if (!room) {
      room = new Room(spaceId === "city" ? shard : key);
      this.rooms.set(key, room);
    }
    return room;
  }

  private dropRoomIfEmpty(room: Room) {
    if (room.players.size > 0 || room.id === "creek-1") return;
    for (const [k, r] of this.rooms) if (r === room) this.rooms.delete(k);
  }

  // ---------------------------------------------------------------- spaces

  private venueSpace(venueId: string): Space | null {
    const v = VENUES.find((x) => x.id === venueId);
    const def = v?.interior ? INTERIORS[v.interior] : undefined;
    if (!v || !def) return null;
    return { info: { id: `venue:${v.id}`, interior: def.id, title: v.short }, nav: interiorNav(def), exitTo: doorPx(v) };
  }

  private arrivalsSpace(code: string): Space | null {
    const ap = AIRPORTS.find((a) => a.code === code && !a.inCity);
    const airport = VENUES.find((v) => v.id === "airport");
    if (!ap || !airport || !INTERIORS.arrivals) return null;
    return { info: { id: `arrivals:${code}`, interior: "arrivals", title: ap.name }, nav: interiorNav(INTERIORS.arrivals), exitTo: doorPx(airport) };
  }

  /** The player's home: a property they currently hold (owned, or a lease still paid up), else their room. */
  private async residence(userId: string) {
    const [c] = await this.opts.db.query<{ home: string; residence: string | null }>("SELECT home, residence FROM characters WHERE user_id = $1", [userId]);
    if (!c) return null;
    let prop = c.residence ? propertyById(c.residence) : undefined;
    if (prop) {
      const [h] = await this.opts.db.query<{ kind: string; paid_until: unknown }>("SELECT kind, paid_until FROM property_holdings WHERE property_id = $1 AND user_id = $2", [prop.id, userId]);
      if (!h || (h.kind === "rent" && new Date(String(h.paid_until)).getTime() < this.now())) prop = undefined;
    }
    return { home: c.home, prop };
  }

  private async homeSpace(userId: string, exitTo: { x: number; y: number }): Promise<Space | null> {
    const c = await this.residence(userId);
    if (!c) return null;
    const prop = c.prop;
    const def = INTERIORS[prop ? prop.interior : homeInteriorFor(c.home)];
    if (!def) return null;
    await ensureStarterKit(this.opts.db, userId, prop ? prop.id : "room", def.id).catch((err) => console.error("[ws] starter kit failed", err));
    const furniture = await loadFurniture(this.opts.db, userId, prop ? prop.id : "room");
    const extra: InteriorItem[] = furniture.map((f) => ({ model: f.model, x: f.x, z: f.z, rot: f.rot, block: blocksFloor(f.model) }));
    return {
      info: { id: `home:${userId}`, interior: def.id, title: prop ? prop.name : "Your room", owner: userId, furniture },
      nav: interiorNav(def, extra),
      exitTo,
    };
  }

  /** City door (px) of the player's current home. */
  private async homeDoor(userId: string): Promise<{ x: number; y: number }> {
    const prop = (await this.residence(userId))?.prop;
    return prop ? toPx(prop.door) : doorPx(VENUES.find((v) => v.id === "home")!);
  }

  private moveTo(p: Player, space: Space, x: number, y: number, shard = p.shard) {
    const old = p.room;
    const leavingOwnHome = p.space.info.id === `home:${p.id}` && space.info.id !== p.space.info.id;
    old.players.delete(p.id);
    old.broadcast({ t: "leave", id: p.id });
    this.dropRoomIfEmpty(old);
    p.space = space;
    p.x = x;
    p.y = y;
    p.moveBudget = MOVE_BUDGET_MAX;
    p.room = this.roomFor(shard, space.info.id);
    p.room.players.set(p.id, p);
    this.send(p.socket, { t: "space", space: space.info, x: Math.round(x), y: Math.round(y), players: [...p.room.players.values()].map((q) => p.room.view(q)) });
    p.room.broadcast({ t: "join", player: p.room.view(p) }, (q) => q.id !== p.id);
    if (space === this.city) void this.savePosition(p);
    else void this.saveSpace(p);
    if (leavingOwnHome) this.ejectVisitors(old, "The owner has left, so you've stepped outside.");
  }

  /** Visitors in a home room go back out to the door. */
  private ejectVisitors(room: Room, text: string, only?: (q: Player) => boolean) {
    for (const q of [...room.players.values()]) {
      if (!q.space.info.id.startsWith("home:") || q.space.info.id === `home:${q.id}`) continue;
      if (only && !only(q)) continue;
      this.moveTo(q, this.city, q.space.exitTo.x, q.space.exitTo.y);
      this.send(q.socket, { t: "system", text });
    }
  }

  /** The owner changed who may visit: anyone no longer allowed is shown out. */
  private async enforceVisitors(ownerId: string) {
    const owner = this.byUser.get(ownerId);
    if (!owner || owner.space.info.id !== `home:${ownerId}`) return;
    const room = owner.room;
    const denied = new Set<string>();
    for (const q of room.players.values()) if (q.id !== ownerId && !(await mayVisit(this.opts.db, q.id, ownerId)).ok) denied.add(q.id);
    if (denied.size) this.ejectVisitors(room, "The owner changed who can visit, so you've stepped outside.", (q) => denied.has(q.id));
  }

  /** Remember whether the player is at home (they'll reappear there) or out (city position / the door of
   *  the building they're in). */
  private async saveSpace(p: Player) {
    const atHome = p.space.info.id === `home:${p.id}`;
    const door = p.space.exitTo;
    await this.opts.db
      .query("UPDATE characters SET last_space = $2, pos_x = $3, pos_y = $4 WHERE user_id = $1", [p.id, atHome ? "home" : "city", Math.round(door.x), Math.round(door.y)])
      .catch((err) => console.error("[ws] save space failed", err));
  }

  private err(p: Player, code: string, message: string) {
    this.send(p.socket, { t: "error", code, message });
  }

  private async onEnter(p: Player, target: string): Promise<void> {
    if (this.journeys.has(p.id)) return this.err(p, "busy", "Finish your trip first.");
    if (p.space !== this.city) return this.err(p, "not_outside", "Leave this place first.");
    const close = (door: { x: number; y: number }) => Math.hypot(door.x - p.x, door.y - p.y) <= ENTER_RADIUS;
    let space: Space | null;
    if (target === "home") {
      const door = await this.homeDoor(p.id);
      if (!close(door)) return this.err(p, "too_far", "Walk up to your front door first.");
      space = await this.homeSpace(p.id, door);
    } else if (target.startsWith("visit:")) {
      const ownerId = target.slice(6);
      if (ownerId === p.id) return this.err(p, "own_home", "That's your own home: use Go inside.");
      const owner = this.byUser.get(ownerId);
      const allowed = await mayVisit(this.opts.db, p.id, ownerId);
      if (!allowed.ok) return this.err(p, "no_visit", allowed.reason ?? "You can't visit this home.");
      if (!owner || owner.space.info.id !== `home:${ownerId}`) return this.err(p, "not_home", "Nobody is home right now. Try again when they're in.");
      const door = await this.homeDoor(ownerId);
      if (!close(door)) return this.err(p, "too_far", "Walk up to their front door first.");
      await this.savePosition(p);
      const s = spawnPx(owner.space.info.interior!);
      this.moveTo(p, owner.space, s.x, s.y, owner.shard);
      this.send(owner.socket, { t: "system", text: `${p.name} has come to visit.` });
      void track(this.opts.db, "venue.enter", p.id, { venue: "visit", kind: "visit" });
      return;
    } else if (target.startsWith("view:")) {
      const prop = propertyById(target.slice(5));
      if (!prop) return this.err(p, "unknown", "That listing doesn't exist.");
      const door = toPx(prop.door);
      if (!close(door)) return this.err(p, "too_far", "Walk up to the front door first.");
      const [held] = await this.opts.db.query<{ user_id: string }>("SELECT user_id FROM property_holdings WHERE property_id = $1", [prop.id]);
      if (held && held.user_id !== p.id) return this.err(p, "taken", "Someone lives here. Viewings are for available homes only.");
      const def = INTERIORS[prop.interior]!;
      space = { info: { id: `view:${prop.id}`, interior: def.id, title: `Viewing: ${prop.name}` }, nav: interiorNav(def), exitTo: door };
    } else {
      const v = VENUES.find((x) => x.id === target);
      if (!v) return this.err(p, "unknown", "Unknown place.");
      space = this.venueSpace(v.id);
      if (!space) return this.err(p, "ambient", `${v.short} has no interior yet — use the services at the door.`);
      if (!close(doorPx(v))) return this.err(p, "too_far", `Walk up to the ${v.short} entrance first.`);
    }
    if (!space?.info.interior) return this.err(p, "unavailable", "You can't go in there right now.");
    await this.savePosition(p);
    const s = spawnPx(space.info.interior);
    this.moveTo(p, space, s.x, s.y);
    const kind = target === "home" ? "home" : target.startsWith("view:") ? "viewing" : "venue";
    void track(this.opts.db, "venue.enter", p.id, { venue: kind === "venue" ? target : kind, kind });
    void this.opts.db
      .query(`UPDATE characters SET stats = jsonb_set(stats, '{venuesEntered}', to_jsonb(coalesce((stats->>'venuesEntered')::int, 0) + 1)) WHERE user_id = $1`, [p.id])
      .catch((err) => console.error("[ws] stat failed", err));
  }

  private async onExit(p: Player) {
    if (p.space === this.city || this.journeys.has(p.id)) return;
    if (p.space.info.id.startsWith("arrivals:")) {
      await this.opts.db.query("UPDATE characters SET away = NULL WHERE user_id = $1", [p.id]);
      this.send(p.socket, { t: "system", text: "You took the connecting road trip back to Port Harcourt." });
    }
    const out = p.space.exitTo;
    const from = p.space.info.id;
    this.moveTo(p, this.city, out.x, out.y);
    void track(this.opts.db, "venue.exit", p.id, { venue: from.startsWith("venue:") ? from.slice(6) : from.split(":")[0]! });
  }

  // ---------------------------------------------------------------- journeys

  /** Push notifications newer than the last one this connection has seen (serialised per player). */
  deliverNotices(userId: string) {
    const p = this.byUser.get(userId);
    if (!p) return;
    p.noticeChain = (p.noticeChain ?? Promise.resolve()).then(async () => {
      if (this.byUser.get(userId) !== p || p.lastNotice === null || p.lastNotice === undefined) return;
      const fresh = await notificationsAfter(this.opts.db, userId, p.lastNotice);
      if (!fresh.length) return;
      const { unread } = await listNotifications(this.opts.db, userId, 1);
      for (const n of fresh) {
        p.lastNotice = n.id;
        this.send(p.socket, { t: "notice", n, unread });
      }
    }).catch((err) => console.error("[ws] notice delivery failed", err));
  }

  private async finishJourney(userId: string, j: JourneySpec) {
    if (this.journeys.get(userId) !== j) return;
    this.journeys.delete(userId);
    let message: string;
    try {
      message = await j.settle();
    } catch (err) {
      console.error("[ws] journey settle failed", err);
      message = "You've arrived.";
    }
    const p = this.byUser.get(userId);
    const end = j.end;
    if (!p) {
      if (this.virtual.has(userId))
        this.virtual.set(userId, end.space === "city" ? { space: "city", x: end.x, y: end.y } : { space: `arrivals:${end.code}`, x: 0, y: 0 });
      return;
    }
    p.veh = undefined;
    if (end.space === "arrivals") {
      const space = this.arrivalsSpace(end.code);
      if (space) {
        const s = spawnPx("arrivals");
        this.moveTo(p, space, s.x, s.y);
      }
    } else if (p.space !== this.city) this.moveTo(p, this.city, end.x, end.y);
    else {
      p.x = end.x;
      p.y = end.y;
      p.moveBudget = MOVE_BUDGET_MAX;
      p.room.dirty = true;
      this.send(p.socket, { t: "correct", x: Math.round(p.x), y: Math.round(p.y) });
      void this.savePosition(p);
    }
    this.send(p.socket, { t: "journey_end", id: j.id, message });
    await notify(this.opts.db, userId, { category: "trips", kind: j.kind === "flight" || j.kind === "jet" ? "flight.arrived" : "ride.arrived", title: message, link: null, key: `journey:${j.id}` }).catch((err) => console.error("[ws] arrival notice failed", err));
    this.deliverNotices(userId);
  }

  // ---------------------------------------------------------------- connections

  private async onConnect(ws: WebSocket, _req: IncomingMessage, url: URL) {
    const userId = verifyTicket(url.searchParams.get("ticket"), this.opts.config.sessionSecret, this.now());
    if (!userId) return this.closeWith(ws, 4001, "invalid ticket");
    type Row = { name: string; appearance: Appearance; outfit: string; pos_x: number | null; pos_y: number | null; away: string | null; last_space: string | null };
    let row: Row | undefined;
    let blocked: Set<string>;
    let settled: Destination | null = null;
    try {
      if (!this.journeys.has(userId) && this.opts.settleOverdue) settled = await this.opts.settleOverdue(userId);
      [row] = await this.opts.db.query<Row>("SELECT name, appearance, outfit, pos_x, pos_y, away, last_space FROM characters WHERE user_id = $1", [userId]);
      blocked = await blockedSet(this.opts.db, userId);
    } catch (err) {
      console.error("[ws] load failed", err);
      return this.closeWith(ws, 1011, "server error");
    }
    if (!row) return this.closeWith(ws, 4003, "no character");
    if (ws.readyState !== WebSocket.OPEN) return;

    // One live connection per user: the newest wins.
    const existing = this.byUser.get(userId);
    if (existing) {
      this.removePlayer(existing);
      this.closeWith(existing.socket, 4000, "connected elsewhere");
    }

    // Where do they appear? A just-finished journey's destination; the arrivals hall they're in; their home
    // if that's where they left (and always for a brand-new character); else their last saved city position
    // if it's still walkable. Anything invalid falls back to home, then the spawn point.
    let space: Space = this.city;
    let { x, y } = SPAWN;
    const away = row.away ? this.arrivalsSpace(row.away) : null;
    const savedCity = row.pos_x != null && row.pos_y != null && navWalkable(CITY_NAV, Number(row.pos_x), Number(row.pos_y));
    if (settled?.space === "city") ({ x, y } = settled);
    else if (away) {
      space = away;
      ({ x, y } = spawnPx("arrivals"));
    } else if (row.last_space === "home" || !savedCity) {
      // (A brand-new character has no saved position, so starts at home; players from before last_space
      // existed have NULL there but a saved street position, and continue from it.)
      const home = await this.homeSpace(userId, await this.homeDoor(userId)).catch(() => null);
      if (home?.info.interior) {
        space = home;
        ({ x, y } = spawnPx(home.info.interior));
      } else if (savedCity) {
        x = Number(row.pos_x);
        y = Number(row.pos_y);
      }
    } else {
      x = Number(row.pos_x);
      y = Number(row.pos_y);
    }
    this.virtual.delete(userId);

    const now = this.now();
    const shard = this.pickShard();
    const room = this.roomFor(shard, space.info.id);
    const j = this.journeys.get(userId);
    const player: Player = {
      id: userId,
      name: row.name,
      appearance: row.appearance,
      outfit: row.outfit,
      x,
      y,
      lastMoveAt: now,
      moveBudget: MOVE_BUDGET_MAX,
      socket: ws,
      room,
      space,
      shard,
      blocked,
      chatTimes: [],
      msgWindowStart: now,
      msgCount: 0,
      alive: true,
      veh: j && (j.kind === "ride" || j.kind === "chopper") ? j.mode : undefined,
    };
    room.players.set(userId, player);
    this.byUser.set(userId, player);
    // Notifications from before this connection are loaded by the client's inbox; only newer ones are pushed.
    player.lastNotice = null;
    player.noticeChain = latestNotificationId(this.opts.db, userId)
      .then((id) => void (player.lastNotice = id))
      .catch(() => void (player.lastNotice = null));
    this.send(ws, {
      t: "welcome",
      you: userId,
      room: room.id,
      players: [...room.players.values()].map((p) => room.view(p)),
      space: space.info,
      x: Math.round(x),
      y: Math.round(y),
      journey: j ? publicJourney(j) : undefined,
    });
    room.broadcast({ t: "join", player: room.view(player) }, (p) => p.id !== userId);
    void track(this.opts.db, "ws.connect", userId, { space: space.info.id.split(":")[0]! });

    ws.on("pong", () => (player.alive = true));
    ws.on("message", (data) => this.onMessage(player, data));
    ws.on("close", () => {
      if (this.byUser.get(userId) !== player) return;
      void this.savePosition(player);
      this.removePlayer(player);
    });
    ws.on("error", () => undefined);
  }

  private async savePosition(p: Player) {
    if (p.space !== this.city || this.journeys.has(p.id)) return;
    await this.opts.db
      .query("UPDATE characters SET pos_x = $2, pos_y = $3, last_space = 'city' WHERE user_id = $1", [p.id, Math.round(p.x), Math.round(p.y)])
      .catch((err) => console.error("[ws] save position failed", err));
  }

  private removePlayer(p: Player) {
    void track(this.opts.db, "ws.disconnect", p.id);
    p.room.players.delete(p.id);
    if (this.byUser.get(p.id) === p) this.byUser.delete(p.id);
    p.room.broadcast({ t: "leave", id: p.id });
    if (p.space.info.id === `home:${p.id}`) this.ejectVisitors(p.room, "The owner has gone, so you've stepped outside.");
    this.dropRoomIfEmpty(p.room);
  }

  /** Whether a player is online and inside their own home (for the Neighbours list). */
  isAtHome(userId: string) {
    const p = this.byUser.get(userId);
    return !!p && p.space.info.id === `home:${userId}`;
  }

  private onMessage(p: Player, data: RawData) {
    const now = this.now();
    if (now - p.msgWindowStart >= 1000) {
      p.msgWindowStart = now;
      p.msgCount = 0;
    }
    if (++p.msgCount > MAX_MSGS_PER_SEC) {
      if (p.msgCount > MAX_MSGS_PER_SEC * 3) this.closeWith(p.socket, 4008, "flooding");
      return;
    }
    let msg: ClientMessage;
    try {
      const parsed = ClientMessage.safeParse(JSON.parse(data.toString()));
      if (!parsed.success) return this.err(p, "bad_message", "Invalid message.");
      msg = parsed.data;
    } catch {
      return this.err(p, "bad_json", "Invalid message.");
    }
    switch (msg.t) {
      case "move":
        return this.onMove(p, msg.x, msg.y, now);
      case "chat":
        return this.onChat(p, msg.text, now);
      case "ping":
        return this.send(p.socket, { t: "pong", at: msg.at });
      case "enter":
        return void this.onEnter(p, msg.target).catch((err) => {
          console.error("[ws] enter failed", err);
          this.err(p, "server_error", "Couldn't go in. Try again.");
        });
      case "exit":
        return void this.onExit(p).catch((err) => console.error("[ws] exit failed", err));
      case "ride_skip":
        return void this.skipJourney(p.id);
    }
  }

  private onMove(p: Player, x: number, y: number, now: number) {
    if (this.journeys.has(p.id)) return; // the journey drives the position
    // Token bucket: judge distance against time measured over many messages, not the gap between two
    // (which jitter can squeeze to a few ms).
    p.moveBudget = Math.min(MOVE_BUDGET_MAX, p.moveBudget + (MOVE_SPEED * MOVE_SLACK * Math.max(0, now - p.lastMoveAt)) / 1000);
    p.lastMoveAt = now;
    const dist = Math.hypot(x - p.x, y - p.y);
    if (dist > p.moveBudget + MOVE_SLACK_PX || !navWalkable(p.space.nav, x, y)) {
      this.send(p.socket, { t: "correct", x: Math.round(p.x), y: Math.round(p.y) });
      return;
    }
    p.moveBudget = Math.max(0, p.moveBudget - dist);
    p.x = x;
    p.y = y;
    p.room.dirty = true;
  }

  private onChat(p: Player, raw: string, now: number) {
    p.chatTimes = p.chatTimes.filter((t) => now - t < CHAT_WINDOW_MS);
    if (p.chatTimes.length >= CHAT_MAX_PER_WINDOW) return this.err(p, "chat_rate", "You're sending messages too quickly.");
    const f = filterChat(raw);
    if (!f.ok) return this.err(p, `chat_${f.reason}`, FILTER_MESSAGES[f.reason]);
    p.chatTimes.push(now);
    p.room.broadcast({ t: "chat", id: p.id, name: p.name, text: f.text, at: now }, (r) => !r.blocked.has(p.id) && !p.blocked.has(r.id)); // blocking works both ways
    this.opts.bus.emit("chatted", { userId: p.id });
    void track(this.opts.db, "chat.sent", p.id); // a count only: the message text is never recorded
    void this.opts.db
      .query(
        `UPDATE characters SET stats = jsonb_set(stats, '{chats}', to_jsonb(coalesce((stats->>'chats')::int, 0) + 1)) WHERE user_id = $1`,
        [p.id],
      )
      .catch((err) => console.error("[ws] chat stat failed", err));
  }

  private tick() {
    const now = this.now();
    for (const [userId, j] of this.journeys) {
      const t = now - j.startedAt;
      if (t >= j.durationMs) {
        void this.finishJourney(userId, j);
        continue;
      }
      const p = this.byUser.get(userId);
      if (!p || !j.route?.length || p.space !== this.city) continue;
      const at = pointAlong(j.route, (polylineLength(j.route) * t) / j.durationMs);
      p.x = at.x * TILE;
      p.y = at.z * TILE;
      p.room.dirty = true;
    }
    for (const room of this.rooms.values()) {
      if (!room.dirty) continue;
      room.dirty = false;
      room.broadcast({
        t: "snap",
        p: [...room.players.values()].map((p): [string, number, number, string?] =>
          p.veh ? [p.id, Math.round(p.x), Math.round(p.y), p.veh] : [p.id, Math.round(p.x), Math.round(p.y)],
        ),
      });
    }
  }

  private heartbeat() {
    for (const p of this.byUser.values()) {
      if (!p.alive) {
        p.socket.terminate();
        continue;
      }
      p.alive = false;
      p.socket.ping();
      void this.savePosition(p);
    }
  }
}

function publicJourney(j: JourneySpec): JourneyView {
  const { settle: _settle, end: _end, ...view } = j;
  return view;
}

/** Rugs, tabletop and wall-mounted items don't block walking. */
export const blocksFloor = (model: string) => !model.startsWith("fur.rug") && !["surface", "wall"].includes(furnitureByModel(model)?.mount ?? "floor");

/** Furniture placed in one home, with model ids for rendering and collision. */
export async function loadFurniture(db: Pick<Db, "query">, userId: string, homeKey: string): Promise<PlacedFurniture[]> {
  const rows = await db.query<{ id: number; item_id: string; x: number; z: number; rot: number }>(
    "SELECT id, item_id, x, z, rot FROM furniture WHERE user_id = $1 AND home_key = $2 ORDER BY id",
    [userId, homeKey],
  );
  return rows.flatMap((r) => {
    const item = furnitureById(r.item_id);
    return item ? [{ id: Number(r.id), itemId: r.item_id, model: item.model, x: Number(r.x), z: Number(r.z), rot: Number(r.rot) }] : [];
  });
}
