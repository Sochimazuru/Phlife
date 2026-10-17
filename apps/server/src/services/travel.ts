// Ground rides, VIP helicopter hops, airline flights and private jets. Fares, routes, destinations and
// timings are computed here from shared data; the client sends only ids. Every paid confirm carries a
// client request id, so a retried or double-tapped confirm can never charge twice.
import {
  AIRPORTS,
  BOARDING_GRACE_MS,
  CABINS,
  CABIN_IDS,
  CHOPPER,
  INSURANCE_PAYOUT,
  JET_MODELS,
  JET_MODEL_IDS,
  JET_TRIP_FEE,
  RIDE_MODES,
  RIDE_MODE_IDS,
  ROUTES,
  SLOT_MS,
  TILE,
  VENUES,
  WORLD,
  bagDelayed,
  buildRoadGraph,
  cityKm,
  filterChat,
  flightPrice,
  formatNaira,
  nextDepartures,
  propertyById,
  rideDurationMs,
  rideFare,
  routeBetween,
  type AirportCode,
  type CabinId,
  type Pt,
  type RideModeId,
  AIRLINE,
  DESTINATION_NOTE,
  bookingReference,
  flightNumber,
} from "@phlife/shared";
import { z } from "zod";
import type { Db, Queryable } from "../db/adapter";
import { GameError, isUniqueViolation } from "../errors";
import type { Destination, JourneySpec, World } from "../realtime/world";
import { addMood } from "./character";
import { mutate } from "./game";
import { post } from "./ledger";

type WorldLike = Pick<World, "presence" | "near" | "atVenue" | "startJourney" | "journeyView">;

const GRAPH = buildRoadGraph(WORLD);
const RequestId = z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/);
const pxToM = (p: { x: number; y: number }): Pt => ({ x: p.x / TILE, z: p.y / TILE });
const mToPx = (m: Pt) => ({ x: m.x * TILE, y: m.z * TILE });
const doorM = (d: { x: number; z: number }): Pt => ({ x: d.x + 0.5, z: d.z + 0.5 });

// ---------------------------------------------------------------- destinations

export interface Place {
  id: string;
  name: string;
  door: Pt;
}

/** Destinations a ride can go to: every venue door, plus homes you hold. Never arbitrary coordinates. */
async function resolvePlace(q: Queryable, userId: string, id: string): Promise<Place> {
  const v = VENUES.find((x) => x.id === id);
  if (v) return { id: v.id, name: v.short, door: doorM({ x: v.door.x, z: v.door.y }) };
  if (id === "home") {
    const [c] = await q.query<{ residence: string | null }>("SELECT residence FROM characters WHERE user_id = $1", [userId]);
    const prop = c?.residence ? propertyById(c.residence) : undefined;
    if (prop) return { id: "home", name: "Home", door: doorM(prop.door) };
    const h = VENUES.find((x) => x.id === "home")!;
    return { id: "home", name: "Home", door: doorM({ x: h.door.x, z: h.door.y }) };
  }
  const prop = propertyById(id);
  if (prop) return { id: prop.id, name: prop.name, door: doorM(prop.door) };
  throw new GameError("unknown_place", "Unknown destination.", 404);
}

function cityStart(world: WorldLike, userId: string): Pt {
  const pr = world.presence(userId);
  if (!pr) throw new GameError("offline", "Join the city first.", 409);
  if (pr.journey) throw new GameError("busy", "You're already on a trip.", 409);
  if (pr.space !== "city") throw new GameError("indoors", "Step outside to catch a ride.", 409);
  return pxToM(pr);
}

// ---------------------------------------------------------------- ground rides

export const QuoteInput = z.object({ dest: z.string().min(1).max(40) }).strict();
export const RideInput = z.object({ dest: z.string().min(1).max(40), mode: z.enum(RIDE_MODE_IDS), requestId: RequestId }).strict();

const airportDoor = () => {
  const a = VENUES.find((v) => v.id === "airport")!;
  return doorM({ x: a.door.x, z: a.door.y });
};

function planRide(from: Pt, place: Place) {
  const route = routeBetween(GRAPH, from, place.door);
  if (!route || route.points.length < 2) throw new GameError("no_route", "No road route to there.", 409);
  return route;
}

