// Realtime protocol between the browser client and the room server.
import { z } from "zod";
import type { Appearance, NotificationDTO } from "./types";

export const CHAT_MAX = 140;

export const ClientMessage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("move"), x: z.number().finite(), y: z.number().finite() }).strict(),
  z.object({ t: z.literal("chat"), text: z.string().min(1).max(CHAT_MAX * 2) }).strict(),
  z.object({ t: z.literal("ping"), at: z.number().finite() }).strict(),
  // Enter a building (venue id), your home ("home") or a property viewing ("view:<propertyId>").
  z.object({ t: z.literal("enter"), target: z.string().min(1).max(60) }).strict(),
  z.object({ t: z.literal("exit") }).strict(),
  z.object({ t: z.literal("ride_skip") }).strict(),
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

export interface PlayerView {
  id: string;
  name: string;
  appearance: Appearance;
  outfit: string;
  x: number;
  y: number;
}

/** A server-driven journey the player is on (ride, helicopter, flight). */
export interface JourneyView {
  kind: "ride" | "chopper" | "flight" | "jet";
  id: string;
  mode: string;
  /** City-metre polyline (rides/chopper). Flights have none: they play as a sequence. */
  route?: { x: number; z: number }[];
  startedAt: number;
  durationMs: number;
  from: string;
  to: string;
  /** Flights: which in-game airport scene to show at arrival. */
  dest?: string;
  /** Flights: fictional flight number (e.g. "PL 312"). */
  flightNo?: string;
}

/** Furniture placed in a home (rendered and used for collision). */
export interface PlacedFurniture {
  id: number;
  itemId: string;
  model: string;
  x: number;
  z: number;
  rot: number;
}

export interface SpaceInfo {
  /** "city", "venue:<id>", "home:<userId>", "view:<propertyId>" or "arrivals:<code>". */
  id: string;
  /** Interior template id for indoor spaces. */
  interior?: string;
  title: string;
  owner?: string;
  furniture?: PlacedFurniture[];
}

export type ServerMessage =
  | { t: "welcome"; you: string; room: string; players: PlayerView[]; space: SpaceInfo; x: number; y: number; journey?: JourneyView }
  | { t: "space"; space: SpaceInfo; x: number; y: number; players: PlayerView[] }
  | { t: "journey"; journey: JourneyView }
  | { t: "journey_end"; id: string; message: string }
  | { t: "furniture"; furniture: PlacedFurniture[] }
  | { t: "join"; player: PlayerView }
  | { t: "leave"; id: string }
  | { t: "snap"; p: [id: string, x: number, y: number, veh?: string][] }
  | { t: "correct"; x: number; y: number }
  | { t: "look"; id: string; appearance: Appearance; outfit: string; name: string }
  | { t: "chat"; id: string; name: string; text: string; at: number }
  | { t: "system"; text: string }
  | { t: "dm"; id: string; from: string; fromName: string; text: string; at: string }
  | { t: "notice"; n: NotificationDTO; unread: number }
  | { t: "pong"; at: number }
  | { t: "error"; code: string; message: string }
  /** Sent just before the server closes the socket, with the same code and reason. Some proxies (Render's edge
   *  among them) forward the close frame without its status code, so clients read the reason from here. */
  | { t: "bye"; code: number; reason: string };

export const ROOM_CAPACITY = 20;
export const SNAPSHOT_HZ = 10;