function modeAllowed(mode: (typeof RIDE_MODES)[number], from: Pt, place: Place) {
  if (!mode.airportOnly) return true;
  const ad = airportDoor();
  return place.id === "airport" || Math.hypot(from.x - ad.x, from.z - ad.z) < 40;
}

export async function quoteRide(db: Db, world: WorldLike, userId: string, input: z.infer<typeof QuoteInput>) {
  const from = cityStart(world, userId);
  const place = await resolvePlace(db, userId, input.dest);
  const route = planRide(from, place);
  const walkMs = Math.round((route.length / 5) * 1000);
  return {
    dest: { id: place.id, name: place.name },
    km: Math.round(cityKm(route.length) * 10) / 10,
    route: route.points,
    walk: { durationMs: walkMs },
    options: RIDE_MODES.filter((m) => modeAllowed(m, from, place)).map((m) => ({
      mode: m.id,
      name: m.name,
      blurb: m.blurb,
      fare: rideFare(m.id, route.length),
      durationMs: rideDurationMs(m.id, route.length),
    })),
  };
}

export async function startRide(db: Db, world: WorldLike, userId: string, input: z.infer<typeof RideInput>, now = Date.now()) {
  const from = cityStart(world, userId);
  const place = await resolvePlace(db, userId, input.dest);
  const mode = RIDE_MODES.find((m) => m.id === input.mode)!;
  if (!modeAllowed(mode, from, place)) throw new GameError("not_available", "Airport transfers only run to or from the airport.");
  const route = planRide(from, place);
  if (route.length < 15) throw new GameError("too_close", "That's just round the corner — walk it.");
  const fare = rideFare(mode.id, route.length);
  const durationMs = rideDurationMs(mode.id, route.length);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [dup] = await q.query<{ id: string }>("SELECT id FROM rides WHERE user_id = $1 AND request_id = $2", [userId, input.requestId]);
      if (dup) return { rideId: dup.id, duplicate: true };
      const [active] = await q.query("SELECT 1 FROM rides WHERE user_id = $1 AND status = 'active'", [userId]);
      if (active) throw new GameError("busy", "You're already on a trip.", 409);
      const [row] = await q.query<{ id: string }>(
        "INSERT INTO rides (user_id, request_id, mode, dest, fare, route, duration_ms, status, started_at) VALUES ($1, $2, $3, $4, $5, $6, $7, 'active', $8) RETURNING id",
        [userId, input.requestId, mode.id, place.id, fare, JSON.stringify(route.points), durationMs, new Date(now)],
      );
      await post(q, c, -fare, "ride.fare", `ride:${row!.id}`, { mode: mode.id, dest: place.id });
      c.stats.rides += 1;
      return { rideId: row!.id, duplicate: false };
    },
    now,
  );
  if (!result.duplicate) {
    const end = mToPx(place.door);
    world.startJourney(userId, {
      kind: "ride",
      id: result.rideId,
      mode: mode.id,
      route: route.points,
      startedAt: now,
      durationMs,
      from: "here",
      to: place.name,
      end: { space: "city", x: end.x, y: end.y },
      settle: () => completeRide(db, userId, result.rideId),
    });
  }
  return { character, message: result.duplicate ? "Ride already booked." : `${mode.name} to ${place.name}: ${formatNaira(fare)}. Hop on!`, journey: world.journeyView(userId) };
}

async function completeRide(db: Db, userId: string, rideId: string) {
  const rows = await db.query<{ dest: string; mode: string }>("UPDATE rides SET status = 'completed', ended_at = now() WHERE id = $1 AND user_id = $2 AND status = 'active' RETURNING dest, mode", [rideId, userId]);
  const r = rows[0];
  return r ? `You've arrived. ${r.mode === "keke" ? "“Na here, abeg drop.”" : "Thanks for riding."}` : "You've arrived.";
}

// ---------------------------------------------------------------- VIP helicopter

export const ChopperInput = z.object({ to: z.string().min(1).max(40), requestId: RequestId }).strict();

const helipads = () => WORLD.helipads ?? [];

export function chopperQuote(fromId: string, toId: string) {
  const a = helipads().find((h) => h.id === fromId);
  const b = helipads().find((h) => h.id === toId);
  if (!a || !b || a === b) throw new GameError("bad_route", "Pick another helipad.");
  const metres = Math.hypot(a.x - b.x, a.z - b.z);
  const fare = Math.round((CHOPPER.base + CHOPPER.perKm * cityKm(metres)) / 500) * 500;
  const durationMs = Math.max(8_000, Math.round((metres / CHOPPER.speed) * 1000));
  return { from: a, to: b, fare, durationMs, km: Math.round(cityKm(metres) * 10) / 10 };
}

/** Which helipad the player is standing at (within 12 m), if any. */
export function helipadAt(world: WorldLike, userId: string) {
  return helipads().find((h) => world.near(userId, h, 12)) ?? null;
}

export async function flyChopper(db: Db, world: WorldLike, userId: string, input: z.infer<typeof ChopperInput>, now = Date.now()) {
  cityStart(world, userId);
  const pad = helipadAt(world, userId);
  if (!pad) throw new GameError("not_here", "Go to a helipad first (the Airport Heliport or the Garden Crest Estate pad).", 409);
  const q0 = chopperQuote(pad.id, input.to);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [dup] = await q.query<{ id: string }>("SELECT id FROM rides WHERE user_id = $1 AND request_id = $2", [userId, input.requestId]);
      if (dup) return { rideId: dup.id, duplicate: true };
      const [active] = await q.query("SELECT 1 FROM rides WHERE user_id = $1 AND status = 'active'", [userId]);
      if (active) throw new GameError("busy", "You're already on a trip.", 409);
      const route = [{ x: q0.from.x, z: q0.from.z }, { x: q0.to.x, z: q0.to.z }];
      const [row] = await q.query<{ id: string }>(
        "INSERT INTO rides (user_id, request_id, mode, dest, fare, route, duration_ms, status, started_at) VALUES ($1, $2, 'chopper', $3, $4, $5, $6, 'active', $7) RETURNING id",
        [userId, input.requestId, q0.to.id, q0.fare, JSON.stringify(route), q0.durationMs, new Date(now)],
      );
      await post(q, c, -q0.fare, "chopper.fare", `ride:${row!.id}`, { from: q0.from.id, to: q0.to.id });
      addMood(c, 10);
      return { rideId: row!.id, duplicate: false };
    },
    now,
  );
  if (!result.duplicate) {
    const end = mToPx({ x: q0.to.x + 0.5, z: q0.to.z + 3.5 });
    world.startJourney(userId, {
      kind: "chopper",
      id: result.rideId,
      mode: "chopper",
      route: [{ x: q0.from.x, z: q0.from.z }, { x: q0.to.x, z: q0.to.z }],
      startedAt: now,
      durationMs: q0.durationMs,
      from: q0.from.name,
      to: q0.to.name,
      end: { space: "city", x: end.x, y: end.y },
      settle: () => completeRide(db, userId, result.rideId).then(() => `Touchdown at ${q0.to.name}.`),
    });
  }
  return { character, message: result.duplicate ? "Already booked." : `Lifting off to ${q0.to.name} (${formatNaira(q0.fare)}).`, journey: world.journeyView(userId) };
}

// ---------------------------------------------------------------- airline flights

export const BookFlightInput = z
  .object({ route: z.string().min(3).max(10), cabin: z.enum(CABIN_IDS), insurance: z.boolean(), departsAt: z.number().int(), requestId: RequestId })
  .strict();
export const BoardInput = z.object({ bookingId: z.string().uuid() }).strict();
export const CancelInput = BoardInput;

export interface BookingDTO {
  id: string;
  /** PH Live Air flight number and booking reference (fictional). */
  flightNo: string;
  reference: string;
  kind: "airline" | "jet";
  route: string;
  from: string;
  to: string;
  cabin: string;
  departsAt: string;
  fare: number;
  insuranceFee: number;
  total: number;
  status: string;
  compensation: number;
  createdAt: string;
}

function toBooking(r: Record<string, unknown>): BookingDTO {
  const route = ROUTES.find((x) => x.id === r.route);
  const [from, to] = String(r.route).split("-");
  return {
    id: String(r.id),
    flightNo: r.kind === "jet" ? "Private" : flightNumber(String(r.route), new Date(String(r.departs_at)).getTime()),
    reference: bookingReference(String(r.id)),
    kind: r.kind as "airline" | "jet",
    route: String(r.route),
    from: from ?? "",
    to: to ?? "",
    cabin: String(r.cabin),
    departsAt: new Date(String(r.departs_at)).toISOString(),
    fare: Number(r.fare),
    insuranceFee: Number(r.insurance_fee),
    total: Number(r.fare) + Number(r.insurance_fee),
    status: String(r.status),
    compensation: Number(r.compensation),
    createdAt: new Date(String(r.created_at)).toISOString(),
    ...(route ? {} : {}),
  };
}

/** Flight board: routes, cabins with fares, next departures, your bookings and jets. Marks missed flights. */
export async function flightBoard(db: Db, userId: string, now = Date.now()) {
  await db.query("UPDATE flight_bookings SET status = 'missed' WHERE user_id = $1 AND status = 'booked' AND departs_at < $2", [userId, new Date(now - BOARDING_GRACE_MS)]);
  const rows = await db.query<Record<string, unknown>>("SELECT * FROM flight_bookings WHERE user_id = $1 ORDER BY created_at DESC LIMIT 30", [userId]);
  const jets = await db.query<Record<string, unknown>>("SELECT id, model, name, price, trips, created_at FROM jets WHERE user_id = $1 ORDER BY created_at", [userId]);
  const [c] = await db.query<{ away: string | null }>("SELECT away FROM characters WHERE user_id = $1", [userId]);
  return {
    location: c?.away ?? "PHC",
    airports: AIRPORTS,
    routes: ROUTES.map((r) => ({
      ...r,
      cabins: CABINS.map((cb) => ({ ...cb, ...flightPrice(r, cb.id, false), insuranceFee: flightPrice(r, cb.id, true).insuranceFee })),
    })),
    departures: nextDepartures(now).map((t) => new Date(t).toISOString()),
    bookings: rows.map(toBooking),
    jets: jets.map((j) => ({ id: String(j.id), model: String(j.model), name: String(j.name), price: Number(j.price), trips: Number(j.trips) })),
    jetModels: JET_MODELS,
    jetTripFee: JET_TRIP_FEE,
    insurance: { rate: 0.08, payout: INSURANCE_PAYOUT, note: "If your bag is delayed you get 3× the insurance fee back on arrival." },
    airline: AIRLINE,
    destinations: DESTINATION_NOTE,
    modifiers: "No time-of-day or availability surcharges: the fare is the base fare × the cabin, plus insurance if you add it.",
  };
}

export async function bookFlight(db: Db, userId: string, input: z.infer<typeof BookFlightInput>, now = Date.now()) {
  const route = ROUTES.find((r) => r.id === input.route);
  if (!route) throw new GameError("unknown_route", "Unknown route.", 404);
  // Only one of the next bookable departures; the client's time must match a real slot.
  if (!nextDepartures(now).includes(input.departsAt)) throw new GameError("bad_departure", "That departure isn't available. Refresh the board.");
  const price = flightPrice(route, input.cabin as CabinId, input.insurance);
  const flightNo = flightNumber(route.id, input.departsAt);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [dup] = await q.query<Record<string, unknown>>("SELECT * FROM flight_bookings WHERE user_id = $1 AND request_id = $2", [userId, input.requestId]);
      if (dup) return { booking: toBooking(dup), duplicate: true };
      const [open] = await q.query<{ n: number }>("SELECT count(*)::int AS n FROM flight_bookings WHERE user_id = $1 AND status IN ('booked', 'boarded')", [userId]);
      if (Number(open?.n ?? 0) >= 3) throw new GameError("too_many", "You already have 3 open bookings.");
      if (c.cash < price.total) throw new GameError("insufficient_funds", `This fare is ${formatNaira(price.total)} and you have ${formatNaira(c.cash)} (${formatNaira(price.total - c.cash)} short). Nothing was charged.`);
      let row: Record<string, unknown> | undefined;
      try {
        [row] = await q.query<Record<string, unknown>>(
          `INSERT INTO flight_bookings (user_id, request_id, kind, route, cabin, departs_at, fare, insurance_fee, status)
           VALUES ($1, $2, 'airline', $3, $4, $5, $6, $7, 'booked') RETURNING *`,
          [userId, input.requestId, route.id, input.cabin, new Date(input.departsAt), price.fare, price.insuranceFee],
        );
      } catch (err) {
        if (isUniqueViolation(err)) throw new GameError("already_done", "Booking already made.", 409);
        throw err;
      }
      await post(q, c, -price.total, "flight.fare", `flight:${row!.id}`, { route: route.id, cabin: input.cabin, insurance: input.insurance });
      return { booking: toBooking(row!), duplicate: false };
    },
    now,
  );
  return { character, booking: result.booking, message: result.duplicate ? "Already booked." : `PH Live Air ${flightNo} ${route.from} → ${route.to} booked, ${CABINS.find((x) => x.id === input.cabin)!.name}: ${formatNaira(price.total)}. Reference ${result.booking.reference}.` };
}

export async function cancelFlight(db: Db, userId: string, input: z.infer<typeof CancelInput>, now = Date.now()) {
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [b] = await q.query<Record<string, unknown>>("SELECT * FROM flight_bookings WHERE id = $1 AND user_id = $2 FOR UPDATE", [input.bookingId, userId]);
      if (!b) throw new GameError("not_found", "Booking not found.", 404);
      if (b.status !== "booked" || b.kind !== "airline") throw new GameError("not_cancellable", "Only booked flights that haven't departed can be cancelled.");
      // 50% of the fare back; insurance refunded in full.
      const refund = Math.round(Number(b.fare) / 2) + Number(b.insurance_fee);
      await q.query("UPDATE flight_bookings SET status = 'cancelled' WHERE id = $1", [b.id]);
      if (refund > 0) await post(q, c, refund, "flight.refund", `refund:${String(b.id)}`, { route: b.route });
      return `Cancelled. ${formatNaira(refund)} refunded.`;
    },
    now,
  );
  return { character, message: result };
}

/** Is the player at the departure airport? PHC is in the city; other airports are arrivals-hall scenes. */
function atAirport(world: WorldLike, userId: string, code: string) {
  if (code === "PHC") return world.atVenue(userId, "airport") || world.atVenue(userId, "heliport");
  return world.presence(userId)?.space === `arrivals:${code}` && !world.presence(userId)?.journey;
}

const airportExit = (): Destination => {
  const a = VENUES.find((v) => v.id === "airport")!;
  return { space: "city", x: (a.door.x + 0.5) * TILE, y: (a.door.y + 0.5) * TILE };
};

export async function boardFlight(db: Db, world: WorldLike, userId: string, input: z.infer<typeof BoardInput>, now = Date.now()) {
  if (world.presence(userId)?.journey) throw new GameError("busy", "You're already on a trip.", 409);
  const [b] = await db.query<Record<string, unknown>>("SELECT * FROM flight_bookings WHERE id = $1 AND user_id = $2", [input.bookingId, userId]);
  if (!b) throw new GameError("not_found", "Booking not found.", 404);
  const route = ROUTES.find((r) => r.id === b.route)!;
  if (b.status !== "booked") throw new GameError("not_boardable", `This booking is ${String(b.status)}.`, 409);
  const departs = new Date(String(b.departs_at)).getTime();
  if (now > departs + BOARDING_GRACE_MS) throw new GameError("missed", "Boarding has closed for that flight.", 409);
  if (now < departs - 4 * SLOT_MS) throw new GameError("too_early", "Boarding hasn't opened yet.", 409);
  if (!atAirport(world, userId, route.from)) throw new GameError("not_here", `Go to the ${route.from} airport to board.`, 409);
  const updated = await db.query("UPDATE flight_bookings SET status = 'boarded', boarded_at = $3 WHERE id = $1 AND user_id = $2 AND status = 'booked' RETURNING id", [b.id, userId, new Date(now)]);
  if (!updated.length) throw new GameError("not_boardable", "Already boarded.", 409);
  const journeyMs = b.kind === "jet" ? Math.round(route.journeyMs * 0.75) : route.journeyMs;
  const spec = flightJourney(db, userId, String(b.id), route.from, route.to, String(b.cabin), String(b.kind) as "airline" | "jet", now, journeyMs);
  if (b.kind !== "jet") spec.flightNo = flightNumber(route.id, departs);
  world.startJourney(userId, spec);
  return { message: `${spec.flightNo ? `PH Live Air ${spec.flightNo}` : "Your jet"}: boarding ${route.from} → ${route.to}. Fasten your seatbelt!`, journey: world.journeyView(userId) };
}

function flightJourney(db: Db, userId: string, bookingId: string, from: string, to: string, cabin: string, kind: "airline" | "jet", now: number, durationMs: number): JourneySpec {
  return {
    kind: kind === "jet" ? "jet" : "flight",
    id: bookingId,
    mode: cabin,
    startedAt: now,
    durationMs,
    from,
    to,
    dest: to,
    end: to === "PHC" ? airportExit() : { space: "arrivals", code: to },
    settle: () => completeFlight(db, userId, bookingId),
  };
}

/** Land: mark arrived, move the player's "away" location, pay insurance if the bag was delayed. Idempotent. */
export async function completeFlight(db: Db, userId: string, bookingId: string, now = Date.now()): Promise<string> {
  const { result } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [b] = await q.query<Record<string, unknown>>(
        "UPDATE flight_bookings SET status = 'arrived', arrived_at = $3 WHERE id = $1 AND user_id = $2 AND status = 'boarded' RETURNING *",
        [bookingId, userId, new Date(now)],
      );
      if (!b) return "You've landed.";
      const [, to] = String(b.route).split("-");
      await q.query("UPDATE characters SET away = $2 WHERE user_id = $1", [userId, to === "PHC" ? null : to]);
      c.stats.flights += 1;
      addMood(c, b.cabin === "first" || b.cabin === "business" || b.kind === "jet" ? 15 : 8);
      const city = AIRPORTS.find((a) => a.code === to)?.city ?? to;
      let msg = `Welcome to ${city}!`;
      const fee = Number(b.insurance_fee);
      if (fee > 0 && bagDelayed(String(b.id))) {
        const comp = fee * INSURANCE_PAYOUT;
        await post(q, c, comp, "flight.insurance", `ins:${String(b.id)}`, { route: b.route });
        await q.query("UPDATE flight_bookings SET compensation = $2 WHERE id = $1", [b.id, comp]);
        msg += ` Your bag was delayed — baggage insurance paid you ${formatNaira(comp)}.`;
      } else if (fee > 0) msg += " Your bag arrived on time.";
      else if (bagDelayed(String(b.id))) msg += " Your bag was delayed and you had no insurance. It'll turn up.";
      return msg;
    },
    now,
  );
  return result;
}

// ---------------------------------------------------------------- private jets

const JetName = z.string().trim().min(2).max(24);
export const BuyJetInput = z.object({ model: z.enum(JET_MODEL_IDS), name: JetName, requestId: RequestId }).strict();
export const FlyJetInput = z.object({ jetId: z.string().uuid(), to: z.enum(["PHC", "ABV", "LOS"]), requestId: RequestId }).strict();

export async function buyJet(db: Db, world: WorldLike, userId: string, input: z.infer<typeof BuyJetInput>, now = Date.now()) {
  if (!world.atVenue(userId, "airport") && !world.atVenue(userId, "heliport")) throw new GameError("not_here", "Jets are sold at the airport's private aviation desk.", 409);
  const model = JET_MODELS.find((m) => m.id === input.model)!;
  const f = filterChat(input.name);
  if (!f.ok || f.text !== input.name.trim()) throw new GameError("bad_name", "Please choose a different name.");
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [n] = await q.query<{ n: number }>("SELECT count(*)::int AS n FROM jets WHERE user_id = $1", [userId]);
      if (Number(n?.n ?? 0) >= 3) throw new GameError("too_many", "Three jets is enough for anyone.");
      await post(q, c, -model.price, "jet.buy", `jet:${input.requestId}`, { model: model.id });
      const [row] = await q.query<{ id: string }>("INSERT INTO jets (user_id, model, name, price) VALUES ($1, $2, $3, $4) RETURNING id", [userId, model.id, f.text, model.price]);
      addMood(c, 25);
      return { id: row!.id, message: `${f.text} (${model.name}) is yours. Fly it from the airport.` };
    },
    now,
  );
  return { character, message: result.message, jetId: result.id };
}

export async function flyJet(db: Db, world: WorldLike, userId: string, input: z.infer<typeof FlyJetInput>, now = Date.now()) {
  if (world.presence(userId)?.journey) throw new GameError("busy", "You're already on a trip.", 409);
  const [c0] = await db.query<{ away: string | null }>("SELECT away FROM characters WHERE user_id = $1", [userId]);
  const from = (c0?.away ?? "PHC") as AirportCode;
  const route = ROUTES.find((r) => r.from === from && r.to === input.to);
  if (!route) throw new GameError("bad_route", from === input.to ? "You're already there." : "No route between those airports.");
  if (!atAirport(world, userId, from)) throw new GameError("not_here", "Go to the airport where your jet is parked.", 409);
  const { result, character } = await mutate(
    db,
    userId,
    async (q, c) => {
      const [dup] = await q.query<{ id: string }>("SELECT id FROM flight_bookings WHERE user_id = $1 AND request_id = $2", [userId, input.requestId]);
      if (dup) return { id: dup.id, duplicate: true };
      const [jet] = await q.query<{ id: string; name: string }>("SELECT id, name FROM jets WHERE id = $1 AND user_id = $2 FOR UPDATE", [input.jetId, userId]);
      if (!jet) throw new GameError("not_yours", "That isn't your jet.", 403);
      const [row] = await q.query<{ id: string }>(
        `INSERT INTO flight_bookings (user_id, request_id, kind, route, cabin, jet_id, departs_at, fare, status, boarded_at)
         VALUES ($1, $2, 'jet', $3, 'private', $4, $5, $6, 'boarded', $5) RETURNING id`,
        [userId, input.requestId, route.id, jet.id, new Date(now), JET_TRIP_FEE],
      );
      await post(q, c, -JET_TRIP_FEE, "jet.trip", `flight:${row!.id}`, { jet: jet.id, route: route.id });
      await q.query("UPDATE jets SET trips = trips + 1 WHERE id = $1", [jet.id]);
      return { id: row!.id, duplicate: false, name: jet.name };
    },
    now,
  );
  if (!result.duplicate) world.startJourney(userId, flightJourney(db, userId, result.id, route.from, route.to, "private", "jet", now, Math.round(route.journeyMs * 0.75)));
  return { character, message: result.duplicate ? "Already departed." : `Wheels up for ${route.to}. Handling and fuel: ${formatNaira(JET_TRIP_FEE)}.`, journey: world.journeyView(userId) };
}

// ---------------------------------------------------------------- recovery

/** On (re)connect with no in-memory journey: settle anything still active in the database (server
 *  restart mid-trip) and return where the player should appear. */
export async function settleOverdue(db: Db, userId: string): Promise<Destination | null> {
  let dest: Destination | null = null;
  const rides = await db.query<{ id: string; route: Pt[] }>("SELECT id, route FROM rides WHERE user_id = $1 AND status = 'active'", [userId]);
  for (const r of rides) {
    await completeRide(db, userId, r.id);
    const last = (r.route as Pt[])[r.route.length - 1];
    if (last) dest = { space: "city", ...mToPx(last) };
  }
  const flights = await db.query<{ id: string; route: string }>("SELECT id, route FROM flight_bookings WHERE user_id = $1 AND status = 'boarded'", [userId]);
  for (const f of flights) {
    await completeFlight(db, userId, f.id);
    dest = f.route.endsWith("-PHC") ? airportExit() : { space: "arrivals", code: f.route.split("-")[1]! };
  }
  return dest;
}

export type { RideModeId };
